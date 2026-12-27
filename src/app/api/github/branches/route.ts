import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, readOAuthSession } from '@/lib/oauth';
import { listRepositoryBranches } from '@/lib/github-content';
import { normalizeRepoIdentifier } from '@/lib/core/github-sync';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = readOAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const token = session?.accessToken || process.env['GITHUB_TOKEN']?.trim() || '';
  const repo = normalizeRepoIdentifier(request.nextUrl.searchParams.get('repo') || '');

  if (!token || !repo || !repo.includes('/')) {
    return NextResponse.json({ branches: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const branches = await listRepositoryBranches(token, repo);
    return NextResponse.json({ branches }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ branches: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
