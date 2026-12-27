import { NextRequest, NextResponse } from 'next/server';
import { getAppUrl, requireSameOriginForCookieMutation, SESSION_COOKIE_NAME, readOAuthSession } from '@/lib/oauth';
import { ensureRepositoryWebhook } from '@/lib/github-content';
import { getGitHubSyncSnapshot } from '@/lib/docs-store';
import { normalizeRepoIdentifier } from '@/lib/core/github-sync';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const csrfError = requireSameOriginForCookieMutation(request);
  if (csrfError) return csrfError;

  const session = readOAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const token = session?.accessToken || process.env['GITHUB_TOKEN']?.trim() || '';
  if (!token) {
    return NextResponse.json(
      { ok: false, message: 'Connect a GitHub account first to register a webhook.' },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { repository?: string };
    const snapshot = await getGitHubSyncSnapshot();
    const repo = normalizeRepoIdentifier(body.repository || snapshot.config.repository);
    if (!repo || !repo.includes('/')) {
      return NextResponse.json(
        { ok: false, message: 'Select a valid GitHub repository first.' },
        { status: 400 }
      );
    }

    const webhookUrl = `${getAppUrl(request.headers)}/api/webhooks/github`;
    const result = await ensureRepositoryWebhook({
      token,
      repository: repo,
      webhookUrl,
      secret: process.env['GITHUB_WEBHOOK_SECRET']?.trim(),
    });

    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: (error as Error).message || 'Failed to register webhook.' },
      { status: 500 }
    );
  }
}
