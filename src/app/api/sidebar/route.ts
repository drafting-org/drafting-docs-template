import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSidebarConfig, saveSidebarConfig } from '@/lib/docs-store';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const sidebarSchema = z.object({
  groups: z.array(
    z.object({
      id: z.string().min(1).max(60),
      title: z.string().min(1).max(80),
      icon: z.string().min(1).max(50).optional(),
      pinned: z.boolean().optional(),
      items: z.array(
        z.object({
          label: z.string().min(1).max(80),
          slug: z.string().min(1).max(160),
          icon: z.string().min(1).max(50).optional(),
          pinned: z.boolean().optional(),
        })
      ),
    })
  ),
});

export async function GET() {
  const sidebar = await getSidebarConfig();
  return NextResponse.json(sidebar);
}

export async function PUT(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = sidebarSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid sidebar configuration.' },
        { status: 400 }
      );
    }
    const saved = await saveSidebarConfig(parsed.data);
    return NextResponse.json(saved);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to save sidebar.' },
      { status: 500 }
    );
  }
}
