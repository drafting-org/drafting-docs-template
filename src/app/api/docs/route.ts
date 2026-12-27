import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listDocSummaries, resolveActiveGitHubContext } from '@/lib/docs-store';
import { publishDocumentWithVcs } from '@/lib/db/versionControlStore';
import { DOC_STATUSES, slugifySegment } from '@/lib/format';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';

import { isReservedDocFolder, RESERVED_STATUS_FOLDER } from '@/lib/core/docStatusStore';

export const dynamic = 'force-dynamic';

const vcsOptionsSchema = z
  .object({
    strategy: z.enum(['direct_main', 'new_branch', 'existing_branch', 'new_branch_pr']),
    targetBranch: z.string().max(80).optional(),
    baseBranch: z.string().max(80).optional(),
    commitMessage: z.string().max(240).optional(),
    commitDescription: z.string().max(2000).optional(),
    createPr: z.boolean().optional(),
    prTitle: z.string().max(180).optional(),
    prBody: z.string().max(4000).optional(),
  })
  .optional();

const createDocSchema = z.object({
  folder: z.string().min(1).max(60),
  slug: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  description: z.string().max(400).default(''),
  status: z.enum(DOC_STATUSES as unknown as [string, ...string[]]).default('draft'),
  author: z.string().max(80).default(''),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tags: z.array(z.string().max(40)).max(12).default([]),
  order: z.number().int().min(0).max(999).optional(),
  content: z.string().min(1).max(200_000),
  vcs: vcsOptionsSchema,
});

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = (searchParams.get('q') ?? '').trim().toLowerCase();
    const status = (searchParams.get('status') ?? '').trim().toLowerCase();
    const folder = (searchParams.get('folder') ?? '').trim().toLowerCase();

    let docs = await listDocSummaries();
    if (status && status !== 'all') {
      docs = docs.filter((doc) => doc.frontmatter.status === status);
    }
    if (folder && folder !== 'all') {
      docs = docs.filter((doc) => doc.folder === folder);
    }
    if (query) {
      docs = docs.filter((doc) => {
        const haystack = [
          doc.slug,
          doc.frontmatter.title,
          doc.frontmatter.description,
          doc.frontmatter.author,
          doc.folder,
          ...doc.frontmatter.tags,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      });
    }

    return NextResponse.json(
      { docs },
      { headers: { 'Cache-Control': 'private, max-age=15, stale-while-revalidate=60' } }
    );
  } catch (error) {
    console.error('GET /api/docs error:', error);
    return NextResponse.json({ error: 'Failed to load documents.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = createDocSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid document payload.' },
        { status: 400 }
      );
    }

    const folder = slugifySegment(parsed.data.folder);
    const name = slugifySegment(parsed.data.slug);
    if (!folder || !name) {
      return NextResponse.json(
        { error: 'Folder and slug must contain letters or numbers.' },
        { status: 400 }
      );
    }
    if (isReservedDocFolder(folder)) {
      return NextResponse.json(
        { error: `"${RESERVED_STATUS_FOLDER}" is a reserved system folder for document statuses.` },
        { status: 400 }
      );
    }

    const ctx = await resolveActiveGitHubContext();
    const resolvedAuthor =
      ctx.oauthUser?.login || ctx.oauthUser?.name || parsed.data.author.trim() || '';
    const safeStatus = parsed.data.status === 'published' ? 'published' : 'draft';

    const result = await publishDocumentWithVcs({
      input: {
        folder,
        name,
        title: parsed.data.title,
        description: parsed.data.description,
        status: safeStatus,
        author: resolvedAuthor,
        updatedAt: parsed.data.updatedAt,
        tags: parsed.data.tags,
        order: parsed.data.order,
        content: parsed.data.content,
      },
      mode: 'create',
      vcs: parsed.data.vcs,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const err = error as Error & { code?: string };
    if (err.code === 'CONFLICT') {
      return NextResponse.json({ error: err.message, code: 'CONFLICT' }, { status: 409 });
    }
    return NextResponse.json({ error: err.message || 'Failed to create document.' }, { status: 500 });
  }
}
