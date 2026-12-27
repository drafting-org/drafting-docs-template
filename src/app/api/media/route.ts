import { NextRequest, NextResponse } from 'next/server';
import { listMediaAssets, saveMediaAsset } from '@/lib/docs-store';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export async function GET() {
  const assets = await listMediaAssets();
  return NextResponse.json({ assets });
}

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Select an image file to upload.' }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'File must be between 1 byte and 5 MB.' }, { status: 400 });
    }
    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json(
        { error: 'Only PNG, JPG, WebP, and GIF files are allowed.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const asset = await saveMediaAsset(file.name, buffer);
    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to upload media.' },
      { status: 500 }
    );
  }
}
