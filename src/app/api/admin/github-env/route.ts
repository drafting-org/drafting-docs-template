import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ADMIN_SESSION_COOKIE_NAME,
  getAdminAuthMode,
  verifyAdminSessionToken,
} from '@/lib/db/githubAuth';
import {
  ACTIVE_APP_META_COOKIE_NAME,
  APP_DISCONNECTED_COOKIE_NAME,
  ONE_TIME_ENV_COOKIE_NAME,
} from '@/lib/db/githubManifest';
import {
  clearGitHubAppMeta,
  getAdminGitHubAuthState,
  getGitHubSyncSnapshot,
  setGitHubAppDisconnected,
} from '@/lib/docs-store';
import {
  REPO_CONFIG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  isAllowedRequestOrigin,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const adminGitHubActionSchema = z.object({
  action: z.enum(['verify', 'disconnect_app', 'reconnect_env']),
});

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && !isAllowedRequestOrigin(origin, request.headers)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const adminToken = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  const isAuthenticated = verifyAdminSessionToken(adminToken);
  const adminAuthMode = await getAdminAuthMode();
  if (adminAuthMode !== 'unclaimed' && !isAuthenticated) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = adminGitHubActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid admin GitHub action.' }, { status: 400 });
    }

    if (parsed.data.action === 'verify') {
      const [state, snapshot] = await Promise.all([
        getAdminGitHubAuthState(),
        getGitHubSyncSnapshot(),
      ]);
      return NextResponse.json(
        { state, snapshot },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (parsed.data.action === 'reconnect_env') {
      try {
        await setGitHubAppDisconnected(false);
      } catch {
        // Ignore read-only filesystem errors
      }
      const [state, snapshot] = await Promise.all([
        getAdminGitHubAuthState('0'),
        getGitHubSyncSnapshot('0'),
      ]);
      const response = NextResponse.json(
        { ok: true, state, snapshot },
        { headers: { 'Cache-Control': 'no-store' } }
      );
      response.cookies.set(APP_DISCONNECTED_COOKIE_NAME, '', {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 0,
      });
      return response;
    }

    // action === 'disconnect_app'
    try {
      await clearGitHubAppMeta();
    } catch {
      // Ignore read-only filesystem errors
    }

    const [state, snapshot] = await Promise.all([
      getAdminGitHubAuthState('1'),
      getGitHubSyncSnapshot('1'),
    ]);

    const response = NextResponse.json(
      { ok: true, state, snapshot },
      { headers: { 'Cache-Control': 'no-store' } }
    );

    const clearOpts = {
      httpOnly: true,
      secure: true,
      sameSite: 'none' as const,
      path: '/',
      maxAge: 0,
    };

    response.cookies.set(ACTIVE_APP_META_COOKIE_NAME, '', clearOpts);
    response.cookies.set(ONE_TIME_ENV_COOKIE_NAME, '', clearOpts);
    response.cookies.set(SESSION_COOKIE_NAME, '', clearOpts);
    response.cookies.set(REPO_CONFIG_COOKIE_NAME, '', clearOpts);
    response.cookies.set(APP_DISCONNECTED_COOKIE_NAME, '1', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });

    return response;
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to process GitHub App action.' },
      { status: 500 }
    );
  }
}
