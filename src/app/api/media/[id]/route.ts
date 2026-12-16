import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = decodeURIComponent(id || '').replace(/[^a-zA-Z0-9._-]/g, '');
    if (!cleanId) {
      return NextResponse.json({ error: 'Invalid media ID' }, { status: 400 });
    }

    const blob = await db.getMediaBlob(cleanId);
    if (blob && blob.dataBase64) {
      const buffer = Buffer.from(blob.dataBase64, 'base64');
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': blob.mimeType || 'image/png',
          'Content-Length': String(buffer.length),
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Fallback check against general media list if stored as base64 data URI
    const allMedia = await db.getAllMedia();
    const record = allMedia.find((m: any) => m.id === cleanId);
    if (record && typeof record.url === 'string' && record.url.startsWith('data:image/')) {
      const match = record.url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        const buffer = Buffer.from(match[2], 'base64');
        return new NextResponse(buffer, {
          status: 200,
          headers: {
            'Content-Type': match[1],
            'Content-Length': String(buffer.length),
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    }

    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  } catch (error) {
    console.error('[Media Blob GET Error]:', error);
    return NextResponse.json({ error: 'Failed to serve media' }, { status: 500 });
  }
}
