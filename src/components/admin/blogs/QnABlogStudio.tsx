'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AIQnAAnswerItem,
  AIQnAQuestion,
  BLOG_CATEGORIES,
  QNA_SUBJECT_SUGGESTIONS,
} from '@/lib/ai-types';
import type { EditableBlogRecord } from './BlogEditorModal';
import {
  HelpCircle,
  Loader2,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Eye,
  Send,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Sparkles,
} from 'lucide-react';

interface QnABlogStudioProps {
  onPublished: (blog: any) => void;
  onOpenEditor: (draft: EditableBlogRecord) => void;
}

export default function QnABlogStudio({
  onPublished,
  onOpenEditor,
}: QnABlogStudioProps) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Artificial Intelligence');

  const [questions, setQuestions] = useState<AIQnAQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  const [activeQuestion, setActiveQuestion] = useState<AIQnAQuestion | null>(null);
  const [answerCache, setAnswerCache] = useState<Record<string, AIQnAAnswerItem>>({});
  const [loadingAnswer, setLoadingAnswer] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<'short' | 'detailed' | 'both'>('detailed');

  const [queue, setQueue] = useState<AIQnAAnswerItem[]>([]);
  const [compiling, setCompiling] = useState<'preview' | 'publish' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [publishedBlog, setPublishedBlog] = useState<any | null>(null);

  const handleGenerateQuestions = async (overrideSubject?: string) => {
    const activeSubject = (overrideSubject ?? subject).trim();
    if (!activeSubject) {
      setErrorMsg('Choose a subject chip or type your own topic first.');
      return;
    }
    setSubject(activeSubject);
    setLoadingQuestions(true);
    setErrorMsg('');
    setPublishedBlog(null);
    try {
      const res = await fetch('/api/admin/ai/qna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'questions', subject: activeSubject }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not generate customer questions.');
        return;
      }
      const list: AIQnAQuestion[] = data.questions || [];
      setQuestions(list);
      setActiveQuestion(null);
    } catch {
      setErrorMsg('Network error generating questions.');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleInspectQuestion = async (q: AIQnAQuestion) => {
    setActiveQuestion(q);
    setErrorMsg('');
    if (answerCache[q.id]) return;

    setLoadingAnswer(true);
    try {
      const res = await fetch('/api/admin/ai/qna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'answer',
          subject: subject.trim(),
          question: q.question,
        }),
      });
      const data = await res.json();
      if (res.ok && data.item) {
        setAnswerCache((prev) => ({ ...prev, [q.id]: data.item }));
      } else {
        setErrorMsg(data.error || 'Failed to draft answer.');
      }
    } catch {
      setErrorMsg('Network error loading answer.');
    } finally {
      setLoadingAnswer(false);
    }
  };

  const handleAddToQueue = (item: AIQnAAnswerItem) => {
    setQueue((prev) => {
      if (prev.some((p) => p.question === item.question)) {
        return prev.map((p) =>
          p.question === item.question ? { ...item, selectedFormat } : p
        );
      }
      return [...prev, { ...item, selectedFormat }];
    });
  };

  const handleMoveItem = (idx: number, delta: -1 | 1) => {
    setQueue((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [removed] = copy.splice(idx, 1);
      copy.splice(target, 0, removed);
      return copy;
    });
  };

  const handleCompile = async (mode: 'preview' | 'publish') => {
    if (queue.length === 0) {
      setErrorMsg('Add at least one answered question to your Q&A guide queue first.');
      return;
    }
    setCompiling(mode);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/ai/qna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'compile',
          subject: subject.trim(),
          category,
          items: queue,
          generateCover: true,
          saveNow: mode === 'publish',
          publishImmediately: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not compile Q&A guide.');
        return;
      }

      if (mode === 'publish' && data.blog) {
        setPublishedBlog(data.blog);
        onPublished(data.blog);
      } else if (data.blogDraft) {
        onOpenEditor({
          title: data.blogDraft.title,
          slug: data.blogDraft.slug,
          excerpt: data.blogDraft.excerpt,
          content: data.blogDraft.content,
          category: data.blogDraft.category,
          tags: data.blogDraft.tags || [],
          coverImage: data.blogDraft.coverImage,
          authorName: data.blogDraft.authorName,
          authorRole: data.blogDraft.authorRole,
          readTime: data.blogDraft.readTime,
          isPublished: false,
          isFeatured: false,
        });
      }
    } catch {
      setErrorMsg('Network error compiling guide.');
    } finally {
      setCompiling(null);
    }
  };

  const currentAnswer = activeQuestion ? answerCache[activeQuestion.id] : null;

  return (
    <div className="space-y-6">
      {/* Step 1: Subject Picker */}
      <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold uppercase tracking-wider">
            <HelpCircle className="w-3 h-3" />
            <span>AI Q&amp;A Studio</span>
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Turn real customer questions into a structured FAQ guide
          </h2>
          <p className="text-xs text-slate-500">
            Generate 6 searched buyer questions, inspect Short &amp; Detailed answers, reorder your favorites, then preview or publish live.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleGenerateQuestions();
              }
            }}
            placeholder="Pick a subject below or type any topic (e.g. Enterprise RAG Security)..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            {BLOG_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleGenerateQuestions()}
            disabled={loadingQuestions}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
          >
            {loadingQuestions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Generate 6 Questions</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {QNA_SUBJECT_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => handleGenerateQuestions(s)}
              disabled={loadingQuestions}
              className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-950 hover:bg-indigo-600/10 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Step 2 & 3: Question Selector + Answer Preview + Ordered Queue */}
      {(questions.length > 0 || queue.length > 0) && (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Column: 6 Questions */}
          <div className="lg:col-span-4 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-bold text-slate-800 dark:text-white">
              1. Pick a Question ({questions.length})
            </div>
            <div className="space-y-2">
              {questions.map((q, idx) => {
                const isSelected = activeQuestion?.id === q.id;
                const inQueue = queue.some((item) => item.question === q.question);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => handleInspectQuestion(q)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/10 border-blue-500 text-blue-700 dark:text-blue-300'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-blue-400 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Q{idx + 1} • {q.searchIntent || 'FAQ'}
                      </span>
                      {inQueue && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold">
                          Added
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold leading-snug">{q.question}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center Column: Answer Preview */}
          <div className="lg:col-span-4 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="text-xs font-bold text-slate-800 dark:text-white">
              2. Answer Preview &amp; Add
            </div>

            {!activeQuestion ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Click any question on the left to inspect Short &amp; Detailed answers.
              </div>
            ) : loadingAnswer && !currentAnswer ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                <span>Writing short &amp; detailed answers...</span>
              </div>
            ) : currentAnswer ? (
              <div className="space-y-4">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {currentAnswer.question}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Short Answer
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {currentAnswer.shortAnswer}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 max-h-60 overflow-y-auto">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                    Detailed Answer
                  </div>
                  <div
                    className="prose dark:prose-invert text-xs max-w-none"
                    dangerouslySetInnerHTML={{ __html: currentAnswer.detailedAnswer }}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={selectedFormat}
                    onChange={(e) => setSelectedFormat(e.target.value as any)}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="detailed">Include Detailed</option>
                    <option value="short">Include Short</option>
                    <option value="both">Include Both</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAddToQueue(currentAnswer)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add to Guide</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Right Column: Reorderable Favorites Queue & Publish */}
          <div className="lg:col-span-4 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-white">
                  3. Guide Builder Queue ({queue.length})
                </span>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {queue.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Add your favorite Q&amp;As to bundle them into an ordered guide.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug">
                          {idx + 1}. {item.question}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={item.selectedFormat}
                          onChange={(e) =>
                            setQueue((prev) =>
                              prev.map((q) =>
                                q.id === item.id
                                  ? { ...q, selectedFormat: e.target.value as any }
                                  : q
                              )
                            )
                          }
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                        >
                          <option value="detailed">Detailed</option>
                          <option value="short">Short</option>
                          <option value="both">Both</option>
                        </select>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, 1)}
                            disabled={idx === queue.length - 1}
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                            className="p-1 rounded-lg hover:bg-rose-500/15 text-rose-500 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleCompile('preview')}
                disabled={queue.length === 0 || !!compiling}
                className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {compiling === 'preview' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                <span>Preview in Editor</span>
              </button>
              <button
                type="button"
                onClick={() => handleCompile('publish')}
                disabled={queue.length === 0 || !!compiling}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
              >
                {compiling === 'publish' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Publish Guide Live</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {publishedBlog && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <div>
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                Q&amp;A Guide Published Live!
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                {publishedBlog.title}
              </div>
            </div>
          </div>
          <Link
            href={`/blog/${publishedBlog.slug}`}
            target="_blank"
            className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <span>View Live Guide</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
