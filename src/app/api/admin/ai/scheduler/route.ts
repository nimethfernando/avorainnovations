import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { AIScheduledTopic, SchedulerFrequency } from '@/lib/ai-types';
import { runScheduledPublishing } from '@/lib/ai-scheduler';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const VALID_FREQUENCIES: SchedulerFrequency[] = ['hourly_6', 'hourly_12', 'daily', 'weekly'];

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await db.getAISchedulerConfig();
    return NextResponse.json(config, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('[API SCHEDULER GET ERROR]:', error);
    return NextResponse.json({ error: 'Failed to load scheduler settings.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const existing = await db.getAISchedulerConfig();

    const next = await db.saveAISchedulerConfig({
      ...existing,
      enabled: body.enabled !== undefined ? !!body.enabled : existing.enabled,
      frequency: VALID_FREQUENCIES.includes(body.frequency) ? body.frequency : existing.frequency,
      dailyTimeUtc: typeof body.dailyTimeUtc === 'string' && /^\d{2}:\d{2}$/.test(body.dailyTimeUtc)
        ? body.dailyTimeUtc
        : existing.dailyTimeUtc,
      autoPublishLive: body.autoPublishLive !== undefined ? !!body.autoPublishLive : existing.autoPublishLive,
      defaultCategory: typeof body.defaultCategory === 'string' && body.defaultCategory.trim()
        ? body.defaultCategory.trim()
        : existing.defaultCategory,
      defaultInstructions: typeof body.defaultInstructions === 'string'
        ? body.defaultInstructions.trim()
        : existing.defaultInstructions,
      fallbackTopics: Array.isArray(body.fallbackTopics)
        ? body.fallbackTopics.map((t: any) => String(t).trim()).filter(Boolean)
        : existing.fallbackTopics,
    });

    return NextResponse.json({ success: true, config: next });
  } catch (error: any) {
    console.error('[API SCHEDULER PUT ERROR]:', error);
    return NextResponse.json({ error: error?.message || 'Failed to update scheduler.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const action = body.action as 'enqueue' | 'run-now';

    if (action === 'run-now') {
      const result = await runScheduledPublishing({ forceRunNow: true });
      return NextResponse.json({
        success: result.executed,
        executed: result.executed,
        skippedReason: result.skippedReason,
        blog: result.blog || null,
        config: result.config,
      });
    }

    if (action === 'enqueue') {
      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      if (!topic) {
        return NextResponse.json({ error: 'Please provide a topic for the queue.' }, { status: 400 });
      }

      const existing = await db.getAISchedulerConfig();
      const scheduledFor = body.scheduledFor && !Number.isNaN(new Date(body.scheduledFor).getTime())
        ? new Date(body.scheduledFor).toISOString()
        : new Date(Date.now() + 60 * 60 * 1000).toISOString();

      const item: AIScheduledTopic = {
        id: `qtopic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        topic,
        instructions: typeof body.instructions === 'string' ? body.instructions.trim() : '',
        category: typeof body.category === 'string' && body.category.trim() ? body.category.trim() : existing.defaultCategory,
        scheduledFor,
        publishImmediately: body.publishImmediately !== undefined ? !!body.publishImmediately : existing.autoPublishLive,
        status: 'queued',
        createdAt: new Date().toISOString(),
      };

      const updatedQueue = [...existing.queue, item].sort(
        (a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
      );

      const next = await db.saveAISchedulerConfig({
        ...existing,
        queue: updatedQueue,
      });

      return NextResponse.json({ success: true, item, config: next }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported scheduler action.' }, { status: 400 });
  } catch (error: any) {
    console.error('[API SCHEDULER POST ERROR]:', error);
    return NextResponse.json({ error: error?.message || 'Scheduler operation failed.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Queue item ID is required.' }, { status: 400 });
    }

    const existing = await db.getAISchedulerConfig();
    const next = await db.saveAISchedulerConfig({
      ...existing,
      queue: existing.queue.filter((q) => q.id !== id),
    });

    return NextResponse.json({ success: true, config: next });
  } catch (error) {
    console.error('[API SCHEDULER DELETE ERROR]:', error);
    return NextResponse.json({ error: 'Failed to delete queued topic.' }, { status: 500 });
  }
}
