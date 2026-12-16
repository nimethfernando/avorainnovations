import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { AIProvider } from '@/lib/ai-types';
import { decryptSecret, testAndDiscoverModels } from '@/lib/ai-provider';

export const dynamic = 'force-dynamic';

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

    let apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    let customBaseUrl = typeof body.customBaseUrl === 'string' ? body.customBaseUrl.trim() : '';

    if (!apiKey && body.useSavedKey) {
      const existing = await db.getAIConfig();
      const cred = existing?.credentials?.[provider];
      if (cred?.encryptedApiKey) {
        apiKey = decryptSecret(cred.encryptedApiKey);
        if (!customBaseUrl && cred.customBaseUrl) {
          customBaseUrl = cred.customBaseUrl;
        }
      } else if (existing?.encryptedApiKey && existing.provider === provider) {
        apiKey = decryptSecret(existing.encryptedApiKey);
        if (!customBaseUrl && existing.customBaseUrl) {
          customBaseUrl = existing.customBaseUrl;
        }
      }
    }

    if (!apiKey) {
      return NextResponse.json(
        { valid: false, message: 'Please provide an API key to verify.' },
        { status: 400 }
      );
    }

    const result = await testAndDiscoverModels(provider, apiKey, customBaseUrl);
    return NextResponse.json(result, { status: result.valid ? 200 : 400 });
  } catch (error: any) {
    console.error('[API AI TEST ERROR]:', error);
    return NextResponse.json(
      { valid: false, message: error?.message || 'Verification request failed.' },
      { status: 500 }
    );
  }
}
