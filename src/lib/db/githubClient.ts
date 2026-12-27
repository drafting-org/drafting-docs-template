import type {
  GitHubBranchItem,
  GitHubCommitResult,
  GitHubPullRequestResult,
  GitHubRepoListItem,
  GitHubUserProfile,
} from '@/lib/core/githubTypes';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const USER_AGENT = 'Drafting-Docs-Studio';

function authHeaders(userAccessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${userAccessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function encodeRepoPath(filePath: string): string {
  return filePath
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Exchanges a GitHub OAuth authorization code for a User OAuth access_token.
 * Pure TypeScript, zero private keys, zero JWT signing.
 */
export async function exchangeOAuthCodeForToken(params: {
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
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });

  const raw = await tokenResp.text();
  let tokenData: { access_token?: string; error?: string; error_description?: string } = {};
  try {
    tokenData = raw ? (JSON.parse(raw) as typeof tokenData) : {};
  } catch {
    throw new Error(`GitHub returned a non-JSON response (HTTP ${tokenResp.status}).`);
  }

  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || 'GitHub OAuth token exchange failed.'
    );
  }

  return { accessToken: tokenData.access_token };
}

export async function fetchAuthenticatedUser(
  userAccessToken: string
): Promise<GitHubUserProfile> {
  const res = await fetch(`${GITHUB_API_BASE}/user`, {
    headers: authHeaders(userAccessToken),
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch GitHub user profile (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    login?: string;
    name?: string;
    avatar_url?: string;
  };

  return {
    login: data.login || 'github-user',
    name: data.name || data.login || 'GitHub User',
    avatarUrl: data.avatar_url || '',
  };
}

interface RawRepoRow {
  full_name?: string;
  name?: string;
  owner?: { login?: string };
  private?: boolean;
  default_branch?: string;
  pushed_at?: string;
  permissions?: { push?: boolean };
}

function mapRepoRows(rows: RawRepoRow[]): GitHubRepoListItem[] {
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

export async function listAccessibleRepositories(
  userAccessToken: string
): Promise<GitHubRepoListItem[]> {
  if (!userAccessToken) return [];
  const headers = authHeaders(userAccessToken);

  try {
    const instRes = await fetch(`${GITHUB_API_BASE}/user/installations?per_page=50`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });

    if (instRes.ok) {
      const instJson = (await instRes.json()) as {
        installations?: Array<{ id?: number }>;
      };
      const installations = Array.isArray(instJson.installations) ? instJson.installations : [];
      if (installations.length > 0) {
        const buckets = await Promise.all(
          installations
            .filter((inst) => typeof inst.id === 'number')
            .slice(0, 10)
            .map(async (inst) => {
              const repoRes = await fetch(
                `${GITHUB_API_BASE}/user/installations/${inst.id}/repositories?per_page=100`,
                { headers, cache: 'no-store', signal: AbortSignal.timeout(7000) }
              );
              if (!repoRes.ok) return [];
              const body = (await repoRes.json()) as { repositories?: RawRepoRow[] };
              return Array.isArray(body.repositories) ? mapRepoRows(body.repositories) : [];
            })
        );
        const deduped = new Map<string, GitHubRepoListItem>();
        for (const list of buckets) {
          for (const repo of list) deduped.set(repo.fullName, repo);
        }
        if (deduped.size > 0) return Array.from(deduped.values());
      }
    }
  } catch {
    // Fall back to /user/repos
  }

  const res = await fetch(
    `${GITHUB_API_BASE}/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member`,
    { headers, cache: 'no-store', signal: AbortSignal.timeout(8000) }
  );

  if (!res.ok) {
    throw new Error(`GitHub returned HTTP ${res.status} while listing repositories.`);
  }

  const rows = (await res.json()) as RawRepoRow[];
  return Array.isArray(rows) ? mapRepoRows(rows) : [];
}

export async function listRepositoryBranches(
  userAccessToken: string,
  repo: string
): Promise<GitHubBranchItem[]> {
  const res = await fetch(`${GITHUB_API_BASE}/repos/${repo}/branches?per_page=100`, {
    headers: authHeaders(userAccessToken),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`Failed to list branches for ${repo} (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as Array<{
    name: string;
    protected?: boolean;
    commit?: { sha?: string };
  }>;

  return data.map((b) => ({
    name: b.name,
    sha: b.commit?.sha || '',
    protected: Boolean(b.protected),
  }));
}

export async function createBranch(
  userAccessToken: string,
  repo: string,
  newBranch: string,
  baseBranch: string
): Promise<GitHubBranchItem> {
  const headers = authHeaders(userAccessToken);
  const refRes = await fetch(
    `${GITHUB_API_BASE}/repos/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
    { headers, cache: 'no-store', signal: AbortSignal.timeout(8000) }
  );
  if (!refRes.ok) {
    throw new Error(`Base branch "${baseBranch}" not found (HTTP ${refRes.status}).`);
  }
  const refJson = (await refRes.json()) as { object?: { sha?: string } };
  const baseSha = refJson.object?.sha;
  if (!baseSha) {
    throw new Error(`Could not resolve commit SHA for "${baseBranch}".`);
  }

  const createRes = await fetch(`${GITHUB_API_BASE}/repos/${repo}/git/refs`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref: `refs/heads/${newBranch}`,
      sha: baseSha,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });

  if (!createRes.ok) {
    const err = (await createRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Failed to create branch "${newBranch}" (HTTP ${createRes.status}).`);
  }

  return { name: newBranch, sha: baseSha, protected: false };
}

export async function commitFile(
  userAccessToken: string,
  repo: string,
  params: {
    branch: string;
    path: string;
    content: string;
    message: string;
    sha?: string;
  }
): Promise<GitHubCommitResult> {
  const headers = authHeaders(userAccessToken);
  const encodedPath = encodeRepoPath(params.path);

  let sha = params.sha;
  if (!sha) {
    const existingRes = await fetch(
      `${GITHUB_API_BASE}/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(params.branch)}`,
      { headers, cache: 'no-store', signal: AbortSignal.timeout(7000) }
    );
    if (existingRes.ok) {
      const existing = (await existingRes.json()) as { sha?: string };
      sha = existing.sha;
    }
  }

  const putRes = await fetch(`${GITHUB_API_BASE}/repos/${repo}/contents/${encodedPath}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      content: Buffer.from(params.content, 'utf8').toString('base64'),
      branch: params.branch,
      ...(sha ? { sha } : {}),
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });

  if (!putRes.ok) {
    const err = (await putRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `GitHub commit failed (HTTP ${putRes.status}).`);
  }

  const json = (await putRes.json()) as {
    commit?: { sha?: string; html_url?: string; message?: string };
  };
  const commitSha = json.commit?.sha || '';

  return {
    sha: commitSha,
    shortSha: commitSha.slice(0, 7),
    htmlUrl: json.commit?.html_url || `https://github.com/${repo}/commits/${encodeURIComponent(params.branch)}`,
    message: json.commit?.message || params.message,
    branch: params.branch,
  };
}

export async function createPullRequest(
  userAccessToken: string,
  repo: string,
  params: {
    title: string;
    body?: string;
    head: string;
    base: string;
  }
): Promise<GitHubPullRequestResult> {
  const res = await fetch(`${GITHUB_API_BASE}/repos/${repo}/pulls`, {
    method: 'POST',
    headers: { ...authHeaders(userAccessToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: params.title,
      body: params.body || '',
      head: params.head,
      base: params.base,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || `Failed to create Pull Request (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    number: number;
    title: string;
    html_url: string;
    state: 'open' | 'closed';
  };

  return {
    number: data.number,
    title: data.title,
    htmlUrl: data.html_url,
    state: data.state,
    head: params.head,
    base: params.base,
  };
}
