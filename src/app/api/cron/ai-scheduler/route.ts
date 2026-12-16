import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { runScheduledPublishing } from '@/lib/ai-scheduler';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleCron(request: Request) {
  const globalObj = globalThis as unknown as {
    __avoraInternalCronToken?: string;
  };

  const internalHeader = request.headers.get('x-internal-scheduler-token') || '';
  const internalMatched =
    !!globalObj.__avoraInternalCronToken &&
    internalHeader === globalObj.__avoraInternalCronToken;

  const cronSecret = process.env.CRON_SECRET || process.env.ADMIN_JWT_SECRET;
  const authHeader = request.headers.get('authorization') || '';
  const customHeader = request.headers.get('x-cron-secret') || '';

  const secretMatched =
    !!cronSecret &&
    (authHeader === `Bearer ${cronSecret}` || customHeader === cronSecret);

  if (!internalMatched && !secretMatched) {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const result = await runScheduledPublishing({ forceRunNow: false });
  return NextResponse.json({
    ok: true,
    executed: result.executed,
    skippedReason: result.skippedReason,
    publishedSlug: result.blog?.slug || null,
  });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
