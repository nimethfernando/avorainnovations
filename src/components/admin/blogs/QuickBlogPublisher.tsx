'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BLOG_CATEGORIES,
  QUICK_BLOG_SUGGESTIONS,
  SafeAIConfig,
} from '@/lib/ai-types';
import type { EditableBlogRecord } from './BlogEditorModal';
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Edit3,
  Image as ImageIcon,
  Wand2,
  ArrowRight,
  KeyRound,
} from 'lucide-react';

interface QuickBlogPublisherProps {
  aiConfig: SafeAIConfig | null;
  onOpenKeys: () => void;
  onPublished: (blog: any) => void;
  onOpenEditor: (draft: EditableBlogRecord) => void;
}

type ProgressStage = 'idle' | 'deduping' | 'writing' | 'artwork' | 'publishing' | 'done';

const PROGRESS_STEPS: Array<{ key: ProgressStage; label: string }> = [
  { key: 'deduping', label: 'Checking recent articles to avoid repeated topics' },
  { key: 'writing', label: 'Writing human-edited sections & executive takeaways' },
  { key: 'artwork', label: 'Creating text-free widescreen cover artwork' },
  { key: 'publishing', label: 'Resolving unique URL slug & saving post' },
];

export default function QuickBlogPublisher({
  aiConfig,
  onOpenKeys,
  onPublished,
  onOpenEditor,
}: QuickBlogPublisherProps) {
  const [topic, setTopic] = useState('');
  const [instructions, setInstructions] = useState('');
  const [category, setCategory] = useState('Auto');
  const [length, setLength] = useState<'short' | 'standard' | 'long'>('standard');
  const [tone, setTone] = useState('Executive Technical');
  const [generateCover, setGenerateCover] = useState(true);
  const [publishLive, setPublishLive] = useState(true);

  const [stage, setStage] = useState<ProgressStage>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [createdBlog, setCreatedBlog] = useState<any | null>(null);
  const [metaNote, setMetaNote] = useState('');

  const isRunning = stage !== 'idle' && stage !== 'done';

  const runQuickPublish = async (overrideTopic?: string) => {
    const activeTopic = (overrideTopic ?? topic).trim();
    if (!activeTopic || isRunning) {
      if (!activeTopic) setErrorMsg('Type a topic or click a ready-made suggestion below.');
      return;
    }

    setErrorMsg('');
    setMetaNote('');
    setCreatedBlog(null);

    try {
      setStage('deduping');
      // Brief visual beat then step into writing
      setTimeout(() => {
        setStage((curr) => (curr === 'deduping' ? 'writing' : curr));
      }, 450);

      // Step 1: Generate non-repeating human-formatted draft
      const draftRes = await fetch('/api/admin/ai/quick-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'draft',
          topic: activeTopic,
          instructions: instructions.trim(),
          category,
          length,
          tone,
        }),
      });
      const draftData = await draftRes.json();
      if (!draftRes.ok || !draftData.blogDraft) {
        throw new Error(draftData.error || 'Could not generate article draft.');
      }

      const blogDraft = draftData.blogDraft;
      let coverImageUrl = `/api/blog-banner?title=${encodeURIComponent(blogDraft.title)}&category=${encodeURIComponent(blogDraft.category)}`;
      let coverInfo = '';

      // Step 2: Generate widescreen cover artwork (graceful SVG banner fallback if key missing/unavailable)
      if (generateCover) {
        setStage('artwork');
        const coverRes = await fetch('/api/admin/ai/quick-blog', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'cover',
            title: blogDraft.title,
            category: blogDraft.category,
            imagePrompt: blogDraft.imagePrompt,
          }),
        });
        const coverData = await coverRes.json();
        if (coverRes.ok && coverData.coverImage) {
          coverImageUrl = coverData.coverImage;
          if (coverData.note) coverInfo = coverData.note;
        }
      }

      // Step 3: Publish (or save draft) with collision-proof slug & clean HTML
      setStage('publishing');
      const pubRes = await fetch('/api/admin/ai/publish-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: blogDraft.title,
          slug: blogDraft.slug,
          excerpt: blogDraft.excerpt,
          content: blogDraft.content,
          keyTakeaways: blogDraft.keyTakeaways,
          category: blogDraft.category,
          tags: blogDraft.tags,
          coverImage: coverImageUrl,
          authorName: blogDraft.authorName,
          authorRole: blogDraft.authorRole,
          readTime: blogDraft.readTime,
          isPublished: publishLive,
          isFeatured: false,
        }),
      });
      const pubData = await pubRes.json();
      if (!pubRes.ok || !pubData.blog) {
        throw new Error(pubData.error || 'Failed to save generated article.');
      }

      setCreatedBlog(pubData.blog);
      setMetaNote(
        [
          draftData.providerUsed === 'builtin-fallback'
            ? 'Created using Built-in Safety Editorial Writer (add an OpenAI/Gemini key anytime for custom AI generation).'
            : `Written with ${String(draftData.providerUsed || '').toUpperCase()} (${draftData.modelUsed}).`,
          coverInfo,
        ]
          .filter(Boolean)
          .join(' ')
      );
      setStage('done');
      setTopic('');
      setInstructions('');
      onPublished(pubData.blog);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Generation failed.');
      setStage('idle');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runQuickPublish();
    }
  };

  const stageOrder: ProgressStage[] = ['deduping', 'writing', 'artwork', 'publishing', 'done'];
  const currentIdx = stageOrder.indexOf(stage);

  return (
    <div className="space-y-6">
      {/* Main One-Box Card */}
      <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-600/10 text-blue-600 dark:text-blue-400 text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              <span>1-Click AI Blog Publisher</span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Type any topic, press Enter — your illustrated article goes live
            </h2>
            <p className="text-xs text-slate-500">
              Automatically avoids repeating your last 20 posts, strips robotic markdown formatting, and saves cover images permanently.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenKeys}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:border-blue-500 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-blue-500" />
            <span>
              {aiConfig?.configured
                ? `Primary: ${aiConfig.primaryProvider.toUpperCase()}${aiConfig.backupProvider ? ` + Backup: ${aiConfig.backupProvider.toUpperCase()}` : ''}`
                : 'Built-in Fallback Ready (Add AI Key)'}
            </span>
          </button>
        </div>

        {/* One-Box Form */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Article Topic or Casual Prompt <span className="text-slate-400 font-normal">(press Enter to start)</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isRunning}
                placeholder='e.g. "Write a blog about reducing enterprise cloud spend with AI FinOps"'
                className="flex-1 px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="button"
                onClick={() => runQuickPublish()}
                disabled={isRunning}
                className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 cursor-pointer disabled:opacity-60 shrink-0"
              >
                {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>{publishLive ? 'Generate & Publish' : 'Generate Draft'}</span>
              </button>
            </div>
          </div>

          <div>
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isRunning}
              placeholder="Optional instructions (e.g. audience, case study metrics, compliance focus)..."
              className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Options Row */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={isRunning}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <option value="Auto">Category: Auto-Detect</option>
              {BLOG_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={length}
              onChange={(e) => setLength(e.target.value as any)}
              disabled={isRunning}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <option value="short">Concise (~600w)</option>
              <option value="standard">Standard (~1000w)</option>
              <option value="long">Deep Dive (~1500w)</option>
            </select>

            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              disabled={isRunning}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <option value="Executive Technical">Executive Technical</option>
              <option value="Practical Implementation Guide">Practical Guide</option>
              <option value="Strategic Product Announcement">Strategic Briefing</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={generateCover}
                onChange={(e) => setGenerateCover(e.target.checked)}
                disabled={isRunning}
                className="rounded text-blue-600"
              />
              <ImageIcon className="w-3.5 h-3.5 text-cyan-500" />
              <span>AI Cover + Banner Fallback</span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={publishLive}
                onChange={(e) => setPublishLive(e.target.checked)}
                disabled={isRunning}
                className="rounded text-blue-600"
              />
              <span>Publish Live Automatically</span>
            </label>
          </div>
        </div>

        {/* Clickable Preset Suggestions */}
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Ready-Made Enterprise Topics (Click to Fill)
          </span>
          <div className="flex flex-wrap gap-2">
            {QUICK_BLOG_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setTopic(s)}
                disabled={isRunning}
                className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-950 hover:bg-blue-600/10 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer text-left"
              >
                + {s}
              </button>
            ))}
          </div>
        </div>

        {/* Live Progress Indicator */}
        {(isRunning || stage === 'done') && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            {PROGRESS_STEPS.map((step, i) => {
              const stepIdx = stageOrder.indexOf(step.key);
              const isDone = stage === 'done' || currentIdx > stepIdx;
              const isActive = stage === step.key;
              return (
                <div key={step.key} className="flex items-center gap-2.5 text-xs">
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : isActive ? (
                    <Loader2 className="w-4 h-4 text-blue-500 animate-spin shrink-0" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                  )}
                  <span
                    className={
                      isDone
                        ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                        : isActive
                        ? 'text-blue-600 dark:text-blue-400 font-bold'
                        : 'text-slate-400'
                    }
                  >
                    {i + 1}. {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Finished Post Result Card */}
        {createdBlog && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
            <div className="flex items-center gap-3.5 min-w-0">
              {createdBlog.coverImage && (
                <img
                  src={createdBlog.coverImage}
                  alt={createdBlog.title}
                  className="w-24 h-14 rounded-xl object-cover border border-emerald-500/30 shrink-0 bg-slate-900"
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {createdBlog.isPublished ? 'Published Live to Blog!' : 'Saved as Draft!'}
                </div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {createdBlog.title}
                </div>
                {metaNote && <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{metaNote}</p>}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onOpenEditor({
                    id: createdBlog.id,
                    title: createdBlog.title,
                    slug: createdBlog.slug,
                    excerpt: createdBlog.excerpt,
                    content: createdBlog.content,
                    category: createdBlog.category,
                    tags: Array.isArray(createdBlog.tags) ? createdBlog.tags : [],
                    coverImage: createdBlog.coverImage,
                    authorName: createdBlog.authorName,
                    authorRole: createdBlog.authorRole,
                    readTime: createdBlog.readTime,
                    isFeatured: createdBlog.isFeatured,
                    isPublished: createdBlog.isPublished,
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Preview / Edit</span>
              </button>
              <Link
                href={`/blog/${createdBlog.slug}`}
                target="_blank"
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <span>View Post</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
