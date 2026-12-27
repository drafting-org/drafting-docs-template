import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, readOAuthSession } from '@/lib/oauth';
import { listUserRepositories } from '@/lib/github-content';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = readOAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const token = session?.accessToken || process.env['GITHUB_TOKEN']?.trim() || '';

  if (!token) {
    return NextResponse.json(
      { repos: [], error: 'Connect with GitHub first to browse repositories.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const repos = await listUserRepositories(token);
    return NextResponse.json({ repos }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      { repos: [], error: (error as Error).message || 'Failed to load repositories.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
