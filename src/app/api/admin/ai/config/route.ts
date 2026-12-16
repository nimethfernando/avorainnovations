import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import {
  AIConfig,
  AIProvider,
  AI_PROVIDER_PRESETS,
  ProviderCredentialRecord,
  SafeAIConfig,
  SafeProviderCredential,
} from '@/lib/ai-types';
import {
  decryptSecret,
  encryptSecret,
  maskApiKey,
  testAndDiscoverModels,
} from '@/lib/ai-provider';

export const dynamic = 'force-dynamic';

const VALID_PROVIDERS: AIProvider[] = ['gemini', 'openai', 'openrouter', 'custom'];

function extractCredentialsMap(
  config: AIConfig | null
): Partial<Record<AIProvider, ProviderCredentialRecord>> {
  const map: Partial<Record<AIProvider, ProviderCredentialRecord>> = {};
  if (!config) return map;

  if (config.credentials) {
    for (const p of VALID_PROVIDERS) {
      const rec = config.credentials[p];
      if (rec && rec.encryptedApiKey) {
        map[p] = { ...rec, provider: p };
      }
    }
  }

  // Backward compatibility: lift flat legacy single-key record into credentials map
  if (config.provider && config.encryptedApiKey && !map[config.provider]) {
    const preset = AI_PROVIDER_PRESETS.find((pr) => pr.id === config.provider) || AI_PROVIDER_PRESETS[0];
    map[config.provider] = {
      provider: config.provider,
      encryptedApiKey: config.encryptedApiKey,
      maskedKey: config.maskedKey || '••••••••',
      textModel: config.textModel || preset.defaultTextModel,
      imageModel: config.imageModel || preset.defaultImageModel,
      customBaseUrl: config.customBaseUrl || '',
    };
  }

  return map;
}

function buildProvidersResponse(
  creds: Partial<Record<AIProvider, ProviderCredentialRecord>>
): Record<AIProvider, SafeProviderCredential> {
  const result = {} as Record<AIProvider, SafeProviderCredential>;
  for (const p of VALID_PROVIDERS) {
    const preset = AI_PROVIDER_PRESETS.find((pr) => pr.id === p) || AI_PROVIDER_PRESETS[0];
    const rec = creds[p];
    result[p] = {
      provider: p,
      configured: !!(rec && rec.encryptedApiKey),
      maskedKey: rec?.maskedKey || '',
      textModel: rec?.textModel || preset.defaultTextModel,
      imageModel: rec?.imageModel || preset.defaultImageModel,
      customBaseUrl: rec?.customBaseUrl || '',
    };
  }
  return result;
}

function toSafeConfig(config: AIConfig | null): SafeAIConfig {
  const creds = extractCredentialsMap(config);
  const providers = buildProvidersResponse(creds);
  const configuredList = VALID_PROVIDERS.filter((p) => providers[p].configured);

  let primaryProvider: AIProvider =
    (config?.primaryProvider && creds[config.primaryProvider] ? config.primaryProvider : undefined) ||
    (config?.provider && creds[config.provider] ? config.provider : undefined) ||
    configuredList[0] ||
    'openai';

  if (configuredList.length > 0 && !creds[primaryProvider]) {
    primaryProvider = configuredList[0];
  }

  let backupProvider: AIProvider | null =
    config?.backupProvider && creds[config.backupProvider] && config.backupProvider !== primaryProvider
      ? config.backupProvider
      : configuredList.find((p) => p !== primaryProvider) || null;

  const active = creds[primaryProvider];
  const preset = AI_PROVIDER_PRESETS.find((pr) => pr.id === primaryProvider) || AI_PROVIDER_PRESETS[0];

  return {
    configured: configuredList.length > 0,
    provider: primaryProvider,
    primaryProvider,
    backupProvider,
    maskedKey: active?.maskedKey || '',
    textModel: active?.textModel || preset.defaultTextModel,
    imageModel: active?.imageModel || preset.defaultImageModel,
    customBaseUrl: active?.customBaseUrl || '',
    providers,
    defaultAuthorName: config?.defaultAuthorName || 'Avora Engineering',
    defaultAuthorRole: config?.defaultAuthorRole || 'Principal Solutions Architect',
    brandTone: config?.brandTone || 'Authoritative, modern enterprise engineering',
    updatedAt: config?.updatedAt,
    updatedBy: config?.updatedBy,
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
    const existing = await db.getAIConfig();
    const creds = extractCredentialsMap(existing);

    // Case 1: Only switching primary/backup provider ordering or author defaults
    if (body.action === 'set-routing') {
      const requestedPrimary = VALID_PROVIDERS.includes(body.primaryProvider)
        ? (body.primaryProvider as AIProvider)
        : existing?.primaryProvider || existing?.provider || 'openai';
      const requestedBackup =
        body.backupProvider && VALID_PROVIDERS.includes(body.backupProvider) && body.backupProvider !== requestedPrimary
          ? (body.backupProvider as AIProvider)
          : null;

      const primaryRec = creds[requestedPrimary] || Object.values(creds)[0];
      const nextConfig: AIConfig = {
        provider: primaryRec?.provider || requestedPrimary,
        encryptedApiKey: primaryRec?.encryptedApiKey || '',
        maskedKey: primaryRec?.maskedKey || '',
        textModel: primaryRec?.textModel || 'gpt-4o-mini',
        imageModel: primaryRec?.imageModel || 'gpt-image-1',
        customBaseUrl: primaryRec?.customBaseUrl || '',
        primaryProvider: requestedPrimary,
        backupProvider: requestedBackup,
        credentials: creds,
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
      return NextResponse.json({ success: true, config: toSafeConfig(nextConfig) });
    }

    // Case 2: Saving/updating a provider's API key & models (keeps other saved provider keys untouched!)
    const provider: AIProvider = VALID_PROVIDERS.includes(body.provider) ? body.provider : 'gemini';
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === provider) || AI_PROVIDER_PRESETS[0];

    const submittedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    let rawApiKey = submittedKey;
    if (!rawApiKey && creds[provider]?.encryptedApiKey) {
      rawApiKey = decryptSecret(creds[provider]!.encryptedApiKey);
    }

    if (!rawApiKey) {
      return NextResponse.json(
        { error: `Please enter an API key for ${preset.name}.` },
        { status: 400 }
      );
    }

    const customBaseUrl = typeof body.customBaseUrl === 'string' ? body.customBaseUrl.trim() : creds[provider]?.customBaseUrl || '';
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
      creds[provider]?.textModel ||
      preset.defaultTextModel;

    const imageModel =
      (typeof body.imageModel === 'string' && body.imageModel.trim()) ||
      validation?.imageModels?.[0]?.id ||
      creds[provider]?.imageModel ||
      preset.defaultImageModel;

    creds[provider] = {
      provider,
      encryptedApiKey: encryptSecret(rawApiKey),
      maskedKey: maskApiKey(rawApiKey),
      textModel,
      imageModel,
      customBaseUrl: provider === 'custom' ? customBaseUrl : '',
    };

    const rolePref = body.role; // 'primary' | 'backup' | undefined
    let primaryProvider: AIProvider =
      (VALID_PROVIDERS.includes(body.primaryProvider) && body.primaryProvider) ||
      (rolePref === 'primary' ? provider : existing?.primaryProvider || existing?.provider || provider);

    if (!creds[primaryProvider]) {
      primaryProvider = provider;
    }

    let backupProvider: AIProvider | null =
      body.backupProvider === null
        ? null
        : VALID_PROVIDERS.includes(body.backupProvider) && body.backupProvider !== primaryProvider
        ? body.backupProvider
        : rolePref === 'backup' && provider !== primaryProvider
        ? provider
        : existing?.backupProvider && existing.backupProvider !== primaryProvider && creds[existing.backupProvider]
        ? existing.backupProvider
        : VALID_PROVIDERS.find((p) => p !== primaryProvider && creds[p]) || null;

    const primaryRec = creds[primaryProvider]!;

    const nextConfig: AIConfig = {
      provider: primaryProvider,
      encryptedApiKey: primaryRec.encryptedApiKey,
      maskedKey: primaryRec.maskedKey,
      textModel: primaryRec.textModel,
      imageModel: primaryRec.imageModel,
      customBaseUrl: primaryRec.customBaseUrl || '',
      primaryProvider,
      backupProvider,
      credentials: creds,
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

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const providerParam = searchParams.get('provider') as AIProvider | null;

    if (providerParam && VALID_PROVIDERS.includes(providerParam)) {
      const existing = await db.getAIConfig();
      if (!existing) {
        return NextResponse.json({ success: true, config: toSafeConfig(null) });
      }
      const creds = extractCredentialsMap(existing);
      delete creds[providerParam];

      const remaining = VALID_PROVIDERS.filter((p) => !!creds[p]);
      if (remaining.length === 0) {
        await db.deleteAIConfig();
        return NextResponse.json({ success: true, config: toSafeConfig(null) });
      }

      const nextPrimary: AIProvider =
        existing.primaryProvider && creds[existing.primaryProvider]
          ? existing.primaryProvider
          : remaining[0];
      const nextBackup: AIProvider | null =
        existing.backupProvider && creds[existing.backupProvider] && existing.backupProvider !== nextPrimary
          ? existing.backupProvider
          : remaining.find((p) => p !== nextPrimary) || null;
      const primaryRec = creds[nextPrimary]!;

      const nextConfig: AIConfig = {
        ...existing,
        provider: nextPrimary,
        encryptedApiKey: primaryRec.encryptedApiKey,
        maskedKey: primaryRec.maskedKey,
        textModel: primaryRec.textModel,
        imageModel: primaryRec.imageModel,
        customBaseUrl: primaryRec.customBaseUrl || '',
        primaryProvider: nextPrimary,
        backupProvider: nextBackup,
        credentials: creds,
        updatedAt: new Date().toISOString(),
        updatedBy: admin.email,
      };
      await db.saveAIConfig(nextConfig);
      return NextResponse.json({ success: true, config: toSafeConfig(nextConfig) });
    }

    await db.deleteAIConfig();
    return NextResponse.json({ success: true, config: toSafeConfig(null) });
  } catch (error) {
    console.error('[API AI CONFIG DELETE ERROR]:', error);
    return NextResponse.json({ error: 'Failed to remove AI configuration.' }, { status: 500 });
  }
}
