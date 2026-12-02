'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AdminHeader from '@/components/admin/AdminHeader';
import { compressImage, formatBytes } from '@/lib/image-utils';
import {
  Save,
  ArrowLeft,
  Loader2,
  Upload,
  Image as ImageIcon,
  Trash2,
  Link as LinkIcon,
  PlusCircle,
  CheckCircle,
  Info,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';

export default function CreateBlogPage() {
  const router = useRouter();
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const contentImageInputRef = useRef<HTMLInputElement>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [formData, setFormData] = useState({
    title: '',
    slug: '',
    category: 'Artificial Intelligence',
    coverImage: '',
    excerpt: '',
    content: "<h2>Introduction</h2>\n<p>Write your technical breakdown here...</p>",
    authorName: 'Dr. Aris Thorne',
    authorRole: 'Head of AI Research',
    readTime: '6 min read',
  });

  const [tagsList, setTagsList] = useState<string[]>(['AI Agents', 'Architecture', 'Performance']);
  const [tagInput, setTagInput] = useState('');

  // Parse multiple tags from comma-separated, semicolon, or pasted text
  const addTags = (raw: string) => {
    if (!raw) return;
    const items = raw
      .split(/[,;\n]+/)
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean);

    setTagsList((prev) => {
      const next = [...prev];
      for (const item of items) {
        if (!next.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
          next.push(item);
        }
      }
      return next;
    });
  };

  const removeTag = (val: string) => {
    setTagsList((prev) => prev.filter((t) => t.toLowerCase() !== val.toLowerCase()));
  };

  const handleAddTag = () => {
    if (tagInput.trim()) {
      addTags(tagInput.trim());
      setTagInput('');
    }
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddTag();
    }
  };

  const handleTagInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val.includes(',') || val.includes(';') || val.includes('\n')) {
      addTags(val);
      setTagInput('');
    } else {
      setTagInput(val);
    }
  };

  const handleTagPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && (pasted.includes(',') || pasted.includes(';') || pasted.includes('\n'))) {
      e.preventDefault();
      addTags(pasted);
      setTagInput('');
    }
  };

  const [customUrl, setCustomUrl] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [generatingAiCover, setGeneratingAiCover] = useState(false);
  const [uploadingBodyImage, setUploadingBodyImage] = useState(false);
  const [uploadNotice, setUploadNotice] = useState('');
  const [uploadProgress, setUploadProgress] = useState('');
  const [saving, setSaving] = useState(false);

  // Pre-fill cover image if navigated from AI Studio ("Use in New Blog")
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const prefillCover = params.get('coverImage');
      if (prefillCover) {
        setFormData((prev) => ({ ...prev, coverImage: prefillCover }));
        setUploadNotice('AI-generated cover image attached from AI Studio ✓');
      }
    } catch {
      // ignore
    }
  }, []);

  const handleGenerateAiCover = async () => {
    const baseTopic =
      formData.title.trim() ||
      window.prompt('Describe the cover image you want AI to generate:')?.trim() ||
      '';
    if (!baseTopic) return;

    setGeneratingAiCover(true);
    setUploadNotice('');
    setUploadProgress('Generating 16:9 cover image with AI...');
    try {
      const res = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Editorial 16:9 technology blog hero cover image representing: ${baseTopic}. Clean modern dark cobalt aesthetic, ultra sharp, no embedded text.`,
          aspectRatio: '16:9',
          style: 'Modern Tech Editorial',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.needsSetup) {
          if (confirm('No AI API key configured yet. Go to AI Setup to connect Gemini or OpenAI now?')) {
            router.push('/admin/ai/setup');
          }
          return;
        }
        throw new Error(data?.error || 'AI image generation failed');
      }
      if (data?.image?.url) {
        setFormData((prev) => ({ ...prev, coverImage: data.image.url }));
        setUploadNotice(`AI cover image generated (${data.modelUsed || 'AI'}) & saved to Media Library ✓`);
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to generate AI cover image.');
    } finally {
      setGeneratingAiCover(false);
      setUploadProgress('');
    }
  };

  // Handle Cover Image Upload with Automatic Client-Side Compression
  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingCover(true);
    setUploadNotice('');
    setUploadProgress('Optimizing image for high-speed delivery...');

    try {
      // Compress image client-side before sending to prevent 413 errors & timeouts
      const { file: optimizedFile, originalSize, compressedSize, width, height } = await compressImage(
        file,
        1600,
        1200,
        0.85
      );

      setUploadProgress('Uploading optimized image...');
      const data = new FormData();
      data.append('file', optimizedFile);
      data.append('category', 'Blog Cover');

      const res = await fetch('/api/admin/media', {
        method: 'POST',
        body: data,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Upload failed');
      }

      const uploaded = await res.json();
      setFormData((prev) => ({ ...prev, coverImage: uploaded.url }));

      if (compressedSize < originalSize) {
        setUploadNotice(
          `Optimized from ${formatBytes(originalSize)} to ${formatBytes(compressedSize)} (${width} × ${height} px) ✓`
        );
      } else {
        setUploadNotice(`Uploaded (${width} × ${height} px, ${formatBytes(compressedSize)}) ✓`);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to upload cover image. Please try again with a JPG, PNG, or WebP file.');
    } finally {
      setUploadingCover(false);
      setUploadProgress('');
      if (coverFileInputRef.current) coverFileInputRef.current.value = '';
    }
  };

  // Handle Inline Content Image Upload
  const handleContentImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingBodyImage(true);
    try {
      const data = new FormData();
      data.append('file', file);
      data.append('category', 'Blog Content');

      const res = await fetch('/api/admin/media', {
        method: 'POST',
        body: data,
      });

      if (!res.ok) throw new Error('Upload failed');
      const uploaded = await res.json();
      
      const snippet = `
<figure class="my-8">
  <img src="${uploaded.url}" alt="${file.name.replace(/\.[^/.]+$/, '')}" class="rounded-2xl w-full border border-slate-200 dark:border-slate-800 shadow-lg object-cover" />
  <figcaption class="text-xs text-center text-slate-400 mt-2">${file.name.replace(/\.[^/.]+$/, '')}</figcaption>
</figure>
`;

      setFormData((prev) => {
        const textarea = contentTextareaRef.current;
        if (!textarea) return { ...prev, content: prev.content + snippet };
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const newContent = prev.content.substring(0, start) + snippet + prev.content.substring(end);
        return { ...prev, content: newContent };
      });
    } catch {
      alert('Failed to upload image for content.');
    } finally {
      setUploadingBodyImage(false);
      if (contentImageInputRef.current) contentImageInputRef.current.value = '';
    }
  };

  const handleApplyUrl = () => {
    if (!customUrl.trim()) return;
    setFormData((prev) => ({ ...prev, coverImage: customUrl.trim() }));
    setShowUrlInput(false);
    setCustomUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await fetch('/api/admin/blogs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          tags: tagsList,
        }),
      });

      if (!res.ok) throw new Error('Failed to create article');
      router.push('/admin/blogs');
    } catch {
      alert('Error creating blog post.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <AdminHeader title="Write New Engineering Article" />

      <div className="p-8 max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/blogs"
            className="text-xs font-semibold text-slate-500 hover:text-blue-500 inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Articles
          </Link>

          <Link
            href="/admin/ai"
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-xs shadow-sm inline-flex items-center gap-1.5 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generate Entire Blog with AI Studio</span>
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="p-8 rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-6">
          {/* Article Title */}
          <div>
            <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
              Article Title *
            </label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="e.g. Scaling Neural Inference with PagedAttention and vLLM"
              className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-bold focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Cover Image Section */}
          <div className="p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                  Hero Cover Image
                </label>
                <p className="text-[11px] text-slate-500">
                  Featured banner displayed at the top of the article and on the blog index card.
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2.5 py-1 rounded-lg border border-blue-500/20">
                  <Info className="w-3.5 h-3.5 flex-shrink-0" />
                  <span><strong>Recommended:</strong> 1200 × 675 px (16:9 ratio) • JPG, PNG, WebP • Auto-optimized for instant loading</span>
                </div>
                {uploadProgress && (
                  <div className="mt-1.5 text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1.5 font-semibold animate-pulse">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{uploadProgress}</span>
                  </div>
                )}
                {uploadNotice && (
                  <div className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>{uploadNotice}</span>
                  </div>
                )}
              </div>
              {formData.coverImage && (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, coverImage: '' })}
                  className="px-2.5 py-1 text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>

            {formData.coverImage ? (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[16/8] max-h-64 bg-slate-900">
                  <img
                    src={formData.coverImage}
                    alt="Cover preview"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 right-3 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded-md text-[10px] text-white flex items-center gap-1">
                    <CheckCircle className="w-3 h-3 text-emerald-400" /> Active Image
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    ref={coverFileInputRef}
                    onChange={handleCoverUpload}
                    accept="image/*"
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingCover || generatingAiCover}
                    onClick={() => coverFileInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>Upload Replacement Image</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingCover || generatingAiCover}
                    onClick={handleGenerateAiCover}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {generatingAiCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>Regenerate with AI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUrlInput(!showUrlInput)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>Change Image URL</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-3 hover:border-blue-500/50 transition-colors bg-white/50 dark:bg-slate-950/50">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    No cover image selected
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Upload an image file from your device (PNG, JPG, WebP) or paste an external URL.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <input
                    type="file"
                    ref={coverFileInputRef}
                    onChange={handleCoverUpload}
                    accept="image/*"
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingCover || generatingAiCover}
                    onClick={() => coverFileInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    {uploadingCover ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    <span>Upload Image from Device</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingCover || generatingAiCover}
                    onClick={handleGenerateAiCover}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    {generatingAiCover ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>Generate Cover with AI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUrlInput(!showUrlInput)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>Paste Image URL</span>
                  </button>
                </div>
              </div>
            )}

            {/* Manual URL input modal / toggle */}
            {showUrlInput && (
              <div className="pt-2 flex items-center gap-2 animate-in fade-in">
                <input
                  type="url"
                  placeholder="Paste external image URL (e.g. https://images.unsplash.com/...)"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setShowUrlInput(false)}
                  className="px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Category
              </label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:ring-2 focus:ring-blue-500"
              >
                <option value="Artificial Intelligence">Artificial Intelligence</option>
                <option value="Engineering">Engineering</option>
                <option value="Database & Cloud">Database & Cloud</option>
                <option value="Mobile & IoT">Mobile & IoT</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Read Time
              </label>
              <input
                type="text"
                value={formData.readTime}
                onChange={(e) => setFormData({ ...formData, readTime: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
              Summary / Excerpt
            </label>
            <textarea
              rows={2}
              value={formData.excerpt}
              onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })}
              placeholder="One or two sentences summarizing the key architectural takeaways..."
              className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
            />
          </div>

          {/* Content with Image Insert Helper */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold uppercase text-slate-400">
                Full Content (HTML / Markdown) *
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={contentImageInputRef}
                  onChange={handleContentImageUpload}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingBodyImage}
                  onClick={() => contentImageInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Upload and insert an image tag into the article body"
                >
                  {uploadingBodyImage ? <Loader2 className="w-3 h-3 animate-spin" /> : <PlusCircle className="w-3 h-3" />}
                  <span>+ Insert Image into Body</span>
                </button>
              </div>
            </div>
            <textarea
              ref={contentTextareaRef}
              rows={14}
              required
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              className="w-full p-4 rounded-xl font-mono text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Tip: You can insert headings (&lt;h2&gt;), paragraphs (&lt;p&gt;), code blocks, or use the &quot;+ Insert Image into Body&quot; button above to embed diagrams and screenshots directly.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Author Name
              </label>
              <input
                type="text"
                value={formData.authorName}
                onChange={(e) => setFormData({ ...formData, authorName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Author Title / Role
              </label>
              <input
                type="text"
                value={formData.authorRole}
                onChange={(e) => setFormData({ ...formData, authorRole: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
          </div>

          {/* Hashtags & Topic Tags Manager */}
          <div className="p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                  Article Hashtags &amp; Topics (#)
                </label>
                <p className="text-[11px] text-slate-500">
                  Add hashtags so users can discover this article by topic (e.g. #AI, #LLM, #Architecture, #Nextjs).
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-400">
                {tagsList.length} {tagsList.length === 1 ? 'tag' : 'tags'} added
              </span>
            </div>

            {/* Active Tag Badges */}
            <div className="flex flex-wrap gap-2 min-h-[38px] p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 items-center">
              {tagsList.length === 0 ? (
                <span className="text-xs text-slate-400 italic">
                  No hashtags added yet. Type below or pick from recommended topics.
                </span>
              ) : (
                tagsList.map((tag, idx) => (
                  <span
                    key={tag + idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold text-xs border border-blue-500/20 shadow-2xs group"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      className="text-blue-400 hover:text-rose-500 dark:text-blue-400 dark:hover:text-rose-400 font-bold ml-0.5 transition-colors"
                      title="Remove tag"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>

            {/* Input to type new hashtag */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs pointer-events-none">
                  #
                </span>
                <input
                  type="text"
                  value={tagInput}
                  onChange={handleTagInputChange}
                  onPaste={handleTagPaste}
                  onKeyDown={handleTagKeyDown}
                  placeholder="Type or paste comma-separated hashtags (e.g. AI, Lithosphere, Web3, Architecture)..."
                  className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={handleAddTag}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-colors cursor-pointer shadow-sm"
              >
                + Add Tag
              </button>
            </div>

            {/* Popular Hashtag Quick-Pick Suggestions */}
            <div className="pt-1">
              <span className="text-[11px] font-bold text-slate-400 block mb-2">
                Popular Tech Topics (Click to add):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'AI Agents',
                  'LLM',
                  'Machine Learning',
                  'Next.js 16',
                  'Turbopack',
                  'Cloud Architecture',
                  'DevOps',
                  'MariaDB',
                  'Cybersecurity',
                  'Microservices',
                  'Python',
                  'React 19',
                ].map((suggestion) => {
                  const alreadyAdded = tagsList.some((t) => t.toLowerCase() === suggestion.toLowerCase());
                  return (
                    <button
                      type="button"
                      key={suggestion}
                      disabled={alreadyAdded}
                      onClick={() => addTags(suggestion)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        alreadyAdded
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                          : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400'
                      }`}
                    >
                      {alreadyAdded ? '✓' : '+'} #{suggestion}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-4 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Publish Article Live</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
