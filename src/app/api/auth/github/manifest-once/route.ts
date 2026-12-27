import { NextRequest, NextResponse } from 'next/server';
import {
  ACTIVE_APP_META_COOKIE_NAME,
  APP_DISCONNECTED_COOKIE_NAME,
  ONE_TIME_ENV_COOKIE_NAME,
  sealActiveAppMetaCookie,
  unsealActiveAppMetaCookie,
  unsealOneTimeEnvCookie,
} from '@/lib/db/githubManifest';
import {
  ADMIN_SESSION_COOKIE_NAME,
  getAdminAuthMode,
  verifyAdminSessionToken,
} from '@/lib/db/githubAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const adminToken = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  const isAuthenticated = verifyAdminSessionToken(adminToken);
  const adminAuthMode = await getAdminAuthMode();

  if (adminAuthMode !== 'unclaimed' && !isAuthenticated) {
    return NextResponse.json(
      { oneTimeEnv: null },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const installationIdParam = (request.nextUrl.searchParams.get('installation_id') || '')
    .trim()
    .replace(/[^\d]/g, '');

  const sealed = request.cookies.get(ONE_TIME_ENV_COOKIE_NAME)?.value;
  const oneTimeEnv = unsealOneTimeEnvCookie(sealed);

  const response = NextResponse.json(
    {
      oneTimeEnv,
      installationId: installationIdParam || null,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );

  // Immediately delete the short-lived cookie on first read so the 6 env vars vanish on refresh
  if (sealed) {
    response.cookies.set(ONE_TIME_ENV_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 0,
    });
  }

  const isDisconnected = request.cookies.get(APP_DISCONNECTED_COOKIE_NAME)?.value === '1';
  if (!isDisconnected && installationIdParam) {
    const prevMeta = unsealActiveAppMetaCookie(
      request.cookies.get(ACTIVE_APP_META_COOKIE_NAME)?.value
    );
    const baseAppId = oneTimeEnv?.GITHUB_APP_ID || prevMeta?.appId || '';
    const baseAppSlug = oneTimeEnv?.GITHUB_APP_SLUG || prevMeta?.appSlug || '';
    if (baseAppSlug) {
      const updatedMeta = sealActiveAppMetaCookie({
        appId: baseAppId,
        appSlug: baseAppSlug,
        appName: oneTimeEnv?.appName || prevMeta?.appName,
        org: oneTimeEnv?.org || prevMeta?.org,
        installationId: installationIdParam,
        repository: prevMeta?.repository,
        defaultBranch: prevMeta?.defaultBranch || 'main',
      });
      response.cookies.set(ACTIVE_APP_META_COOKIE_NAME, updatedMeta, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      });
    }
  }

  return response;
}
