import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AIChatMessage,
  AIConfig,
  AIGeneratedBlogDraft,
  AIGeneratedImage,
  AIProvider,
  AIQnAAnswerItem,
  AIQnAQuestion,
  AI_PROVIDER_PRESETS,
  BLOG_CATEGORIES,
  ProviderCredentialRecord,
} from './ai-types';
import { slugify } from './utils';

const SECRET_SEED =
  process.env.ADMIN_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'avora_enterprise_secret_jwt_key_32chars_minimum_length';

function getEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(SECRET_SEED).digest();
}

export function encryptSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('enc:v1:')) {
    return stored;
  }
  try {
    const parts = stored.split(':');
    if (parts.length !== 5) return '';
    const [, , ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch (err) {
    console.error('[AI Crypto] Failed to decrypt API key:', err);
    return '';
  }
}

export function maskApiKey(apiKey: string): string {
  const clean = apiKey.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

export interface DiscoveredModels {
  valid: boolean;
  message: string;
  textModels: Array<{ id: string; label: string }>;
  imageModels: Array<{ id: string; label: string }>;
}

function getProviderPreset(provider: AIProvider) {
  return AI_PROVIDER_PRESETS.find((p) => p.id === provider) || AI_PROVIDER_PRESETS[0];
}

function normalizeCustomBaseUrl(url?: string): string {
  const clean = (url || '').trim().replace(/\/+$/, '');
  return clean || 'https://api.openai.com/v1';
}

export interface ResolvedProviderTarget {
  provider: AIProvider;
  apiKey: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string;
}

/**
 * Resolves configured credentials in failover order: Primary -> Explicit Backup -> Any other configured provider.
 * Supports both legacy single-provider AIConfig and dual/multi-provider credential maps.
 */
export function resolveProviderQueue(config: AIConfig | null): ResolvedProviderTarget[] {
  if (!config) return [];

  const map: Partial<Record<AIProvider, ProviderCredentialRecord>> = {
    ...(config.credentials || {}),
  };

  if (config.provider && config.encryptedApiKey && !map[config.provider]?.encryptedApiKey) {
    map[config.provider] = {
      provider: config.provider,
      encryptedApiKey: config.encryptedApiKey,
      maskedKey: config.maskedKey || maskApiKey(decryptSecret(config.encryptedApiKey)),
      textModel: config.textModel || getProviderPreset(config.provider).defaultTextModel,
      imageModel: config.imageModel || getProviderPreset(config.provider).defaultImageModel,
      customBaseUrl: config.customBaseUrl,
    };
  }

  const order: AIProvider[] = [];
  const pushOrder = (p?: AIProvider | null) => {
    if (p && !order.includes(p)) order.push(p);
  };

  pushOrder(config.primaryProvider || config.provider);
  pushOrder(config.backupProvider);
  // Ensure OpenAI <-> Gemini failover pair is automatically checked even if backupProvider wasn't explicitly set
  pushOrder('openai');
  pushOrder('gemini');
  pushOrder('openrouter');
  pushOrder('custom');

  const resolved: ResolvedProviderTarget[] = [];
  for (const prov of order) {
    const rec = map[prov];
    if (!rec?.encryptedApiKey) continue;
    const key = decryptSecret(rec.encryptedApiKey);
    if (!key) continue;
    const preset = getProviderPreset(prov);
    resolved.push({
      provider: prov,
      apiKey: key,
      textModel: (rec.textModel || preset.defaultTextModel).trim(),
      imageModel: (rec.imageModel || preset.defaultImageModel).trim(),
      customBaseUrl: rec.customBaseUrl,
    });
  }

  return resolved;
}

/**
 * Validates an API key against the chosen provider and discovers available text & image models.
 */
export async function testAndDiscoverModels(
  provider: AIProvider,
  apiKey: string,
  customBaseUrl?: string
): Promise<DiscoveredModels> {
  const cleanKey = apiKey.trim();
  const preset = getProviderPreset(provider);

  if (!cleanKey) {
    return {
      valid: false,
      message: 'API key is required.',
      textModels: preset.textModels,
      imageModels: preset.imageModels,
    };
  }

  try {
    if (provider === 'gemini') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(cleanKey)}`,
        { method: 'GET', cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || `Gemini API returned HTTP ${res.status}`;
        return {
          valid: false,
          message: msg,
          textModels: preset.textModels,
          imageModels: preset.imageModels,
        };
      }

      const rawModels: any[] = Array.isArray(data?.models) ? data.models : [];
      const textModels: Array<{ id: string; label: string }> = [];
      const imageModels: Array<{ id: string; label: string }> = [];

      for (const m of rawModels) {
        const id = String(m.name || '').replace(/^models\//, '');
        if (!id) continue;
        const methods: string[] = Array.isArray(m.supportedGenerationMethods)
          ? m.supportedGenerationMethods
          : [];
        const displayName = m.displayName ? `${m.displayName} (${id})` : id;
        const lower = id.toLowerCase();

        if (lower.includes('image') || lower.includes('imagen')) {
          if (
            methods.includes('generateContent') ||
            methods.includes('predict') ||
            lower.includes('imagen')
          ) {
            imageModels.push({ id, label: displayName });
          }
          continue;
        }

        if (
          methods.includes('generateContent') &&
          lower.startsWith('gemini') &&
          !lower.includes('embedding') &&
          !lower.includes('tts') &&
          !lower.includes('aqa') &&
          !lower.includes('robotics')
        ) {
          textModels.push({ id, label: displayName });
        }
      }

      const scoreText = (id: string) => {
        const l = id.toLowerCase();
        if (l.includes('argon') || l.includes('1.0') || l.includes('1.5')) return 10;
        if (l === 'gemini-4-carbon') return 120;
        if (l === 'gemini-4-neon') return 115;
        if (l === 'gemini-4-hydrogen') return 112;
        if (l.startsWith('gemini-4')) return 108;
        if (l === 'gemini-3.8-flash') return 105;
        if (l === 'gemini-3.7-flash') return 102;
        if (l === 'gemini-3.6-flash') return 100;
        if (l.includes('gemini-3') && l.includes('flash')) return 98;
        if (l.includes('gemini-3')) return 95;
        if (l === 'gemini-2.5-flash') return 90;
        if (l === 'gemini-2.5-pro') return 88;
        if (l === 'gemini-2.0-flash') return 70;
        if (l.includes('flash')) return 65;
        if (l.includes('pro')) return 60;
        return 45;
      };
      textModels.sort((a, b) => scoreText(b.id) - scoreText(a.id));

      const scoreImage = (id: string) => {
        const l = id.toLowerCase();
        if (l.includes('nano-banana')) return 115;
        if (l.includes('gemini-4') && l.includes('image')) return 112;
        if (l.includes('gemini-3') && l.includes('image')) return 108;
        if (l === 'gemini-2.5-flash-image') return 100;
        if (l.includes('flash-image')) return 95;
        if (l.includes('image-generation')) return 85;
        if (l.includes('imagen-4')) return 80;
        if (l.includes('imagen-3')) return 75;
        return 60;
      };
      imageModels.sort((a, b) => scoreImage(b.id) - scoreImage(a.id));

      return {
        valid: true,
        message: `Connected to Google Gemini API! Discovered ${textModels.length} text models and ${imageModels.length} image models.`,
        textModels: textModels.length > 0 ? textModels.slice(0, 20) : preset.textModels,
        imageModels: imageModels.length > 0 ? imageModels.slice(0, 12) : preset.imageModels,
      };
    }

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${cleanKey}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          valid: false,
          message: data?.error?.message || `OpenAI API returned HTTP ${res.status}`,
          textModels: preset.textModels,
          imageModels: preset.imageModels,
        };
      }

      const rawModels: any[] = Array.isArray(data?.data) ? data.data : [];
      const ids = new Set(rawModels.map((m) => String(m.id || '')));

      const discoveredText = rawModels
        .map((m) => String(m.id || ''))
        .filter(
          (id) =>
            (id.startsWith('gpt-4') || id.startsWith('gpt-5') || id.startsWith('o3') || id.startsWith('o4')) &&
            !id.includes('audio') &&
            !id.includes('realtime') &&
            !id.includes('transcribe') &&
            !id.includes('tts') &&
            !id.includes('image') &&
            !id.includes('search')
        )
        .slice(0, 20)
        .map((id) => ({ id, label: id }));

      const discoveredImage = rawModels
        .map((m) => String(m.id || ''))
        .filter((id) => id.includes('gpt-image') || id.startsWith('dall-e'))
        .map((id) => ({ id, label: id }));

      const mergeUnique = (
        base: Array<{ id: string; label: string }>,
        extra: Array<{ id: string; label: string }>
      ) => {
        const seen = new Set<string>();
        const out: Array<{ id: string; label: string }> = [];
        for (const item of [...base, ...extra]) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            out.push(item);
          }
        }
        return out;
      };

      const filteredPresetText = preset.textModels.filter((m) => ids.size === 0 || ids.has(m.id));
      const filteredPresetImg = preset.imageModels.filter((m) => ids.size === 0 || ids.has(m.id));

      return {
        valid: true,
        message: `Connected to OpenAI API! Verified access to ${rawModels.length} models.`,
        textModels: mergeUnique(
          filteredPresetText.length > 0 ? filteredPresetText : preset.textModels,
          discoveredText
        ).slice(0, 20),
        imageModels: mergeUnique(
          filteredPresetImg.length > 0 ? filteredPresetImg : preset.imageModels,
          discoveredImage
        ).slice(0, 8),
      };
    }

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
        method: 'GET',
        headers: { Authorization: `Bearer ${cleanKey}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          valid: false,
          message: data?.error?.message || `OpenRouter API returned HTTP ${res.status}`,
          textModels: preset.textModels,
          imageModels: preset.imageModels,
        };
      }
      return {
        valid: true,
        message: 'Connected to OpenRouter API successfully!',
        textModels: preset.textModels,
        imageModels: preset.imageModels,
      };
    }

    const baseUrl = normalizeCustomBaseUrl(customBaseUrl);
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cleanKey}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        valid: false,
        message: errData?.error?.message || `Endpoint returned HTTP ${res.status}. Verify Base URL and API Key.`,
        textModels: preset.textModels,
        imageModels: preset.imageModels,
      };
    }
    const data = await res.json().catch(() => ({}));
    const rawModels: any[] = Array.isArray(data?.data) ? data.data : [];
    const discovered = rawModels
      .map((m) => String(m.id || ''))
      .filter(Boolean)
      .slice(0, 20)
      .map((id) => ({ id, label: id }));

    return {
      valid: true,
      message: `Connected to custom endpoint (${baseUrl})! Found ${discovered.length} models.`,
      textModels: discovered.length > 0 ? discovered : preset.textModels,
      imageModels: preset.imageModels,
    };
  } catch (err: any) {
    return {
      valid: false,
      message: err?.message || 'Network error while reaching AI provider.',
      textModels: preset.textModels,
      imageModels: preset.imageModels,
    };
  }
}

function extractSuggestedGeminiModel(errorMessage: string): string | null {
  if (!errorMessage) return null;
  const match = errorMessage.match(/use\s+(?:models\/)?(gemini-[a-zA-Z0-9._-]+|imagen-[a-zA-Z0-9._-]+)/i);
  return match?.[1]?.replace(/[.,;:]+$/, '') || null;
}

function isGeminiModelUnavailableError(status: number, errorMessage: string): boolean {
  if (status === 404) return true;
  const lower = (errorMessage || '').toLowerCase();
  return (
    lower.includes('no longer available') ||
    lower.includes('not found') ||
    lower.includes('deprecated') ||
    lower.includes('retired') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('not supported for predict') ||
    lower.includes('update your code to use')
  );
}

/**
 * Low-level text completion call against a single resolved provider target.
 */
async function callSingleTargetTextLLM(params: {
  target: ResolvedProviderTarget;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  jsonMode?: boolean;
  temperature?: number;
}): Promise<{ text: string; modelUsed: string; providerUsed: AIProvider }> {
  const { target, systemPrompt, messages, jsonMode = false, temperature = 0.7 } = params;
  const { provider, apiKey, customBaseUrl } = target;
  const preset = getProviderPreset(provider);
  const model = (target.textModel || preset.defaultTextModel).trim();

  if (provider === 'gemini') {
    const geminiContents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const callGeminiModel = async (targetModel: string) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        targetModel
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const body: any = {
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: geminiContents,
        generationConfig: {
          temperature,
          maxOutputTokens: 8192,
        },
      };
      if (jsonMode) {
        body.generationConfig.responseMimeType = 'application/json';
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data, targetModel };
    };

    const tried = new Set<string>([model]);
    let result = await callGeminiModel(model);
    let errMsg = String(result.data?.error?.message || '');

    if (!result.ok && isGeminiModelUnavailableError(result.status, errMsg)) {
      const queue: string[] = [];
      const enqueue = (candidate?: string | null) => {
        if (!candidate) return;
        const clean = candidate.replace(/^models\//, '').trim();
        if (clean && !tried.has(clean) && !queue.includes(clean)) {
          queue.push(clean);
        }
      };

      enqueue(extractSuggestedGeminiModel(errMsg));

      const discovered = await testAndDiscoverModels('gemini', apiKey);
      for (const m of discovered.textModels) {
        enqueue(m.id);
      }

      for (const fallback of [
        'gemini-4-carbon',
        'gemini-4-neon',
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.7-flash',
        'gemini-2.5-flash',
      ]) {
        enqueue(fallback);
      }

      let attempts = 0;
      while (queue.length > 0 && attempts < 6) {
        const nextModel = queue.shift()!;
        if (tried.has(nextModel)) continue;
        tried.add(nextModel);
        attempts++;

        result = await callGeminiModel(nextModel);
        if (result.ok) break;

        errMsg = String(result.data?.error?.message || '');
        if (!isGeminiModelUnavailableError(result.status, errMsg)) {
          break;
        }
        const hinted = extractSuggestedGeminiModel(errMsg);
        if (hinted && !tried.has(hinted)) {
          queue.unshift(hinted);
        }
      }
    }

    if (!result.ok) {
      const msg = result.data?.error?.message || `Gemini API error (HTTP ${result.status})`;
      throw new Error(msg);
    }

    const parts: any[] = result.data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();

    if (!text) {
      const blockReason = result.data?.promptFeedback?.blockReason || result.data?.candidates?.[0]?.finishReason;
      throw new Error(
        blockReason
          ? `Gemini did not return text (reason: ${blockReason}).`
          : 'Gemini returned an empty response.'
      );
    }

    return { text, modelUsed: result.targetModel, providerUsed: 'gemini' };
  }

  // OpenAI, OpenRouter, and Custom OpenAI-compatible endpoints
  const baseUrl =
    provider === 'openai'
      ? 'https://api.openai.com/v1'
      : provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1'
      : normalizeCustomBaseUrl(customBaseUrl);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.NEXT_PUBLIC_APP_URL || 'https://avorainnovations.com';
    headers['X-Title'] = 'AVORA Innovations Admin AI Studio';
  }

  const chatPayload: any = {
    model,
    temperature,
    messages: [
      { role: 'system', content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };

  if (jsonMode && (provider === 'openai' || provider === 'openrouter')) {
    chatPayload.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(chatPayload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `${provider.toUpperCase()} error (HTTP ${res.status})`);
  }

  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new Error('The AI model returned an empty response.');
  }

  return { text, modelUsed: data?.model || model, providerUsed: provider };
}

/**
 * Dual-AI failover wrapper: tries Primary provider first, automatically falls back to Backup provider.
 */
async function callTextWithFailover(params: {
  config: AIConfig | null;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  jsonMode?: boolean;
  temperature?: number;
}): Promise<{ text: string; modelUsed: string; providerUsed: AIProvider }> {
  const queue = resolveProviderQueue(params.config);
  if (queue.length === 0) {
    throw new Error('NO_AI_KEYS_CONFIGURED');
  }

  let lastError: Error | null = null;
  for (const target of queue) {
    try {
      return await callSingleTargetTextLLM({
        target,
        systemPrompt: params.systemPrompt,
        messages: params.messages,
        jsonMode: params.jsonMode,
        temperature: params.temperature,
      });
    } catch (err: any) {
      console.warn(`[AI Failover] ${target.provider} failed (${err?.message}), trying next provider...`);
      lastError = err;
    }
  }

  throw lastError || new Error('All configured AI providers failed.');
}

function buildContextMessages(
  history: AIChatMessage[],
  nextUserPrompt: string
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const recent = history.slice(-16);
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (const msg of recent) {
    let text = msg.content || '';
    if (msg.role === 'assistant' && msg.blogDraft) {
      text += `\n[Previously Generated Blog Draft -> Title: "${msg.blogDraft.title}" | Category: ${msg.blogDraft.category} | Excerpt: ${msg.blogDraft.excerpt} | Tags: ${msg.blogDraft.tags.join(', ')}]`;
    }
    if (msg.role === 'assistant' && msg.generatedImage) {
      text += `\n[Previously Generated Image -> Prompt: "${msg.generatedImage.prompt}" | URL: ${msg.generatedImage.url}]`;
    }
    if (text.trim()) {
      out.push({ role: msg.role, content: text.trim() });
    }
  }

  out.push({ role: 'user', content: nextUserPrompt });
  return out;
}

/**
 * Cleans casual prompt wrappers like "Write a blog about..." into a sharp subject title.
 */
export function extractCleanTopic(rawInput: string): string {
  let clean = (rawInput || '').replace(/\s+/g, ' ').trim();
  const patterns = [
    /^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+|i\s+want\s+to\s+|help\s+me\s+)?(?:write|create|generate|draft|publish|make)\s+(?:me\s+)?(?:a|an)?\s*(?:detailed\s+|comprehensive\s+|seo\s+|technical\s+)?(?:blog\s*post|blog|article|post|guide|paper)?\s*(?:about|on|regarding|explaining|covering|for)?\s*[:,-]?\s*/i,
    /^(?:topic|subject|title)\s*[:,-]\s*/i,
  ];
  for (const rx of patterns) {
    clean = clean.replace(rx, '').trim();
  }
  clean = clean.replace(/[.?!]+$/, '').trim();
  if (!clean) clean = (rawInput || 'Enterprise Digital Engineering').trim();
  // Capitalize first character if lowercase
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Strips messy AI markdown stars (**), underscores (__), fenced backticks, and robotic filler phrases
 * while preserving clean semantic HTML structure.
 */
export function sanitizeHumanHtml(raw: string): string {
  if (!raw) return '<p>No content generated.</p>';

  let out = raw
    .trim()
    .replace(/^```(?:html|markdown|md)?\s*/gi, '')
    .replace(/\s*```$/gi, '')
    .trim();

  // If pure plain text / markdown (no block HTML tags), convert markdown headings/lists to clean HTML first
  if (!/<(h2|h3|p|ul|ol|div|section|blockquote|article)\b/i.test(out)) {
    const lines = out.split(/\r?\n/);
    const htmlParts: string[] = [];
    let inList = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        continue;
      }
      if (line.startsWith('### ')) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        htmlParts.push(`<h3>${line.slice(4)}</h3>`);
      } else if (line.startsWith('## ')) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        htmlParts.push(`<h2>${line.slice(3)}</h2>`);
      } else if (line.startsWith('# ')) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        htmlParts.push(`<h2>${line.slice(2)}</h2>`);
      } else if (/^[-*•]\s+/.test(line)) {
        if (!inList) {
          htmlParts.push('<ul>');
          inList = true;
        }
        htmlParts.push(`<li>${line.replace(/^[-*•]\s+/, '')}</li>`);
      } else {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        htmlParts.push(`<p>${line}</p>`);
      }
    }
    if (inList) htmlParts.push('</ul>');
    out = htmlParts.join('\n');
  }

  // Convert intentional **bold** pairs to <strong> and __italic__ cleanly, then strip any stray markdown chars
  out = out
    .replace(/\*\*([^*\n]{1,200}?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]{1,200}?)__/g, '<strong>$1</strong>')
    // Strip remaining orphan asterisks/double-underscores & inline backticks outside <pre><code>
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```(?:[a-z]+\s*)?/gi, '').replace(/```/g, ''))
    .replace(/`([^`\n]{1,120}?)`/g, '$1')
    .replace(/`+/g, '')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    // Strip leftover H1 tags inside article body (since page layout renders H1)
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '<h2>$1</h2>')
    // Soften overly robotic AI opening clichés
    .replace(
      /\bIn today'?s (?:fast-paced|rapidly evolving|ever-changing|dynamic) (?:digital|technological|business) (?:landscape|world|era),?\s*/gi,
      ''
    )
    .replace(/\bDelving into the realm of\b/gi, 'Exploring');

  return out.trim();
}

export function injectKeyTakeawaysHtml(contentHtml: string, takeaways?: string[]): string {
  const cleanHtml = (contentHtml || '')
    .replace(/<section[^>]*data-avora-takeaways="true"[^>]*>[\s\S]*?<\/section>\s*/gi, '')
    .trim();

  const items = (takeaways || []).map((t) => String(t).replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  if (items.length === 0) return cleanHtml;

  const listHtml = items
    .map((item) => `<li>${item.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</li>`)
    .join('');

  const takeawaysBlock = `<section class="avora-takeaways" data-avora-takeaways="true">
  <h3>Executive Key Takeaways</h3>
  <ul>${listHtml}</ul>
</section>`;

  return `${takeawaysBlock}\n${cleanHtml}`;
}

export function extractKeyTakeawaysFromHtml(contentHtml: string): string[] {
  const match = (contentHtml || '').match(
    /<section[^>]*data-avora-takeaways="true"[^>]*>([\s\S]*?)<\/section>/i
  );
  if (!match) return [];
  const items: string[] = [];
  const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  let m: RegExpExecArray | null;
  while ((m = liRegex.exec(match[1])) !== null) {
    const clean = m[1].replace(/<[^>]+>/g, '').trim();
    if (clean) items.push(clean);
  }
  return items;
}

/**
 * Generates an on-the-fly custom SVG cover banner URL served cleanly with HTTP 200.
 */
export function buildFallbackBannerUrl(title: string, category?: string): string {
  const params = new URLSearchParams({
    title: (title || 'AVORA Engineering Briefing').slice(0, 110),
    category: (category || 'Artificial Intelligence').slice(0, 40),
  });
  return `/api/blog-banner?${params.toString()}`;
}

function extractJsonObject(raw: string): Record<string, any> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function inferCategory(topic: string, requested?: string): string {
  if (requested && BLOG_CATEGORIES.includes(requested)) return requested;
  const lower = topic.toLowerCase();
  if (/cloud|mariadb|postgres|sql|kubernetes|aws|azure|devops|infra/.test(lower)) {
    return 'Database & Cloud';
  }
  if (/mobile|ios|android|flutter|react native|iot|edge/.test(lower)) {
    return 'Mobile & IoT';
  }
  if (/ai|agent|llm|rag|ml|neural|machine learning|generative|gpt|gemini/.test(lower)) {
    return 'Artificial Intelligence';
  }
  return 'Engineering';
}

/**
 * Built-in safety-net editorial writer when no API keys are entered or all AI providers fail.
 * Produces a structured, human-readable AVORA article with zero errors or crashes.
 */
export function generateBuiltInBlogDraft(
  rawTopic: string,
  options: BlogGenerationOptions = {},
  recentPosts: Array<{ title: string; slug: string }> = []
): AIGeneratedBlogDraft {
  const cleanTopic = extractCleanTopic(rawTopic);
  const category = inferCategory(cleanTopic, options.category);
  const authorName = options.authorName || 'Avora Engineering';
  const authorRole = options.authorRole || 'Principal Solutions Architect';

  let title = `${cleanTopic}: Practical Architecture & Implementation Guide`;
  if (recentPosts.some((p) => p.title.toLowerCase() === title.toLowerCase())) {
    title = `${cleanTopic} — Enterprise Blueprint & Best Practices`;
  }

  const takeaways = [
    `Align ${cleanTopic} directly with measurable business outcomes and service-level objectives.`,
    'Design modular, observable components so teams can iterate safely without disrupting production workloads.',
    'Establish clear security boundaries, automated validation, and cost monitoring from day one.',
    'Start with a focused 4-week proof of value before expanding organization-wide.',
  ];

  const baseBody = `<h2>Why ${cleanTopic} Matters Now</h2>
<p>Engineering leaders evaluating <strong>${cleanTopic}</strong> often face the same tension: moving quickly to capture business value while keeping architecture maintainable, secure, and predictable at scale. Teams that succeed treat it as a core systems discipline rather than a one-off experiment.</p>
${options.instructions ? `<p>Focusing specifically on ${extractCleanTopic(options.instructions)}, the highest-leverage gains come from simplifying handoffs between product, data, and infrastructure teams.</p>` : ''}

<h2>Core Architectural Principles</h2>
<ul>
  <li><strong>Clear Ownership & Boundaries:</strong> Define explicit API contracts and service responsibilities so teams ship independently.</li>
  <li><strong>Observability by Default:</strong> Instrument latency, error budgets, and unit economics from the earliest prototype.</li>
  <li><strong>Resilience & Graceful Fallbacks:</strong> Design every external dependency with timeouts, retries, and deterministic fallback behavior.</li>
  <li><strong>Zero-Trust Security:</strong> Keep secrets isolated from client bundles, encrypt sensitive state at rest, and enforce least-privilege access.</li>
</ul>

<h2>Step-by-Step Rollout Strategy</h2>
<h3>1. Audit Workflows & Bottlenecks</h3>
<p>Map where manual work, latency, or fragmented tooling currently slow delivery. Establish a baseline for response times, reliability, and operational cost before writing new automation.</p>

<h3>2. Build a Focused Production Pilot</h3>
<p>Select one high-visibility workflow to validate ${cleanTopic} end-to-end. Use real monitoring, realistic data volumes, and clean rollback paths instead of throwaway demos.</p>

<h3>3. Scale With Automated Guardrails</h3>
<p>Once metrics confirm value, standardize templates, CI/CD checks, and automated quality reviews so every new capability inherits the same engineering rigor.</p>

<blockquote>High-performing engineering teams do not just adopt new capabilities faster—they build feedback loops that turn every release into durable competitive advantage.</blockquote>

<h2>Partnering With AVORA Innovations</h2>
<p>If your team is planning an initiative around ${cleanTopic}, AVORA Innovations helps enterprises architect, implement, and scale production-ready systems with full code ownership and measurable ROI.</p>`;

  const content = injectKeyTakeawaysHtml(sanitizeHumanHtml(baseBody), takeaways);
  const wordCount = content.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const readTime = `${Math.max(4, Math.ceil(wordCount / 220))} min read`;
  const words = cleanTopic
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 4);
  const tags = Array.from(new Set([category, ...words, 'Enterprise Architecture'])).slice(0, 6);

  return {
    title,
    slug: slugify(title) || `avora-article-${Date.now()}`,
    excerpt: `An engineering blueprint covering practical architecture, rollout steps, and key decisions for ${cleanTopic}.`,
    content,
    keyTakeaways: takeaways,
    category,
    tags,
    readTime,
    authorName,
    authorRole,
    coverImage: buildFallbackBannerUrl(title, category),
    imagePrompt: `Clean modern enterprise technology editorial artwork representing ${cleanTopic}, sleek dark cobalt and cyan architectural light trails, no text or watermarks`,
    usedFallbackWriter: true,
  };
}

/**
 * General AI Chat response with automatic Primary -> Backup failover.
 */
export async function generateChatReply(
  config: AIConfig,
  history: AIChatMessage[],
  userPrompt: string
): Promise<{ reply: string; modelUsed: string; providerUsed: AIProvider }> {
  const systemPrompt = `You are the AVORA Innovations Executive AI Editorial & Engineering Assistant inside the AVORA CMS Admin Portal.
Help the admin brainstorm blog topics, refine technical outlines, craft SEO titles/hashtags, write marketing copy, and plan visuals for AVORA Innovations (an Enterprise AI, Cloud, Mobile, and Digital Product Engineering firm).
Brand tone: ${config.brandTone || 'Authoritative, clear, modern enterprise engineering'}.
Be concise, actionable, and well-structured. Avoid cluttered raw markdown asterisks or repetitive filler phrases.`;

  const messages = buildContextMessages(history, userPrompt);
  const { text, modelUsed, providerUsed } = await callTextWithFailover({
    config,
    systemPrompt,
    messages,
    jsonMode: false,
    temperature: 0.7,
  });

  return { reply: text, modelUsed, providerUsed };
}

export interface BlogGenerationOptions {
  category?: string;
  tone?: string;
  length?: 'short' | 'standard' | 'long';
  authorName?: string;
  authorRole?: string;
  instructions?: string;
  recentPosts?: Array<{ title: string; slug: string; excerpt?: string }>;
}

/**
 * Generates a complete, non-repetitive, human-edited blog article with Primary -> Backup -> Built-in Writer failover.
 */
export async function generateBlogDraft(
  config: AIConfig | null,
  history: AIChatMessage[],
  rawPrompt: string,
  options: BlogGenerationOptions = {}
): Promise<{
  assistantMessage: string;
  blogDraft: AIGeneratedBlogDraft;
  modelUsed: string;
  providerUsed: AIProvider | 'builtin-fallback';
}> {
  const cleanTopic = extractCleanTopic(rawPrompt);
  const recentPosts = (options.recentPosts || []).slice(0, 20);
  const authorName = options.authorName || config?.defaultAuthorName || 'Avora Engineering';
  const authorRole = options.authorRole || config?.defaultAuthorRole || 'Principal Solutions Architect';

  const lengthGuide =
    options.length === 'short'
      ? 'approximately 500–700 words (focused executive brief)'
      : options.length === 'long'
      ? 'approximately 1,300–1,800 words (comprehensive deep-dive technical guide)'
      : 'approximately 850–1,200 words (engaging, practical enterprise article)';

  const preferredCategory = options.category || 'Auto-select best match';
  const tone = options.tone || config?.brandTone || 'Authoritative, natural human editorial engineering';

  const recentTitlesBlock =
    recentPosts.length > 0
      ? `\nRECENTLY PUBLISHED ARTICLES (DO NOT REPEAT OR CLOSELY PARAPHRASE ANY OF THESE HEADLINES, HOOKS, OR ANGLES):\n${recentPosts
          .map((p, i) => `${i + 1}. "${p.title}"`)
          .join('\n')}`
      : '';

  const systemPrompt = `You are a Senior Human Technical Editor writing for AVORA Innovations (Enterprise AI, Cloud Engineering, Software Architecture, and Digital Product Studio).
Write a deeply engaging, natural, non-robotic article tailored for CTOs, engineering leaders, and decision-makers.

STRICT OUTPUT FORMAT:
Return ONLY a valid JSON object with these exact keys (no markdown code fences outside JSON):
{
  "title": "Fresh, compelling SEO headline (55-82 characters, never reuse recent headlines)",
  "slug": "url-friendly-lowercase-hyphenated-slug",
  "excerpt": "Crisp 1-2 sentence executive summary (130-210 characters) for blog cards and SEO descriptions.",
  "category": "One of: Artificial Intelligence, Engineering, Database & Cloud, Mobile & IoT",
  "keyTakeaways": ["Takeaway 1 (1 concise sentence)", "Takeaway 2", "Takeaway 3", "Takeaway 4"],
  "tags": ["Tag1", "Tag2", "Tag3", "Tag4", "Tag5"],
  "readTime": "e.g. 6 min read",
  "content": "Full clean HTML body using ONLY semantic HTML tags (<h2>, <h3>, <p>, <ul>, <li>, <blockquote>, <strong>). NEVER write markdown stars (**bold**), __underscores__, or backticks in prose! Do NOT include <h1>, <html>, <head>, or <body>.",
  "imagePrompt": "Detailed widescreen 16:9 visual artwork prompt matching this article. Absolutely NO text, letters, logos, or watermarks in the image.",
  "assistantNote": "Short 1-2 sentence confirmation summarizing the generated article."
}

QUALITY RULES:
- Extracted core subject: "${cleanTopic}"
${options.instructions ? `- Admin special instructions: ${options.instructions}` : ''}
- Target length: ${lengthGuide}
- Tone: ${tone}
- Category preference: ${preferredCategory} (must match one of: ${BLOG_CATEGORIES.join(', ')})
- NO robotic filler ("In today's fast-paced digital landscape", "Delving into", etc.). Write crisp, human sentences with specific engineering insight.
- NO markdown formatting symbols (**, __, \`) inside HTML strings. Use proper <strong>, <h2>, <h3>, <p>, <ul><li>.
- Tags must NOT include '#' prefix.${recentTitlesBlock}`;

  const promptLine = options.instructions
    ? `Write a complete original blog article about: "${cleanTopic}". Additional instructions: ${options.instructions}`
    : `Write a complete original blog article about: "${cleanTopic}"`;

  const messages = buildContextMessages(history, promptLine);

  try {
    const { text, modelUsed, providerUsed } = await callTextWithFailover({
      config,
      systemPrompt,
      messages,
      jsonMode: true,
      temperature: 0.75,
    });

    const parsed = extractJsonObject(text);

    if (!parsed || !parsed.title || !parsed.content) {
      // Fallback: if AI returned prose instead of valid JSON, still sanitize cleanly
      const cleanedHtml = sanitizeHumanHtml(text);
      const takeaways = [
        `Practical engineering architecture considerations for ${cleanTopic}.`,
        'Design systems with observability, security boundaries, and predictable scaling.',
        'Validate measurable operational impact before broad rollout.',
      ];
      const finalHtml = injectKeyTakeawaysHtml(cleanedHtml, takeaways);
      const wordCount = finalHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
      const category = inferCategory(cleanTopic, options.category);

      return {
        assistantMessage: `Drafted an original article about "${cleanTopic}".`,
        blogDraft: {
          title: cleanTopic,
          slug: slugify(cleanTopic) || `avora-blog-${Date.now()}`,
          excerpt: `Practical engineering analysis and production strategies for ${cleanTopic}.`,
          content: finalHtml,
          keyTakeaways: takeaways,
          category,
          tags: [category, 'Enterprise Engineering', 'Avora Innovations'],
          readTime: `${Math.max(4, Math.ceil(wordCount / 220))} min read`,
          authorName,
          authorRole,
          coverImage: buildFallbackBannerUrl(cleanTopic, category),
          imagePrompt: `Modern futuristic widescreen editorial illustration representing ${cleanTopic}, deep navy and cyan lighting, ultra-crisp 16:9 composition, zero text or watermarks`,
        },
        modelUsed,
        providerUsed,
      };
    }

    const rawCategory = String(parsed.category || options.category || '').trim();
    const category = BLOG_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : inferCategory(cleanTopic, options.category);

    const takeaways: string[] = Array.isArray(parsed.keyTakeaways)
      ? parsed.keyTakeaways
          .map((t: any) => String(t).replace(/\*\*|__|`/g, '').trim())
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const cleanTags: string[] = Array.isArray(parsed.tags)
      ? parsed.tags
          .map((t: any) => String(t).replace(/^#|\*\*|`/g, '').trim())
          .filter(Boolean)
          .slice(0, 8)
      : [category, 'Enterprise AI', 'Engineering'];

    const sanitizedBody = sanitizeHumanHtml(String(parsed.content));
    const finalHtml = injectKeyTakeawaysHtml(sanitizedBody, takeaways);
    const wordCount = finalHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    const computedReadTime = `${Math.max(3, Math.ceil(wordCount / 220))} min read`;
    const title = String(parsed.title).replace(/\*\*|`/g, '').trim() || cleanTopic;

    const draft: AIGeneratedBlogDraft = {
      title,
      slug: slugify(String(parsed.slug || title)) || `article-${Date.now()}`,
      excerpt: String(parsed.excerpt || title).replace(/\*\*|`/g, '').trim(),
      content: finalHtml,
      keyTakeaways: takeaways,
      category,
      tags: cleanTags.length > 0 ? cleanTags : [category, 'Engineering'],
      readTime: String(parsed.readTime || computedReadTime).trim(),
      authorName,
      authorRole,
      coverImage: null,
      imagePrompt: String(
        parsed.imagePrompt ||
          `Sleek modern enterprise technology editorial artwork representing ${title}, dark cobalt blue and luminous cyan abstract lighting, widescreen 16:9 composition, no text, no letters, no watermarks`
      ).trim(),
    };

    return {
      assistantMessage:
        String(parsed.assistantNote || '').trim() ||
        `Generated original article "${draft.title}" (${draft.readTime}) via ${providerUsed.toUpperCase()}.`,
      blogDraft: draft,
      modelUsed,
      providerUsed,
    };
  } catch (err: any) {
    console.warn('[AI Blog] All providers unavailable, engaging Built-In Fallback Writer:', err?.message);
    const fallbackDraft = generateBuiltInBlogDraft(rawPrompt, options, recentPosts);
    return {
      assistantMessage:
        err?.message === 'NO_AI_KEYS_CONFIGURED'
          ? `No AI API key configured yet — generated "${fallbackDraft.title}" cleanly using the built-in editorial writer + custom graphic cover banner.`
          : `Primary/backup AI providers were temporarily unavailable (${err?.message || 'quota/network'}) — generated "${fallbackDraft.title}" using the built-in safety-net editorial writer.`,
      blogDraft: fallbackDraft,
      modelUsed: 'avora-builtin-editorial',
      providerUsed: 'builtin-fallback',
    };
  }
}

export type SaveMediaBlobFn = (blob: {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string;
  category?: string;
}) => Promise<string>;

/**
 * Persists a generated image permanently in the database (/api/media/[id]) + CMS Media Library
 * so uploaded/generated artwork never disappears on Hostinger server rebuilds.
 */
async function persistGeneratedImageBuffer(
  buffer: Buffer,
  mimeType: string,
  prompt: string,
  saveMediaFn: (media: any) => Promise<any>,
  saveMediaBlobFn?: SaveMediaBlobFn
): Promise<{ id: string; url: string }> {
  const cleanMime = mimeType.startsWith('image/') ? mimeType : 'image/png';
  const extMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
  };
  const ext = extMap[cleanMime] || 'png';
  const id = `ai-img-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${id}.${ext}`;

  const shortName =
    prompt
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim()
      .slice(0, 48) || 'AI Generated Image';

  let publicUrl = '';

  // Priority 1: Store permanently inside MariaDB media_blob table & serve via /api/media/[id]
  if (saveMediaBlobFn) {
    try {
      publicUrl = await saveMediaBlobFn({
        id,
        name: `AI: ${shortName}`,
        mimeType: cleanMime,
        dataBase64: buffer.toString('base64'),
        category: 'AI Generated',
      });
    } catch (dbErr) {
      console.warn('[AI Image] DB blob persistence warning:', dbErr);
    }
  }

  // Priority 2: Also cache to local public/uploads when disk is writable (fallback if saveMediaBlobFn omitted)
  try {
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, fileName);
    fs.writeFileSync(filePath, buffer);
    if (!publicUrl) publicUrl = `/uploads/${fileName}`;
  } catch (fsErr) {
    if (!publicUrl) {
      console.warn('[AI Image] Filesystem unavailable, using data URL:', fsErr);
      publicUrl = `data:${cleanMime};base64,${buffer.toString('base64')}`;
    }
  }

  try {
    await saveMediaFn({
      id,
      name: `AI: ${shortName}`,
      url: publicUrl,
      type: cleanMime,
      size: `${(buffer.length / 1024).toFixed(1)} KB`,
      category: 'AI Generated',
      createdAt: new Date().toISOString(),
    });
  } catch (mediaErr) {
    console.warn('[AI Image] Could not register image in Media Library:', mediaErr);
  }

  return { id, url: publicUrl };
}

export interface ImageGenerationOptions {
  aspectRatio?: '16:9' | '1:1' | '4:3' | '9:16';
  style?: string;
}

async function generateImageWithSingleTarget(
  target: ResolvedProviderTarget,
  rawPrompt: string,
  options: ImageGenerationOptions,
  saveMediaFn: (media: any) => Promise<any>,
  saveMediaBlobFn?: SaveMediaBlobFn
): Promise<{ image: AIGeneratedImage; assistantNote: string; modelUsed: string }> {
  const aspectRatio = options.aspectRatio || '16:9';
  const style = options.style || 'Modern Tech Editorial';
  const enhancedPrompt = `${rawPrompt.trim()}. Visual style: ${style}. Aspect ratio framing: ${aspectRatio}. High-resolution, polished composition with NO text, NO words, NO letters, NO logos, NO watermarks.`;

  const { provider, apiKey, customBaseUrl } = target;
  const preset = getProviderPreset(provider);
  const configuredImageModel = (target.imageModel || preset.defaultImageModel).trim();

  if (provider === 'gemini') {
    const attemptGeminiImageModel = async (
      targetModel: string
    ): Promise<{ buffer: Buffer; mimeType: string; caption?: string } | null> => {
      const lower = targetModel.toLowerCase();

      if (lower.includes('imagen')) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            targetModel
          )}:predict?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              instances: [{ prompt: enhancedPrompt }],
              parameters: {
                sampleCount: 1,
                aspectRatio,
              },
            }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw Object.assign(
            new Error(data?.error?.message || `Imagen API error (HTTP ${res.status})`),
            { status: res.status }
          );
        }
        const pred = data?.predictions?.[0];
        const b64 = pred?.bytesBase64Encoded;
        const mimeType = pred?.mimeType || 'image/png';
        if (b64) {
          return { buffer: Buffer.from(b64, 'base64'), mimeType };
        }
        return null;
      }

      const callGenerate = async (includeImageConfig: boolean) => {
        const genConfig: any = {
          responseModalities: ['TEXT', 'IMAGE'],
        };
        if (includeImageConfig) {
          genConfig.imageConfig = { aspectRatio };
        }
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            targetModel
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: enhancedPrompt }] }],
              generationConfig: genConfig,
            }),
          }
        );
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
      };

      let result = await callGenerate(true);
      if (!result.ok && result.status === 400 && JSON.stringify(result.data).includes('imageConfig')) {
        result = await callGenerate(false);
      }

      if (!result.ok) {
        throw Object.assign(
          new Error(result.data?.error?.message || `Gemini Image API error (HTTP ${result.status})`),
          { status: result.status }
        );
      }

      const parts: any[] = result.data?.candidates?.[0]?.content?.parts || [];
      let b64 = '';
      let mimeType = 'image/png';
      let caption = '';

      for (const part of parts) {
        const inline = part?.inlineData || part?.inline_data;
        if (inline?.data) {
          b64 = inline.data;
          mimeType = inline.mimeType || inline.mime_type || 'image/png';
        } else if (typeof part?.text === 'string') {
          caption += part.text + ' ';
        }
      }

      if (b64) {
        return {
          buffer: Buffer.from(b64, 'base64'),
          mimeType,
          caption: caption.trim() || undefined,
        };
      }
      return null;
    };

    const triedImg = new Set<string>();
    const imgQueue: string[] = [configuredImageModel];
    let lastError: Error | null = null;
    let discoveredLoaded = false;

    const enqueueImg = (candidate?: string | null, front = false) => {
      if (!candidate) return;
      const clean = candidate.replace(/^models\//, '').trim();
      if (!clean || triedImg.has(clean) || imgQueue.includes(clean)) return;
      if (front) imgQueue.unshift(clean);
      else imgQueue.push(clean);
    };

    let attempts = 0;
    while (imgQueue.length > 0 && attempts < 6) {
      const candidate = imgQueue.shift()!;
      if (triedImg.has(candidate)) continue;
      triedImg.add(candidate);
      attempts++;

      try {
        const out = await attemptGeminiImageModel(candidate);
        if (out) {
          const stored = await persistGeneratedImageBuffer(
            out.buffer,
            out.mimeType,
            rawPrompt,
            saveMediaFn,
            saveMediaBlobFn
          );
          return {
            image: {
              id: stored.id,
              url: stored.url,
              prompt: rawPrompt.trim(),
              aspectRatio,
              style,
              model: candidate,
              createdAt: new Date().toISOString(),
            },
            assistantNote:
              out.caption ||
              `Generated your ${aspectRatio} image using ${candidate} and saved it permanently to the database & Media Library.`,
            modelUsed: candidate,
          };
        }
      } catch (err: any) {
        lastError = err;
        const hinted = extractSuggestedGeminiModel(err?.message || '');
        if (hinted) enqueueImg(hinted, true);
      }

      if (!discoveredLoaded) {
        discoveredLoaded = true;
        const discovered = await testAndDiscoverModels('gemini', apiKey);
        for (const m of discovered.imageModels) {
          enqueueImg(m.id);
        }
        for (const fallback of [
          'gemini-3.1-flash-image-preview',
          'gemini-2.5-flash-image',
          'gemini-2.0-flash-exp-image-generation',
          'imagen-3.0-generate-002',
        ]) {
          enqueueImg(fallback);
        }
      }
    }

    throw lastError || new Error('Gemini image generation did not return an image.');
  }

  if (provider === 'openrouter') {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'https://avorainnovations.com',
        'X-Title': 'AVORA Innovations Admin AI Studio',
      },
      body: JSON.stringify({
        model: configuredImageModel,
        modalities: ['image', 'text'],
        messages: [{ role: 'user', content: enhancedPrompt }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenRouter Image API error (HTTP ${res.status})`);
    }

    const msg = data?.choices?.[0]?.message;
    const imageUrl: string | undefined =
      msg?.images?.[0]?.image_url?.url ||
      msg?.images?.[0]?.url ||
      (Array.isArray(msg?.content)
        ? msg.content.find((c: any) => c?.type === 'image_url')?.image_url?.url
        : undefined);

    if (!imageUrl) {
      throw new Error(`Model "${configuredImageModel}" did not return an image.`);
    }

    let buffer: Buffer;
    let mimeType = 'image/png';
    if (imageUrl.startsWith('data:')) {
      const match = imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) throw new Error('Invalid base64 image data returned by OpenRouter.');
      mimeType = match[1];
      buffer = Buffer.from(match[2], 'base64');
    } else {
      const imgRes = await fetch(imageUrl);
      if (!imgRes.ok) throw new Error('Failed to download generated image from OpenRouter.');
      mimeType = imgRes.headers.get('content-type') || 'image/png';
      buffer = Buffer.from(await imgRes.arrayBuffer());
    }

    const stored = await persistGeneratedImageBuffer(buffer, mimeType, rawPrompt, saveMediaFn, saveMediaBlobFn);
    return {
      image: {
        id: stored.id,
        url: stored.url,
        prompt: rawPrompt.trim(),
        aspectRatio,
        style,
        model: configuredImageModel,
        createdAt: new Date().toISOString(),
      },
      assistantNote: `Generated your ${aspectRatio} image via OpenRouter (${configuredImageModel}) and saved it permanently.`,
      modelUsed: configuredImageModel,
    };
  }

  // OpenAI & Custom OpenAI-compatible /images/generations (try configured model, then fallback to dall-e-3 on OpenAI)
  const baseUrl =
    provider === 'openai'
      ? 'https://api.openai.com/v1'
      : normalizeCustomBaseUrl(customBaseUrl);

  const modelsToTry =
    provider === 'openai' && configuredImageModel !== 'dall-e-3'
      ? [configuredImageModel, 'dall-e-3']
      : [configuredImageModel];

  let lastOpenAiErr: Error | null = null;
  for (const modelId of modelsToTry) {
    try {
      const isGptImage = modelId.includes('gpt-image');
      const sizeMap: Record<string, string> = isGptImage
        ? { '16:9': '1536x1024', '4:3': '1536x1024', '1:1': '1024x1024', '9:16': '1024x1536' }
        : { '16:9': '1792x1024', '4:3': '1792x1024', '1:1': '1024x1024', '9:16': '1024x1792' };

      const body: any = {
        model: modelId,
        prompt: enhancedPrompt,
        n: 1,
        size: sizeMap[aspectRatio] || '1024x1024',
      };
      if (!isGptImage) {
        body.response_format = 'b64_json';
      }

      const res = await fetch(`${baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error?.message || `Image generation API error (HTTP ${res.status})`);
      }

      const item = data?.data?.[0];
      let buffer: Buffer;
      let mimeType = 'image/png';

      if (item?.b64_json) {
        buffer = Buffer.from(item.b64_json, 'base64');
      } else if (item?.url) {
        const imgRes = await fetch(item.url);
        if (!imgRes.ok) throw new Error('Failed to download generated image.');
        mimeType = imgRes.headers.get('content-type') || 'image/png';
        buffer = Buffer.from(await imgRes.arrayBuffer());
      } else {
        throw new Error('Image provider returned no image payload.');
      }

      const stored = await persistGeneratedImageBuffer(buffer, mimeType, rawPrompt, saveMediaFn, saveMediaBlobFn);
      return {
        image: {
          id: stored.id,
          url: stored.url,
          prompt: rawPrompt.trim(),
          aspectRatio,
          style,
          model: modelId,
          createdAt: new Date().toISOString(),
        },
        assistantNote: `Generated your ${aspectRatio} image using ${modelId} and saved it permanently to the database & Media Library.`,
        modelUsed: modelId,
      };
    } catch (err: any) {
      lastOpenAiErr = err;
    }
  }

  throw lastOpenAiErr || new Error('OpenAI image generation failed.');
}

/**
 * Generates an image across configured AI providers (Primary -> Backup) and stores permanently in DB.
 */
export async function generateAndSaveImage(
  config: AIConfig | null,
  rawPrompt: string,
  options: ImageGenerationOptions,
  saveMediaFn: (media: any) => Promise<any>,
  saveMediaBlobFn?: SaveMediaBlobFn
): Promise<{ image: AIGeneratedImage; assistantNote: string; modelUsed: string; providerUsed: AIProvider }> {
  const queue = resolveProviderQueue(config);
  if (queue.length === 0) {
    throw new Error('No AI API key configured yet. Add a Gemini or OpenAI key in AI Setup.');
  }

  let lastError: Error | null = null;
  for (const target of queue) {
    try {
      const res = await generateImageWithSingleTarget(target, rawPrompt, options, saveMediaFn, saveMediaBlobFn);
      return { ...res, providerUsed: target.provider };
    } catch (err: any) {
      console.warn(`[AI Image Failover] ${target.provider} failed (${err?.message}), trying backup...`);
      lastError = err;
    }
  }

  throw lastError || new Error('Image generation failed across configured AI providers.');
}

/**
 * Generates bespoke cover artwork for a blog, gracefully falling back to our dynamic SVG graphic banner
 * (/api/blog-banner) whenever keys are missing or AI image providers are unavailable.
 */
export async function generateCoverArtworkWithFallback(params: {
  config: AIConfig | null;
  imagePrompt: string;
  title: string;
  category: string;
  style?: string;
  saveMediaFn: (media: any) => Promise<any>;
  saveMediaBlobFn?: SaveMediaBlobFn;
}): Promise<{ url: string; isAiGenerated: boolean; modelUsed?: string; note?: string }> {
  const { config, imagePrompt, title, category, style, saveMediaFn, saveMediaBlobFn } = params;
  const queue = resolveProviderQueue(config);

  if (queue.length > 0) {
    try {
      const imgRes = await generateAndSaveImage(
        config,
        imagePrompt,
        { aspectRatio: '16:9', style: style || 'Modern Tech Editorial' },
        saveMediaFn,
        saveMediaBlobFn
      );
      return {
        url: imgRes.image.url,
        isAiGenerated: true,
        modelUsed: imgRes.modelUsed,
      };
    } catch (err: any) {
      console.warn('[Cover Artwork] Falling back to dynamic SVG banner:', err?.message);
      return {
        url: buildFallbackBannerUrl(title, category),
        isAiGenerated: false,
        note: `AI image provider unavailable (${err?.message || 'error'}) — applied custom AVORA graphic banner.`,
      };
    }
  }

  return {
    url: buildFallbackBannerUrl(title, category),
    isAiGenerated: false,
    note: 'No AI image key active — generated custom AVORA graphic cover banner.',
  };
}

/**
 * Q&A Studio Step 1: Generate 6 high-intent customer questions for a chosen subject.
 */
export async function generateQnAQuestions(
  config: AIConfig | null,
  subject: string
): Promise<{ questions: AIQnAQuestion[]; providerUsed: AIProvider | 'builtin-fallback'; modelUsed: string }> {
  const cleanSubject = extractCleanTopic(subject);

  const systemPrompt = `You are a customer research and SEO strategist for AVORA Innovations.
Given a subject, return 6 specific, high-intent questions enterprise buyers and technical leaders actually search for.

Return ONLY valid JSON:
{
  "questions": [
    { "question": "Clear realistic customer question ending with ?", "searchIntent": "Implementation / Pricing / Security / Architecture / ROI" }
  ]
}`;

  try {
    const { text, modelUsed, providerUsed } = await callTextWithFailover({
      config,
      systemPrompt,
      messages: [{ role: 'user', content: `Generate 6 searchable customer questions about: "${cleanSubject}"` }],
      jsonMode: true,
      temperature: 0.7,
    });

    const parsed = extractJsonObject(text);
    const list: any[] = Array.isArray(parsed?.questions) ? parsed!.questions : [];
    const normalized: AIQnAQuestion[] = list
      .map((item, idx) => ({
        id: `q-${Date.now()}-${idx}`,
        question: String(typeof item === 'string' ? item : item?.question || '').trim(),
        searchIntent: typeof item === 'object' && item?.searchIntent ? String(item.searchIntent) : 'Engineering',
      }))
      .filter((q) => q.question.length > 8)
      .slice(0, 6);

    if (normalized.length > 0) {
      return { questions: normalized, providerUsed, modelUsed };
    }
  } catch (err: any) {
    console.warn('[AI Q&A Questions] Falling back to built-in questions:', err?.message);
  }

  // Built-in fallback questions so Q&A Studio always works smoothly
  const now = Date.now();
  const fallbackQuestions: AIQnAQuestion[] = [
    { id: `q-${now}-0`, question: `What makes ${cleanSubject} critical for growing enterprises in 2027?`, searchIntent: 'Strategy' },
    { id: `q-${now}-1`, question: `How should engineering teams architect ${cleanSubject} for reliability and scale?`, searchIntent: 'Architecture' },
    { id: `q-${now}-2`, question: `What security and compliance guardrails are required for ${cleanSubject}?`, searchIntent: 'Security' },
    { id: `q-${now}-3`, question: `How much does it cost and how long does it take to implement ${cleanSubject}?`, searchIntent: 'Timeline & Budget' },
    { id: `q-${now}-4`, question: `What common mistakes cause ${cleanSubject} initiatives to stall in production?`, searchIntent: 'Risk Mitigation' },
    { id: `q-${now}-5`, question: `How do enterprises measure ROI and performance after deploying ${cleanSubject}?`, searchIntent: 'ROI & Metrics' },
  ];

  return {
    questions: fallbackQuestions,
    providerUsed: 'builtin-fallback',
    modelUsed: 'avora-builtin-qna',
  };
}

/**
 * Q&A Studio Step 2: Generate both a crisp Short Answer and a Detailed Answer for a selected question.
 */
export async function generateQnAAnswer(
  config: AIConfig | null,
  subject: string,
  question: string
): Promise<{
  item: AIQnAAnswerItem;
  providerUsed: AIProvider | 'builtin-fallback';
  modelUsed: string;
}> {
  const cleanSubject = extractCleanTopic(subject);

  const systemPrompt = `You are a Principal Solutions Architect at AVORA Innovations answering a real customer question clearly and naturally.
Return ONLY valid JSON:
{
  "shortAnswer": "Concise, direct 2-3 sentence executive answer in clean plain prose (no markdown stars).",
  "detailedAnswer": "Comprehensive 2-3 paragraph answer with practical bullet points written in clean semantic HTML (<p>, <ul>, <li>, <strong>). NEVER include markdown ** stars or backticks."
}`;

  try {
    const { text, modelUsed, providerUsed } = await callTextWithFailover({
      config,
      systemPrompt,
      messages: [
        {
          role: 'user',
          content: `Subject context: "${cleanSubject}"\nCustomer Question: "${question}"\nProvide both a short answer and a detailed engineering answer.`,
        },
      ],
      jsonMode: true,
      temperature: 0.65,
    });

    const parsed = extractJsonObject(text);
    if (parsed?.shortAnswer && parsed?.detailedAnswer) {
      return {
        item: {
          id: `qna-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          question,
          shortAnswer: String(parsed.shortAnswer).replace(/\*\*|__|`/g, '').trim(),
          detailedAnswer: sanitizeHumanHtml(String(parsed.detailedAnswer)),
          selectedFormat: 'detailed',
        },
        providerUsed,
        modelUsed,
      };
    }
  } catch (err: any) {
    console.warn('[AI Q&A Answer] Falling back to built-in answer:', err?.message);
  }

  return {
    item: {
      id: `qna-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      question,
      shortAnswer: `${cleanSubject} succeeds when teams pair modular engineering boundaries with clear observability, automated guardrails, and measurable service-level objectives from day one.`,
      detailedAnswer: `<p>When evaluating <strong>${question}</strong> in the context of ${cleanTopicSafe(cleanSubject)}, enterprise teams get the strongest results by breaking rollout into three clear phases.</p>
<ul>
  <li><strong>Define Measurable Targets:</strong> Benchmark current latency, manual effort, and infrastructure cost before writing new automation.</li>
  <li><strong>Enforce Clear Guardrails:</strong> Separate business logic from external model or vendor APIs so fallback paths protect uptime automatically.</li>
  <li><strong>Iterate in Production:</strong> Ship a focused 4-week pilot, monitor accuracy and unit economics, then scale systematically.</li>
</ul>`,
      selectedFormat: 'detailed',
    },
    providerUsed: 'builtin-fallback',
    modelUsed: 'avora-builtin-qna',
  };
}

function cleanTopicSafe(str: string): string {
  return str.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Bundles multiple favorite Q&As into a polished, publication-ready blog article.
 */
export function compileQnAGuideDraft(params: {
  subject: string;
  items: AIQnAAnswerItem[];
  category?: string;
  authorName?: string;
  authorRole?: string;
  coverImage?: string | null;
}): AIGeneratedBlogDraft {
  const cleanSubject = extractCleanTopic(params.subject);
  const category = inferCategory(cleanSubject, params.category);
  const title = `${cleanSubject}: Complete Q&A & Architecture Guide`;
  const authorName = params.authorName || 'Avora Engineering';
  const authorRole = params.authorRole || 'Principal Solutions Architect';

  const takeaways = params.items.slice(0, 4).map((i) => i.shortAnswer);

  const sectionsHtml = params.items
    .map((item, idx) => {
      const answerHtml =
        item.selectedFormat === 'short'
          ? `<p>${item.shortAnswer}</p>`
          : item.selectedFormat === 'both'
          ? `<p><strong>Quick Answer:</strong> ${item.shortAnswer}</p>\n${sanitizeHumanHtml(item.detailedAnswer)}`
          : sanitizeHumanHtml(item.detailedAnswer);
      return `<h2>${idx + 1}. ${cleanTopicSafe(item.question)}</h2>\n${answerHtml}`;
    })
    .join('\n\n');

  const body = `<p>Technical leaders frequently ask practical, production-focused questions before committing to a roadmap for <strong>${cleanTopicSafe(cleanSubject)}</strong>. Below is a curated field guide addressing the ${params.items.length} most important questions our architects answer during enterprise discovery engagements.</p>

${sectionsHtml}

<h2>Ready to Move Forward With ${cleanTopicSafe(cleanSubject)}?</h2>
<p>AVORA Innovations partners with engineering teams to turn architectural plans into secure, high-performing production software. Reach out to schedule a 45-minute technical discovery session.</p>`;

  const content = injectKeyTakeawaysHtml(sanitizeHumanHtml(body), takeaways);
  const wordCount = content.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

  return {
    title,
    slug: slugify(title) || `avora-qna-guide-${Date.now()}`,
    excerpt: `Clear, practical answers to ${params.items.length} essential enterprise questions on ${cleanSubject}.`,
    content,
    keyTakeaways: takeaways,
    category,
    tags: [category, 'FAQ Guide', ...cleanSubject.split(/\s+/).filter((w) => w.length > 3).slice(0, 3)].slice(0, 6),
    readTime: `${Math.max(4, Math.ceil(wordCount / 220))} min read`,
    authorName,
    authorRole,
    coverImage: params.coverImage || buildFallbackBannerUrl(title, category),
    imagePrompt: `Clean modern enterprise editorial cover banner representing ${cleanSubject}, dark navy blue aesthetic with glowing geometric network highlights, no text`,
  };
}
