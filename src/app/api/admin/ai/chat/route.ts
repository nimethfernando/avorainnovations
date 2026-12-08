import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { AIChatMessage, AIChatMode, AIChatSession } from '@/lib/ai-types';
import {
  generateAndSaveImage,
  generateBlogDraft,
  generateChatReply,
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
    if (!config || !config.encryptedApiKey) {
      return NextResponse.json(
        {
          error: 'No AI API key configured yet. Please add your Gemini or AI provider key first.',
          needsSetup: true,
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const mode: AIChatMode = ['chat', 'blog', 'image'].includes(body.mode) ? body.mode : 'chat';
    const sessionId: string | undefined = typeof body.sessionId === 'string' ? body.sessionId : undefined;
    const attachToMessageId: string | undefined =
      typeof body.attachToMessageId === 'string' ? body.attachToMessageId : undefined;
    const options = body.options && typeof body.options === 'object' ? body.options : {};

    if (!prompt) {
      return NextResponse.json({ error: 'Please enter a prompt.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    let session: AIChatSession | null = sessionId ? await db.getAIChatSessionById(sessionId) : null;

    if (!session) {
      session = {
        id: `ai-chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: deriveSessionTitle(prompt, mode),
        provider: config.provider,
        model: mode === 'image' ? config.imageModel : config.textModel,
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

    let activeTextModel = config.textModel;
    let activeImageModel = config.imageModel;
    let configHealed = false;

    if (mode === 'blog') {
      const result = await generateBlogDraft(config, priorMessages, prompt, {
        category: options.category,
        tone: options.tone,
        length: options.length,
        authorName: options.authorName,
        authorRole: options.authorRole,
      });

      if (result.modelUsed && result.modelUsed !== activeTextModel) {
        activeTextModel = result.modelUsed;
        configHealed = true;
      }

      let coverWarning = '';
      const customCoverUrl =
        typeof options.customCoverImage === 'string' ? options.customCoverImage.trim() : '';

      if (customCoverUrl) {
        result.blogDraft.coverImage = customCoverUrl;
      } else if (options.autoCoverImage && result.blogDraft.imagePrompt) {
        try {
          const imgRes = await generateAndSaveImage(
            config,
            result.blogDraft.imagePrompt,
            { aspectRatio: '16:9', style: options.imageStyle || 'Modern Tech Editorial' },
            (m) => db.saveMedia(m)
          );
          result.blogDraft.coverImage = imgRes.image.url;
          if (imgRes.modelUsed && imgRes.modelUsed !== activeImageModel) {
            activeImageModel = imgRes.modelUsed;
            configHealed = true;
          }
        } catch (imgErr: any) {
          console.warn('[API AI CHAT] Auto cover image failed (blog preserved):', imgErr);
          coverWarning = `\n\n*(Note: The blog article was generated successfully, but automatic cover image creation encountered an issue: ${imgErr?.message || 'Image model unavailable'}. You can upload an image or retry generating a cover image below.)*`;
        }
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
        (m) => db.saveMedia(m)
      );

      if (imgRes.modelUsed && imgRes.modelUsed !== activeImageModel) {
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
      const chatRes = await generateChatReply(config, priorMessages, prompt);
      if (chatRes.modelUsed && chatRes.modelUsed !== activeTextModel) {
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
    if (configHealed) {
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
    session.provider = config.provider;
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
