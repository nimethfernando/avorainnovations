'use client';

import React, { useState, useEffect, useRef } from 'react';
import { compressImage, formatBytes } from '@/lib/image-utils';
import {
  X,
  Upload,
  Link as LinkIcon,
  Image as ImageIcon,
  Loader2,
  CheckCircle2,
  Search,
} from 'lucide-react';

interface MediaItem {
  id: string;
  name: string;
  url: string;
  category?: string;
  size?: string;
  createdAt?: string;
}

interface StudioMediaModalProps {
  open: boolean;
  onClose: () => void;
  onSelectImage: (url: string, label?: string) => void | Promise<void>;
  title?: string;
  category?: string;
}

export default function StudioMediaModal({
  open,
  onClose,
  onSelectImage,
  title = 'Upload or Select Image',
  category = 'Blog Cover',
}: StudioMediaModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'upload' | 'library' | 'url'>('upload');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [error, setError] = useState('');

  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');

  const [customUrl, setCustomUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setUploadProgress('');
    let active = true;
    async function loadMedia() {
      setLoadingLibrary(true);
      try {
        const res = await fetch('/api/admin/media', { cache: 'no-store' });
        if (active && res.ok) {
          const data = await res.json();
          setMediaList(Array.isArray(data) ? data : []);
        }
      } catch {
        // non-fatal
      } finally {
        if (active) setLoadingLibrary(false);
      }
    }
    loadMedia();
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError('');
    setUploadProgress('Optimizing image for fast delivery...');

    try {
      const { file: optimizedFile, originalSize, compressedSize, width, height } = await compressImage(
        file,
        1600,
        1200,
        0.85
      );

      setUploadProgress('Uploading image to server & Media Library...');
      const formData = new FormData();
      formData.append('file', optimizedFile);
      formData.append('category', category);

      const res = await fetch('/api/admin/media', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || 'Failed to upload image');
      }

      const sizeInfo =
        compressedSize < originalSize
          ? `Optimized ${formatBytes(originalSize)} → ${formatBytes(compressedSize)} (${width}×${height})`
          : `Uploaded (${width}×${height}, ${formatBytes(compressedSize)})`;

      await onSelectImage(data.url, `${file.name} (${sizeInfo})`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Upload failed. Please try JPG, PNG, or WebP.');
    } finally {
      setUploading(false);
      setUploadProgress('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customUrl.trim();
    if (!clean) return;
    await onSelectImage(clean, 'External Image URL');
    setCustomUrl('');
    onClose();
  };

  const filteredMedia = mediaList.filter((m) => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (m.name || '').toLowerCase().includes(q) ||
      (m.category || '').toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
              <p className="text-[11px] text-slate-500">
                Upload from your device, choose from Media Library, or paste a URL.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              tab === 'upload'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload from Device</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              tab === 'library'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Media Library ({mediaList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('url')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              tab === 'url'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <LinkIcon className="w-3.5 h-3.5" />
            <span>Paste URL</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-5 overflow-y-auto overscroll-contain flex-1">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-medium">
              {error}
            </div>
          )}

          {tab === 'upload' && (
            <div className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4 bg-slate-50/50 dark:bg-slate-900/40">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                {uploading ? <Loader2 className="w-7 h-7 animate-spin" /> : <Upload className="w-7 h-7" />}
              </div>

              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {uploading ? uploadProgress : 'Choose an image file to upload'}
                </p>
                <p className="text-xs text-slate-500">
                  PNG, JPG, WebP supported • Automatically resized &amp; saved to Media Library
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>Browse Device Files</span>
                  </>
                )}
              </button>
            </div>
          )}

          {tab === 'library' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="Filter Media Library by name or category..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {loadingLibrary ? (
                <div className="py-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  <span>Loading Media Library...</span>
                </div>
              ) : filteredMedia.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No images found in Media Library. Switch to &quot;Upload from Device&quot; to add one!
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredMedia.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={async () => {
                        await onSelectImage(item.url, item.name);
                        onClose();
                      }}
                      className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden text-left hover:border-blue-500 transition-all cursor-pointer"
                    >
                      <div className="aspect-[16/10] bg-slate-900 relative overflow-hidden">
                        <img
                          src={item.url}
                          alt={item.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute inset-0 bg-blue-600/0 group-hover:bg-blue-600/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
                          <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[10px] font-bold flex items-center gap-1 shadow">
                            <CheckCircle2 className="w-3 h-3" /> Select
                          </span>
                        </span>
                      </div>
                      <div className="p-2">
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                          {item.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.category || 'Media'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'url' && (
            <form onSubmit={handleApplyUrl} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Image URL
                </label>
                <input
                  type="url"
                  required
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Use Image URL
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
