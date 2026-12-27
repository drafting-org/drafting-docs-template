import { NextRequest, NextResponse } from 'next/server';
import { deleteMediaAsset, readMediaAssetBuffer } from '@/lib/docs-store';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const { name } = await context.params;
  const decoded = decodeURIComponent(name);
  const media = await readMediaAssetBuffer(decoded);
  if (!media) {
    return NextResponse.json({ error: 'Media asset not found.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(media.buffer), {
    status: 200,
    headers: {
      'Content-Type': media.mimeType,
      'Cache-Control': 'private, max-age=60',
      'X-Content-Type-Options': 'nosniff',
      ...(media.mimeType === 'image/svg+xml'
        ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }
        : {}),
    },
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  const { name } = await context.params;
  const decoded = decodeURIComponent(name);
  const removed = await deleteMediaAsset(decoded);
  if (!removed) {
    return NextResponse.json({ error: 'Media asset not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
