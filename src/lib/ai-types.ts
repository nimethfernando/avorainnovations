export type AIProvider = 'gemini' | 'openai' | 'openrouter' | 'custom';

export interface ProviderCredentialRecord {
  provider: AIProvider;
  encryptedApiKey: string;
  maskedKey: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string;
}

export interface AIConfig {
  /** Primary active provider (supports legacy single-key fields cleanly) */
  provider: AIProvider;
  encryptedApiKey: string;
  maskedKey: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string;

  /** Dual AI configuration: OpenAI + Gemini (or any primary + backup pair) */
  primaryProvider?: AIProvider;
  backupProvider?: AIProvider | null;
  credentials?: Partial<Record<AIProvider, ProviderCredentialRecord>>;

  defaultAuthorName?: string;
  defaultAuthorRole?: string;
  brandTone?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface SafeProviderCredential {
  provider: AIProvider;
  configured: boolean;
  maskedKey: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string;
}

export interface SafeAIConfig {
  configured: boolean;
  provider: AIProvider;
  primaryProvider: AIProvider;
  backupProvider: AIProvider | null;
  maskedKey: string;
  textModel: string;
  imageModel: string;
  customBaseUrl?: string;
  providers: Record<AIProvider, SafeProviderCredential>;
  defaultAuthorName: string;
  defaultAuthorRole: string;
  brandTone: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AIGeneratedBlogDraft {
  title: string;
  slug: string;
  excerpt: string;
  content: string; // Rich semantic HTML rendered on /blog/[slug]
  keyTakeaways?: string[];
  category: string;
  tags: string[];
  readTime: string;
  authorName: string;
  authorRole: string;
  coverImage?: string | null;
  imagePrompt?: string;
  publishedBlogId?: string;
  publishedSlug?: string;
  publishedStatus?: 'published' | 'draft';
  usedFallbackWriter?: boolean;
}

export interface AIGeneratedImage {
  id: string;
  url: string;
  prompt: string;
  aspectRatio?: string;
  style?: string;
  model?: string;
  createdAt: string;
}

export type AIChatMode = 'chat' | 'blog' | 'image';

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  mode: AIChatMode;
  content: string;
  blogDraft?: AIGeneratedBlogDraft;
  generatedImage?: AIGeneratedImage;
  model?: string;
  error?: string;
  createdAt: string;
}

export interface AIChatSession {
  id: string;
  title: string;
  provider: AIProvider;
  model: string;
  messages: AIChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AIChatSessionSummary {
  id: string;
  title: string;
  provider: AIProvider;
  model: string;
  messageCount: number;
  lastMessagePreview: string;
  hasBlogs: boolean;
  hasImages: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AIQnAQuestion {
  id: string;
  question: string;
  searchIntent?: string;
}

export interface AIQnAAnswerItem {
  id: string;
  question: string;
  shortAnswer: string;
  detailedAnswer: string;
  selectedFormat: 'short' | 'detailed' | 'both';
}

export type SchedulerFrequency = 'hourly_6' | 'hourly_12' | 'daily' | 'weekly';

export interface AIScheduledTopic {
  id: string;
  topic: string;
  instructions?: string;
  category?: string;
  scheduledFor: string; // ISO timestamp
  publishImmediately: boolean;
  status: 'queued' | 'running' | 'completed' | 'failed';
  publishedBlogId?: string;
  publishedSlug?: string;
  lastError?: string;
  createdAt: string;
  completedAt?: string;
}

export interface AISchedulerConfig {
  enabled: boolean;
  frequency: SchedulerFrequency;
  dailyTimeUtc: string; // HH:MM (24h)
  autoPublishLive: boolean;
  defaultCategory: string;
  defaultInstructions: string;
  fallbackTopics: string[];
  queue: AIScheduledTopic[];
  lastRunAt?: string;
  lastGeneratedTitle?: string;
  lastGeneratedSlug?: string;
  lastError?: string;
  updatedAt: string;
}

export interface AIProviderPreset {
  id: AIProvider;
  name: string;
  badge?: string;
  description: string;
  keyPlaceholder: string;
  keyHelpUrl: string;
  keyHelpLabel: string;
  defaultTextModel: string;
  defaultImageModel: string;
  textModels: Array<{ id: string; label: string }>;
  imageModels: Array<{ id: string; label: string }>;
  supportsImageGeneration: boolean;
}

export const AI_PROVIDER_PRESETS: AIProviderPreset[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Recommended',
    description: 'Fast reasoning, high-quality long-form blog generation, and native image generation via Google AI Studio.',
    keyPlaceholder: 'AIzaSy...',
    keyHelpUrl: 'https://aistudio.google.com/apikey',
    keyHelpLabel: 'Get a Gemini API Key from Google AI Studio',
    defaultTextModel: 'gemini-4-carbon',
    defaultImageModel: 'gemini-3.1-flash-image-preview',
    textModels: [
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Recommended)' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Fast Frontier)' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Balanced)' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (High Speed)' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    ],
    imageModels: [
      { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image (Recommended)' },
      { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image (Native)' },
      { id: 'gemini-2.0-flash-exp-image-generation', label: 'Gemini 2.0 Flash Image Gen' },
      { id: 'imagen-3.0-generate-002', label: 'Imagen 3.0 Generate' },
    ],
    supportsImageGeneration: true,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT-4o / GPT-4.1 for enterprise blog authoring paired with GPT Image 1 or DALL-E 3.',
    keyPlaceholder: 'sk-proj-...',
    keyHelpUrl: 'https://platform.openai.com/api-keys',
    keyHelpLabel: 'Get an OpenAI API Key',
    defaultTextModel: 'gpt-4o-mini',
    defaultImageModel: 'gpt-image-1',
    textModels: [
      { id: 'gpt-4o-mini', label: 'GPT-4o Mini (Fast & Cost-Effective)' },
      { id: 'gpt-4o', label: 'GPT-4o (Flagship)' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
    ],
    imageModels: [
      { id: 'gpt-image-1', label: 'GPT Image 1 (Latest)' },
      { id: 'dall-e-3', label: 'DALL-E 3 (HD)' },
    ],
    supportsImageGeneration: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Unified key for Claude, Gemini, GPT, Llama, DeepSeek, and Flux image models through one gateway.',
    keyPlaceholder: 'sk-or-v1-...',
    keyHelpUrl: 'https://openrouter.ai/keys',
    keyHelpLabel: 'Get an OpenRouter API Key',
    defaultTextModel: 'google/gemini-2.5-flash',
    defaultImageModel: 'google/gemini-2.5-flash-image-preview',
    textModels: [
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (via OpenRouter)' },
      { id: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet' },
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o Mini' },
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B' },
    ],
    imageModels: [
      { id: 'google/gemini-2.5-flash-image-preview', label: 'Gemini 2.5 Flash Image' },
      { id: 'openai/gpt-5-image-mini', label: 'GPT Image Mini' },
    ],
    supportsImageGeneration: true,
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    description: 'Connect Groq, Together AI, Mistral, DeepSeek, or your own private OpenAI-compatible inference server.',
    keyPlaceholder: 'Enter provider API key...',
    keyHelpUrl: 'https://platform.openai.com/docs/api-reference',
    keyHelpLabel: 'OpenAI-compatible REST format',
    defaultTextModel: 'llama-3.3-70b-versatile',
    defaultImageModel: 'dall-e-3',
    textModels: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
      { id: 'deepseek-chat', label: 'DeepSeek Chat' },
    ],
    imageModels: [
      { id: 'dall-e-3', label: 'Standard /images/generations' },
    ],
    supportsImageGeneration: true,
  },
];

export const BLOG_CATEGORIES = [
  'Artificial Intelligence',
  'Engineering',
  'Database & Cloud',
  'Mobile & IoT',
];

export const QUICK_BLOG_SUGGESTIONS: string[] = [
  'How Autonomous AI Agents Reduce Enterprise Cloud Costs by 40%',
  'Building Production RAG Pipelines with Strict Data Governance',
  'Zero-Downtime Database Scaling Strategies for High-Traffic Platforms',
  'Multi-Cloud Kubernetes Security & Zero-Trust Microservices',
  'Enterprise Mobile App Architecture: React Native vs Native in 2027',
  'How Generative AI Accelerates Legacy Software Modernization',
];

export const QNA_SUBJECT_SUGGESTIONS: string[] = [
  'Enterprise AI Agents & LLM Deployment',
  'Cloud Migration, DevOps & Cost Optimization',
  'Custom Software Architecture & Security Compliance',
  'Mobile App Development & Cross-Platform Engineering',
  'Real-Time Analytics & Data Engineering Pipelines',
];
