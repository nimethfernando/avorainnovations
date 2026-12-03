import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { AIChatSession, AIChatSessionSummary } from '@/lib/ai-types';

export const dynamic = 'force-dynamic';

function toSummary(s: AIChatSession): AIChatSessionSummary {
  const msgs = Array.isArray(s.messages) ? s.messages : [];
  const lastMsg = msgs[msgs.length - 1];
  const lastPreview = lastMsg
    ? lastMsg.blogDraft
      ? `Blog: ${lastMsg.blogDraft.title}`
      : lastMsg.generatedImage
      ? `Image: ${lastMsg.generatedImage.prompt}`
      : lastMsg.content
    : 'Empty conversation';

  return {
    id: s.id,
    title: s.title || 'New AI Session',
    provider: s.provider, 
    model: s.model,
    messageCount: msgs.length,
    lastMessagePreview: lastPreview.slice(0, 110),
    hasBlogs: msgs.some((m) => !!m.blogDraft),
    hasImages: msgs.some((m) => !!m.generatedImage),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const sessions = await db.getAllAIChatSessions();
    return NextResponse.json(sessions.map(toSummary), {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('[API AI SESSIONS GET ERROR]:', error);
    return NextResponse.json({ error: 'Failed to load chat history.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const config = await db.getAIConfig();
    const now = new Date().toISOString();

    const session: AIChatSession = {
      id: `ai-chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: (typeof body.title === 'string' && body.title.trim()) || 'New AI Session',
      provider: config?.provider || 'gemini',
      model: config?.textModel || 'gemini-2.5-flash',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };

    const saved = await db.saveAIChatSession(session);
    return NextResponse.json(saved, { status: 201 });
  } catch (error) {
    console.error('[API AI SESSIONS POST ERROR]:', error);
    return NextResponse.json({ error: 'Failed to create chat session.' }, { status: 500 });
  }
}
