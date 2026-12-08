import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { generateAndSaveImage } from '@/lib/ai-provider';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await db.getAIConfig();
    if (!config || !config.encryptedApiKey) {
      return NextResponse.json(
        {
          error: 'No AI API key configured. Open AI Studio to add your Gemini or OpenAI API key first.',
          needsSetup: true,
        },
        { status: 400 }
      );
    }

    const body = await request.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return NextResponse.json({ error: 'Image prompt is required.' }, { status: 400 });
    }

    const result = await generateAndSaveImage(
      config,
      prompt,
      {
        aspectRatio: body.aspectRatio || '16:9',
        style: body.style || 'Modern Tech Editorial',
      },
      (m) => db.saveMedia(m)
    );

    if (result.modelUsed && result.modelUsed !== config.imageModel) {
      try {
        await db.saveAIConfig({
          ...config,
          imageModel: result.modelUsed,
          updatedAt: new Date().toISOString(),
        });
      } catch {
        // non-fatal
      }
    }

    return NextResponse.json(
      {
        success: true,
        image: result.image,
        modelUsed: result.modelUsed,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[API AI GENERATE IMAGE ERROR]:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate AI image.' },
      { status: 500 }
    );
  }
}
