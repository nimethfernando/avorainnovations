import { revalidatePath } from 'next/cache';
import { db } from './db';
import { AISchedulerConfig, AIScheduledTopic } from './ai-types';
import {
  generateBlogDraft,
  generateCoverArtworkWithFallback,
  injectKeyTakeawaysHtml,
  sanitizeHumanHtml,
} from './ai-provider';
import { slugify } from './utils';

function parseDailyTimeUtc(hhmm: string): { hour: number; minute: number } {
  const parts = String(hhmm || '09:00').split(':');
  const hour = Math.min(23, Math.max(0, parseInt(parts[0] || '9', 10) || 0));
  const minute = Math.min(59, Math.max(0, parseInt(parts[1] || '0', 10) || 0));
  return { hour, minute };
}

export function isRecurringSlotDue(cfg: AISchedulerConfig, now: Date): boolean {
  if (!cfg.enabled) return false;
  const nowMs = now.getTime();
  const lastMs = cfg.lastRunAt ? new Date(cfg.lastRunAt).getTime() : 0;

  if (cfg.frequency === 'hourly_6') {
    return !lastMs || nowMs - lastMs >= 6 * 60 * 60 * 1000;
  }
  if (cfg.frequency === 'hourly_12') {
    return !lastMs || nowMs - lastMs >= 12 * 60 * 60 * 1000;
  }

  const { hour, minute } = parseDailyTimeUtc(cfg.dailyTimeUtc);
  const todaySlot = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute, 0, 0));

  if (cfg.frequency === 'weekly') {
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (nowMs < todaySlot.getTime()) return false;
    return !lastMs || nowMs - lastMs >= sevenDaysMs - 5 * 60 * 1000;
  }

  // daily
  if (nowMs < todaySlot.getTime()) return false;
  return !lastMs || lastMs < todaySlot.getTime();
}

function pickNextFallbackTopic(cfg: AISchedulerConfig, existingBlogs: any[]): string {
  const recentTitles = new Set(
    existingBlogs.slice(0, 25).map((b: any) => String(b.title || '').toLowerCase())
  );
  const pool = Array.isArray(cfg.fallbackTopics) && cfg.fallbackTopics.length > 0
    ? cfg.fallbackTopics
    : [
        'Enterprise AI Agents & Cloud Automation Architecture',
        'High-Availability MariaDB & Cloud Storage Strategies',
        'Production RAG Governance for Regulated Enterprises',
      ];

  for (const candidate of pool) {
    const lower = candidate.toLowerCase();
    const alreadyCovered = Array.from(recentTitles).some(
      (t) => t.includes(lower.slice(0, 24)) || lower.includes(t.slice(0, 24))
    );
    if (!alreadyCovered) return candidate;
  }

  // Rotate gracefully with a fresh date lens when all pool topics were covered
  const index = existingBlogs.length % pool.length;
  return `${pool[index]} — Production Implementation Playbook`;
}

export interface SchedulerRunResult {
  executed: boolean;
  skippedReason?: string;
  blog?: any;
  config: AISchedulerConfig;
}

export async function runScheduledPublishing(options?: {
  forceRunNow?: boolean;
}): Promise<SchedulerRunResult> {
  const forceRunNow = !!options?.forceRunNow;
  const now = new Date();
  const cfg = await db.getAISchedulerConfig();

  const dueQueueItem: AIScheduledTopic | undefined = cfg.queue.find((q) => {
    if (q.status !== 'queued') return false;
    if (forceRunNow) return true;
    const dueMs = new Date(q.scheduledFor).getTime();
    return Number.isFinite(dueMs) && dueMs <= now.getTime();
  });

  const recurringDue = isRecurringSlotDue(cfg, now);

  if (!forceRunNow && !dueQueueItem && !recurringDue) {
    return {
      executed: false,
      skippedReason: cfg.enabled ? 'No scheduled slot or queued topic due yet.' : 'Scheduler is paused.',
      config: cfg,
    };
  }

  const lockAcquired = await db.tryAcquireSchedulerLock(120000);
  if (!lockAcquired) {
    return {
      executed: false,
      skippedReason: 'Another scheduler job is currently running.',
      config: cfg,
    };
  }

  try {
    const latestCfg = await db.getAISchedulerConfig();
    const aiConfig = await db.getAIConfig();
    const existingBlogs = await db.getAllBlogs();
    const recentPosts = existingBlogs.slice(0, 20).map((b: any) => ({
      title: String(b.title || ''),
      slug: String(b.slug || ''),
      excerpt: String(b.excerpt || ''),
    }));

    const topicToGenerate = dueQueueItem
      ? dueQueueItem.topic
      : pickNextFallbackTopic(latestCfg, existingBlogs);

    const instructions = dueQueueItem?.instructions || latestCfg.defaultInstructions || '';
    const category = dueQueueItem?.category || latestCfg.defaultCategory || 'Artificial Intelligence';
    const publishLive = dueQueueItem ? dueQueueItem.publishImmediately : latestCfg.autoPublishLive;

    if (dueQueueItem) {
      latestCfg.queue = latestCfg.queue.map((item) =>
        item.id === dueQueueItem.id ? { ...item, status: 'running' } : item
      );
      await db.saveAISchedulerConfig(latestCfg);
    }

    const draftRes = await generateBlogDraft(aiConfig, [], topicToGenerate, {
      category,
      tone: 'Executive Technical',
      length: 'standard',
      authorName: aiConfig?.defaultAuthorName || 'Avora Engineering',
      authorRole: aiConfig?.defaultAuthorRole || 'Principal Solutions Architect',
      instructions,
      recentPosts,
    });

    const uniqueSlug = await db.getUniqueBlogSlug(slugify(draftRes.blogDraft.slug || draftRes.blogDraft.title));
    draftRes.blogDraft.slug = uniqueSlug;

    const artwork = await generateCoverArtworkWithFallback({
      config: aiConfig,
      imagePrompt:
        draftRes.blogDraft.imagePrompt ||
        `Modern dark navy & glowing cyan enterprise technology editorial artwork for ${draftRes.blogDraft.title}, zero text`,
      title: draftRes.blogDraft.title,
      category: draftRes.blogDraft.category,
      style: 'Modern Tech Editorial',
      saveMediaFn: (m) => db.saveMedia(m),
      saveMediaBlobFn: (blob) => db.saveMediaBlob(blob),
    });

    const cleanHtml = injectKeyTakeawaysHtml(
      sanitizeHumanHtml(draftRes.blogDraft.content),
      draftRes.blogDraft.keyTakeaways
    );

    const savedBlog = await db.saveBlog({
      slug: uniqueSlug,
      title: draftRes.blogDraft.title,
      excerpt: draftRes.blogDraft.excerpt,
      content: cleanHtml,
      category: draftRes.blogDraft.category,
      tags: JSON.stringify(draftRes.blogDraft.tags || []),
      coverImage: artwork.url,
      authorName: draftRes.blogDraft.authorName,
      authorRole: draftRes.blogDraft.authorRole,
      readTime: draftRes.blogDraft.readTime,
      isFeatured: false,
      isPublished: publishLive,
    });

    const completedIso = new Date().toISOString();
    latestCfg.lastRunAt = completedIso;
    latestCfg.lastGeneratedTitle = savedBlog.title;
    latestCfg.lastGeneratedSlug = savedBlog.slug;
    latestCfg.lastError = '';

    if (dueQueueItem) {
      latestCfg.queue = latestCfg.queue.map((item) =>
        item.id === dueQueueItem.id
          ? {
              ...item,
              status: 'completed',
              publishedBlogId: savedBlog.id,
              publishedSlug: savedBlog.slug,
              completedAt: completedIso,
            }
          : item
      );
    }

    const updatedCfg = await db.saveAISchedulerConfig(latestCfg);

    try {
      revalidatePath('/blog');
      revalidatePath(`/blog/${savedBlog.slug}`);
      revalidatePath('/blog/[slug]', 'page');
      revalidatePath('/');
      revalidatePath('/admin/blogs');
    } catch {
      // non-fatal during background execution
    }

    return {
      executed: true,
      blog: savedBlog,
      config: updatedCfg,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Scheduled post generation encountered an error.';
    try {
      const current = await db.getAISchedulerConfig();
      current.lastError = errMsg;
      if (dueQueueItem) {
        current.queue = current.queue.map((item) =>
          item.id === dueQueueItem.id
            ? { ...item, status: 'failed', lastError: errMsg }
            : item
        );
      }
      await db.saveAISchedulerConfig(current);
    } catch {
      // ignore nested failure
    }
    return {
      executed: false,
      skippedReason: errMsg,
      config: await db.getAISchedulerConfig(),
    };
  } finally {
    await db.releaseSchedulerLock().catch(() => {});
  }
}
