import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { AIChatMessage, AIChatMode, AIChatSession, AIProvider } from '@/lib/ai-types';
import {
  buildFallbackBannerUrl,
  generateAndSaveImage,
  generateBlogDraft,
  generateChatReply,
  resolveProviderQueue,
} from '@/lib/ai-provider';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function deriveSessionTitle(prompt: string, mode: AIChatMode, blogTitle?: string): string {
  if (blogTitle) return blogTitle.slice(0, 72);
  const clean = prompt.replace(/\s+/g, ' ').trim();
  const prefix = mode === 'image' ? 'Image: ' : mode === 'blog' ? 'Blog: ' : '';
  const combined = prefix + clean;
  return combined.length > 68 ? combined.slice(0, 65).trim() + '...' : combined || 'AI Session';
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await db.getAIConfig();
    const body = await request.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const mode: AIChatMode = ['chat', 'blog', 'image'].includes(body.mode) ? body.mode : 'chat';
    const sessionId: string | undefined = typeof body.sessionId === 'string' ? body.sessionId : undefined;
    const attachToMessageId: string | undefined =
      typeof body.attachToMessageId === 'string' ? body.attachToMessageId : undefined;
    const options = body.options && typeof body.options === 'object' ? body.options : {};

    const hasConfiguredProvider = resolveProviderQueue(config).length > 0;
    if (!hasConfiguredProvider && mode !== 'blog') {
      return NextResponse.json(
        {
          error: 'No AI API key configured yet. Add an OpenAI or Gemini key first (Blog mode also works with Built-in Writer).',
          needsSetup: true,
        },
        { status: 400 }
      );
    }

    if (!prompt) {
      return NextResponse.json({ error: 'Please enter a prompt.' }, { status: 400 });
    }

    const activeProvider: AIProvider = config?.primaryProvider || config?.provider || 'gemini';
    const now = new Date().toISOString();
    let session: AIChatSession | null = sessionId ? await db.getAIChatSessionById(sessionId) : null;

    if (!session) {
      session = {
        id: `ai-chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: deriveSessionTitle(prompt, mode),
        provider: activeProvider,
        model: mode === 'image' ? config?.imageModel || 'gpt-image-1' : config?.textModel || 'gpt-4o-mini',
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
    }

    const priorMessages = [...(session.messages || [])];

    const userMessage: AIChatMessage = {
      id: `msg-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      mode,
      content: prompt,
      createdAt: now,
    };

    let assistantMessage: AIChatMessage;

    let activeTextModel = config?.textModel || 'avora-builtin-writer';
    let activeImageModel = config?.imageModel || 'gpt-image-1';
    let configHealed = false;

    if (mode === 'blog') {
      const existingBlogs = await db.getAllBlogs();
      const recentPosts = existingBlogs.slice(0, 20).map((b: any) => ({
        title: String(b.title || ''),
        slug: String(b.slug || ''),
        excerpt: String(b.excerpt || ''),
      }));

      const result = await generateBlogDraft(config, priorMessages, prompt, {
        category: options.category,
        tone: options.tone,
        length: options.length,
        authorName: options.authorName,
        authorRole: options.authorRole,
        recentPosts,
      });

      result.blogDraft.slug = await db.getUniqueBlogSlug(result.blogDraft.slug);

      if (
        config &&
        result.providerUsed !== 'builtin-fallback' &&
        result.providerUsed === activeProvider &&
        result.modelUsed &&
        result.modelUsed !== activeTextModel
      ) {
        activeTextModel = result.modelUsed;
        configHealed = true;
      }

      let coverWarning = '';
      const customCoverUrl =
        typeof options.customCoverImage === 'string' ? options.customCoverImage.trim() : '';

      if (customCoverUrl) {
        result.blogDraft.coverImage = customCoverUrl;
      } else if (options.autoCoverImage && result.blogDraft.imagePrompt && hasConfiguredProvider) {
        try {
          const imgRes = await generateAndSaveImage(
            config,
            result.blogDraft.imagePrompt,
            { aspectRatio: '16:9', style: options.imageStyle || 'Modern Tech Editorial' },
            (m) => db.saveMedia(m),
            (blob) => db.saveMediaBlob(blob)
          );
          result.blogDraft.coverImage = imgRes.image.url;
          if (config && imgRes.providerUsed === activeProvider && imgRes.modelUsed && imgRes.modelUsed !== activeImageModel) {
            activeImageModel = imgRes.modelUsed;
            configHealed = true;
          }
        } catch (imgErr: any) {
          console.warn('[API AI CHAT] Auto cover image failed (applied fallback SVG banner):', imgErr);
          result.blogDraft.coverImage = buildFallbackBannerUrl(result.blogDraft.title, result.blogDraft.category);
          coverWarning = `\n\n*(Note: The blog article was created cleanly, and a custom AVORA graphic cover banner was applied because AI image generation was unavailable: ${imgErr?.message || 'Image model unavailable'}.)*`;
        }
      } else if (!result.blogDraft.coverImage) {
        result.blogDraft.coverImage = buildFallbackBannerUrl(result.blogDraft.title, result.blogDraft.category);
      }

      assistantMessage = {
        id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        mode: 'blog',
        content: result.assistantMessage + coverWarning,
        blogDraft: result.blogDraft,
        model: result.modelUsed,
        createdAt: new Date().toISOString(),
      };

      // Update default session title if this is the first exchange
      if (priorMessages.length === 0 || session.title === 'New AI Session') {
        session.title = deriveSessionTitle(prompt, 'blog', result.blogDraft.title);
      }
    } else if (mode === 'image') {
      const imgRes = await generateAndSaveImage(
        config,
        prompt,
        {
          aspectRatio: options.aspectRatio || '16:9',
          style: options.style || 'Modern Tech Editorial',
        },
        (m) => db.saveMedia(m),
        (blob) => db.saveMediaBlob(blob)
      );

      if (config && imgRes.providerUsed === activeProvider && imgRes.modelUsed && imgRes.modelUsed !== activeImageModel) {
        activeImageModel = imgRes.modelUsed;
        configHealed = true;
      }

      // If generated as a cover image for a specific blog draft in this session, attach it right away!
      if (attachToMessageId) {
        const target = priorMessages.find((m) => m.id === attachToMessageId);
        if (target && target.blogDraft) {
          target.blogDraft = {
            ...target.blogDraft,
            coverImage: imgRes.image.url,
          };
        }
      }

      assistantMessage = {
        id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        mode: 'image',
        content: imgRes.assistantNote,
        generatedImage: imgRes.image,
        model: imgRes.modelUsed,
        createdAt: new Date().toISOString(),
      };

      if (priorMessages.length === 0 || session.title === 'New AI Session') {
        session.title = deriveSessionTitle(prompt, 'image');
      }
    } else {
      const chatRes = await generateChatReply(config!, priorMessages, prompt);
      if (config && chatRes.providerUsed === activeProvider && chatRes.modelUsed && chatRes.modelUsed !== activeTextModel) {
        activeTextModel = chatRes.modelUsed;
        configHealed = true;
      }
      assistantMessage = {
        id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        mode: 'chat',
        content: chatRes.reply,
        model: chatRes.modelUsed,
        createdAt: new Date().toISOString(),
      };

      if (priorMessages.length === 0 || session.title === 'New AI Session') {
        session.title = deriveSessionTitle(prompt, 'chat');
      }
    }

    // Persist auto-healed working model IDs so future requests skip deprecated models immediately
    if (config && configHealed) {
      try {
        await db.saveAIConfig({
          ...config,
          textModel: activeTextModel,
          imageModel: activeImageModel,
          updatedAt: new Date().toISOString(),
        });
      } catch (healErr) {
        console.warn('[API AI CHAT] Could not persist healed model selection:', healErr);
      }
    }

    session.messages = [...priorMessages, userMessage, assistantMessage];
    session.provider = activeProvider;
    session.model = assistantMessage.model || activeTextModel;
    session.updatedAt = new Date().toISOString();

    const savedSession = await db.saveAIChatSession(session);

    return NextResponse.json({
      session: savedSession,
      userMessage,
      assistantMessage,
      activeTextModel,
      activeImageModel,
    });
  } catch (error: any) {
    console.error('[API AI CHAT ERROR]:', error);
    return NextResponse.json(
      { error: error?.message || 'AI request failed. Please check your API key and model settings.' },
      { status: 500 }
    );
  }
}
