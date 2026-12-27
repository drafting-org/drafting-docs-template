import { NextRequest, NextResponse } from 'next/server';
import { getResolvedGitHubAppSecrets } from '@/lib/db/githubManifest';
import { STATE_COOKIE_NAME, createOAuthState, getRedirectUri } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const OAUTH_SCOPES = 'repo read:user';

export async function GET(request: NextRequest) {
  const { clientId, clientSecret } = getResolvedGitHubAppSecrets();
  if (!clientId || !clientSecret) {
    return NextResponse.json(
      {
        error:
          'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be added to your host environment variables before logging in with GitHub.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const redirectUri = getRedirectUri('/api/auth/github/callback', request.headers);
  const { state, nonce } = createOAuthState();

  const authorizeUrl = new URL(GITHUB_AUTHORIZE_URL);
  authorizeUrl.searchParams.set('client_id', clientId);
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('scope', OAUTH_SCOPES);
  authorizeUrl.searchParams.set('state', state);

  const shouldRedirect = request.nextUrl.searchParams.get('redirect') === '1';
  const response = shouldRedirect
    ? NextResponse.redirect(authorizeUrl.toString(), {
        headers: { 'Cache-Control': 'no-store' },
      })
    : NextResponse.json(
        { url: authorizeUrl.toString(), redirectUri },
        { headers: { 'Cache-Control': 'no-store' } }
      );

  // Browser-bound CSRF nonce cookie (unpartitioned SameSite=None; Secure; HttpOnly for iframe + popup flow)
  response.cookies.set(STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/api/auth/github/callback',
    maxAge: 600,
  });

  return response;
}
