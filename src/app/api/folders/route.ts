import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createFolder, listFolders } from '@/lib/docs-store';
import { slugifySegment } from '@/lib/format';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';
import { isReservedDocFolder, RESERVED_STATUS_FOLDER } from '@/lib/core/docStatusStore';

export const dynamic = 'force-dynamic';

const createFolderSchema = z.object({
  name: z.string().min(1).max(60),
});

export async function GET() {
  try {
    const folders = await listFolders();
    return NextResponse.json({ folders });
  } catch (error) {
    console.error('GET /api/folders error:', error);
    return NextResponse.json({ error: 'Failed to load folders.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = createFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Folder name is required.' }, { status: 400 });
    }
    const name = slugifySegment(parsed.data.name);
    if (!name) {
      return NextResponse.json({ error: 'Enter a valid folder name.' }, { status: 400 });
    }
    if (isReservedDocFolder(name)) {
      return NextResponse.json(
        { error: `"${RESERVED_STATUS_FOLDER}" is reserved for document statuses. Choose another folder name.` },
        { status: 400 }
      );
    }
    const folder = await createFolder(name);
    return NextResponse.json({ folder }, { status: 201 });
  } catch (error) {
    const err = error as Error & { code?: string };
    if (err.code === 'CONFLICT') {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: err.message || 'Failed to create folder.' }, { status: 500 });
  }
}
