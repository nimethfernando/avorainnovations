export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;

  const globalObj = globalThis as unknown as {
    __avoraSchedulerStarted?: boolean;
    __avoraInternalCronToken?: string;
  };

  if (globalObj.__avoraSchedulerStarted) return;
  globalObj.__avoraSchedulerStarted = true;

  const internalToken =
    globalObj.__avoraInternalCronToken ||
    (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  globalObj.__avoraInternalCronToken = internalToken;

  const port = process.env.PORT || '3000';
  const endpoint = `http://127.0.0.1:${port}/api/cron/ai-scheduler`;

  const timer = setInterval(() => {
    fetch(endpoint, {
      method: 'POST',
      headers: {
        'x-internal-scheduler-token': internalToken,
      },
      cache: 'no-store',
    }).catch(() => {});
  }, 60 * 1000);

  if (typeof (timer as any).unref === 'function') {
    (timer as any).unref();
  }
}
