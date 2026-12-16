'use client';

import React, { useEffect, useState } from 'react';
import { BLOG_CATEGORIES } from '@/lib/ai-types';
import {
  X,
  Eye,
  Edit3,
  Save,
  Sparkles,
  Upload,
  Loader2,
  Star,
  Globe,
  FileText,
  Wand2,
  CheckCircle2,
  AlertCircle,
  Hash,
  Plus,
  Trash2,
} from 'lucide-react';

export interface EditableBlogRecord {
  id?: string;
  title: string;
  slug?: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  coverImage?: string | null;
  authorName: string;
  authorRole: string;
  readTime: string;
  isFeatured?: boolean;
  isPublished?: boolean;
}

interface BlogEditorModalProps {
  open: boolean;
  initialBlog: EditableBlogRecord | null;
  onClose: () => void;
  onSaved: (savedBlog: any) => void;
}

function parseTagsSafely(tags: unknown): string[] {
  if (Array.isArray(tags)) return tags.map((t) => String(t).trim()).filter(Boolean);
  if (typeof tags === 'string') {
    try {
      const parsed = JSON.parse(tags);
      if (Array.isArray(parsed)) return parsed.map((t) => String(t).trim()).filter(Boolean);
    } catch {
      return tags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
    }
  }
  return [];
}

function cleanHumanMarkdown(html: string): string {
  return html
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/`([^`]+)`/g, '$1');
}

export default function BlogEditorModal({
  open,
  initialBlog,
  onClose,
  onSaved,
}: BlogEditorModalProps) {
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('Artificial Intelligence');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [authorName, setAuthorName] = useState('Avora Engineering');
  const [authorRole, setAuthorRole] = useState('Principal Solutions Architect');
  const [readTime, setReadTime] = useState('5 min read');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPublished, setIsPublished] = useState(true);

  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [generatingCover, setGeneratingCover] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!open || !initialBlog) return;
    setTab('edit');
    setTitle(initialBlog.title || '');
    setSlug(initialBlog.slug || '');
    setExcerpt(initialBlog.excerpt || '');
    setContent(initialBlog.content || '');
    setCategory(initialBlog.category || 'Artificial Intelligence');
    setTags(parseTagsSafely(initialBlog.tags));
    setCoverImage(initialBlog.coverImage || '');
    setAuthorName(initialBlog.authorName || 'Avora Engineering');
    setAuthorRole(initialBlog.authorRole || 'Principal Solutions Architect');
    setReadTime(initialBlog.readTime || '5 min read');
    setIsFeatured(!!initialBlog.isFeatured);
    setIsPublished(initialBlog.isPublished !== undefined ? !!initialBlog.isPublished : true);
    setTagInput('');
    setErrorMsg('');
    setSuccessMsg('');
  }, [open, initialBlog]);

  if (!open || !initialBlog) return null;

  const commitTagsFromString = (raw: string) => {
    const incoming = raw
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean);
    if (incoming.length === 0) return;
    setTags((prev) => {
      const seen = new Set(prev.map((t) => t.toLowerCase()));
      const merged = [...prev];
      for (const t of incoming) {
        if (!seen.has(t.toLowerCase())) {
          seen.add(t.toLowerCase());
          merged.push(t);
        }
      }
      return merged;
    });
  };

  const handleTagInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (tagInput.trim()) {
        commitTagsFromString(tagInput);
        setTagInput('');
      }
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setErrorMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', 'Blog Covers');
      const res = await fetch('/api/admin/media', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Image upload failed.');
      } else if (data.url) {
        setCoverImage(data.url);
      }
    } catch {
      setErrorMsg('Failed to upload image file.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleGenerateCover = async () => {
    setGeneratingCover(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/ai/quick-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'cover',
          title: title || 'AVORA Engineering Article',
          category,
        }),
      });
      const data = await res.json();
      if (res.ok && data.coverImage) {
        setCoverImage(data.coverImage);
        if (data.note) setSuccessMsg(data.note);
      } else {
        setErrorMsg(data.error || 'Could not generate artwork.');
      }
    } catch {
      setErrorMsg('Failed to generate cover image.');
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleApplyFallbackBanner = () => {
    setCoverImage(
      `/api/blog-banner?title=${encodeURIComponent(title || 'AVORA Engineering Insight')}&category=${encodeURIComponent(category)}`
    );
  };

  const handleCleanFormatting = () => {
    setContent((prev) => cleanHumanMarkdown(prev));
    setSuccessMsg('Cleaned stray markdown stars and backticks from body.');
  };

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Headline and body content are required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const endpoint = '/api/admin/ai/publish-blog';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          existingBlogId: initialBlog.id,
          title: title.trim(),
          slug: slug.trim() || undefined,
          excerpt: excerpt.trim() || title.trim(),
          content: cleanHumanMarkdown(content),
          category,
          tags,
          coverImage: coverImage.trim() || null,
          authorName: authorName.trim(),
          authorRole: authorRole.trim(),
          readTime: readTime.trim(),
          isFeatured,
          isPublished,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save article.');
        return;
      }
      onSaved(data.blog);
      onClose();
    } catch {
      setErrorMsg('Network error saving article.');
    } finally {
      setSaving(false);
    }
  };

  const previewCover =
    coverImage.trim() ||
    `/api/blog-banner?title=${encodeURIComponent(title || 'AVORA Engineering Insight')}&category=${encodeURIComponent(category)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {initialBlog.id ? 'Edit & Preview Article' : 'Review & Publish Article'}
            </h2>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => setTab('edit')}
                className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  tab === 'edit'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  tab === 'preview'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Live Visitor Preview</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Published / Draft & Featured pills */}
            <button
              type="button"
              onClick={() => setIsFeatured((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                isFeatured
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFeatured ? 'fill-current' : ''}`} />
              <span>{isFeatured ? 'Featured' : 'Feature'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPublished((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                isPublished
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {isPublished ? <Globe className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
              <span>{isPublished ? 'Published' : 'Draft'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === 'preview' ? (
            <div className="max-w-3xl mx-auto space-y-6 py-2">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="px-3 py-1 rounded-full bg-blue-600/10 text-blue-600 dark:text-blue-400 font-bold uppercase tracking-wider">
                    {category}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">{readTime}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">{isPublished ? 'Live on Blog' : 'Saved as Draft'}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {title || 'Untitled Article'}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  {excerpt}
                </p>
                <div className="text-xs text-slate-500 font-medium">
                  By <span className="text-slate-900 dark:text-white font-bold">{authorName}</span> — {authorRole}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
                <img
                  src={previewCover}
                  alt={title}
                  className="w-full h-auto max-h-[360px] object-cover"
                />
              </div>

              <div
                className="prose dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: cleanHumanMarkdown(content) }}
              />

              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid lg:grid-cols-3 gap-6">
              {/* Left 2 Columns: Text Content */}
              <div className="lg:col-span-2 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Article Headline
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Executive Summary (SEO Excerpt)
                  </label>
                  <textarea
                    rows={2}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Article Body (Clean HTML)
                    </label>
                    <button
                      type="button"
                      onClick={handleCleanFormatting}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Strip AI ** / Backticks</span>
                    </button>
                  </div>
                  <textarea
                    rows={15}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Right Column: Cover, Metadata, Hashtags */}
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="text-xs font-bold text-slate-800 dark:text-white">
                    Cover Artwork (16:9)
                  </div>
                  <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 aspect-video">
                    <img
                      src={previewCover}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer">
                      {uploadingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Upload</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleUploadImage} />
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateCover}
                      disabled={generatingCover}
                      className="px-2.5 py-2 rounded-xl bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {generatingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>AI Image</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyFallbackBanner}
                    className="w-full py-1.5 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-blue-500 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
                  >
                    Use Custom AVORA SVG Banner
                  </button>
                  <input
                    type="text"
                    value={coverImage}
                    onChange={(e) => setCoverImage(e.target.value)}
                    placeholder="/api/media/... or image URL"
                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-700 dark:text-slate-300"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                    >
                      {BLOG_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      URL Slug
                    </label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="auto-generated-from-title"
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Author
                      </label>
                      <input
                        type="text"
                        value={authorName}
                        onChange={(e) => setAuthorName(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Read Time
                      </label>
                      <input
                        type="text"
                        value={readTime}
                        onChange={(e) => setReadTime(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Hashtags with automatic comma parsing */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <Hash className="w-3.5 h-3.5 text-blue-500" />
                    <span>Hashtags (paste comma-separated or press Enter)</span>
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onPaste={(e) => {
                        const text = e.clipboardData.getData('text');
                        if (text.includes(',')) {
                          e.preventDefault();
                          commitTagsFromString(text);
                        }
                      }}
                      onKeyDown={handleTagInputKeyDown}
                      placeholder="AI, Cloud, Architecture"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        commitTagsFromString(tagInput);
                        setTagInput('');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-600/10 text-blue-700 dark:text-blue-300 text-[11px] font-semibold"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                          className="hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="text-[11px] text-slate-500">
            Status: <strong className="text-slate-800 dark:text-slate-200">{isPublished ? 'Published Live' : 'Draft Only'}</strong>
            {isFeatured ? ' • Featured Hero Card' : ''}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{initialBlog.id ? 'Save Changes' : isPublished ? 'Publish Live' : 'Save as Draft'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
