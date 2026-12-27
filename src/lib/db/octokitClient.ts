import { Octokit } from 'octokit';

const REPO_SLUG_RE = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;

export interface ParsedGitHubRepo {
  fullName: string;
  owner: string;
  repo: string;
}

export interface RepoMetadataStats {
  fullName: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  stars: number;
  forks: number;
  openIssues: number;
  sizeKb: number;
  language?: string;
  pushedAt?: string;
  openPulls?: number;
  branchesCount?: number;
}

export function parseGitHubRepo(repository: string): ParsedGitHubRepo {
  const clean = repository.trim().replace(/^\/+|\/+$/g, '');
  if (!REPO_SLUG_RE.test(clean)) {
    throw new Error('Invalid GitHub repository slug. Expected owner/repo.');
  }
  const [owner, repo] = clean.split('/');
  return { fullName: clean, owner, repo };
}

export function createOctokitClient(token?: string): Octokit {
  const trimmed = token?.trim();
  return new Octokit({
    ...(trimmed ? { auth: trimmed } : {}),
    userAgent: 'Drafting-Docs-Studio/1.0',
    request: {
      timeout: 9000,
    },
  });
}

export function parseLastPageFromLinkHeader(linkHeader: string | undefined): number | null {
  if (!linkHeader) return null;
  const parts = linkHeader.split(',');
  for (const part of parts) {
    if (!part.includes('rel="last"')) continue;
    const match = /[?&]page=(\d+)/.exec(part);
    if (match?.[1]) {
      const value = Number.parseInt(match[1], 10);
      if (Number.isFinite(value) && value >= 0) return value;
    }
  }
  return null;
}

export async function countCommitsViaOctokit(params: {
  token?: string;
  repository: string;
  branch: string;
}): Promise<number | null> {
  try {
    const { owner, repo } = parseGitHubRepo(params.repository);
    const octokit = createOctokitClient(params.token);
    const res = await octokit.rest.repos.listCommits({
      owner,
      repo,
      sha: params.branch.trim() || undefined,
      per_page: 1,
      page: 1,
    });
    const lastPage = parseLastPageFromLinkHeader(res.headers.link);
    if (lastPage !== null) return lastPage;
    return Array.isArray(res.data) ? res.data.length : 0;
  } catch (err) {
    const status = (err as { status?: number }).status;
    // Empty repository returns 409 Conflict from GitHub commits API
    if (status === 409) return 0;
    return null;
  }
}

export async function countOpenPullsViaOctokit(params: {
  token?: string;
  repository: string;
}): Promise<number | null> {
  try {
    const { owner, repo } = parseGitHubRepo(params.repository);
    const octokit = createOctokitClient(params.token);
    const res = await octokit.rest.pulls.list({
      owner,
      repo,
      state: 'open',
      per_page: 1,
      page: 1,
    });
    const lastPage = parseLastPageFromLinkHeader(res.headers.link);
    if (lastPage !== null) return lastPage;
    return Array.isArray(res.data) ? res.data.length : 0;
  } catch {
    return null;
  }
}

export async function fetchRepoStatsViaOctokit(params: {
  token?: string;
  repository: string;
}): Promise<RepoMetadataStats | null> {
  try {
    const { owner, repo, fullName } = parseGitHubRepo(params.repository);
    const octokit = createOctokitClient(params.token);
    const [repoRes, openPulls, branchesRes] = await Promise.all([
      octokit.rest.repos.get({ owner, repo }),
      countOpenPullsViaOctokit(params),
      octokit.rest.repos.listBranches({ owner, repo, per_page: 100 }).catch(() => null),
    ]);
    const data = repoRes.data;
    return {
      fullName: data.full_name || fullName,
      defaultBranch: data.default_branch || 'main',
      visibility: data.private ? 'private' : 'public',
      stars: data.stargazers_count ?? 0,
      forks: data.forks_count ?? 0,
      openIssues: Math.max(0, (data.open_issues_count ?? 0) - (openPulls ?? 0)),
      sizeKb: data.size ?? 0,
      language: data.language || undefined,
      pushedAt: data.pushed_at || undefined,
      openPulls: openPulls ?? undefined,
      branchesCount: branchesRes ? branchesRes.data.length : undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchGitHubContributorsViaOctokit(params: {
  token?: string;
  repository: string;
}): Promise<Array<{ login: string; avatarUrl: string; contributions: number }>> {
  try {
    const { owner, repo } = parseGitHubRepo(params.repository);
    const octokit = createOctokitClient(params.token);
    const res = await octokit.rest.repos.listContributors({
      owner,
      repo,
      per_page: 30,
    });
    if (!Array.isArray(res.data)) return [];
    return res.data
      .filter((item) => Boolean(item.login))
      .map((item) => ({
        login: item.login || 'contributor',
        avatarUrl: item.avatar_url || '',
        contributions: item.contributions ?? 0,
      }));
  } catch {
    return [];
  }
}

export interface FileCommitAuthorInfo {
  author: string;
  login?: string;
  avatarUrl?: string;
  date?: string;
}

export async function fetchFileAuthorsViaOctokit(params: {
  token?: string;
  repository: string;
  branch: string;
  filePaths: string[];
}): Promise<Map<string, FileCommitAuthorInfo>> {
  const result = new Map<string, FileCommitAuthorInfo>();
  if (params.filePaths.length === 0) return result;
  try {
    const { owner, repo } = parseGitHubRepo(params.repository);
    const octokit = createOctokitClient(params.token);
    const targets = params.filePaths.slice(0, 40);
    const batchSize = 6;
    for (let i = 0; i < targets.length; i += batchSize) {
      const slice = targets.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (filePath) => {
          try {
            const res = await octokit.rest.repos.listCommits({
              owner,
              repo,
              sha: params.branch.trim() || undefined,
              path: filePath,
              per_page: 1,
            });
            const latest = res.data[0];
            if (!latest) return;
            const login = latest.author?.login || undefined;
            const name =
              latest.commit?.author?.name?.trim() || login || latest.commit?.committer?.name?.trim();
            if (!name) return;
            result.set(filePath, {
              author: login || name,
              login,
              avatarUrl: latest.author?.avatar_url || undefined,
              date: latest.commit?.author?.date || undefined,
            });
          } catch {
            // Skip individual path lookup errors
          }
        })
      );
    }
  } catch {
    // Return partial/empty map on repo-level error
  }
  return result;
}

