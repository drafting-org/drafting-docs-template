import { NextRequest, NextResponse } from 'next/server';
import {
  exchangeOAuthCodeForToken,
  fetchAuthenticatedUser,
} from '@/lib/db/githubClient';
import { getResolvedGitHubAppSecrets } from '@/lib/db/githubManifest';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  getRedirectUri,
  renderOAuthCallbackHtml,
  saveOAuthSession,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

function htmlResponse(html: string, status = 200): NextResponse {
  return new NextResponse(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function clearStateCookie(response: NextResponse) {
  response.cookies.set(STATE_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/api/auth/github/callback',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const providerError = searchParams.get('error_description') || searchParams.get('error');
  if (providerError) {
    const res = htmlResponse(renderOAuthCallbackHtml(false, providerError, '/admin'), 400);
    clearStateCookie(res);
    return res;
  }

  const code = searchParams.get('code')?.trim();
  const state = searchParams.get('state')?.trim();
  const cookieNonce = request.cookies.get(STATE_COOKIE_NAME)?.value;

  if (!code || !state || !consumeOAuthState(state, cookieNonce)) {
    const res = htmlResponse(
      renderOAuthCallbackHtml(
        false,
        'Invalid or expired OAuth state. Ensure cookies are allowed and try logging in again.',
        '/admin'
      ),
      400
    );
    clearStateCookie(res);
    return res;
  }

  const { clientId, clientSecret } = getResolvedGitHubAppSecrets();
  if (!clientId || !clientSecret) {
    const res = htmlResponse(
      renderOAuthCallbackHtml(
        false,
        'Missing GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET in host environment variables.',
        '/admin'
      ),
      500
    );
    clearStateCookie(res);
    return res;
  }

  try {
    const redirectUri = getRedirectUri('/api/auth/github/callback', request.headers);
    const { accessToken } = await exchangeOAuthCodeForToken({
      clientId,
      clientSecret,
      code,
      redirectUri,
    });
    const user = await fetchAuthenticatedUser(accessToken);

    // AES-256-GCM encrypted HttpOnly cookie containing the User OAuth access_token
    const sealedSession = saveOAuthSession({ accessToken, user });
    const res = htmlResponse(renderOAuthCallbackHtml(true, undefined, '/admin'), 200);
    clearStateCookie(res);
    res.cookies.set(SESSION_COOKIE_NAME, sealedSession, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'GitHub OAuth token exchange failed.';
    const res = htmlResponse(renderOAuthCallbackHtml(false, message, '/admin'), 500);
    clearStateCookie(res);
    return res;
  }
}
