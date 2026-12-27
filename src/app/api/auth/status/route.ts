import { NextRequest, NextResponse } from 'next/server';
import { getGitHubAppConfig } from '@/lib/db/githubManifest';
import { resolveActiveGitHubContext } from '@/lib/docs-store';
import {
  REPO_CONFIG_COOKIE_NAME,
  decodeRepoConfigCookie,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ctx = await resolveActiveGitHubContext();
  const appConfig = getGitHubAppConfig(
    ctx.disconnectedCookie,
    ctx.activeMetaCookie,
    ctx.persistedAppMeta
  );
  const repoConfig = decodeRepoConfigCookie(request.cookies.get(REPO_CONFIG_COOKIE_NAME)?.value);
  const envTokenConfigured = Boolean(process.env['GITHUB_TOKEN']?.trim());

  return NextResponse.json(
    {
      connected: appConfig.configured || envTokenConfigured || ctx.useGitHubStorage,
      appConfigured: appConfig.configured,
      appSlug: appConfig.appSlug || null,
      authMode: ctx.authMode,
      envTokenConfigured,
      repoConfig,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
