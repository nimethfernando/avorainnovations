import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { slugify } from '@/lib/utils';
import {
  buildFallbackBannerUrl,
  injectKeyTakeawaysHtml,
  sanitizeHumanHtml,
} from '@/lib/ai-provider';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
      title,
      slug,
      excerpt,
      content,
      category,
      tags,
      coverImage,
      authorName,
      authorRole,
      readTime,
      isFeatured,
      isPublished,
      sessionId,
      messageId,
      existingBlogId,
      keyTakeaways,
    } = body;

    if (!title || !content) {
      return NextResponse.json(
        { error: 'Article title and content are required.' },
        { status: 400 }
      );
    }

    const baseSlug = slugify(slug || title) || `avora-article-${Date.now()}`;
    const finalSlug = await db.getUniqueBlogSlug(baseSlug, existingBlogId || undefined);

    const publishLive = isPublished !== undefined ? !!isPublished : true;
    const cleanContent = injectKeyTakeawaysHtml(
      sanitizeHumanHtml(String(content)),
      Array.isArray(keyTakeaways) ? keyTakeaways : undefined
    );
    const resolvedCategory = String(category || 'Artificial Intelligence').trim();
    const resolvedCover =
      (typeof coverImage === 'string' && coverImage.trim()) ||
      buildFallbackBannerUrl(String(title).trim(), resolvedCategory);

    const savePayload: Record<string, any> = {
      slug: finalSlug,
      title: String(title).trim(),
      excerpt: String(excerpt || title).trim(),
      content: cleanContent,
      category: resolvedCategory,
      tags: Array.isArray(tags)
        ? JSON.stringify(tags)
        : typeof tags === 'string'
        ? tags
        : JSON.stringify([]),
      coverImage: resolvedCover,
      authorName: String(authorName || 'Avora Engineering').trim(),
      authorRole: String(authorRole || 'Principal Solutions Architect').trim(),
      readTime: String(readTime || '6 min read').trim(),
      isFeatured: !!isFeatured,
      isPublished: publishLive,
    };
    if (existingBlogId) {
      savePayload.id = existingBlogId;
    }

    const saved = await db.saveBlog(savePayload);

    // Update the chat history record so it permanently links to the published blog
    if (sessionId && messageId) {
      try {
        const session = await db.getAIChatSessionById(sessionId);
        if (session) {
          const targetMsg = session.messages.find((m) => m.id === messageId);
          if (targetMsg?.blogDraft) {
            targetMsg.blogDraft = {
              ...targetMsg.blogDraft,
              title: saved.title,
              slug: saved.slug,
              excerpt: saved.excerpt,
              content: saved.content,
              category: saved.category,
              coverImage: saved.coverImage,
              publishedBlogId: saved.id,
              publishedSlug: saved.slug,
              publishedStatus: publishLive ? 'published' : 'draft',
            };
            session.updatedAt = new Date().toISOString();
            await db.saveAIChatSession(session);
          }
        }
      } catch (syncErr) {
        console.warn('[API AI PUBLISH BLOG] Could not sync session metadata:', syncErr);
      }
    }

    try {
      revalidatePath('/blog');
      revalidatePath(`/blog/${saved.slug}`);
      revalidatePath('/blog/[slug]', 'page');
      revalidatePath('/');
      revalidatePath('/admin/blogs');
    } catch (e) {
      console.warn('[Cache Revalidation Error]:', e);
    }

    return NextResponse.json({ success: true, blog: saved }, { status: 201 });
  } catch (error: any) {
    console.error('[API AI PUBLISH BLOG ERROR]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to publish generated blog post.' },
      { status: 500 }
    );
  }
}
