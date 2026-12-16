'use client';

import React, { useEffect, useState } from 'react';
import {
  AIProvider,
  AI_PROVIDER_PRESETS,
  SafeAIConfig,
} from '@/lib/ai-types';
import {
  KeyRound,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ShieldCheck,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';

interface AIKeysModalProps {
  open: boolean;
  onClose: () => void;
  config: SafeAIConfig | null;
  onUpdated: (next: SafeAIConfig) => void;
}

export default function AIKeysModal({
  open,
  onClose,
  config,
  onUpdated,
}: AIKeysModalProps) {
  const [selectedTab, setSelectedTab] = useState<AIProvider>('openai');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [textModel, setTextModel] = useState('gpt-4o-mini');
  const [imageModel, setImageModel] = useState('gpt-image-1');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [skipValidation, setSkipValidation] = useState(false);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingProvider, setDeletingProvider] = useState<AIProvider | null>(null);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const currentPreset =
    AI_PROVIDER_PRESETS.find((p) => p.id === selectedTab) || AI_PROVIDER_PRESETS[0];

  const savedProviderInfo = config?.providers?.[selectedTab];

  useEffect(() => {
    if (!open) return;
    const initialProvider = config?.primaryProvider || 'openai';
    setSelectedTab(initialProvider);
  }, [open, config?.primaryProvider]);

  useEffect(() => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === selectedTab) || AI_PROVIDER_PRESETS[0];
    const cred = config?.providers?.[selectedTab];
    setTextModel(cred?.textModel || preset.defaultTextModel);
    setImageModel(cred?.imageModel || preset.defaultImageModel);
    setCustomBaseUrl(cred?.customBaseUrl || '');
    setApiKeyInput('');
    setShowKey(false);
    setStatus(null);
  }, [selectedTab, config]);

  if (!open) return null;

  const canUseSaved = !!savedProviderInfo?.configured && !apiKeyInput.trim();

  const handleTest = async () => {
    if (!apiKeyInput.trim() && !canUseSaved) {
      setStatus({ type: 'error', text: `Paste your ${currentPreset.name} API key first to verify it.` });
      return;
    }
    setTesting(true);
    setStatus(null);
    try {
      const res = await fetch('/api/admin/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedTab,
          apiKey: apiKeyInput.trim(),
          customBaseUrl: customBaseUrl.trim(),
          useSavedKey: canUseSaved,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setStatus({ type: 'error', text: data.message || 'Verification failed. Double-check the API key.' });
        return;
      }
      if (Array.isArray(data.textModels) && data.textModels.length > 0 && !data.textModels.some((m: any) => m.id === textModel)) {
        setTextModel(data.textModels[0].id);
      }
      setStatus({ type: 'success', text: data.message || 'API key verified and ready!' });
    } catch {
      setStatus({ type: 'error', text: 'Network error while testing the API key.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveKey = async (role?: 'primary' | 'backup') => {
    if (!apiKeyInput.trim() && !canUseSaved) {
      setStatus({ type: 'error', text: `Enter your ${currentPreset.name} API key before saving.` });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/admin/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedTab,
          apiKey: apiKeyInput.trim() || undefined,
          textModel: textModel.trim(),
          imageModel: imageModel.trim(),
          customBaseUrl: customBaseUrl.trim(),
          role,
          skipValidation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({ type: 'error', text: data.error || 'Failed to save API key.' });
        return;
      }
      if (data.config) {
        onUpdated(data.config);
      }
      setApiKeyInput('');
      setStatus({
        type: 'success',
        text: `${currentPreset.name} key encrypted and saved cleanly!`,
      });
    } catch {
      setStatus({ type: 'error', text: 'Unexpected error saving API key.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSetRouting = async (primaryProvider: AIProvider, backupProvider: AIProvider | null) => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/admin/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set-routing',
          primaryProvider,
          backupProvider,
        }),
      });
      const data = await res.json();
      if (res.ok && data.config) {
        onUpdated(data.config);
        setStatus({ type: 'success', text: 'Primary & backup AI routing updated.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveProvider = async (target: AIProvider) => {
    if (!confirm(`Remove your saved ${target.toUpperCase()} API key?`)) return;
    setDeletingProvider(target);
    setStatus(null);
    try {
      const res = await fetch(`/api/admin/ai/config?provider=${target}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.config) {
        onUpdated(data.config);
        setApiKeyInput('');
        setStatus({ type: 'success', text: `${target.toUpperCase()} key removed.` });
      }
    } finally {
      setDeletingProvider(null);
    }
  };

  const configuredProviders = (['openai', 'gemini', 'openrouter', 'custom'] as AIProvider[]).filter(
    (p) => config?.providers?.[p]?.configured
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                AI Provider Keys & Automatic Failover
              </h2>
              <p className="text-[11px] text-slate-500">
                Paste OpenAI &amp; Google Gemini keys directly — encrypted at rest, switch anytime.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Dual AI Routing Summary */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Smart Failover Chain
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                {configuredProviders.length > 0
                  ? `${configuredProviders.length} provider(s) active + Built-in Safety Writer`
                  : 'Built-in Safety Writer active (add OpenAI or Gemini for AI writing & images)'}
              </span>
            </div>

            {configuredProviders.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Primary AI Provider
                  </label>
                  <select
                    value={config?.primaryProvider || configuredProviders[0]}
                    onChange={(e) => {
                      const nextPrimary = e.target.value as AIProvider;
                      const nextBackup =
                        config?.backupProvider && config.backupProvider !== nextPrimary
                          ? config.backupProvider
                          : configuredProviders.find((p) => p !== nextPrimary) || null;
                      handleSetRouting(nextPrimary, nextBackup);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
                  >
                    {configuredProviders.map((p) => (
                      <option key={p} value={p}>
                        {p.toUpperCase()} ({config?.providers[p]?.maskedKey})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Automatic Backup AI
                  </label>
                  <select
                    value={config?.backupProvider || ''}
                    onChange={(e) =>
                      handleSetRouting(
                        config?.primaryProvider || configuredProviders[0],
                        e.target.value ? (e.target.value as AIProvider) : null
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
                  >
                    <option value="">Built-in Editorial Fallback Only</option>
                    {configuredProviders
                      .filter((p) => p !== (config?.primaryProvider || configuredProviders[0]))
                      .map((p) => (
                        <option key={p} value={p}>
                          {p.toUpperCase()} ({config?.providers[p]?.maskedKey})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Provider Selector Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AI_PROVIDER_PRESETS.map((preset) => {
              const info = config?.providers?.[preset.id];
              const active = selectedTab === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedTab(preset.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-600/10 border-blue-500 text-blue-700 dark:text-blue-300'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold truncate">{preset.name}</span>
                    {info?.configured && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Saved" />
                    )}
                  </div>
                  <p className="text-[10px] opacity-75 truncate mt-0.5">
                    {info?.configured ? info.maskedKey : 'Not set'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Selected Provider Key Form */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Configure {currentPreset.name}
              </div>
              <a
                href={currentPreset.keyHelpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>{currentPreset.keyHelpLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {savedProviderInfo?.configured && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Saved Key: {savedProviderInfo.maskedKey}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveProvider(selectedTab)}
                  disabled={deletingProvider === selectedTab}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer"
                >
                  {deletingProvider === selectedTab ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  <span>Remove</span>
                </button>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                {savedProviderInfo?.configured ? 'Update API Key (leave empty to keep existing)' : 'Paste API Key'}
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      savedProviderInfo?.configured
                        ? `Current: ${savedProviderInfo.maskedKey} (paste new key to replace)`
                        : currentPreset.keyPlaceholder
                    }
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    title={showKey ? 'Hide key' : 'Show key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Verify</span>
                </button>
              </div>
            </div>

            {selectedTab === 'custom' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Custom Base URL
                </label>
                <input
                  type="url"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="https://api.groq.com/openai/v1"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Text Writing Model
                </label>
                <select
                  value={textModel}
                  onChange={(e) => setTextModel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  {currentPreset.textModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  {!currentPreset.textModels.some((m) => m.id === textModel) && textModel && (
                    <option value={textModel}>{textModel}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Cover Image Model
                </label>
                <select
                  value={imageModel}
                  onChange={(e) => setImageModel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  {currentPreset.imageModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  {!currentPreset.imageModels.some((m) => m.id === imageModel) && imageModel && (
                    <option value={imageModel}>{imageModel}</option>
                  )}
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-slate-500 cursor-pointer">
              <input
                type="checkbox"
                checked={skipValidation}
                onChange={(e) => setSkipValidation(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Save without live network key test</span>
            </label>

            {status && (
              <div
                className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                  status.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                }`}
              >
                {status.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{status.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleSaveKey('backup')}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                Save as Backup AI
              </button>
              <button
                type="button"
                onClick={() => handleSaveKey('primary')}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save as Primary AI</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
