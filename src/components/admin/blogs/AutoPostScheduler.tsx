'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AISchedulerConfig,
  BLOG_CATEGORIES,
  SchedulerFrequency,
} from '@/lib/ai-types';
import {
  Clock,
  Play,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Calendar,
  Save,
} from 'lucide-react';

interface AutoPostSchedulerProps {
  onPublished: (blog: any) => void;
}

export default function AutoPostScheduler({ onPublished }: AutoPostSchedulerProps) {
  const [config, setConfig] = useState<AISchedulerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [runningNow, setRunningNow] = useState(false);

  // Enqueue form
  const [newTopic, setNewTopic] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newCategory, setNewCategory] = useState('Artificial Intelligence');
  const [newScheduledFor, setNewScheduledFor] = useState('');
  const [newPublishLive, setNewPublishLive] = useState(true);
  const [addingTopic, setAddingTopic] = useState(false);

  const [fallbackText, setFallbackText] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadConfig = async () => {
    try {
      const res = await fetch('/api/admin/ai/scheduler', { cache: 'no-store' });
      if (res.ok) {
        const data: AISchedulerConfig = await res.json();
        setConfig(data);
        setFallbackText((data.fallbackTopics || []).join('\n'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
    const tomorrow = new Date(Date.now() + 2 * 60 * 60 * 1000);
    setNewScheduledFor(tomorrow.toISOString().slice(0, 16));
  }, []);

  const handleSaveSettings = async () => {
    if (!config) return;
    setSavingSettings(true);
    setStatusMsg(null);
    try {
      const fallbackTopics = fallbackText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: config.enabled,
          frequency: config.frequency,
          dailyTimeUtc: config.dailyTimeUtc,
          autoPublishLive: config.autoPublishLive,
          defaultCategory: config.defaultCategory,
          defaultInstructions: config.defaultInstructions,
          fallbackTopics,
        }),
      });
      const data = await res.json();
      if (res.ok && data.config) {
        setConfig(data.config);
        setStatusMsg({ type: 'success', text: 'Auto-post schedule saved cleanly.' });
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Could not update scheduler.' });
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleEnqueueTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopic.trim()) {
      setStatusMsg({ type: 'error', text: 'Enter a topic title to add to the queue.' });
      return;
    }
    setAddingTopic(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enqueue',
          topic: newTopic.trim(),
          instructions: newInstructions.trim(),
          category: newCategory,
          scheduledFor: newScheduledFor ? new Date(newScheduledFor).toISOString() : undefined,
          publishImmediately: newPublishLive,
        }),
      });
      const data = await res.json();
      if (res.ok && data.config) {
        setConfig(data.config);
        setNewTopic('');
        setNewInstructions('');
        setStatusMsg({ type: 'success', text: 'Topic queued for automatic publishing!' });
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Failed to add queued topic.' });
      }
    } finally {
      setAddingTopic(false);
    }
  };

  const handleRunNow = async () => {
    setRunningNow(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/ai/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run-now' }),
      });
      const data = await res.json();
      if (data.config) setConfig(data.config);
      if (data.executed && data.blog) {
        setStatusMsg({
          type: 'success',
          text: `Generated & published "${data.blog.title}" cleanly!`,
        });
        onPublished(data.blog);
      } else {
        setStatusMsg({
          type: 'error',
          text: data.skippedReason || 'Scheduler did not create a post.',
        });
      }
    } finally {
      setRunningNow(false);
    }
  };

  const handleDeleteQueueItem = async (id: string) => {
    const res = await fetch(`/api/admin/ai/scheduler?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && data.config) setConfig(data.config);
  };

  if (loading || !config) {
    return (
      <div className="p-10 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
        <span>Loading Auto-Post Scheduler...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl text-xs flex items-center gap-2 border ${
            statusMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Recurring Automation Schedule Settings */}
        <div className="lg:col-span-6 p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
                <Clock className="w-3 h-3" />
                <span>Auto-Post Schedule</span>
              </div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Automatic Background Publishing
              </h2>
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="rounded text-emerald-600"
              />
              <span className="text-xs font-bold text-slate-800 dark:text-white">
                {config.enabled ? 'Enabled' : 'Paused'}
              </span>
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Publishing Frequency
              </label>
              <select
                value={config.frequency}
                onChange={(e) =>
                  setConfig({ ...config, frequency: e.target.value as SchedulerFrequency })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
              >
                <option value="hourly_6">Every 6 Hours</option>
                <option value="hourly_12">Every 12 Hours</option>
                <option value="daily">Daily (Fixed UTC Time)</option>
                <option value="weekly">Weekly (Fixed UTC Time)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Daily / Weekly Run Time (UTC)
              </label>
              <input
                type="time"
                value={config.dailyTimeUtc}
                onChange={(e) => setConfig({ ...config, dailyTimeUtc: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Default Category
              </label>
              <select
                value={config.defaultCategory}
                onChange={(e) => setConfig({ ...config, defaultCategory: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
              >
                {BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <label className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoPublishLive}
                  onChange={(e) => setConfig({ ...config, autoPublishLive: e.target.checked })}
                  className="rounded text-blue-600"
                />
                <span>Publish Live Automatically</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Evergreen Topic Pool (used automatically when queue is empty — 1 per line)
            </label>
            <textarea
              rows={5}
              value={fallbackText}
              onChange={(e) => setFallbackText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200"
            />
          </div>

          {config.lastRunAt && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 space-y-1">
              <div>
                Last auto-run: <strong className="text-slate-800 dark:text-slate-200">{new Date(config.lastRunAt).toLocaleString()}</strong>
              </div>
              {config.lastGeneratedTitle && (
                <div>
                  Last article: <strong className="text-slate-800 dark:text-slate-200">{config.lastGeneratedTitle}</strong>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handleRunNow}
              disabled={runningNow}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {runningNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>Run Next Post Now</span>
            </button>

            <button
              type="button"
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Schedule</span>
            </button>
          </div>
        </div>

        {/* Right: Queue Specific Future Topics */}
        <div className="lg:col-span-6 p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-600/10 text-blue-600 dark:text-blue-400 text-[10px] font-bold uppercase tracking-wider">
              <Calendar className="w-3 h-3" />
              <span>Scheduled Topic Queue</span>
            </div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Queue specific topics for upcoming dates
            </h2>
          </div>

          <form onSubmit={handleEnqueueTopic} className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <input
              type="text"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder="Future article topic (e.g. Zero-Trust Security Checklist for AI Apps)"
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              placeholder="Optional guidance..."
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            />
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                type="datetime-local"
                value={newScheduledFor}
                onChange={(e) => setNewScheduledFor(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-white"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
              >
                {BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPublishLive}
                  onChange={(e) => setNewPublishLive(e.target.checked)}
                  className="rounded text-blue-600"
                />
                <span>Publish live when timer hits</span>
              </label>
              <button
                type="submit"
                disabled={addingTopic}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {addingTopic ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Add to Queue</span>
              </button>
            </div>
          </form>

          {/* Queue Items List */}
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {config.queue.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No queued topics yet. Add topics above or let the recurring schedule use the Evergreen Pool.
              </div>
            ) : (
              config.queue.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          item.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : item.status === 'failed'
                            ? 'bg-rose-500/15 text-rose-500'
                            : item.status === 'running'
                            ? 'bg-blue-500/15 text-blue-500'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {new Date(item.scheduledFor).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.topic}
                    </div>
                    {item.publishedSlug && (
                      <Link
                        href={`/blog/${item.publishedSlug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <span>View /blog/{item.publishedSlug}</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                    {item.lastError && (
                      <p className="text-[11px] text-rose-500">{item.lastError}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteQueueItem(item.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    title="Delete item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
