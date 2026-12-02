'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AdminHeader from '@/components/admin/AdminHeader';
import BlogDraftCard from '@/components/admin/ai/BlogDraftCard';
import GeneratedImageCard from '@/components/admin/ai/GeneratedImageCard';
import {
  AIChatMode,
  AIChatSession,
  AIChatSessionSummary,
  AIGeneratedBlogDraft,
  BLOG_CATEGORIES,
  SafeAIConfig,
} from '@/lib/ai-types';
import {
  Sparkles,
  Plus,
  Search,
  MessageSquare,
  FileText,
  Image as ImageIcon,
  Trash2,
  Edit2,
  Check,
  X,
  Send,
  Loader2,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  Bot,
  User,
  Copy,
  ExternalLink,
  AlertCircle,
  Clock,
  Wand2,
} from 'lucide-react';

const STARTER_PROMPTS: Array<{
  mode: AIChatMode;
  title: string;
  subtitle: string;
  prompt: string;
}> = [
  {
    mode: 'blog',
    title: 'Write an AI Agents Blog Post',
    subtitle: 'Full HTML article + hashtags + cover image',
    prompt:
      'Write an authoritative enterprise engineering blog post about building production multi-agent AI workflows with guardrails, observability, and ROI metrics for CTOs.',
  },
  {
    mode: 'blog',
    title: 'Cloud & Architecture Deep Dive',
    subtitle: 'Ready to publish to /blog',
    prompt:
      'Write a detailed engineering blog post on zero-downtime database scaling and edge caching architectures for modern Next.js enterprise platforms.',
  },
  {
    mode: 'image',
    title: 'Generate 16:9 Blog Hero Banner',
    subtitle: 'Saved straight to Media Library',
    prompt:
      'Futuristic neural cloud computing datacenter illuminated with deep cobalt blue and luminous cyan glass light trails, sleek enterprise architectural photography, ultra sharp, no text',
  },
  {
    mode: 'image',
    title: 'Generate 3D Isometric AI Graphic',
    subtitle: 'Ideal for landing pages & articles',
    prompt:
      'Isometric 3D glassmorphic AI microprocessor core connected to sleek floating cloud nodes on a midnight obsidian background with indigo and cyan glow, minimalist studio lighting, no text',
  },
  {
    mode: 'chat',
    title: 'Brainstorm 10 High-SEO Blog Ideas',
    subtitle: 'Interactive editorial planning',
    prompt:
      'Brainstorm 10 high-impact SEO blog topics for AVORA Innovations targeting enterprise CTOs and VP of Engineering in AI, Cloud, and Digital Product Engineering.',
  },
  {
    mode: 'chat',
    title: 'Draft a Launch Announcement Outline',
    subtitle: 'Outline first, then generate full post',
    prompt:
      'Help me structure an executive announcement blog post introducing AVORA Innovations’ new Enterprise AI Accelerator program.',
  },
];

function formatRelativeTime(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString();
  } catch {
    return '';
  }
}

export default function AdminAIStudioPage() {
  const router = useRouter();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [config, setConfig] = useState<SafeAIConfig | null>(null);

  // History sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sessions, setSessions] = useState<AIChatSessionSummary[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [loadingSession, setLoadingSession] = useState(false);
  const [activeSession, setActiveSession] = useState<AIChatSession | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Composer state
  const [mode, setMode] = useState<AIChatMode>('blog');
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [sendingLabel, setSendingLabel] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [generatingCoverForMsgId, setGeneratingCoverForMsgId] = useState<string | null>(null);

  // Blog generation options
  const [blogCategory, setBlogCategory] = useState('');
  const [blogLength, setBlogLength] = useState<'short' | 'standard' | 'long'>('standard');
  const [blogTone, setBlogTone] = useState('Executive Technical');
  const [autoCoverImage, setAutoCoverImage] = useState(true);

  // Image generation options
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '1:1' | '4:3' | '9:16'>('16:9');
  const [imageStyle, setImageStyle] = useState('Modern Tech Editorial');

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/ai/sessions', { cache: 'no-store' });
      if (res.ok) {
        const list: AIChatSessionSummary[] = await res.json();
        setSessions(list);
        return list;
      }
    } catch (err) {
      console.error('Failed to load chat history:', err);
    }
    return [];
  }, []);

  const openSession = useCallback(async (sessionId: string) => {
    setLoadingSession(true);
    setErrorBanner('');
    try {
      const res = await fetch(`/api/admin/ai/sessions/${encodeURIComponent(sessionId)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const full: AIChatSession = await res.json();
        setActiveSession(full);
      }
    } catch (err) {
      console.error('Failed to load session:', err);
    } finally {
      setLoadingSession(false);
    }
  }, []);

  // Bootstrap: check API key config (redirect to setup if missing) + load chat history
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch('/api/admin/ai/config', { cache: 'no-store' });
        if (!active) return;
        if (!res.ok) {
          router.replace('/admin/ai/setup');
          return;
        }
        const cfg: SafeAIConfig = await res.json();
        if (!cfg.configured) {
          router.replace('/admin/ai/setup');
          return;
        }
        setConfig(cfg);
        await fetchSessions();
      } catch {
        if (active) router.replace('/admin/ai/setup');
      } finally {
        if (active) setBootstrapping(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [router, fetchSessions]);

  // Smooth scroll when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages?.length, sending]);

  const handleStartNewChat = () => {
    setActiveSession(null);
    setErrorBanner('');
    setPrompt('');
    textareaRef.current?.focus();
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this chat session from history?')) return;
    try {
      const res = await fetch(`/api/admin/ai/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== id));
        if (activeSession?.id === id) {
          setActiveSession(null);
        }
      }
    } catch {
      alert('Failed to delete chat session.');
    }
  };

  const handleSaveRename = async (id: string) => {
    const clean = renameText.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    try {
      const res = await fetch(`/api/admin/ai/sessions/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: clean }),
      });
      if (res.ok) {
        setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title: clean } : s)));
        if (activeSession?.id === id) {
          setActiveSession((prev) => (prev ? { ...prev, title: clean } : prev));
        }
      }
    } finally {
      setRenamingId(null);
    }
  };

  const handleSend = async (overridePrompt?: string, overrideMode?: AIChatMode) => {
    const text = (overridePrompt ?? prompt).trim();
    const targetMode = overrideMode ?? mode;
    if (!text || sending) return;

    setSending(true);
    setErrorBanner('');
    setSendingLabel(
      targetMode === 'blog'
        ? autoCoverImage
          ? 'Writing SEO blog post & generating 16:9 cover image...'
          : 'Writing full publication-ready blog post...'
        : targetMode === 'image'
        ? `Generating ${aspectRatio} AI image & saving to Media Library...`
        : 'Thinking...'
    );

    if (!overridePrompt) setPrompt('');

    try {
      const res = await fetch('/api/admin/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSession?.id,
          mode: targetMode,
          prompt: text,
          options:
            targetMode === 'blog'
              ? {
                  category: blogCategory || undefined,
                  length: blogLength,
                  tone: blogTone,
                  autoCoverImage,
                  imageStyle,
                }
              : targetMode === 'image'
              ? {
                  aspectRatio,
                  style: imageStyle,
                }
              : {},
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data?.needsSetup) {
          router.replace('/admin/ai/setup');
          return;
        }
        setErrorBanner(data?.error || 'AI generation failed. Please check your model settings.');
        if (!overridePrompt) setPrompt(text);
        return;
      }

      if (data.session) {
        setActiveSession(data.session);
      }
      await fetchSessions();
    } catch {
      setErrorBanner('Network error communicating with AI Studio backend.');
      if (!overridePrompt) setPrompt(text);
    } finally {
      setSending(false);
      setSendingLabel('');
    }
  };

  const handleGenerateCoverForDraft = async (messageId: string, coverPrompt: string) => {
    if (!activeSession) return;
    setGeneratingCoverForMsgId(messageId);
    setErrorBanner('');
    try {
      const res = await fetch('/api/admin/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSession.id,
          mode: 'image',
          prompt: coverPrompt,
          attachToMessageId: messageId,
          options: {
            aspectRatio: '16:9',
            style: imageStyle,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data?.error || 'Failed to generate cover image.');
        return;
      }
      if (data.session) {
        setActiveSession(data.session);
      }
      await fetchSessions();
    } catch {
      setErrorBanner('Failed to generate cover image.');
    } finally {
      setGeneratingCoverForMsgId(null);
    }
  };

  const handleUpdateDraftInState = (messageId: string, updatedDraft: AIGeneratedBlogDraft) => {
    setActiveSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === messageId ? { ...m, blogDraft: updatedDraft } : m
        ),
      };
    });
  };

  const latestBlogMessage = activeSession?.messages
    ? [...activeSession.messages].reverse().find((m) => !!m.blogDraft)
    : undefined;

  const handleAttachImageToLatestDraft = async (imageUrl: string) => {
    if (!activeSession || !latestBlogMessage || !latestBlogMessage.blogDraft) return;
    const res = await fetch(`/api/admin/ai/sessions/${encodeURIComponent(activeSession.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageId: latestBlogMessage.id,
        blogDraftPatch: { coverImage: imageUrl },
      }),
    });
    if (res.ok) {
      handleUpdateDraftInState(latestBlogMessage.id, {
        ...latestBlogMessage.blogDraft,
        coverImage: imageUrl,
      });
    }
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      // ignore
    }
  };

  const filteredSessions = sessions.filter((s) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.title.toLowerCase().includes(q) ||
      s.lastMessagePreview.toLowerCase().includes(q)
    );
  });

  if (bootstrapping) {
    return (
      <div className="flex-1 flex flex-col">
        <AdminHeader title="AVORA AI Content & Image Studio" />
        <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
          <span>Initializing AI Studio &amp; loading chat history...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-screen max-h-screen overflow-hidden">
      <AdminHeader title="AVORA AI Content & Image Studio" />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANE: Persistent Chat History Sidebar */}
        {sidebarOpen && (
          <aside className="w-72 lg:w-80 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col min-h-0">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <button
                type="button"
                onClick={handleStartNewChat}
                className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New AI Session</span>
              </button>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search chat history..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Chat History ({filteredSessions.length})</span>
              <Clock className="w-3 h-3" />
            </div>

            <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
              {filteredSessions.length === 0 ? (
                <div className="px-3 py-10 text-center space-y-2">
                  <MessageSquare className="w-6 h-6 text-slate-300 dark:text-slate-700 mx-auto" />
                  <p className="text-xs font-semibold text-slate-500">
                    {historySearch ? 'No matching chats found' : 'No chat history yet'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Start generating blogs, images, or chatting — every conversation is saved automatically.
                  </p>
                </div>
              ) : (
                filteredSessions.map((sess) => {
                  const isSelected = activeSession?.id === sess.id;
                  const isRenaming = renamingId === sess.id;

                  return (
                    <div
                      key={sess.id}
                      onClick={() => !isRenaming && openSession(sess.id)}
                      className={`group rounded-xl p-2.5 transition-all cursor-pointer border ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500/30 shadow-2xs'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-900/70'
                      }`}
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            autoFocus
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(sess.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className="flex-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-500 text-xs focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(sess.id)}
                            className="p-1 text-emerald-500 hover:bg-emerald-500/10 rounded cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="p-1 text-slate-400 hover:bg-slate-500/10 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                              {sess.title}
                            </div>
                            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingId(sess.id);
                                  setRenameText(sess.title);
                                }}
                                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-500 cursor-pointer"
                                title="Rename session"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteSession(sess.id, e)}
                                className="p-1 rounded hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 cursor-pointer"
                                title="Delete session"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                            {sess.lastMessagePreview}
                          </p>

                          <div className="flex items-center justify-between mt-2">
                            <div className="flex items-center gap-1">
                              {sess.hasBlogs && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[9px] font-bold">
                                  <FileText className="w-2.5 h-2.5" /> Blog
                                </span>
                              )}
                              {sess.hasImages && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[9px] font-bold">
                                  <ImageIcon className="w-2.5 h-2.5" /> Image
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400">
                                {sess.messageCount} msg{sess.messageCount === 1 ? '' : 's'}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {formatRelativeTime(sess.updatedAt)}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* RIGHT PANE: Main AI Studio Workspace */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50 dark:bg-[#090d16]">
          {/* Studio Top Control Bar */}
          <div className="px-4 sm:px-6 py-3 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-500 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors cursor-pointer"
                title={sidebarOpen ? 'Hide chat history' : 'Show chat history'}
              >
                {sidebarOpen ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
              </button>

              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  {activeSession?.title || 'New AI Studio Session'}
                </div>
                {config && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="font-semibold uppercase text-blue-600 dark:text-blue-400">
                      {config.provider}
                    </span>
                    <span>•</span>
                    <span className="truncate max-w-[200px] font-mono text-[10px]">
                      {mode === 'image' ? config.imageModel : config.textModel}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/admin/blogs"
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-500 flex items-center gap-1.5 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Blog Manager</span>
              </Link>
              <Link
                href="/blog"
                target="_blank"
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-500 flex items-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Live Blog Page</span>
              </Link>
              <Link
                href="/admin/ai/setup?edit=1"
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-blue-500" />
                <span>API Key &amp; Models</span>
              </Link>
            </div>
          </div>

          {/* Messages / Empty Welcome Canvas */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="max-w-4xl mx-auto space-y-6">
              {loadingSession ? (
                <div className="py-20 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  <span>Loading conversation history...</span>
                </div>
              ) : !activeSession || activeSession.messages.length === 0 ? (
                <div className="py-6 space-y-8">
                  <div className="text-center space-y-3 max-w-2xl mx-auto">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-xl shadow-blue-500/20">
                      <Sparkles className="w-7 h-7" />
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
                      What would you like to create today?
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Generate full SEO blog posts ready for the live Blog page, create custom AI images for articles &amp; banners, or chat with full persistent history.
                    </p>
                  </div>

                  {/* Quick Mode Highlights */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('blog');
                        textareaRef.current?.focus();
                      }}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        mode === 'blog'
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 ring-2 ring-blue-500/20'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-blue-500/40'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2.5">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Write Blog Post
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Generates title, excerpt, HTML body, hashtags &amp; cover image — publish live in 1 click.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMode('image');
                        textareaRef.current?.focus();
                      }}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        mode === 'image'
                          ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-500 ring-2 ring-purple-500/20'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-purple-500/40'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-xl bg-purple-600/10 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-2.5">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Generate AI Image
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Creates custom visuals saved directly to your Media Library and attachable to blogs.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMode('chat');
                        textareaRef.current?.focus();
                      }}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        mode === 'chat'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-500/20'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2.5">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Editorial AI Chat
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Brainstorm topics, build outlines, refine SEO copy — everything stays in chat history.
                      </p>
                    </button>
                  </div>

                  {/* Clickable Starter Prompts */}
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Quick Launch Prompts
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {STARTER_PROMPTS.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setMode(item.mode);
                            setPrompt(item.prompt);
                            textareaRef.current?.focus();
                          }}
                          className="p-3.5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 text-left transition-all cursor-pointer group"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                              {item.title}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                item.mode === 'blog'
                                  ? 'bg-blue-500/10 text-blue-500'
                                  : item.mode === 'image'
                                  ? 'bg-purple-500/10 text-purple-500'
                                  : 'bg-emerald-500/10 text-emerald-500'
                              }`}
                            >
                              {item.mode}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{item.subtitle}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {activeSession.messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && (
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
                            <Bot className="w-4 h-4" />
                          </div>
                        )}

                        <div
                          className={`min-w-0 ${
                            isUser
                              ? 'max-w-[82%] sm:max-w-[72%]'
                              : msg.blogDraft || msg.generatedImage
                              ? 'flex-1 max-w-full'
                              : 'max-w-[88%] sm:max-w-[80%]'
                          }`}
                        >
                          {/* Message Header Badge */}
                          <div
                            className={`flex items-center gap-2 mb-1 text-[10px] text-slate-400 ${
                              isUser ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            <span className="font-bold uppercase tracking-wider">
                              {isUser ? 'You' : 'AVORA AI'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold uppercase ${
                                msg.mode === 'blog'
                                  ? 'bg-blue-500/10 text-blue-500'
                                  : msg.mode === 'image'
                                  ? 'bg-purple-500/10 text-purple-500'
                                  : 'bg-slate-500/10 text-slate-500'
                              }`}
                            >
                              {msg.mode === 'blog'
                                ? 'Blog Generator'
                                : msg.mode === 'image'
                                ? 'Image Generator'
                                : 'Chat'}
                            </span>
                            {msg.model && !isUser && (
                              <span className="font-mono text-[9px] text-slate-400">
                                {msg.model}
                              </span>
                            )}
                            <span>{formatRelativeTime(msg.createdAt)}</span>
                          </div>

                          {/* Text Bubble */}
                          <div
                            className={`rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                              isUser
                                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/15'
                                : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 shadow-xs'
                            }`}
                          >
                            {msg.content}

                            {!isUser && !msg.blogDraft && !msg.generatedImage && (
                              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg.id, msg.content)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-blue-500 cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-500" /> Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" /> Copy
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Embedded Blog Draft Card */}
                          {msg.blogDraft && activeSession && (
                            <BlogDraftCard
                              draft={msg.blogDraft}
                              sessionId={activeSession.id}
                              messageId={msg.id}
                              onDraftUpdated={(updated) =>
                                handleUpdateDraftInState(msg.id, updated)
                              }
                              onGenerateCoverImage={handleGenerateCoverForDraft}
                              generatingCover={generatingCoverForMsgId === msg.id}
                            />
                          )}

                          {/* Embedded AI Image Card */}
                          {msg.generatedImage && (
                            <GeneratedImageCard
                              image={msg.generatedImage}
                              canAttachToLatestBlog={!!latestBlogMessage}
                              onAttachToLatestBlog={handleAttachImageToLatestDraft}
                            />
                          )}
                        </div>

                        {isUser && (
                          <div className="w-8 h-8 rounded-xl bg-slate-800 text-white flex items-center justify-center flex-shrink-0 mt-0.5">
                            <User className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}

              {/* Live Generating Indicator */}
              {sending && (
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                    <Sparkles className="w-4 h-4 animate-pulse" />
                  </div>
                  <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-950 border border-blue-500/30 text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-2.5 shadow-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{sendingLabel || 'Generating response...'}</span>
                  </div>
                </div>
              )}

              {/* Error Banner */}
              {errorBanner && (
                <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{errorBanner}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorBanner('')}
                    className="text-rose-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* BOTTOM COMPOSER DOCK */}
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 sm:px-6 py-3.5">
            <div className="max-w-4xl mx-auto space-y-2.5">
              {/* Mode Selector + Contextual Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMode('blog')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      mode === 'blog'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Write Blog</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('image')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      mode === 'image'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Generate Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('chat')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      mode === 'chat'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>AI Chat</span>
                  </button>
                </div>

                {/* Contextual Controls for Blog Mode */}
                {mode === 'blog' && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <select
                      value={blogCategory}
                      onChange={(e) => setBlogCategory(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                    >
                      <option value="">Category: Auto</option>
                      {BLOG_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <select
                      value={blogLength}
                      onChange={(e) => setBlogLength(e.target.value as any)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                    >
                      <option value="short">Length: Quick (~550w)</option>
                      <option value="standard">Length: Standard (~1000w)</option>
                      <option value="long">Length: Deep Dive (~1600w)</option>
                    </select>

                    <select
                      value={blogTone}
                      onChange={(e) => setBlogTone(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                    >
                      <option value="Executive Technical">Tone: Executive Technical</option>
                      <option value="Thought Leadership">Tone: Thought Leadership</option>
                      <option value="Deep Engineering Tutorial">Tone: Engineering Tutorial</option>
                      <option value="News & Strategic Announcement">Tone: Announcement</option>
                    </select>

                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 font-bold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoCoverImage}
                        onChange={(e) => setAutoCoverImage(e.target.checked)}
                        className="rounded text-purple-600 focus:ring-purple-500"
                      />
                      <span>Auto Cover Image</span>
                    </label>
                  </div>
                )}

                {/* Contextual Controls for Image Mode */}
                {mode === 'image' && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <div className="inline-flex items-center gap-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-0.5 rounded-lg">
                      {(['16:9', '1:1', '4:3', '9:16'] as const).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setAspectRatio(ratio)}
                          className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                            aspectRatio === ratio
                              ? 'bg-purple-600 text-white'
                              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>

                    <select
                      value={imageStyle}
                      onChange={(e) => setImageStyle(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                    >
                      <option value="Modern Tech Editorial">Style: Tech Editorial</option>
                      <option value="Photorealistic Studio Photography">Style: Photorealistic</option>
                      <option value="3D Isometric Glass Render">Style: 3D Isometric</option>
                      <option value="Futuristic Abstract Cyber">Style: Futuristic Cyber</option>
                      <option value="Minimalist Enterprise Architecture">Style: Minimalist</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Text Input & Send Button */}
              <div className="flex items-end gap-2.5">
                <textarea
                  ref={textareaRef}
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={
                    mode === 'blog'
                      ? 'Describe the blog post topic, audience, or key points you want AVORA AI to write...'
                      : mode === 'image'
                      ? 'Describe the image you want AI to generate (lighting, mood, subject, composition)...'
                      : 'Ask AVORA AI to brainstorm topics, outline an article, refine copy, or plan content...'
                  }
                  className="flex-1 px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />

                <button
                  type="button"
                  disabled={sending || !prompt.trim()}
                  onClick={() => handleSend()}
                  className={`px-5 py-3.5 rounded-2xl text-white font-bold text-xs shadow-lg flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                    mode === 'blog'
                      ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
                      : mode === 'image'
                      ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-500/20'
                      : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                  }`}
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : mode === 'image' ? (
                    <Wand2 className="w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">
                    {mode === 'blog'
                      ? 'Generate Blog'
                      : mode === 'image'
                      ? 'Generate Image'
                      : 'Send'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
