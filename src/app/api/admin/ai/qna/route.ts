import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import {
  buildFallbackBannerUrl,
  compileQnAGuideDraft,
  generateCoverArtworkWithFallback,
  generateQnAAnswer,
  generateQnAQuestions,
  injectKeyTakeawaysHtml,
  sanitizeHumanHtml,
} from '@/lib/ai-provider';
import { AIQnAAnswerItem } from '@/lib/ai-types';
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
    const action = body.action as 'questions' | 'answer' | 'compile';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';

    if (!subject) {
      return NextResponse.json({ error: 'Please choose or type a subject first.' }, { status: 400 });
    }

    const config = await db.getAIConfig();

    if (action === 'questions') {
      const res = await generateQnAQuestions(config, subject);
      return NextResponse.json({
        success: true,
        questions: res.questions,
        providerUsed: res.providerUsed,
        modelUsed: res.modelUsed,
      });
    }

    if (action === 'answer') {
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question) {
        return NextResponse.json({ error: 'Question text is required.' }, { status: 400 });
      }
      const res = await generateQnAAnswer(config, subject, question);
      return NextResponse.json({
        success: true,
        item: res.item,
        providerUsed: res.providerUsed,
        modelUsed: res.modelUsed,
      });
    }

    if (action === 'compile') {
      const items: AIQnAAnswerItem[] = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return NextResponse.json(
          { error: 'Add at least one Q&A answer to your guide queue before compiling.' },
          { status: 400 }
        );
      }

      const draft = compileQnAGuideDraft({
        subject,
        items,
        category: body.category,
        authorName: body.authorName || config?.defaultAuthorName,
        authorRole: body.authorRole || config?.defaultAuthorRole,
      });

      const uniqueSlug = await db.getUniqueBlogSlug(slugify(draft.slug || draft.title));
      draft.slug = uniqueSlug;

      if (body.generateCover !== false) {
        const artwork = await generateCoverArtworkWithFallback({
          config,
          imagePrompt:
            draft.imagePrompt ||
            `Clean dark cobalt editorial cover banner for ${draft.title}, zero text`,
          title: draft.title,
          category: draft.category,
          saveMediaFn: (m) => db.saveMedia(m),
          saveMediaBlobFn: (blob) => db.saveMediaBlob(blob),
        });
        draft.coverImage = artwork.url;
      } else {
        draft.coverImage = buildFallbackBannerUrl(draft.title, draft.category);
      }

      if (body.saveNow) {
        const publishLive = body.publishImmediately !== undefined ? !!body.publishImmediately : true;
        const cleanHtml = injectKeyTakeawaysHtml(
          sanitizeHumanHtml(draft.content),
          draft.keyTakeaways
        );
        const saved = await db.saveBlog({
          slug: uniqueSlug,
          title: draft.title,
          excerpt: draft.excerpt,
          content: cleanHtml,
          category: draft.category,
          tags: JSON.stringify(draft.tags || []),
          coverImage: draft.coverImage,
          authorName: draft.authorName,
          authorRole: draft.authorRole,
          readTime: draft.readTime,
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

        return NextResponse.json({ success: true, blog: saved, blogDraft: draft }, { status: 201 });
      }

      return NextResponse.json({ success: true, blogDraft: draft });
    }

    return NextResponse.json({ error: 'Invalid Q&A action.' }, { status: 400 });
  } catch (error: any) {
    console.error('[API QNA STUDIO ERROR]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process Q&A request.' },
      { status: 500 }
    );
  }
}
