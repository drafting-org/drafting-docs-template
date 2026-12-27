import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteDocFile, getDocBySlug, resolveActiveGitHubContext } from '@/lib/docs-store';
import { publishDocumentWithVcs } from '@/lib/db/versionControlStore';
import { DOC_STATUSES } from '@/lib/format';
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

const updateDocSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().max(400).default(''),
  status: z.enum(DOC_STATUSES as unknown as [string, ...string[]]),
  author: z.string().max(80).default(''),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tags: z.array(z.string().max(40)).max(12).default([]),
  order: z.number().int().min(0).max(999).optional(),
  content: z.string().min(1).max(200_000),
  vcs: vcsOptionsSchema,
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const doc = await getDocBySlug(slug);
  if (!doc) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  }
  return NextResponse.json({ doc });
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const { slug } = await context.params;
    if (slug.length !== 2) {
      return NextResponse.json({ error: 'Invalid document slug.' }, { status: 400 });
    }
    if (isReservedDocFolder(slug[0])) {
      return NextResponse.json(
        { error: `"${RESERVED_STATUS_FOLDER}" is a reserved system folder.` },
        { status: 400 }
      );
    }
    const existing = await getDocBySlug(slug);
    if (!existing) {
      return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateDocSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid document payload.' },
        { status: 400 }
      );
    }

    const ctx = await resolveActiveGitHubContext();
    const resolvedAuthor =
      ctx.oauthUser?.login || ctx.oauthUser?.name || existing.frontmatter.author || parsed.data.author.trim() || '';
    const safeStatus = parsed.data.status === 'published' ? 'published' : 'draft';

    const result = await publishDocumentWithVcs({
      input: {
        folder: slug[0],
        name: slug[1],
        title: parsed.data.title,
        description: parsed.data.description,
        status: safeStatus,
        author: resolvedAuthor,
        updatedAt: parsed.data.updatedAt,
        tags: parsed.data.tags,
        order: parsed.data.order ?? existing.frontmatter.order,
        content: parsed.data.content,
      },
      mode: 'update',
      vcs: parsed.data.vcs,
    });

    return NextResponse.json(result);
  } catch (error) {
    const err = error as Error & { code?: string };
    if (err.code === 'CONFLICT') {
      return NextResponse.json({ error: err.message, code: 'CONFLICT' }, { status: 409 });
    }
    return NextResponse.json(
      { error: err.message || 'Failed to update document.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  const { slug } = await context.params;
  const deleted = await deleteDocFile(slug);
  if (!deleted) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
