import { NextRequest, NextResponse } from 'next/server';
import { buildGitHubAppInstallUrl } from '@/lib/core/githubTypes';
import {
  ACTIVE_APP_META_COOKIE_NAME,
  APP_DISCONNECTED_COOKIE_NAME,
  ONE_TIME_ENV_COOKIE_NAME,
  exchangeManifestCode,
  sealActiveAppMetaCookie,
  sealOneTimeEnvCookie,
} from '@/lib/db/githubManifest';
import { getAppUrl } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderManifestErrorHtml(message: string, returnUrl: string): string {
  const safeMsg = escapeHtml(message);
  const safeReturnUrl = escapeHtml(returnUrl);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>GitHub App Setup Failed · Drafting Docs</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #F9FAFB; color: #1D1F20; margin: 0; padding: 40px 16px; }
      .card { max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 14px; padding: 28px; }
      h1 { font-size: 20px; margin: 0 0 10px; }
      p { font-size: 14px; line-height: 1.6; color: #404041; margin: 0 0 18px; }
      .err { background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; padding: 12px 14px; border-radius: 10px; font-size: 13px; margin-bottom: 18px; }
      a.btn { display: inline-flex; align-items: center; height: 40px; padding: 0 16px; background: #F38020; color: #1D1F20; font-weight: 600; font-size: 13px; border-radius: 10px; text-decoration: none; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>GitHub App Manifest Conversion Failed</h1>
      <div class="err">${safeMsg}</div>
      <p>Return to Admin Setup and run the Create GitHub App flow again.</p>
      <a class="btn" href="${safeReturnUrl}">Back to Admin Setup</a>
    </main>
  </body>
</html>`;
}

export async function GET(request: NextRequest) {
  const returnUrl = `${getAppUrl(request.headers)}/admin`;
  const code = request.nextUrl.searchParams.get('code')?.trim();

  if (!code) {
    return new NextResponse(
      renderManifestErrorHtml('Missing temporary "code" parameter from GitHub.', returnUrl),
      {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      }
    );
  }

  try {
    // Zero-DB, Zero-Disk, No-Private-Key: exchange manifest code for the exact 6 env vars
    const bundle = await exchangeManifestCode(code);
    const sealedOneTime = sealOneTimeEnvCookie(bundle);
    const signedActiveMeta = sealActiveAppMetaCookie({
      appId: bundle.GITHUB_APP_ID,
      appSlug: bundle.GITHUB_APP_SLUG,
      appName: bundle.appName,
      org: bundle.org,
    });

    // Forward user to GitHub repository installation screen; setup_url returns to /admin
    const installUrl = buildGitHubAppInstallUrl(bundle.GITHUB_APP_SLUG);
    const response = NextResponse.redirect(installUrl, {
      headers: { 'Cache-Control': 'no-store' },
    });

    response.cookies.set(ONE_TIME_ENV_COOKIE_NAME, sealedOneTime, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 300, // 5-minute TTL strictly across the install redirect
    });

    response.cookies.set(ACTIVE_APP_META_COOKIE_NAME, signedActiveMeta, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });

    response.cookies.set(APP_DISCONNECTED_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 0,
    });

    return response;
  } catch (err) {
    return new NextResponse(
      renderManifestErrorHtml(
        err instanceof Error ? err.message : 'Failed to convert GitHub App manifest code.',
        returnUrl
      ),
      {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      }
    );
  }
}
