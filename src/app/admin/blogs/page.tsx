'use client';

import React, { useEffect, useMemo, useState } from 'react';
import AdminHeader from '@/components/admin/AdminHeader';
import Link from 'next/link';
import { BLOG_CATEGORIES, SafeAIConfig } from '@/lib/ai-types';
import AIKeysModal from '@/components/admin/blogs/AIKeysModal';
import BlogEditorModal, { EditableBlogRecord } from '@/components/admin/blogs/BlogEditorModal';
import QuickBlogPublisher from '@/components/admin/blogs/QuickBlogPublisher';
import QnABlogStudio from '@/components/admin/blogs/QnABlogStudio';
import AutoPostScheduler from '@/components/admin/blogs/AutoPostScheduler';
import {
  FileText,
  Plus,
  Trash2,
  Edit3,
  ExternalLink,
  Search,
  Sparkles,
  HelpCircle,
  Clock,
  KeyRound,
  Star,
  Globe,
  EyeOff,
  Loader2,
  BookOpen,
} from 'lucide-react';

type WorkspaceTab = 'library' | 'quick' | 'qna' | 'scheduler';
type StatusFilter = 'all' | 'published' | 'drafts' | 'featured';

export default function AdminBlogsPage() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('library');
  const [blogs, setBlogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [aiConfig, setAiConfig] = useState<SafeAIConfig | null>(null);
  const [keysModalOpen, setKeysModalOpen] = useState(false);

  const [editorBlog, setEditorBlog] = useState<EditableBlogRecord | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  // Library Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [blogsRes, aiRes] = await Promise.all([
        fetch('/api/admin/blogs', { cache: 'no-store' }),
        fetch('/api/admin/ai/config', { cache: 'no-store' }),
      ]);
      if (blogsRes.ok) {
        const data = await blogsRes.json();
        setBlogs(Array.isArray(data) ? data : []);
      }
      if (aiRes.ok) {
        const cfg = await aiRes.json();
        setAiConfig(cfg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openEditorForBlog = (post: any) => {
    setEditorBlog({
      id: post.id,
      title: post.title || '',
      slug: post.slug || '',
      excerpt: post.excerpt || '',
      content: post.content || '',
      category: post.category || 'Artificial Intelligence',
      tags: Array.isArray(post.tags) ? post.tags : [],
      coverImage: post.coverImage || '',
      authorName: post.authorName || 'Avora Engineering',
      authorRole: post.authorRole || 'Principal Solutions Architect',
      readTime: post.readTime || '5 min read',
      isFeatured: !!post.isFeatured,
      isPublished: post.isPublished !== undefined ? !!post.isPublished : true,
    });
    setEditorOpen(true);
  };

  const openEditorForDraft = (draft: EditableBlogRecord) => {
    setEditorBlog(draft);
    setEditorOpen(true);
  };

  const handleToggleBlogField = async (post: any, field: 'isPublished' | 'isFeatured') => {
    setTogglingId(`${post.id}-${field}`);
    try {
      const res = await fetch(`/api/admin/blogs/${post.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...post,
          [field]: !post[field],
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setBlogs((prev) => prev.map((b) => (b.id === post.id ? updated : b)));
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this article permanently?')) return;
    const res = await fetch(`/api/admin/blogs/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setBlogs((prev) => prev.filter((b) => b.id !== id));
    }
  };

  const filteredBlogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return blogs.filter((b) => {
      if (statusFilter === 'published' && b.isPublished === false) return false;
      if (statusFilter === 'drafts' && b.isPublished !== false) return false;
      if (statusFilter === 'featured' && !b.isFeatured) return false;
      if (categoryFilter !== 'All' && b.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.slug || '').toLowerCase().includes(q) ||
        String(b.category || '').toLowerCase().includes(q)
      );
    });
  }, [blogs, searchQuery, statusFilter, categoryFilter]);

  const counts = useMemo(() => {
    return {
      all: blogs.length,
      published: blogs.filter((b) => b.isPublished !== false).length,
      drafts: blogs.filter((b) => b.isPublished === false).length,
      featured: blogs.filter((b) => !!b.isFeatured).length,
    };
  }, [blogs]);

  return (
    <div className="flex-1 flex flex-col">
      <AdminHeader title="Blog & AI Editorial Suite" />

      <div className="p-6 sm:p-8 max-w-7xl w-full space-y-6">
        {/* Top Action Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              AI Publishing &amp; Article Library
            </h2>
            <p className="text-xs text-slate-500">
              Publish illustrated AI blogs in 1 click, build Q&amp;A guides, automate recurring posts, or edit &amp; preview articles inline.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setKeysModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-500 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-blue-500" />
              <span>
                {aiConfig?.configured
                  ? `AI Keys (${aiConfig.primaryProvider.toUpperCase()}${aiConfig.backupProvider ? ` / ${aiConfig.backupProvider.toUpperCase()}` : ''})`
                  : 'Configure AI Keys'}
              </span>
            </button>

            <Link
              href="/admin/ai/studio"
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>AI Chat Studio</span>
            </Link>

            <Link
              href="/admin/blogs/create"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Manual Article</span>
            </Link>
          </div>
        </div>

        {/* 4-Tab Bar */}
        <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
          {[
            { id: 'library', label: `Articles Library (${blogs.length})`, icon: BookOpen },
            { id: 'quick', label: '1-Click AI Publisher', icon: Sparkles },
            { id: 'qna', label: 'AI Q&A Studio', icon: HelpCircle },
            { id: 'scheduler', label: 'Auto-Post Scheduler', icon: Clock },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as WorkspaceTab)}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Tab View */}
        {activeTab === 'quick' && (
          <QuickBlogPublisher
            aiConfig={aiConfig}
            onOpenKeys={() => setKeysModalOpen(true)}
            onPublished={() => loadData()}
            onOpenEditor={openEditorForDraft}
          />
        )}

        {activeTab === 'qna' && (
          <QnABlogStudio
            onPublished={() => loadData()}
            onOpenEditor={openEditorForDraft}
          />
        )}

        {activeTab === 'scheduler' && (
          <AutoPostScheduler onPublished={() => loadData()} />
        )}

        {activeTab === 'library' && (
          <div className="space-y-4">
            {/* Search & Filters */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search articles by title, slug, or category..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'published', 'drafts', 'featured'] as StatusFilter[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer border transition-colors ${
                      statusFilter === s
                        ? 'bg-blue-600/10 border-blue-500/40 text-blue-600 dark:text-blue-400'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {s} ({counts[s]})
                  </button>
                ))}

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  <option value="All">All Categories</option>
                  {BLOG_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              {loading ? (
                <div className="p-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  <span>Loading articles library...</span>
                </div>
              ) : filteredBlogs.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    No matching articles found. Try generating a fresh AI blog in 1 click!
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('quick')}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Open 1-Click AI Publisher
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/60 dark:bg-slate-950/60">
                        <th className="py-3.5 px-5">Article</th>
                        <th className="py-3.5 px-4">Category</th>
                        <th className="py-3.5 px-4">Visibility</th>
                        <th className="py-3.5 px-4">Featured</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {filteredBlogs.map((post) => (
                        <tr
                          key={post.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3.5">
                              <img
                                src={
                                  post.coverImage ||
                                  `/api/blog-banner?title=${encodeURIComponent(post.title || 'AVORA')}&category=${encodeURIComponent(post.category || 'Engineering')}`
                                }
                                alt={post.title}
                                className="w-16 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-900"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-white line-clamp-1">
                                  {post.title}
                                </div>
                                <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                  <span className="truncate max-w-[220px]">/blog/{post.slug}</span>
                                  <span>•</span>
                                  <span>{post.readTime || '5 min read'}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold whitespace-nowrap">
                              {post.category}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => handleToggleBlogField(post, 'isPublished')}
                              disabled={togglingId === `${post.id}-isPublished`}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                post.isPublished !== false
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300'
                              }`}
                            >
                              {post.isPublished !== false ? (
                                <Globe className="w-3 h-3" />
                              ) : (
                                <EyeOff className="w-3 h-3" />
                              )}
                              <span>{post.isPublished !== false ? 'Published' : 'Draft'}</span>
                            </button>
                          </td>

                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => handleToggleBlogField(post, 'isFeatured')}
                              disabled={togglingId === `${post.id}-isFeatured`}
                              title="Toggle Featured Post"
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                post.isFeatured
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-amber-500'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${post.isFeatured ? 'fill-current' : ''}`} />
                              <span>{post.isFeatured ? 'Pinned' : 'Pin'}</span>
                            </button>
                          </td>

                          <td className="py-3.5 px-5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditorForBlog(post)}
                                title="Edit & Live Preview"
                                className="px-2.5 py-1.5 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit / Preview</span>
                              </button>
                              <Link
                                href={`/blog/${post.slug}`}
                                target="_blank"
                                title="Open Live Page"
                                className="p-2 text-slate-400 hover:text-blue-500 transition-colors"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleDelete(post.id)}
                                title="Delete Article"
                                className="p-2 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <AIKeysModal
        open={keysModalOpen}
        onClose={() => setKeysModalOpen(false)}
        config={aiConfig}
        onUpdated={(next) => setAiConfig(next)}
      />

      <BlogEditorModal
        open={editorOpen}
        initialBlog={editorBlog}
        onClose={() => {
          setEditorOpen(false);
          setEditorBlog(null);
        }}
        onSaved={() => {
          loadData();
        }}
      />
    </div>
  );
}
