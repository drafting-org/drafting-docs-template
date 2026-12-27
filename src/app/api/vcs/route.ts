import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  closeVcsPullRequest,
  createVcsBranch,
  createVcsPullRequest,
  getRepositoryVcsOverview,
  mergeVcsPullRequest,
} from '@/lib/db/versionControlStore';
import { requireSameOriginForCookieMutation } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const createBranchSchema = z.object({
  action: z.literal('create_branch'),
  name: z.string().trim().min(1).max(80),
  fromBranch: z.string().trim().max(80).optional(),
});

const createPrSchema = z.object({
  action: z.literal('create_pr'),
  title: z.string().trim().min(1).max(180),
  body: z.string().max(4000).optional(),
  sourceBranch: z.string().trim().min(1).max(80),
  targetBranch: z.string().trim().max(80).optional(),
});

const mergePrSchema = z.object({
  action: z.literal('merge_pr'),
  number: z.number().int().positive(),
  mergeMethod: z.enum(['merge', 'squash', 'rebase']).optional(),
  commitTitle: z.string().max(200).optional(),
});

const closePrSchema = z.object({
  action: z.literal('close_pr'),
  number: z.number().int().positive(),
});

const vcsActionSchema = z.discriminatedUnion('action', [
  createBranchSchema,
  createPrSchema,
  mergePrSchema,
  closePrSchema,
]);

export async function GET(request: NextRequest) {
  try {
    const branch = request.nextUrl.searchParams.get('branch') || undefined;
    const overview = await getRepositoryVcsOverview(branch);
    return NextResponse.json({ overview }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load repository version control state.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  try {
    const body = await request.json();
    const parsed = vcsActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid version control action payload.' },
        { status: 400 }
      );
    }

    if (parsed.data.action === 'create_branch') {
      const branch = await createVcsBranch({
        name: parsed.data.name,
        fromBranch: parsed.data.fromBranch,
      });
      const overview = await getRepositoryVcsOverview();
      return NextResponse.json({ branch, overview }, { status: 201 });
    }

    if (parsed.data.action === 'create_pr') {
      const pullRequest = await createVcsPullRequest({
        title: parsed.data.title,
        body: parsed.data.body,
        sourceBranch: parsed.data.sourceBranch,
        targetBranch: parsed.data.targetBranch,
      });
      const overview = await getRepositoryVcsOverview();
      return NextResponse.json({ pullRequest, overview }, { status: 201 });
    }

    if (parsed.data.action === 'merge_pr') {
      const merged = await mergeVcsPullRequest({
        number: parsed.data.number,
        mergeMethod: parsed.data.mergeMethod,
        commitTitle: parsed.data.commitTitle,
      });
      const overview = await getRepositoryVcsOverview();
      return NextResponse.json({ ...merged, overview });
    }

    const closed = await closeVcsPullRequest(parsed.data.number);
    if (!closed) {
      return NextResponse.json(
        { error: `Could not close Pull Request #${parsed.data.number}.` },
        { status: 400 }
      );
    }
    const overview = await getRepositoryVcsOverview();
    return NextResponse.json({ closed: true, overview });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Version control action failed.' },
      { status: 400 }
    );
  }
}
