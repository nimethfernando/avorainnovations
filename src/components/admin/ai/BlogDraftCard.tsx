'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AIGeneratedBlogDraft, BLOG_CATEGORIES } from '@/lib/ai-types';
import { compressImage } from '@/lib/image-utils';
import StudioMediaModal from './StudioMediaModal';
import {
  FileText,
  Sparkles,
  Send,
  Save,
  ExternalLink,
  Edit3,
  Copy,
  Check,
  Image as ImageIcon,
  Loader2,
  ChevronDown,
  ChevronUp,
  Code2,
  Eye,
  CheckCircle2,
  Trash2,
  RefreshCw,
  Upload,
  FolderOpen,
  PlusCircle,
} from 'lucide-react';

interface BlogDraftCardProps {
  draft: AIGeneratedBlogDraft;
  sessionId: string;
  messageId: string;
  onDraftUpdated: (updated: AIGeneratedBlogDraft) => void;
  onGenerateCoverImage: (messageId: string, prompt: string) => Promise<void>;
  generatingCover: boolean;
}

export default function BlogDraftCard({
  draft,
  sessionId,
  messageId,
  onDraftUpdated,
  onGenerateCoverImage,
  generatingCover,
}: BlogDraftCardProps) {
  const router = useRouter();
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const bodyFileInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [expanded, setExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<'preview' | 'html' | 'edit'>('preview');
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [publishing, setPublishing] = useState<'live' | 'draft' | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingBodyImg, setUploadingBodyImg] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [error, setError] = useState('');

  // Inline editable copy
  const [editTitle, setEditTitle] = useState(draft.title);
  const [editExcerpt, setEditExcerpt] = useState(draft.excerpt);
  const [editCategory, setEditCategory] = useState(draft.category);
  const [editReadTime, setEditReadTime] = useState(draft.readTime);
  const [editTagsText, setEditTagsText] = useState((draft.tags || []).join(', '));
  const [editContent, setEditContent] = useState(draft.content);
  const [coverPrompt, setCoverPrompt] = useState(
    draft.imagePrompt || `Editorial 16:9 technology hero banner representing ${draft.title}, sleek dark blue aesthetic, no text`
  );
  const [savingEdits, setSavingEdits] = useState(false);

  // Keep inline cover prompt synced if draft changes externally
  const activeDraft: AIGeneratedBlogDraft = {
    ...draft,
    title: viewMode === 'edit' ? editTitle : draft.title,
    excerpt: viewMode === 'edit' ? editExcerpt : draft.excerpt,
    category: viewMode === 'edit' ? editCategory : draft.category,
    readTime: viewMode === 'edit' ? editReadTime : draft.readTime,
    content: viewMode === 'edit' ? editContent : draft.content,
    tags:
      viewMode === 'edit'
        ? editTagsText
            .split(/[,;]+/)
            .map((t) => t.replace(/^#/, '').trim())
            .filter(Boolean)
        : draft.tags,
  };

  const handleSaveInlineEdits = async () => {
    setSavingEdits(true);
    setError('');
    try {
      const patch: Partial<AIGeneratedBlogDraft> = {
        title: editTitle.trim() || draft.title,
        excerpt: editExcerpt.trim() || draft.excerpt,
        category: editCategory,
        readTime: editReadTime.trim() || draft.readTime,
        tags: editTagsText
          .split(/[,;]+/)
          .map((t) => t.replace(/^#/, '').trim())
          .filter(Boolean),
        content: editContent,
      };
      const res = await fetch(`/api/admin/ai/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId,
          blogDraftPatch: patch,
        }),
      });
      if (!res.ok) throw new Error('Failed to save edits');
      onDraftUpdated({ ...draft, ...patch });
      setViewMode('preview');
    } catch (err: any) {
      setError(err?.message || 'Could not save edits.');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleRemoveCover = async () => {
    try {
      await fetch(`/api/admin/ai/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId,
          blogDraftPatch: { coverImage: null },
        }),
      });
      onDraftUpdated({ ...draft, coverImage: null });
    } catch {
      // ignore
    }
  };

  const handleSetCoverUrl = async (url: string) => {
    setError('');
    try {
      const res = await fetch(`/api/admin/ai/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId,
          blogDraftPatch: { coverImage: url },
        }),
      });
      if (!res.ok) throw new Error('Failed to attach cover image');
      onDraftUpdated({ ...draft, coverImage: url });
    } catch (err: any) {
      setError(err?.message || 'Could not save uploaded cover image.');
    }
  };

  const handleUploadCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setError('');
    try {
      const { file: optimizedFile } = await compressImage(file, 1600, 1200, 0.85);
      const data = new FormData();
      data.append('file', optimizedFile);
      data.append('category', 'Blog Cover');

      const res = await fetch('/api/admin/media', { method: 'POST', body: data });
      const uploaded = await res.json().catch(() => ({}));
      if (!res.ok || !uploaded?.url) {
        throw new Error(uploaded?.error || 'Failed to upload cover image');
      }
      await handleSetCoverUrl(uploaded.url);
    } catch (err: any) {
      setError(err?.message || 'Cover image upload failed.');
    } finally {
      setUploadingCover(false);
      if (coverFileInputRef.current) coverFileInputRef.current.value = '';
    }
  };

  const handleUploadBodyImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBodyImg(true);
    setError('');
    try {
      const { file: optimizedFile } = await compressImage(file, 1600, 1200, 0.85);
      const data = new FormData();
      data.append('file', optimizedFile);
      data.append('category', 'Blog Content');

      const res = await fetch('/api/admin/media', { method: 'POST', body: data });
      const uploaded = await res.json().catch(() => ({}));
      if (!res.ok || !uploaded?.url) {
        throw new Error(uploaded?.error || 'Failed to upload inline image');
      }
      const altText = file.name.replace(/\.[^/.]+$/, '');
      const snippet = `\n<figure class="my-8">\n  <img src="${uploaded.url}" alt="${altText}" class="rounded-2xl w-full border border-slate-200 dark:border-slate-800 shadow-lg object-cover" />\n  <figcaption class="text-xs text-center text-slate-400 mt-2">${altText}</figcaption>\n</figure>\n`;

      const textarea = bodyTextareaRef.current;
      if (!textarea) {
        setEditContent((prev) => prev + snippet);
      } else {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        setEditContent((prev) => prev.substring(0, start) + snippet + prev.substring(end));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to upload body image.');
    } finally {
      setUploadingBodyImg(false);
      if (bodyFileInputRef.current) bodyFileInputRef.current.value = '';
    }
  };

  const handlePublish = async (publishLive: boolean, openEditorAfter = false) => {
    setPublishing(publishLive ? 'live' : 'draft');
    setError('');
    try {
      const payload = {
        title: activeDraft.title,
        slug: activeDraft.slug,
        excerpt: activeDraft.excerpt,
        content: activeDraft.content,
        category: activeDraft.category,
        tags: activeDraft.tags,
        coverImage: activeDraft.coverImage || null,
        authorName: activeDraft.authorName,
        authorRole: activeDraft.authorRole,
        readTime: activeDraft.readTime,
        isPublished: publishLive,
        sessionId,
        messageId,
        existingBlogId: draft.publishedBlogId,
      };

      const res = await fetch('/api/admin/ai/publish-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to publish article.');
      }

      const updated: AIGeneratedBlogDraft = {
        ...activeDraft,
        slug: data.blog.slug,
        coverImage: data.blog.coverImage,
        publishedBlogId: data.blog.id,
        publishedSlug: data.blog.slug,
        publishedStatus: publishLive ? 'published' : 'draft',
      };
      onDraftUpdated(updated);
      setViewMode('preview');

      if (openEditorAfter && data.blog?.id) {
        router.push(`/admin/blogs/${encodeURIComponent(data.blog.id)}`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save blog post.');
    } finally {
      setPublishing(null);
    }
  };

  const handleCopyHtml = async () => {
    try {
      await navigator.clipboard.writeText(activeDraft.content);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 2000);
    } catch {
      // ignore
    }
  };

  const isPublishedLive = draft.publishedStatus === 'published' && !!draft.publishedSlug;

  return (
    <div className="mt-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden shadow-md">
      {/* Header Strip */}
      <div className="px-4 py-3 bg-gradient-to-r from-blue-600/10 via-indigo-600/10 to-purple-600/10 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>AI Generated Blog Post</span>
              {isPublishedLive ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                  <CheckCircle2 className="w-3 h-3" /> Published Live
                </span>
              ) : draft.publishedBlogId ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                  Saved Draft
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px] font-bold">
                  Ready to Publish
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-500">
              {activeDraft.category} • {activeDraft.readTime} • {activeDraft.authorName}
            </div>
          </div>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === 'preview'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Eye className="w-3 h-3" /> Preview
          </button>
          <button
            type="button"
            onClick={() => {
              setEditTitle(draft.title);
              setEditExcerpt(draft.excerpt);
              setEditCategory(draft.category);
              setEditReadTime(draft.readTime);
              setEditTagsText((draft.tags || []).join(', '));
              setEditContent(draft.content);
              setViewMode('edit');
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === 'edit'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Edit3 className="w-3 h-3" /> Edit
          </button>
          <button
            type="button"
            onClick={() => setViewMode('html')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              viewMode === 'html'
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Code2 className="w-3 h-3" /> HTML
          </button>
        </div>
      </div>

      {/* Cover Image Banner or Upload / AI Generator Strip */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/30">
        <input
          ref={coverFileInputRef}
          type="file"
          accept="image/*"
          onChange={handleUploadCoverFile}
          className="hidden"
        />

        {draft.coverImage ? (
          <div className="space-y-2.5">
            <div className="relative rounded-xl overflow-hidden aspect-[16/8] max-h-64 bg-slate-900 border border-slate-200 dark:border-slate-800">
              <img
                src={draft.coverImage}
                alt={draft.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingCover || generatingCover}
                onClick={() => coverFileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>Upload Replacement</span>
              </button>
              <button
                type="button"
                disabled={uploadingCover || generatingCover}
                onClick={() => setMediaModalOpen(true)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
                <span>Media Library / URL</span>
              </button>
              <button
                type="button"
                disabled={generatingCover || uploadingCover}
                onClick={() => onGenerateCoverImage(messageId, coverPrompt)}
                className="px-3 py-1.5 rounded-xl bg-purple-600/15 hover:bg-purple-600/25 border border-purple-500/25 text-purple-600 dark:text-purple-400 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {generatingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>Regenerate with AI</span>
              </button>
              <button
                type="button"
                onClick={handleRemoveCover}
                className="ml-auto px-2.5 py-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                title="Remove Cover Image"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-blue-500" />
                <span>Blog Cover Image</span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingCover || generatingCover}
                  onClick={() => coverFileInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>Upload Image</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingCover || generatingCover}
                  onClick={() => setMediaModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
                  <span>Media Library / URL</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex items-center gap-2 flex-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2">
                <Sparkles className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
                <input
                  type="text"
                  value={coverPrompt}
                  onChange={(e) => setCoverPrompt(e.target.value)}
                  placeholder="Or describe a cover image to generate with AI..."
                  className="flex-1 bg-transparent text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={generatingCover || uploadingCover || !coverPrompt.trim()}
                onClick={() => onGenerateCoverImage(messageId, coverPrompt)}
                className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {generatingCover ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Generating Cover...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate with AI</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Card Body */}
      <div className="p-5 space-y-4">
        {viewMode === 'edit' ? (
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Article Title
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  {BLOG_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Read Time
                </label>
                <input
                  type="text"
                  value={editReadTime}
                  onChange={(e) => setEditReadTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Summary / Excerpt
              </label>
              <textarea
                rows={2}
                value={editExcerpt}
                onChange={(e) => setEditExcerpt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Hashtags (comma separated)
              </label>
              <input
                type="text"
                value={editTagsText}
                onChange={(e) => setEditTagsText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-bold uppercase text-slate-400">
                  Article Body (HTML)
                </label>
                <div>
                  <input
                    ref={bodyFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadBodyImage}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingBodyImg}
                    onClick={() => bodyFileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingBodyImg ? <Loader2 className="w-3 h-3 animate-spin" /> : <PlusCircle className="w-3 h-3" />}
                    <span>+ Upload Image into Body</span>
                  </button>
                </div>
              </div>
              <textarea
                ref={bodyTextareaRef}
                rows={10}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full p-3 rounded-xl font-mono text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdits}
                onClick={handleSaveInlineEdits}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {savingEdits ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Apply Edits</span>
              </button>
            </div>
          </div>
        ) : viewMode === 'html' ? (
          <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-80 border border-slate-800 whitespace-pre-wrap">
            {activeDraft.content}
          </pre>
        ) : (
          <div className="space-y-3">
            <h3 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-snug">
              {activeDraft.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {activeDraft.excerpt}
            </p>

            {activeDraft.tags && activeDraft.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeDraft.tags.map((tag, i) => (
                  <span
                    key={tag + i}
                    className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 text-xs font-semibold border border-blue-500/20"
                  >
                    #{tag.replace(/^#/, '')}
                  </span>
                ))}
              </div>
            )}

            <div className="relative pt-3 border-t border-slate-100 dark:border-slate-800">
              <div
                className={`prose dark:prose-invert max-w-none text-sm text-slate-700 dark:text-slate-300 leading-relaxed ${
                  expanded ? '' : 'max-h-64 overflow-hidden'
                }`}
                dangerouslySetInnerHTML={{ __html: activeDraft.content }}
              />
              {!expanded && (
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white dark:from-slate-950 to-transparent pointer-events-none" />
              )}
            </div>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {expanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Collapse Full Article
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Read Full Generated Article
                </>
              )}
            </button>
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-medium">
            {error}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={publishing !== null}
            onClick={() => handlePublish(true, false)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            {publishing === 'live' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{isPublishedLive ? 'Update Live Article' : 'Publish Live to Blog Page'}</span>
          </button>

          {!isPublishedLive && (
            <button
              type="button"
              disabled={publishing !== null}
              onClick={() => handlePublish(false, true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {publishing === 'draft' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Edit3 className="w-3.5 h-3.5" />
              )}
              <span>Save &amp; Open Full Editor</span>
            </button>
          )}

          {draft.publishedSlug && (
            <Link
              href={`/blog/${draft.publishedSlug}`}
              target="_blank"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View on Blog Page</span>
            </Link>
          )}

          {draft.publishedBlogId && (
            <Link
              href={`/admin/blogs/${encodeURIComponent(draft.publishedBlogId)}`}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-500 flex items-center gap-1 transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Blog Editor</span>
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopyHtml}
          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-500 flex items-center gap-1 cursor-pointer"
        >
          {copiedHtml ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied HTML
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" /> Copy HTML
            </>
          )}
        </button>
      </div>

      <StudioMediaModal
        open={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onSelectImage={handleSetCoverUrl}
        title="Choose or Upload Blog Cover Image"
        category="Blog Cover"
      />
    </div>
  );
}
