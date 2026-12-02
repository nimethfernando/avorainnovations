'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AIGeneratedImage } from '@/lib/ai-types';
import {
  Download,
  Copy,
  Check,
  FilePlus2,
  Image as ImageIcon,
  Maximize2,
  X,
  CheckCircle2,
  Link2,
} from 'lucide-react';

interface GeneratedImageCardProps {
  image: AIGeneratedImage;
  canAttachToLatestBlog: boolean;
  onAttachToLatestBlog?: (imageUrl: string) => Promise<void>;
}

export default function GeneratedImageCard({
  image,
  canAttachToLatestBlog,
  onAttachToLatestBlog,
}: GeneratedImageCardProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attached, setAttached] = useState(false);

  const handleCopyUrl = async () => {
    try {
      const fullUrl =
        image.url.startsWith('http') || image.url.startsWith('data:')
          ? image.url
          : `${window.location.origin}${image.url}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = image.url;
    link.download = `${image.id || 'avora-ai-image'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleAttach = async () => {
    if (!onAttachToLatestBlog) return;
    setAttaching(true);
    try {
      await onAttachToLatestBlog(image.url);
      setAttached(true);
      setTimeout(() => setAttached(false), 3000);
    } finally {
      setAttaching(false);
    }
  };

  return (
    <>
      <div className="mt-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden shadow-md max-w-2xl">
        {/* Header */}
        <div className="px-4 py-2.5 bg-gradient-to-r from-purple-600/10 to-indigo-600/10 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-purple-600 text-white flex items-center justify-center">
              <ImageIcon className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              AI Generated Image
            </span>
            {image.aspectRatio && (
              <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-400 text-[10px] font-bold">
                {image.aspectRatio}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3 h-3" /> Saved to Media Library
          </span>
        </div>

        {/* Image Preview */}
        <div className="relative group bg-slate-950">
          <img
            src={image.url}
            alt={image.prompt}
            className="w-full max-h-[420px] object-contain mx-auto cursor-zoom-in"
            onClick={() => setLightboxOpen(true)}
          />
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="absolute top-3 right-3 p-2 rounded-xl bg-slate-950/75 hover:bg-slate-950 text-white opacity-80 group-hover:opacity-100 transition-opacity backdrop-blur-md cursor-pointer"
            title="Inspect full size"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Prompt Caption */}
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-bold text-slate-700 dark:text-slate-300">Prompt: </span>
          {image.prompt}
        </div>

        {/* Action Bar */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>

          <button
            type="button"
            onClick={handleCopyUrl}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedUrl ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied URL
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" /> Copy URL
              </>
            )}
          </button>

          <Link
            href={`/admin/blogs/create?coverImage=${encodeURIComponent(image.url)}`}
            className="px-3 py-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Use in New Blog</span>
          </Link>

          {canAttachToLatestBlog && onAttachToLatestBlog && (
            <button
              type="button"
              disabled={attaching}
              onClick={handleAttach}
              className="px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {attached ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Attached to Blog Draft!
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" /> Set as Latest Draft Cover
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Lightbox Modal */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative max-w-5xl w-full max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="self-end p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={image.url}
              alt={image.prompt}
              className="max-h-[78vh] w-auto rounded-2xl border border-white/10 shadow-2xl object-contain"
            />
            <p className="text-xs text-slate-300 text-center max-w-2xl">{image.prompt}</p>
          </div>
        </div>
      )}
    </>
  );
}
