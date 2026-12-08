import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AIChatMessage,
  AIConfig,
  AIGeneratedBlogDraft,
  AIGeneratedImage,
  AIProvider,
  AI_PROVIDER_PRESETS,
  BLOG_CATEGORIES,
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

        // Detect image generation models
        if (
          lower.includes('image') ||
          lower.includes('imagen')
        ) {
          if (
            methods.includes('generateContent') ||
            methods.includes('predict') ||
            lower.includes('imagen')
          ) {
            imageModels.push({ id, label: displayName });
          }
          continue;
        }

        // Detect text / multimodal chat models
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

      // Sort preferred active Gemini models to the top, deprioritizing retired/legacy variants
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

      // Merge presets first so familiar defaults stay visible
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

    // Custom OpenAI-compatible provider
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

/**
 * Extracts a recommended replacement model ID if Google's error text says e.g.
 * "Please update your code to use models/gemini-4-carbon".
 */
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
 * Low-level unified text completion call across Gemini, OpenAI, OpenRouter, and Custom providers.
 */
async function callTextLLM(params: {
  config: AIConfig;
  apiKey: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  jsonMode?: boolean;
  temperature?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const { config, apiKey, systemPrompt, messages, jsonMode = false, temperature = 0.7 } = params;
  const preset = getProviderPreset(config.provider);
  const model = (config.textModel || preset.defaultTextModel).trim();

  if (config.provider === 'gemini') {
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

    // Smart self-healing fallback loop whenever a Gemini model is retired/unavailable
    if (!result.ok && isGeminiModelUnavailableError(result.status, errMsg)) {
      const queue: string[] = [];
      const enqueue = (candidate?: string | null) => {
        if (!candidate) return;
        const clean = candidate.replace(/^models\//, '').trim();
        if (clean && !tried.has(clean) && !queue.includes(clean)) {
          queue.push(clean);
        }
      };

      // 1. Prioritize Google's own suggested replacement from the error text (e.g. models/gemini-4-carbon)
      enqueue(extractSuggestedGeminiModel(errMsg));

      // 2. Discover active models available to this API key
      const discovered = await testAndDiscoverModels('gemini', apiKey);
      for (const m of discovered.textModels) {
        enqueue(m.id);
      }

      // 3. Curated active fallbacks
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
        // If this error also suggests a specific replacement model, try it next!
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
          ? `Gemini did not return text (reason: ${blockReason}). Please try rephrasing your prompt.`
          : 'Gemini returned an empty response.'
      );
    }

    return { text, modelUsed: result.targetModel };
  }

  // OpenAI, OpenRouter, and Custom OpenAI-compatible endpoints
  const baseUrl =
    config.provider === 'openai'
      ? 'https://api.openai.com/v1'
      : config.provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1'
      : normalizeCustomBaseUrl(config.customBaseUrl);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (config.provider === 'openrouter') {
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

  if (jsonMode && (config.provider === 'openai' || config.provider === 'openrouter')) {
    chatPayload.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(chatPayload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `AI Provider error (HTTP ${res.status})`);
  }

  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new Error('The AI model returned an empty response.');
  }

  return { text, modelUsed: data?.model || model };
}

/**
 * Converts previous AIChatMessage items into compact LLM history turns so multi-turn
 * chat preserves awareness of prior generated blogs and images without bloating tokens.
 */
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
 * General AI Chat response for brainstorming, outlines, SEO ideas, and editorial guidance.
 */
export async function generateChatReply(
  config: AIConfig,
  history: AIChatMessage[],
  userPrompt: string
): Promise<{ reply: string; modelUsed: string }> {
  const apiKey = decryptSecret(config.encryptedApiKey);
  if (!apiKey) throw new Error('AI API key is missing or could not be decrypted. Please reconfigure your key.');

  const systemPrompt = `You are the AVORA Innovations Executive AI Editorial & Engineering Assistant inside the AVORA CMS Admin Portal.
Help the admin brainstorm blog topics, refine technical outlines, craft SEO titles/hashtags, write marketing copy, and plan visuals for AVORA Innovations (an Enterprise AI, Cloud, Mobile, and Digital Product Engineering firm).
Brand tone: ${config.brandTone || 'Authoritative, clear, modern enterprise engineering'}.
Be concise, actionable, and well-structured. Use clear headings and bullet points when helpful.`;

  const messages = buildContextMessages(history, userPrompt);
  const { text, modelUsed } = await callTextLLM({
    config,
    apiKey,
    systemPrompt,
    messages,
    jsonMode: false,
    temperature: 0.7,
  });

  return { reply: text, modelUsed };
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

function ensureHtmlContent(content: string): string {
  const trimmed = (content || '').trim();
  if (!trimmed) return '<p>No content generated.</p>';
  // If already contains block HTML tags, return as-is
  if (/<(h2|h3|p|ul|ol|div|section|blockquote|article)\b/i.test(trimmed)) {
    return trimmed;
  }
  // Lightweight Markdown-to-HTML fallback
  const lines = trimmed.split(/\r?\n/);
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
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) {
        htmlParts.push('<ul>');
        inList = true;
      }
      htmlParts.push(`<li>${line.slice(2).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`);
    } else {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      htmlParts.push(`<p>${line.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`);
    }
  }
  if (inList) htmlParts.push('</ul>');
  return htmlParts.join('\n');
}

export interface BlogGenerationOptions {
  category?: string;
  tone?: string;
  length?: 'short' | 'standard' | 'long';
  authorName?: string;
  authorRole?: string;
}

/**
 * Generates a complete, ready-to-publish AVORA Innovations blog article in structured JSON + rich HTML.
 */
export async function generateBlogDraft(
  config: AIConfig,
  history: AIChatMessage[],
  userPrompt: string,
  options: BlogGenerationOptions = {}
): Promise<{
  assistantMessage: string;
  blogDraft: AIGeneratedBlogDraft;
  modelUsed: string;
}> {
  const apiKey = decryptSecret(config.encryptedApiKey);
  if (!apiKey) throw new Error('AI API key is missing or could not be decrypted. Please reconfigure your key.');

  const lengthGuide =
    options.length === 'short'
      ? 'approximately 450–650 words (crisp executive brief)'
      : options.length === 'long'
      ? 'approximately 1,300–1,800 words (comprehensive deep-dive technical article with architecture sections and practical takeaways)'
      : 'approximately 850–1,150 words (engaging, well-paced engineering article)';

  const preferredCategory = options.category || 'Auto-select best match';
  const tone = options.tone || config.brandTone || 'Authoritative, modern enterprise engineering';
  const authorName = options.authorName || config.defaultAuthorName || 'Avora Engineering';
  const authorRole = options.authorRole || config.defaultAuthorRole || 'Principal Solutions Architect';

  const systemPrompt = `You are the Lead Technical Editor & AI Content Strategist for AVORA Innovations (Enterprise AI, Software Engineering, Cloud Architecture, and Digital Product Studio).
Your job is to generate a complete, publication-ready blog post formatted for AVORA Innovations' Blog page.

STRICT OUTPUT FORMAT:
Return ONLY a valid JSON object (no markdown fences, no extra prose outside JSON) with these exact keys:
{
  "title": "Compelling SEO-optimized article headline (55-85 characters)",
  "slug": "url-friendly-lowercase-hyphenated-slug",
  "excerpt": "Crisp 1-2 sentence executive summary (140-220 characters) displayed on blog cards and meta descriptions.",
  "category": "One of: Artificial Intelligence, Engineering, Database & Cloud, Mobile & IoT",
  "tags": ["Tag1", "Tag2", "Tag3", "Tag4", "Tag5"],
  "readTime": "e.g. 6 min read",
  "content": "Full semantic HTML article body using <h2>, <h3>, <p>, <ul>, <li>, <blockquote>, <strong>, and optional <pre><code> blocks. Do NOT include <h1>, <html>, <head>, or <body> tags. Make it rich, authentic, insightful, and ready to publish immediately.",
  "imagePrompt": "Detailed visual prompt for generating a clean, modern 16:9 editorial hero cover image matching this article. Avoid text overlays or letters inside the image.",
  "assistantNote": "A short 1-2 sentence confirmation explaining the generated article and inviting the admin to publish, generate a cover image, or request edits."
}

GUIDELINES:
- Target length: ${lengthGuide}
- Writing tone: ${tone}
- Preferred category: ${preferredCategory} (must match one of: ${BLOG_CATEGORIES.join(', ')})
- Tags must be clean words/phrases WITHOUT leading '#' symbols (4 to 7 relevant tags).
- Include clear section subheadings (<h2> and <h3>), concrete architectural insights, bullet lists for scannability, a key takeaway <blockquote>, and a concluding call-to-action paragraph relevant to AVORA Innovations.`;

  const messages = buildContextMessages(
    history,
    `Generate a complete publication-ready blog article for AVORA Innovations based on this request:\n\n${userPrompt}`
  );

  const { text, modelUsed } = await callTextLLM({
    config,
    apiKey,
    systemPrompt,
    messages,
    jsonMode: true,
    temperature: 0.72,
  });

  const parsed = extractJsonObject(text);

  if (!parsed || !parsed.title || !parsed.content) {
    // Graceful fallback if provider returned non-JSON prose
    const fallbackTitle = userPrompt.length > 75 ? userPrompt.slice(0, 72).trim() + '...' : userPrompt.trim();
    const html = ensureHtmlContent(text);
    const wordCount = html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    const mins = Math.max(3, Math.ceil(wordCount / 220));
    const draft: AIGeneratedBlogDraft = {
      title: fallbackTitle,
      slug: slugify(fallbackTitle) || `avora-blog-${Date.now()}`,
      excerpt: `Technical analysis and engineering insights on ${fallbackTitle}.`,
      content: html,
      category: options.category && BLOG_CATEGORIES.includes(options.category) ? options.category : 'Artificial Intelligence',
      tags: ['AI', 'Enterprise Engineering', 'Avora Innovations'],
      readTime: `${mins} min read`,
      authorName,
      authorRole,
      coverImage: null,
      imagePrompt: `Modern futuristic editorial banner illustration representing ${fallbackTitle}, sleek dark navy and electric blue lighting, ultra-crisp 16:9 widescreen composition, no text`,
    };

    return {
      assistantMessage: 'I drafted the article below. You can edit any details, generate a matching hero cover image, or publish it straight to the Blog page.',
      blogDraft: draft,
      modelUsed,
    };
  }

  const rawCategory = String(parsed.category || options.category || 'Artificial Intelligence').trim();
  const category = BLOG_CATEGORIES.includes(rawCategory)
    ? rawCategory
    : options.category && BLOG_CATEGORIES.includes(options.category)
    ? options.category
    : 'Artificial Intelligence';

  const cleanTags: string[] = Array.isArray(parsed.tags)
    ? parsed.tags
        .map((t: any) => String(t).replace(/^#/, '').trim())
        .filter(Boolean)
        .slice(0, 10)
    : ['AI', 'Engineering', 'Technology'];

  const htmlContent = ensureHtmlContent(String(parsed.content));
  const wordCount = htmlContent.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const computedReadTime = `${Math.max(3, Math.ceil(wordCount / 220))} min read`;

  const title = String(parsed.title).trim();
  const draft: AIGeneratedBlogDraft = {
    title,
    slug: slugify(String(parsed.slug || title)) || `article-${Date.now()}`,
    excerpt: String(parsed.excerpt || title).trim(),
    content: htmlContent,
    category,
    tags: cleanTags.length > 0 ? cleanTags : ['AI', 'Engineering'],
    readTime: String(parsed.readTime || computedReadTime).trim(),
    authorName,
    authorRole,
    coverImage: null,
    imagePrompt: String(
      parsed.imagePrompt ||
        `Modern futuristic editorial banner illustration representing ${title}, sleek dark navy and glowing electric blue lighting, ultra-crisp 16:9 widescreen composition, no text`
    ).trim(),
  };

  return {
    assistantMessage:
      String(parsed.assistantNote || '').trim() ||
      `I have generated a complete article titled **"${draft.title}"** (${draft.readTime}). Review it below, generate a cover image if you'd like, or publish it directly to the Blog page.`,
    blogDraft: draft,
    modelUsed,
  };
}

/**
 * Persists a generated image buffer to public/uploads (or data URL fallback) and registers it in CMS Media Library.
 */
async function persistGeneratedImageBuffer(
  buffer: Buffer,
  mimeType: string,
  prompt: string,
  saveMediaFn: (media: any) => Promise<any>
): Promise<{ id: string; url: string }> {
  const cleanMime = mimeType.startsWith('image/') ? mimeType : 'image/png';
  const extMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
  };
  const ext = extMap[cleanMime] || 'png';
  const id = `ai-img-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${id}.${ext}`;

  let publicUrl = '';
  try {
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, fileName);
    fs.writeFileSync(filePath, buffer);
    publicUrl = `/uploads/${fileName}`;
  } catch (fsErr) {
    console.warn('[AI Image] Filesystem write unavailable, falling back to inline data URL:', fsErr);
    publicUrl = `data:${cleanMime};base64,${buffer.toString('base64')}`;
  }

  const shortName =
    prompt
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim()
      .slice(0, 48) || 'AI Generated Image';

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

/**
 * Generates an image using the configured AI provider and stores it on the server + Media Library.
 */
export async function generateAndSaveImage(
  config: AIConfig,
  rawPrompt: string,
  options: ImageGenerationOptions,
  saveMediaFn: (media: any) => Promise<any>
): Promise<{ image: AIGeneratedImage; assistantNote: string; modelUsed: string }> {
  const apiKey = decryptSecret(config.encryptedApiKey);
  if (!apiKey) throw new Error('AI API key is missing or could not be decrypted. Please reconfigure your key.');

  const aspectRatio = options.aspectRatio || '16:9';
  const style = options.style || 'Modern Tech Editorial';
  const enhancedPrompt = `${rawPrompt.trim()}. Visual style: ${style}. Aspect ratio framing: ${aspectRatio}. High-resolution, polished, clean composition suitable for an enterprise technology publication.`;

  const preset = getProviderPreset(config.provider);
  const configuredImageModel = (config.imageModel || preset.defaultImageModel).trim();

  if (config.provider === 'gemini') {
    const attemptGeminiImageModel = async (
      targetModel: string
    ): Promise<{ buffer: Buffer; mimeType: string; caption?: string } | null> => {
      const lower = targetModel.toLowerCase();

      // Path A: Imagen :predict endpoint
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

      // Path B: Native Gemini multimodal generateContent with IMAGE modality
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
      // Some older Gemini image models don't accept `imageConfig`; retry cleanly without it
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

    // Try configured model first, then dynamically walk Google-suggested + discovered active image models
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

    const tryCandidate = async (m: string) => {
      const out = await attemptGeminiImageModel(m);
      if (out) {
        const stored = await persistGeneratedImageBuffer(out.buffer, out.mimeType, rawPrompt, saveMediaFn);
        const image: AIGeneratedImage = {
          id: stored.id,
          url: stored.url,
          prompt: rawPrompt.trim(),
          aspectRatio,
          style,
          model: m,
          createdAt: new Date().toISOString(),
        };
        return {
          image,
          assistantNote:
            out.caption ||
            `Generated your ${aspectRatio} image using **${m}** and automatically saved it to the Media Library.`,
          modelUsed: m,
        };
      }
      return null;
    };

    let attempts = 0;
    while (imgQueue.length > 0 && attempts < 6) {
      const candidate = imgQueue.shift()!;
      if (triedImg.has(candidate)) continue;
      triedImg.add(candidate);
      attempts++;

      try {
        const res = await tryCandidate(candidate);
        if (res) return res;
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

    throw new Error(
      lastError?.message ||
        'Gemini image generation did not return an image. Check that your Gemini API key has an active image generation model enabled in AI Setup.'
    );
  }

  if (config.provider === 'openrouter') {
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
      throw new Error(
        `Model "${configuredImageModel}" did not return an image. Select an image-capable OpenRouter model in AI Setup.`
      );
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

    const stored = await persistGeneratedImageBuffer(buffer, mimeType, rawPrompt, saveMediaFn);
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
      assistantNote: `Generated your ${aspectRatio} image via OpenRouter (**${configuredImageModel}**) and saved it to the Media Library.`,
      modelUsed: configuredImageModel,
    };
  }

  // OpenAI & Custom OpenAI-compatible /images/generations
  const baseUrl =
    config.provider === 'openai'
      ? 'https://api.openai.com/v1'
      : normalizeCustomBaseUrl(config.customBaseUrl);

  const isGptImage = configuredImageModel.includes('gpt-image');
  const sizeMap: Record<string, string> = isGptImage
    ? { '16:9': '1536x1024', '4:3': '1536x1024', '1:1': '1024x1024', '9:16': '1024x1536' }
    : { '16:9': '1792x1024', '4:3': '1792x1024', '1:1': '1024x1024', '9:16': '1024x1792' };

  const body: any = {
    model: configuredImageModel,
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

  const stored = await persistGeneratedImageBuffer(buffer, mimeType, rawPrompt, saveMediaFn);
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
    assistantNote: `Generated your ${aspectRatio} image using **${configuredImageModel}** and saved it to the Media Library.`,
    modelUsed: configuredImageModel,
  };
}
