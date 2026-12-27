import { NextRequest, NextResponse } from 'next/server';
import {
  ACTIVE_APP_META_COOKIE_NAME,
  APP_DISCONNECTED_COOKIE_NAME,
  getGitHubAppConfig,
} from '@/lib/db/githubManifest';
import {
  REPO_CONFIG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  decodeRepoConfigCookie,
  readOAuthSession,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

/**
 * Returns live per-variable configured status for the 6 host .env keys (never exposes raw secrets)
 * plus the current User OAuth session status.
 */
export async function GET(request: NextRequest) {
  const disconnectedCookie = request.cookies.get(APP_DISCONNECTED_COOKIE_NAME)?.value;
  const activeMetaCookie = request.cookies.get(ACTIVE_APP_META_COOKIE_NAME)?.value;
  const appConfig = getGitHubAppConfig(disconnectedCookie, activeMetaCookie);

  const oauthSession = readOAuthSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const repoConfig = decodeRepoConfigCookie(request.cookies.get(REPO_CONFIG_COOKIE_NAME)?.value);

  return NextResponse.json(
    {
      configured: appConfig.configured,
      setupStage: appConfig.configured ? 'configured' : 'first-time',
      oauthConnected: Boolean(oauthSession?.accessToken),
      user: oauthSession?.user ?? null,
      repoConfig,
      envVars: appConfig.envVars,
      appSlug: appConfig.appSlug || null,
      appId: appConfig.appId || null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
