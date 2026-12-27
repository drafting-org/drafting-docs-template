import crypto from 'node:crypto';
import {
  type GitHubActiveAppMeta,
  type GitHubAppConfig,
  type GitHubAppEnvVarStatus,
  type GitHubLiveVerificationResult,
  type GitHubManifestConversionResponse,
  type GitHubOneTimeEnvBundle,
} from '@/lib/core/githubTypes';
import {
  decryptCookiePayload,
  encryptCookiePayload,
  generateSessionSecretHex,
} from '@/lib/db/cryptoCookie';

export const ONE_TIME_ENV_COOKIE_NAME = 'drafting_gh_manifest_once';
export const ACTIVE_APP_META_COOKIE_NAME = 'drafting_gh_app_meta';
export const APP_DISCONNECTED_COOKIE_NAME = 'drafting_gh_app_disconnected';

const ONE_TIME_COOKIE_TTL_MS = 5 * 60 * 1000; // 5 minutes across GitHub install redirect
const MANIFEST_COOKIE_NS = 'manifest-once';
const ACTIVE_META_COOKIE_NS = 'app-meta';

function maskValue(value: string, isSecret: boolean): string {
  const trimmed = value.trim();
  if (!trimmed) return 'Not added yet';
  if (!isSecret) return trimmed;
  const tail = trimmed.length >= 4 ? trimmed.slice(-4) : '••••';
  return `••••••••••••${tail}`;
}

function readProcessEnvSecrets() {
  return {
    appId: process.env['GITHUB_APP_ID']?.trim() || '',
    appSlug: process.env['GITHUB_APP_SLUG']?.trim() || '',
    clientId: process.env['GITHUB_CLIENT_ID']?.trim() || '',
    clientSecret: process.env['GITHUB_CLIENT_SECRET']?.trim() || '',
    webhookSecret: process.env['GITHUB_WEBHOOK_SECRET']?.trim() || '',
    sessionSecret: process.env['SESSION_SECRET']?.trim() || '',
    org: process.env['GITHUB_APP_ORG']?.trim() || '',
  };
}

export interface ResolvedGitHubAppSecrets {
  appId: string;
  appSlug: string;
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  sessionSecret: string;
  org: string;
  envInProcess: boolean;
}

export function getResolvedGitHubAppSecrets(
  disconnectedCookie?: string
): ResolvedGitHubAppSecrets {
  const env = readProcessEnvSecrets();
  const envInProcess = Boolean(env.appSlug || (env.clientId && env.clientSecret));

  if (disconnectedCookie === '1') {
    return {
      appId: '',
      appSlug: '',
      clientId: '',
      clientSecret: '',
      webhookSecret: '',
      sessionSecret: '',
      org: '',
      envInProcess,
    };
  }

  return {
    ...env,
    envInProcess,
  };
}

export function sealActiveAppMetaCookie(meta: GitHubActiveAppMeta): string {
  const cleanRepo = (meta.repository || '').trim().replace(/^\/+|\/+$/g, '');
  const sanitized: GitHubActiveAppMeta = {
    appId: meta.appId.trim().replace(/[^\d]/g, ''),
    appSlug: meta.appSlug.trim().replace(/[^a-zA-Z0-9-]/g, ''),
    appName: meta.appName?.trim() || undefined,
    org: meta.org?.trim() || undefined,
    installationId: (meta.installationId || '').trim().replace(/[^\d]/g, '') || undefined,
    repository: cleanRepo.includes('/') ? cleanRepo : undefined,
    defaultBranch: (meta.defaultBranch || '').trim() || undefined,
  };
  return encryptCookiePayload(sanitized, {
    namespace: ACTIVE_META_COOKIE_NS,
    ttlMs: 30 * 24 * 60 * 60 * 1000,
  });
}

export function unsealActiveAppMetaCookie(
  cookieValue: string | undefined
): GitHubActiveAppMeta | null {
  const parsed = decryptCookiePayload<Partial<GitHubActiveAppMeta>>(cookieValue, {
    namespace: ACTIVE_META_COOKIE_NS,
  });
  if (!parsed) return null;
  const cleanSlug = (parsed.appSlug || '').trim().replace(/[^a-zA-Z0-9-]/g, '');
  if (!cleanSlug) return null;
  const cleanRepo = (parsed.repository || '').trim().replace(/^\/+|\/+$/g, '');
  return {
    appId: (parsed.appId || '').trim().replace(/[^\d]/g, ''),
    appSlug: cleanSlug,
    appName: parsed.appName?.trim() || undefined,
    org: parsed.org?.trim() || undefined,
    installationId: (parsed.installationId || '').trim().replace(/[^\d]/g, '') || undefined,
    repository: cleanRepo.includes('/') ? cleanRepo : undefined,
    defaultBranch: parsed.defaultBranch?.trim() || undefined,
  };
}

export function getGitHubAppConfig(
  disconnectedCookie?: string,
  activeMetaCookie?: string,
  persistedMeta?: GitHubActiveAppMeta | null
): GitHubAppConfig {
  const resolved = getResolvedGitHubAppSecrets(disconnectedCookie);
  const cookieMeta =
    disconnectedCookie === '1' ? null : unsealActiveAppMetaCookie(activeMetaCookie);
  const fallbackMeta =
    disconnectedCookie === '1' ? null : persistedMeta?.appSlug ? persistedMeta : null;
  const activeMeta = cookieMeta || fallbackMeta;

  const envVars: GitHubAppEnvVarStatus[] = [
    {
      key: 'GITHUB_APP_ID',
      label: 'GitHub App ID',
      configured: Boolean(resolved.appId),
      isSecret: false,
      source: resolved.appId ? 'env' : 'missing',
      preview: maskValue(resolved.appId, false),
    },
    {
      key: 'GITHUB_APP_SLUG',
      label: 'GitHub App Slug',
      configured: Boolean(resolved.appSlug),
      isSecret: false,
      source: resolved.appSlug ? 'env' : 'missing',
      preview: maskValue(resolved.appSlug, false),
    },
    {
      key: 'GITHUB_CLIENT_ID',
      label: 'App Client ID',
      configured: Boolean(resolved.clientId),
      isSecret: false,
      source: resolved.clientId ? 'env' : 'missing',
      preview: maskValue(resolved.clientId, false),
    },
    {
      key: 'GITHUB_CLIENT_SECRET',
      label: 'App Client Secret',
      configured: Boolean(resolved.clientSecret),
      isSecret: true,
      source: resolved.clientSecret ? 'env' : 'missing',
      preview: maskValue(resolved.clientSecret, true),
    },
    {
      key: 'GITHUB_WEBHOOK_SECRET',
      label: 'Webhook Secret',
      configured: Boolean(resolved.webhookSecret),
      isSecret: true,
      source: resolved.webhookSecret ? 'env' : 'missing',
      preview: maskValue(resolved.webhookSecret, true),
    },
    {
      key: 'SESSION_SECRET',
      label: 'Session Encryption Secret',
      configured: Boolean(resolved.sessionSecret),
      isSecret: true,
      source: resolved.sessionSecret ? 'env' : 'missing',
      preview: maskValue(resolved.sessionSecret, true),
    },
  ];

  const effectiveSlug = resolved.appSlug || activeMeta?.appSlug || '';
  const effectiveId = resolved.appId || activeMeta?.appId || '';
  const effectiveName = activeMeta?.appName || resolved.appSlug || activeMeta?.appSlug || '';
  const effectiveOrg = resolved.org || activeMeta?.org || '';
  const effectiveInstallationId =
    cookieMeta?.installationId || fallbackMeta?.installationId || '';
  const effectiveRepository = cookieMeta?.repository || fallbackMeta?.repository || '';
  const effectiveBranch = cookieMeta?.defaultBranch || fallbackMeta?.defaultBranch || 'main';

  const configured = Boolean(
    effectiveSlug || effectiveId || (resolved.clientId && resolved.clientSecret)
  );

  return {
    configured,
    envInProcess: resolved.envInProcess,
    appId: effectiveId,
    appSlug: effectiveSlug,
    appName: effectiveName,
    clientId: resolved.clientId,
    org: effectiveOrg,
    installationId: effectiveInstallationId,
    installedRepository: effectiveRepository,
    installedBranch: effectiveBranch,
    hasClientSecret: Boolean(resolved.clientSecret),
    hasWebhookSecret: Boolean(resolved.webhookSecret),
    hasSessionSecret: Boolean(resolved.sessionSecret),
    envVars,
  };
}

export async function verifyGitHubAppLive(params: {
  appId: string;
  appSlug: string;
  clientId: string;
  hasClientSecret: boolean;
  hasWebhookSecret: boolean;
  oauthConnected: boolean;
  repoConnected: boolean;
}): Promise<GitHubLiveVerificationResult> {
  const checkedAt = new Date().toISOString();
  const cleanSlug = params.appSlug.trim().replace(/[^a-zA-Z0-9-]/g, '');

  if (!cleanSlug) {
    return {
      appVerified: false,
      appName: '',
      appSlug: '',
      appHtmlUrl: '',
      oauthConnected: params.oauthConnected,
      repoConnected: params.repoConnected,
      statusMessage: 'GITHUB_APP_SLUG is not configured in host environment variables.',
      checkedAt,
      latencyMs: null,
    };
  }

  const startedAt = Date.now();
  try {
    const res = await fetch(`https://api.github.com/apps/${encodeURIComponent(cleanSlug)}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Drafting-Docs-Studio',
      },
      signal: AbortSignal.timeout(6000),
    });
    const latencyMs = Date.now() - startedAt;

    if (res.status === 404) {
      return {
        appVerified: true,
        appName: cleanSlug,
        appSlug: cleanSlug,
        appHtmlUrl: `https://github.com/settings/apps/${encodeURIComponent(cleanSlug)}`,
        oauthConnected: params.oauthConnected,
        repoConnected: params.repoConnected,
        statusMessage: params.oauthConnected
          ? 'Private GitHub App active · Authorized via User OAuth Token.'
          : 'Private GitHub App registered. Click "Login with GitHub" to authorize commits & PRs.',
        checkedAt,
        latencyMs,
      };
    }

    if (!res.ok) {
      return {
        appVerified: false,
        appName: cleanSlug,
        appSlug: cleanSlug,
        appHtmlUrl: `https://github.com/settings/apps/${encodeURIComponent(cleanSlug)}`,
        oauthConnected: params.oauthConnected,
        repoConnected: params.repoConnected,
        statusMessage: `GitHub API returned HTTP ${res.status} while checking @${cleanSlug}.`,
        checkedAt,
        latencyMs,
      };
    }

    const data = (await res.json()) as {
      name?: string;
      slug?: string;
      html_url?: string;
    };

    return {
      appVerified: true,
      appName: data.name || cleanSlug,
      appSlug: data.slug || cleanSlug,
      appHtmlUrl: data.html_url || `https://github.com/settings/apps/${encodeURIComponent(cleanSlug)}`,
      oauthConnected: params.oauthConnected,
      repoConnected: params.repoConnected,
      statusMessage: params.oauthConnected
        ? `Verified live on GitHub (@${data.slug || cleanSlug}) · Signed in via User OAuth.`
        : `Verified live on GitHub (@${data.slug || cleanSlug}). Click "Login with GitHub" to enable commits & PRs.`,
      checkedAt,
      latencyMs,
    };
  } catch {
    return {
      appVerified: false,
      appName: cleanSlug,
      appSlug: cleanSlug,
      appHtmlUrl: `https://github.com/settings/apps/${encodeURIComponent(cleanSlug)}`,
      oauthConnected: params.oauthConnected,
      repoConnected: params.repoConnected,
      statusMessage: 'Could not reach api.github.com to verify the GitHub App.',
      checkedAt,
      latencyMs: null,
    };
  }
}

/**
 * Exchanges GitHub App Manifest conversion code for the exact 6 environment variables.
 * Generates SESSION_SECRET on the fly and discards any private key/PEM immediately.
 */
export async function exchangeManifestCode(code: string): Promise<GitHubOneTimeEnvBundle> {
  const cleanCode = code.trim();
  if (!cleanCode) {
    throw new Error('Missing GitHub App manifest conversion code.');
  }

  const res = await fetch(
    `https://api.github.com/app-manifests/${encodeURIComponent(cleanCode)}/conversions`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Drafting-Docs-Studio',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(
      errBody.message || `GitHub manifest conversion failed with HTTP ${res.status}.`
    );
  }

  const data = (await res.json()) as GitHubManifestConversionResponse;
  if (!data.id || !data.slug || !data.client_id || !data.client_secret) {
    throw new Error('GitHub returned an incomplete GitHub App manifest conversion payload.');
  }

  const org =
    data.owner?.type === 'Organization' && data.owner.login ? data.owner.login : undefined;

  return {
    GITHUB_APP_ID: String(data.id),
    GITHUB_APP_SLUG: data.slug,
    GITHUB_CLIENT_ID: data.client_id,
    GITHUB_CLIENT_SECRET: data.client_secret,
    GITHUB_WEBHOOK_SECRET: data.webhook_secret || generateSessionSecretHex(),
    SESSION_SECRET: generateSessionSecretHex(),
    appName: data.name,
    org,
    createdAt: new Date().toISOString(),
  };
}

export function sealOneTimeEnvCookie(bundle: GitHubOneTimeEnvBundle): string {
  return encryptCookiePayload(bundle, {
    namespace: MANIFEST_COOKIE_NS,
    ttlMs: ONE_TIME_COOKIE_TTL_MS,
  });
}

export function unsealOneTimeEnvCookie(
  sealed: string | undefined
): GitHubOneTimeEnvBundle | null {
  const parsed = decryptCookiePayload<GitHubOneTimeEnvBundle>(sealed, {
    namespace: MANIFEST_COOKIE_NS,
  });
  if (!parsed || !parsed.GITHUB_APP_ID || !parsed.GITHUB_APP_SLUG) {
    return null;
  }
  return {
    GITHUB_APP_ID: parsed.GITHUB_APP_ID,
    GITHUB_APP_SLUG: parsed.GITHUB_APP_SLUG,
    GITHUB_CLIENT_ID: parsed.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: parsed.GITHUB_CLIENT_SECRET,
    GITHUB_WEBHOOK_SECRET: parsed.GITHUB_WEBHOOK_SECRET,
    SESSION_SECRET: parsed.SESSION_SECRET,
    appName: parsed.appName,
    org: parsed.org,
    createdAt: parsed.createdAt,
  };
}

export function verifyGitHubWebhookSignature(
  payload: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=') || !secret) {
    return false;
  }
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex')}`;
  const sigBuf = Buffer.from(signatureHeader, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
