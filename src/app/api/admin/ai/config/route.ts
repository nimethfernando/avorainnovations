import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { AIConfig, AIProvider, AI_PROVIDER_PRESETS, SafeAIConfig } from '@/lib/ai-types';
import {
  decryptSecret,
  encryptSecret,
  maskApiKey,
  testAndDiscoverModels,
} from '@/lib/ai-provider';

export const dynamic = 'force-dynamic';

function toSafeConfig(config: AIConfig | null): SafeAIConfig {
  if (!config || !config.encryptedApiKey) {
    return {
      configured: false,
      provider: 'gemini',
      maskedKey: '',
      textModel: 'gemini-4-carbon',
      imageModel: 'gemini-3.1-flash-image-preview',
      customBaseUrl: '',
      defaultAuthorName: 'Avora Engineering',
      defaultAuthorRole: 'Principal Solutions Architect',
      brandTone: 'Authoritative, modern enterprise engineering',
    };
  }
  return {
    configured: true,
    provider: config.provider,
    maskedKey: config.maskedKey || '••••••••',
    textModel: config.textModel,
    imageModel: config.imageModel,
    customBaseUrl: config.customBaseUrl || '',
    defaultAuthorName: config.defaultAuthorName || 'Avora Engineering',
    defaultAuthorRole: config.defaultAuthorRole || 'Principal Solutions Architect',
    brandTone: config.brandTone || 'Authoritative, modern enterprise engineering',
    updatedAt: config.updatedAt,
    updatedBy: config.updatedBy,
  };
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await db.getAIConfig();
    return NextResponse.json(toSafeConfig(config), {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('[API AI CONFIG GET ERROR]:', error);
    return NextResponse.json({ error: 'Failed to load AI configuration.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const provider: AIProvider = ['gemini', 'openai', 'openrouter', 'custom'].includes(body.provider)
      ? body.provider
      : 'gemini';
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === provider) || AI_PROVIDER_PRESETS[0];

    const existing = await db.getAIConfig();
    const submittedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

    let rawApiKey = submittedKey;
    if (!rawApiKey && existing && existing.provider === provider && existing.encryptedApiKey) {
      rawApiKey = decryptSecret(existing.encryptedApiKey);
    }

    if (!rawApiKey) {
      return NextResponse.json(
        { error: 'Please enter an API key for the selected AI model provider.' },
        { status: 400 }
      );
    }

    const customBaseUrl = typeof body.customBaseUrl === 'string' ? body.customBaseUrl.trim() : '';
    let validation: Awaited<ReturnType<typeof testAndDiscoverModels>> | null = null;

    if (!body.skipValidation) {
      validation = await testAndDiscoverModels(provider, rawApiKey, customBaseUrl);
      if (!validation.valid) {
        return NextResponse.json(
          {
            error: validation.message || 'API key validation failed. Please double-check your key.',
            validation,
          },
          { status: 400 }
        );
      }
    }

    const textModel =
      (typeof body.textModel === 'string' && body.textModel.trim()) ||
      validation?.textModels?.[0]?.id ||
      preset.defaultTextModel;

    const imageModel =
      (typeof body.imageModel === 'string' && body.imageModel.trim()) ||
      validation?.imageModels?.[0]?.id ||
      preset.defaultImageModel;

    const nextConfig: AIConfig = {
      provider,
      encryptedApiKey: encryptSecret(rawApiKey),
      maskedKey: maskApiKey(rawApiKey),
      textModel,
      imageModel,
      customBaseUrl: provider === 'custom' ? customBaseUrl : '',
      defaultAuthorName:
        (typeof body.defaultAuthorName === 'string' && body.defaultAuthorName.trim()) ||
        existing?.defaultAuthorName ||
        'Avora Engineering',
      defaultAuthorRole:
        (typeof body.defaultAuthorRole === 'string' && body.defaultAuthorRole.trim()) ||
        existing?.defaultAuthorRole ||
        'Principal Solutions Architect',
      brandTone:
        (typeof body.brandTone === 'string' && body.brandTone.trim()) ||
        existing?.brandTone ||
        'Authoritative, modern enterprise engineering',
      updatedAt: new Date().toISOString(),
      updatedBy: admin.email,
    };

    await db.saveAIConfig(nextConfig);

    return NextResponse.json({
      success: true,
      config: toSafeConfig(nextConfig),
      validation,
    });
  } catch (error: any) {
    console.error('[API AI CONFIG POST ERROR]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to save AI configuration.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await db.deleteAIConfig();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API AI CONFIG DELETE ERROR]:', error);
    return NextResponse.json({ error: 'Failed to remove AI configuration.' }, { status: 500 });
  }
}
