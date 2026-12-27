import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { normalizeRepoIdentifier, type GitHubAccountProfile } from '@/lib/core/github-sync';
import { decryptCookiePayload, encryptCookiePayload } from '@/lib/db/cryptoCookie';
import { getResolvedGitHubAppSecrets } from '@/lib/db/githubManifest';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

export interface OAuthSessionData {
  accessToken: string;
  user: GitHubAccountProfile;
  expiresAt: number;
}

export interface OAuthRepoConfig {
  repository: string;
  branch: string;
  contentDir: string;
  autoRebuild: boolean;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, OAuthSessionData>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__oauthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';
export const REPO_CONFIG_COOKIE_NAME = 'oauth_repo_config';

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function sealJson(payload: unknown): string {
  return encryptCookiePayload(payload, { namespace: 'oauth-session' });
}

function unsealJson<T>(sealed: string | undefined): T | null {
  return decryptCookiePayload<T>(sealed, { namespace: 'oauth-session' });
}

export function getAppUrl(fallbackHeaders?: Headers): string {
  const appUrl = process.env['APP_URL']?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    return appUrl.replace(/\/+$/, '');
  }

  const publicSiteUrl = process.env['NEXT_PUBLIC_SITE_URL']?.trim();
  if (publicSiteUrl) {
    const normalized = /^https?:\/\//i.test(publicSiteUrl)
      ? publicSiteUrl
      : `https://${publicSiteUrl}`;
    return normalized.replace(/\/+$/, '');
  }

  const vercelProd = process.env['VERCEL_PROJECT_PRODUCTION_URL']?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }

  const vercelUrl = process.env['VERCEL_URL']?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }

  if (fallbackHeaders) {
    const forwardedHost = fallbackHeaders.get('x-forwarded-host')?.split(',')[0]?.trim();
    const forwardedProto = fallbackHeaders.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    if (forwardedHost) {
      return `${forwardedProto}://${forwardedHost}`.replace(/\/+$/, '');
    }
    const host = fallbackHeaders.get('host')?.trim();
    if (host) {
      const proto = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }

  return 'http://localhost:3000';
}

export function getExpectedOrigin(fallbackHeaders?: Headers): string {
  return new URL(getAppUrl(fallbackHeaders)).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined | null,
  requestHeaders?: Headers
): boolean {
  if (!originHeader) return false;
  const appUrl = process.env['APP_URL']?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      if (originHeader === new URL(appUrl.replace(/\/+$/, '')).origin) {
        return true;
      }
    } catch {
      // Ignore malformed APP_URL and fall back to request headers
    }
  }

  if (originHeader === getExpectedOrigin(requestHeaders)) return true;

  if (requestHeaders) {
    const forwardedHost = requestHeaders.get('x-forwarded-host')?.split(',')[0]?.trim();
    const forwardedProto = requestHeaders.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    if (
      forwardedHost &&
      (originHeader === `${forwardedProto}://${forwardedHost}` ||
        originHeader === `https://${forwardedHost}` ||
        originHeader === `http://${forwardedHost}`)
    ) {
      return true;
    }
    const host = requestHeaders.get('host')?.trim();
    if (host && (originHeader === `https://${host}` || originHeader === `http://${host}`)) {
      return true;
    }
  }
  return false;
}

export function requireSameOriginForCookieMutation(request: NextRequest): NextResponse | null {
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!hasSessionCookie) return null;
  const origin = request.headers.get('origin');
  if (!isAllowedRequestOrigin(origin, request.headers)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }
  return null;
}

export function getRedirectUri(callbackPath = '/auth/callback', fallbackHeaders?: Headers): string {
  return `${getAppUrl(fallbackHeaders)}${callbackPath}`;
}

export function isGitHubOAuthConfigured(disconnectedCookie?: string): boolean {
  const resolved = getResolvedGitHubAppSecrets(disconnectedCookie);
  return Boolean(resolved.clientId && resolved.clientSecret);
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const nonce = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + STATE_TTL_MS;
  const nonceHash = sha256Hex(nonce);
  const state = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, { nonceHash, expiresAt });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function saveOAuthSession(data: Omit<OAuthSessionData, 'expiresAt'>): string {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const fullData: OAuthSessionData = { ...data, expiresAt };

  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const sessionId = crypto.randomBytes(24).toString('hex');
  sessions.set(sessionId, fullData);

  // Return sealed envelope containing both sessionId & encrypted token so both
  // globalThis map and stateless serverless deployments work seamlessly.
  return sealJson({ sid: sessionId, ...fullData });
}

export function readOAuthSession(cookieValue: string | undefined): OAuthSessionData | null {
  if (!cookieValue) return null;

  const unsealed = unsealJson<OAuthSessionData & { sid?: string }>(cookieValue);
  if (unsealed) {
    if (unsealed.expiresAt <= Date.now()) {
      if (unsealed.sid) sessions.delete(unsealed.sid);
      return null;
    }
    if (unsealed.sid && !sessions.has(unsealed.sid)) {
      sessions.set(unsealed.sid, {
        accessToken: unsealed.accessToken,
        user: unsealed.user,
        expiresAt: unsealed.expiresAt,
      });
    }
    return {
      accessToken: unsealed.accessToken,
      user: unsealed.user,
      expiresAt: unsealed.expiresAt,
    };
  }

  // Fallback direct sessionId lookup
  const mem = sessions.get(cookieValue);
  if (!mem) return null;
  if (mem.expiresAt <= Date.now()) {
    sessions.delete(cookieValue);
    return null;
  }
  return mem;
}

export function deleteOAuthSession(cookieValue: string | undefined): void {
  if (!cookieValue) return;
  const unsealed = unsealJson<{ sid?: string }>(cookieValue);
  if (unsealed?.sid) sessions.delete(unsealed.sid);
  sessions.delete(cookieValue);
}

export function encodeRepoConfigCookie(config: OAuthRepoConfig): string {
  return sealJson({
    repository: normalizeRepoIdentifier(config.repository),
    branch: config.branch.trim() || 'main',
    contentDir: config.contentDir.trim() || '/content/docs',
    autoRebuild: Boolean(config.autoRebuild),
  });
}

export function decodeRepoConfigCookie(cookieValue: string | undefined): OAuthRepoConfig | null {
  const data = unsealJson<Partial<OAuthRepoConfig>>(cookieValue);
  if (!data || !data.repository) return null;
  const repository = normalizeRepoIdentifier(data.repository);
  if (!repository || !repository.includes('/')) return null;
  return {
    repository,
    branch: (data.branch || 'main').trim() || 'main',
    contentDir: (data.contentDir || '/content/docs').trim() || '/content/docs',
    autoRebuild: data.autoRebuild !== false,
  };
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  redirectPath = '/admin'
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeRedirect = JSON.stringify(redirectPath).replace(/</g, '\\u003c');
  const statusText = success
    ? 'GitHub connected successfully. This window will close automatically.'
    : 'GitHub connection failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GitHub OAuth Callback</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 24px; color: #1d1f20;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = ${safeRedirect};
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
