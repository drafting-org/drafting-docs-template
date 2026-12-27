import crypto from 'node:crypto';
import type {
  GitHubRepoListItem,
  GitHubUserProfile,
} from '@/lib/core/githubTypes';
import { createOctokitClient } from '@/lib/db/octokitClient';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';

const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const ADMIN_SESSION_COOKIE_NAME = 'drafting_admin_session';

interface StoredAdminCredential {
  passwordHash: string; // scrypt$saltHex$hashHex
  claimedAt: string;
}

const globalAdminStore = globalThis as typeof globalThis & {
  __draftingAdminSigningKey?: Buffer;
  __draftingClaimedAdminHash?: StoredAdminCredential | null;
};

function getSigningKey(): Buffer {
  const configured = process.env['SESSION_SECRET']?.trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  if (!globalAdminStore.__draftingAdminSigningKey) {
    globalAdminStore.__draftingAdminSigningKey = crypto.randomBytes(32);
  }
  return globalAdminStore.__draftingAdminSigningKey;
}

function hashPasswordWithScrypt(password: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyScryptHash(password: string, encodedHash: string): boolean {
  const parts = encodedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function readClaimedAdminCredential(): Promise<StoredAdminCredential | null> {
  return globalAdminStore.__draftingClaimedAdminHash ?? null;
}

async function writeClaimedAdminCredential(cred: StoredAdminCredential): Promise<void> {
  globalAdminStore.__draftingClaimedAdminHash = cred;
}

export async function getAdminAuthMode(): Promise<'env' | 'claimed' | 'unclaimed'> {
  if (process.env['ADMIN_PASSWORD']?.trim()) {
    return 'env';
  }
  const claimed = await readClaimedAdminCredential();
  return claimed ? 'claimed' : 'unclaimed';
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const candidate = password;
  if (!candidate) return false;

  const envPassword = process.env['ADMIN_PASSWORD']?.trim();
  if (envPassword) {
    return timingSafeCompareStrings(candidate, envPassword);
  }

  const claimed = await readClaimedAdminCredential();
  if (!claimed) return false;
  return verifyScryptHash(candidate, claimed.passwordHash);
}

export async function claimInitialAdminPassword(
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (process.env['ADMIN_PASSWORD']?.trim()) {
    return {
      ok: false,
      error: 'ADMIN_PASSWORD is already set in environment variables. Sign in with that password.',
    };
  }

  const existing = await readClaimedAdminCredential();
  if (existing) {
    return {
      ok: false,
      error: 'Admin password has already been claimed. Please sign in.',
    };
  }

  const trimmed = password.trim();
  if (trimmed.length < 8) {
    return {
      ok: false,
      error: 'Choose an admin password with at least 8 characters.',
    };
  }

  const cred: StoredAdminCredential = {
    passwordHash: hashPasswordWithScrypt(password),
    claimedAt: new Date().toISOString(),
  };
  await writeClaimedAdminCredential(cred);
  return { ok: true };
}

export function createAdminSessionToken(): string {
  const payload = {
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + ADMIN_SESSION_TTL_MS,
    nonce: crypto.randomBytes(12).toString('hex'),
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [body, sig] = parts;
  if (!body || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(body)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function buildGitHubAppAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    state: params.state,
  });
  return `${GITHUB_AUTHORIZE_URL}?${search.toString()}`;
}

export async function exchangeGitHubAppOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<{ accessToken: string }> {
  const tokenResp = await fetch(GITHUB_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
    signal: AbortSignal.timeout(8000),
  });

  const tokenData = (await tokenResp.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || 'GitHub OAuth token exchange failed.'
    );
  }

  return { accessToken: tokenData.access_token };
}

export async function fetchGitHubUserProfile(accessToken: string): Promise<GitHubUserProfile> {
  try {
    const octokit = createOctokitClient(accessToken);
    const { data } = await octokit.rest.users.getAuthenticated();
    return {
      login: data.login || 'github-user',
      name: data.name || data.login || 'GitHub User',
      avatarUrl: data.avatar_url || '',
    };
  } catch {
    return {
      login: 'github-user',
      name: 'GitHub User',
      avatarUrl: '',
    };
  }
}

interface RawGitHubRepoRow {
  full_name?: string;
  name?: string;
  owner?: { login?: string };
  private?: boolean;
  default_branch?: string;
  pushed_at?: string | null;
  permissions?: { push?: boolean };
}

function mapRawRepos(rows: RawGitHubRepoRow[]): GitHubRepoListItem[] {
  return rows
    .filter((row) => Boolean(row.full_name))
    .map((row) => ({
      fullName: row.full_name || '',
      owner: row.owner?.login || (row.full_name || '').split('/')[0] || '',
      name: row.name || (row.full_name || '').split('/')[1] || '',
      isPrivate: Boolean(row.private),
      defaultBranch: row.default_branch || 'main',
      pushedAt: row.pushed_at || '',
      canPush: row.permissions?.push !== false,
    }));
}

export async function listGitHubAppAccessibleRepos(
  accessToken: string
): Promise<GitHubRepoListItem[]> {
  if (!accessToken) return [];
  const octokit = createOctokitClient(accessToken);

  // Prefer GitHub App installation repositories (fine-grained access granted by user)
  try {
    const instRes = await octokit.rest.apps.listInstallationsForAuthenticatedUser({
      per_page: 100,
    });
    const installations = Array.isArray(instRes.data.installations)
      ? instRes.data.installations
      : [];
    if (installations.length > 0) {
      const repoBuckets = await Promise.all(
        installations
          .filter((inst) => typeof inst.id === 'number')
          .slice(0, 10)
          .map(async (inst) => {
            try {
              const body = await octokit.rest.apps.listInstallationReposForAuthenticatedUser({
                installation_id: inst.id,
                per_page: 100,
              });
              return Array.isArray(body.data.repositories)
                ? mapRawRepos(body.data.repositories)
                : [];
            } catch {
              return [];
            }
          })
      );

      const deduped = new Map<string, GitHubRepoListItem>();
      for (const list of repoBuckets) {
        for (const repo of list) {
          deduped.set(repo.fullName, repo);
        }
      }
      if (deduped.size > 0) {
        return Array.from(deduped.values());
      }
    }
  } catch {
    // Fall through to listForAuthenticatedUser
  }

  // Fallback for PAT / classic OAuth tokens
  const res = await octokit.rest.repos.listForAuthenticatedUser({
    sort: 'updated',
    per_page: 100,
    affiliation: 'owner,collaborator,organization_member',
  });
  return Array.isArray(res.data) ? mapRawRepos(res.data) : [];
}
