import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { slugify } from '@/lib/utils';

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
    } = body;

    if (!title || !content) {
      return NextResponse.json(
        { error: 'Article title and content are required.' },
        { status: 400 }
      );
    }

    let finalSlug = slugify(slug || title) || `avora-article-${Date.now()}`;

    // Avoid accidentally overwriting an unrelated existing blog with the same slug
    const existingBySlug = await db.getBlogBySlug(finalSlug);
    if (existingBySlug && (!existingBlogId || existingBySlug.id !== existingBlogId)) {
      finalSlug = `${finalSlug}-${Date.now().toString().slice(-4)}`;
    }

    const publishLive = isPublished !== undefined ? !!isPublished : true;

    const savePayload: Record<string, any> = {
      slug: finalSlug,
      title: String(title).trim(),
      excerpt: String(excerpt || title).trim(),
      content: String(content),
      category: String(category || 'Artificial Intelligence').trim(),
      tags: Array.isArray(tags)
        ? JSON.stringify(tags)
        : typeof tags === 'string'
        ? tags
        : JSON.stringify([]),
      coverImage: coverImage || null,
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
