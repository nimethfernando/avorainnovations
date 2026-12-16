import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import {
  buildFallbackBannerUrl,
  generateBlogDraft,
  generateCoverArtworkWithFallback,
  injectKeyTakeawaysHtml,
  sanitizeHumanHtml,
} from '@/lib/ai-provider';
import { slugify } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const mode: 'draft' | 'cover' | 'full' = ['draft', 'cover', 'full'].includes(body.mode)
      ? body.mode
      : 'full';

    const config = await db.getAIConfig();

    // Step 2 standalone call: Generate bespoke cover artwork (with automatic SVG banner fallback)
    if (mode === 'cover') {
      const title = String(body.title || body.topic || 'Enterprise AI & Digital Engineering').trim();
      const category = String(body.category || 'Artificial Intelligence').trim();
      const imagePrompt = String(
        body.imagePrompt ||
          `Modern enterprise tech editorial illustration for "${title}", dark navy cobalt architectural theme, no text`
      ).trim();

      const artwork = await generateCoverArtworkWithFallback({
        config,
        imagePrompt,
        title,
        category,
        style: body.imageStyle || 'Modern Tech Editorial',
        saveMediaFn: (m) => db.saveMedia(m),
        saveMediaBlobFn: (blob) => db.saveMediaBlob(blob),
      });

      return NextResponse.json({
        success: true,
        coverImage: artwork.url,
        isAiGenerated: artwork.isAiGenerated,
        modelUsed: artwork.modelUsed,
        note: artwork.note,
      });
    }

    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    if (!topic) {
      return NextResponse.json({ error: 'Please enter a topic to generate your article.' }, { status: 400 });
    }

    const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : '';
    const existingBlogs = await db.getAllBlogs();
    const recentPosts = existingBlogs.slice(0, 20).map((b: any) => ({
      title: String(b.title || ''),
      slug: String(b.slug || ''),
      excerpt: String(b.excerpt || ''),
    }));

    // Step 1: Write clean, non-repeating human-formatted draft (Primary AI -> Backup AI -> Built-in fallback)
    const draftRes = await generateBlogDraft(config, [], topic, {
      category: body.category || 'Auto',
      tone: body.tone || 'Executive Technical',
      length: body.length || 'standard',
      authorName: body.authorName || config?.defaultAuthorName,
      authorRole: body.authorRole || config?.defaultAuthorRole,
      instructions,
      recentPosts,
    });

    const uniqueSlug = await db.getUniqueBlogSlug(slugify(draftRes.blogDraft.slug || draftRes.blogDraft.title));
    draftRes.blogDraft.slug = uniqueSlug;

    if (mode === 'draft') {
      return NextResponse.json({
        success: true,
        blogDraft: draftRes.blogDraft,
        providerUsed: draftRes.providerUsed,
        modelUsed: draftRes.modelUsed,
      });
    }

    // Full 1-step execution (generate cover + save/publish immediately)
    let coverImage =
      typeof body.customCoverImage === 'string' && body.customCoverImage.trim()
        ? body.customCoverImage.trim()
        : '';
    let coverNote = '';

    if (!coverImage) {
      if (body.generateCover !== false) {
        const artwork = await generateCoverArtworkWithFallback({
          config,
          imagePrompt:
            draftRes.blogDraft.imagePrompt ||
            `Minimal dark cobalt enterprise tech architecture visual for ${draftRes.blogDraft.title}, zero text`,
          title: draftRes.blogDraft.title,
          category: draftRes.blogDraft.category,
          style: body.imageStyle || 'Modern Tech Editorial',
          saveMediaFn: (m) => db.saveMedia(m),
          saveMediaBlobFn: (blob) => db.saveMediaBlob(blob),
        });
        coverImage = artwork.url;
        coverNote = artwork.note || '';
      } else {
        coverImage = buildFallbackBannerUrl(draftRes.blogDraft.title, draftRes.blogDraft.category);
      }
    }

    const publishLive = body.publishImmediately !== undefined ? !!body.publishImmediately : true;
    const cleanHtml = injectKeyTakeawaysHtml(
      sanitizeHumanHtml(draftRes.blogDraft.content),
      draftRes.blogDraft.keyTakeaways
    );

    const saved = await db.saveBlog({
      slug: uniqueSlug,
      title: draftRes.blogDraft.title,
      excerpt: draftRes.blogDraft.excerpt,
      content: cleanHtml,
      category: draftRes.blogDraft.category,
      tags: JSON.stringify(draftRes.blogDraft.tags || []),
      coverImage,
      authorName: draftRes.blogDraft.authorName,
      authorRole: draftRes.blogDraft.authorRole,
      readTime: draftRes.blogDraft.readTime,
      isFeatured: !!body.isFeatured,
      isPublished: publishLive,
    });

    try {
      revalidatePath('/blog');
      revalidatePath(`/blog/${saved.slug}`);
      revalidatePath('/blog/[slug]', 'page');
      revalidatePath('/');
      revalidatePath('/admin/blogs');
    } catch {
      // non-fatal
    }

    return NextResponse.json(
      {
        success: true,
        blog: saved,
        blogDraft: { ...draftRes.blogDraft, coverImage },
        providerUsed: draftRes.providerUsed,
        modelUsed: draftRes.modelUsed,
        coverNote,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[API QUICK BLOG ERROR]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate blog post.' },
      { status: 500 }
    );
  }
}
