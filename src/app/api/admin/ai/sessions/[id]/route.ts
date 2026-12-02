import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const session = await db.getAIChatSessionById(id);
    if (!session) {
      return NextResponse.json({ error: 'Chat session not found.' }, { status: 404 });
    }
    return NextResponse.json(session, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('[API AI SESSION GET ERROR]:', error);
    return NextResponse.json({ error: 'Failed to load chat session.' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const session = await db.getAIChatSessionById(id);
    if (!session) {
      return NextResponse.json({ error: 'Chat session not found.' }, { status: 404 });
    }

    const body = await request.json();

    if (typeof body.title === 'string' && body.title.trim()) {
      session.title = body.title.trim().slice(0, 120);
    }

    // Allow updating a specific message's blogDraft (e.g. inline edits or attaching a cover image)
    if (body.messageId && body.blogDraftPatch && typeof body.blogDraftPatch === 'object') {
      const target = session.messages.find((m) => m.id === body.messageId);
      if (target && target.blogDraft) {
        target.blogDraft = {
          ...target.blogDraft,
          ...body.blogDraftPatch,
        };
      }
    }

    session.updatedAt = new Date().toISOString();
    const saved = await db.saveAIChatSession(session);
    return NextResponse.json(saved);
  } catch (error) {
    console.error('[API AI SESSION PATCH ERROR]:', error);
    return NextResponse.json({ error: 'Failed to update chat session.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    await db.deleteAIChatSession(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API AI SESSION DELETE ERROR]:', error);
    return NextResponse.json({ error: 'Failed to delete chat session.' }, { status: 500 });
  }
}
