'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AdminHeader from '@/components/admin/AdminHeader';
import {
  AIProvider,
  AI_PROVIDER_PRESETS,
  SafeAIConfig,
} from '@/lib/ai-types';
import {
  Sparkles,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  Image as ImageIcon,
  FileText,
  MessageSquare,
  Trash2,
  ShieldCheck,
  Sliders,
  ArrowLeft,
} from 'lucide-react';

function AISetupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEditMode = searchParams.get('edit') === '1';

  const [loading, setLoading] = useState(true);
  const [existingConfig, setExistingConfig] = useState<SafeAIConfig | null>(null);

  const [provider, setProvider] = useState<AIProvider>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [textModel, setTextModel] = useState('gemini-4-carbon');
  const [imageModel, setImageModel] = useState('gemini-3.1-flash-image-preview');
  const [useCustomTextModel, setUseCustomTextModel] = useState(false);
  const [useCustomImageModel, setUseCustomImageModel] = useState(false);

  const [defaultAuthorName, setDefaultAuthorName] = useState('Avora Engineering');
  const [defaultAuthorRole, setDefaultAuthorRole] = useState('Principal Solutions Architect');
  const [brandTone, setBrandTone] = useState('Authoritative, modern enterprise engineering');

  const [textModelOptions, setTextModelOptions] = useState(AI_PROVIDER_PRESETS[0].textModels);
  const [imageModelOptions, setImageModelOptions] = useState(AI_PROVIDER_PRESETS[0].imageModels);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [skipValidation, setSkipValidation] = useState(false);

  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const currentPreset =
    AI_PROVIDER_PRESETS.find((p) => p.id === provider) || AI_PROVIDER_PRESETS[0];

  useEffect(() => {
    let active = true;
    async function loadExisting() {
      try {
        const res = await fetch('/api/admin/ai/config', { cache: 'no-store' });
        if (!active) return;
        if (res.ok) {
          const data: SafeAIConfig = await res.json();
          setExistingConfig(data);

          if (data.configured) {
            // If user opened /admin/ai/setup directly without ?edit=1 and already has a key, redirect to studio
            if (!isEditMode) {
              router.replace('/admin/ai/studio');
              return;
            }
            const preset =
              AI_PROVIDER_PRESETS.find((p) => p.id === data.provider) || AI_PROVIDER_PRESETS[0];
            setProvider(data.provider);
            setCustomBaseUrl(data.customBaseUrl || '');
            setTextModel(data.textModel || preset.defaultTextModel);
            setImageModel(data.imageModel || preset.defaultImageModel);
            setTextModelOptions(preset.textModels);
            setImageModelOptions(preset.imageModels);
            setUseCustomTextModel(!preset.textModels.some((m) => m.id === data.textModel));
            setUseCustomImageModel(!preset.imageModels.some((m) => m.id === data.imageModel));
            setDefaultAuthorName(data.defaultAuthorName || 'Avora Engineering');
            setDefaultAuthorRole(data.defaultAuthorRole || 'Principal Solutions Architect');
            setBrandTone(data.brandTone || 'Authoritative, modern enterprise engineering');
          }
        }
      } catch (err) {
        console.error('Failed to load AI config:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadExisting();
    return () => {
      active = false;
    };
  }, [isEditMode, router]);

  const handleSelectProvider = (nextProvider: AIProvider) => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === nextProvider) || AI_PROVIDER_PRESETS[0];
    const savedCred = existingConfig?.providers?.[nextProvider];
    setProvider(nextProvider);
    setTextModelOptions(preset.textModels);
    setImageModelOptions(preset.imageModels);
    const nextText = savedCred?.textModel || preset.defaultTextModel;
    const nextImg = savedCred?.imageModel || preset.defaultImageModel;
    setTextModel(nextText);
    setImageModel(nextImg);
    setCustomBaseUrl(savedCred?.customBaseUrl || '');
    setUseCustomTextModel(!preset.textModels.some((m) => m.id === nextText));
    setUseCustomImageModel(!preset.imageModels.some((m) => m.id === nextImg));
    setStatusMessage(null);
  };

  const canUseSavedKey =
    !!(existingConfig?.providers?.[provider]?.configured || (existingConfig?.configured && existingConfig.provider === provider)) &&
    !apiKey.trim();

  const handleTestKey = async () => {
    if (!apiKey.trim() && !canUseSavedKey) {
      setStatusMessage({ type: 'error', text: 'Enter your API key first to verify and load models.' });
      return;
    }

    setTesting(true);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/admin/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim(),
          customBaseUrl: customBaseUrl.trim(),
          useSavedKey: canUseSavedKey,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.valid) {
        setStatusMessage({
          type: 'error',
          text: data.message || 'Could not validate API key. Please check your key and try again.',
        });
        return;
      }

      if (Array.isArray(data.textModels) && data.textModels.length > 0) {
        setTextModelOptions(data.textModels);
        if (!data.textModels.some((m: any) => m.id === textModel)) {
          setTextModel(data.textModels[0].id);
          setUseCustomTextModel(false);
        }
      }

      if (Array.isArray(data.imageModels) && data.imageModels.length > 0) {
        setImageModelOptions(data.imageModels);
        if (!data.imageModels.some((m: any) => m.id === imageModel)) {
          setImageModel(data.imageModels[0].id);
          setUseCustomImageModel(false);
        }
      }

      setStatusMessage({
        type: 'success',
        text: data.message || 'API key verified! Models loaded below.',
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Network error while testing your API key.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAndRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() && !canUseSavedKey) {
      setStatusMessage({ type: 'error', text: 'Please paste your API key before continuing.' });
      return;
    }

    setSaving(true);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/admin/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim() || undefined,
          customBaseUrl: customBaseUrl.trim(),
          textModel: textModel.trim(),
          imageModel: imageModel.trim(),
          defaultAuthorName: defaultAuthorName.trim(),
          defaultAuthorRole: defaultAuthorRole.trim(),
          brandTone: brandTone.trim(),
          skipValidation,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({
          type: 'error',
          text: data.error || 'Failed to save API configuration.',
        });
        return;
      }

      setStatusMessage({
        type: 'success',
        text: 'AI model key saved securely! Redirecting you to the AI Studio...',
      });

      // Immediately redirect admin into the AI Studio workspace
      router.push('/admin/ai/studio');
      router.refresh();
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Unexpected error while saving AI configuration.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Remove the saved AI API key? Your chat history will remain stored safely.')) {
      return;
    }
    setDisconnecting(true);
    try {
      const res = await fetch('/api/admin/ai/config', { method: 'DELETE' });
      if (res.ok) {
        setExistingConfig(null);
        setApiKey('');
        setStatusMessage({
          type: 'success',
          text: 'API key disconnected. Add a new key below to reconnect AI Studio.',
        });
      }
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col">
        <AdminHeader title="AI Studio — Model & API Key Setup" />
        <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
          <span>Loading AI configuration...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col">
      <AdminHeader title="AI Studio — Model & API Key Setup" />

      <div className="p-6 sm:p-8 max-w-5xl space-y-6">
        {/* Top bar when editing */}
        {existingConfig?.configured && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/admin/ai/studio"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-500 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to AI Studio</span>
            </Link>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold border border-emerald-500/20">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Active: {existingConfig.provider.toUpperCase()} ({existingConfig.maskedKey})
              </span>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-semibold border border-rose-500/20 transition-colors cursor-pointer"
              >
                {disconnecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Disconnect Key</span>
              </button>
            </div>
          </div>
        )}

        {/* Hero Onboarding Banner */}
        <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 border border-blue-500/20 text-white shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-[11px] font-bold uppercase tracking-wider border border-blue-400/20">
                <Sparkles className="w-3.5 h-3.5" /> AVORA Admin AI Studio
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                Connect Your AI Model Key
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Add your Google Gemini, OpenAI, OpenRouter, or custom model API key once. As soon as you connect, you&apos;ll be redirected to the AI Studio to generate publish-ready blog articles, bespoke images, and keep full persistent chat history.
              </p>
            </div>

            <div className="flex flex-col gap-2 text-[11px] text-slate-300">
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3 py-2 rounded-xl">
                <FileText className="w-4 h-4 text-blue-400" />
                <span>Auto-generate &amp; publish blogs to /blog</span>
              </div>
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3 py-2 rounded-xl">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <span>Generate cover &amp; media images with AI</span>
              </div>
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-3 py-2 rounded-xl">
                <MessageSquare className="w-4 h-4 text-emerald-400" />
                <span>Full persistent multi-session chat history</span>
              </div>
            </div>
          </div>
        </div>

        {/* Main Configuration Form */}
        <form
          onSubmit={handleSaveAndRedirect}
          className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm space-y-8"
        >
          {/* Step 1: Provider Selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-500">
                  Step 1 — Select AI Provider
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose Google Gemini (recommended) or any other supported AI provider.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {AI_PROVIDER_PRESETS.map((preset) => {
                const selected = provider === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectProvider(preset.id)}
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-500/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {preset.name}
                        </span>
                        {preset.badge && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold uppercase">
                            {preset.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {preset.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${selected ? 'opacity-100' : 'opacity-20'}`}
                      />
                      <span>{selected ? 'Selected' : 'Select Provider'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: API Key Entry */}
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-500">
                  Step 2 — Enter {currentPreset.name} API Key
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Your key is encrypted with AES-256-GCM before storage and is never exposed to the public website.
                </p>
              </div>
              <a
                href={currentPreset.keyHelpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>{currentPreset.keyHelpLabel}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {provider === 'custom' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Custom OpenAI-Compatible Base URL *
                </label>
                <input
                  type="url"
                  required={provider === 'custom'}
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="e.g. https://api.groq.com/openai/v1 or https://api.together.xyz/v1"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                API Key {canUseSavedKey ? '(Leave blank to keep your existing saved key)' : '*'}
              </label>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      canUseSavedKey
                        ? `Saved key active (${existingConfig?.maskedKey}) — paste new key to replace`
                        : currentPreset.keyPlaceholder
                    }
                    autoComplete="off"
                    className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    title={showKey ? 'Hide key' : 'Show key'}
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleTestKey}
                  disabled={testing}
                  className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {testing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  ) : (
                    <RefreshCw className="w-4 h-4 text-blue-500" />
                  )}
                  <span>Verify Key &amp; Load Models</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                <span>Admin-only encrypted vault • Protected behind JWT authentication</span>
              </div>
            </div>

            {statusMessage && (
              <div
                className={`p-3.5 rounded-2xl border text-xs font-medium flex items-start gap-2.5 ${
                  statusMessage.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
                }`}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}
          </div>

          {/* Step 3: Model & Editorial Preferences */}
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-500">
                Step 3 — Choose Blog &amp; Image Generation Models
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick the default models for writing blogs/chat and generating AI images. You can change these anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Text / Blog Model */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-blue-500" />
                    <span>Blog &amp; Chat Model</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setUseCustomTextModel((v) => !v)}
                    className="text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
                  >
                    {useCustomTextModel ? 'Choose from list' : 'Custom model ID'}
                  </button>
                </div>

                {useCustomTextModel ? (
                  <input
                    type="text"
                    value={textModel}
                    onChange={(e) => setTextModel(e.target.value)}
                    placeholder={currentPreset.defaultTextModel}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono"
                  />
                ) : (
                  <select
                    value={textModel}
                    onChange={(e) => setTextModel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                  >
                    {!textModelOptions.some((m) => m.id === textModel) && textModel && (
                      <option value={textModel}>{textModel}</option>
                    )}
                    {textModelOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Image Generation Model */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-purple-500" />
                    <span>Image Generation Model</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setUseCustomImageModel((v) => !v)}
                    className="text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
                  >
                    {useCustomImageModel ? 'Choose from list' : 'Custom model ID'}
                  </button>
                </div>

                {useCustomImageModel ? (
                  <input
                    type="text"
                    value={imageModel}
                    onChange={(e) => setImageModel(e.target.value)}
                    placeholder={currentPreset.defaultImageModel}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono"
                  />
                ) : (
                  <select
                    value={imageModel}
                    onChange={(e) => setImageModel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                  >
                    {!imageModelOptions.some((m) => m.id === imageModel) && imageModel && (
                      <option value={imageModel}>{imageModel}</option>
                    )}
                    {imageModelOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Editorial Defaults */}
            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <Sliders className="w-3.5 h-3.5 text-blue-500" />
                <span>Default AI Blog Author &amp; Writing Tone</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Default Author Name
                  </label>
                  <input
                    type="text"
                    value={defaultAuthorName}
                    onChange={(e) => setDefaultAuthorName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Default Author Role
                  </label>
                  <input
                    type="text"
                    value={defaultAuthorRole}
                    onChange={(e) => setDefaultAuthorRole(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Brand Editorial Tone
                  </label>
                  <input
                    type="text"
                    value={brandTone}
                    onChange={(e) => setBrandTone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Submit Footer */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-500 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipValidation}
                onChange={(e) => setSkipValidation(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
              />
              <span>Skip live key test (save immediately without pinging provider)</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Validating &amp; Connecting...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Save API Key &amp; Launch AI Studio</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminAISetupPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex flex-col">
          <AdminHeader title="AI Studio — Model & API Key Setup" />
          <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
            <span>Loading...</span>
          </div>
        </div>
      }
    >
      <AISetupContent />
    </Suspense>
  );
}
