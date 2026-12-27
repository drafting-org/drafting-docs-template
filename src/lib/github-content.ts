import type { GitHubRepoOption } from '@/lib/core/github-sync';
import {
  parseUnifiedPatchToDiff,
  type VcsBranch,
  type VcsCommit,
  type VcsFileChange,
  type VcsPullRequest,
} from '@/lib/core/versionControl';
import { listGitHubAppAccessibleRepos } from '@/lib/db/githubAuth';
import {
  countCommitsViaOctokit,
  countOpenPullsViaOctokit,
  createOctokitClient,
  parseGitHubRepo,
} from '@/lib/db/octokitClient';

function sanitizeRepoFilePath(filePath: string): string {
  const clean = filePath.replace(/^\/+|\/+$/g, '');
  if (!clean || clean.includes('..')) {
    throw new Error('Invalid repository file path.');
  }
  return clean;
}

export interface GitHubTreeBlob {
  path: string;
  type: 'blob' | 'tree';
  sha: string;
  size: number;
}

export interface GitHubFileData {
  sha: string;
  size: number;
  buffer: Buffer;
  text: string;
}

export { countCommitsViaOctokit, countOpenPullsViaOctokit };

export async function listUserRepositories(token: string): Promise<GitHubRepoOption[]> {
  return listGitHubAppAccessibleRepos(token);
}

export async function listRepositoryBranches(token: string, repository: string): Promise<string[]> {
  const { owner, repo } = parseGitHubRepo(repository);
  const octokit = createOctokitClient(token);
  try {
    const res = await octokit.rest.repos.listBranches({
      owner,
      repo,
      per_page: 100,
    });
    return res.data.map((row) => row.name).filter(Boolean);
  } catch {
    return [];
  }
}

export async function listRepositoryBranchesDetailed(
  token: string | undefined,
  repository: string,
  defaultBranch = 'main'
): Promise<VcsBranch[]> {
  const { owner, repo } = parseGitHubRepo(repository);
  const octokit = createOctokitClient(token);
  try {
    const res = await octokit.rest.repos.listBranches({
      owner,
      repo,
      per_page: 100,
    });
    return res.data
      .filter((row) => Boolean(row.name))
      .map((row) => ({
        name: row.name,
        sha: row.commit?.sha || '',
        isDefault: row.name === defaultBranch,
        isProtected: Boolean(row.protected),
      }));
  } catch {
    return [];
  }
}

export async function createGitHubBranch(params: {
  token: string;
  repository: string;
  newBranch: string;
  fromBranch: string;
}): Promise<VcsBranch> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const fromBranch = params.fromBranch.trim() || 'main';
  const newBranch = params.newBranch.trim();
  if (!newBranch || newBranch.includes('..') || /\s/.test(newBranch)) {
    throw new Error('Invalid branch name.');
  }

  const octokit = createOctokitClient(params.token);
  const refRes = await octokit.rest.git.getRef({
    owner,
    repo,
    ref: `heads/${fromBranch}`,
  });
  const baseSha = refRes.data.object?.sha;
  if (!baseSha) {
    throw new Error(`Base branch "${fromBranch}" has no commit SHA.`);
  }

  try {
    await octokit.rest.git.createRef({
      owner,
      repo,
      ref: `refs/heads/${newBranch}`,
      sha: baseSha,
    });
  } catch (err) {
    const msg = (err as Error)?.message || `Failed to create branch "${newBranch}".`;
    throw new Error(msg);
  }

  return {
    name: newBranch,
    sha: baseSha,
    isDefault: false,
    baseBranch: fromBranch,
    createdAt: new Date().toISOString(),
  };
}

export async function listGitHubTreeBlobs(params: {
  token?: string;
  repository: string;
  branch: string;
}): Promise<GitHubTreeBlob[]> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const branch = params.branch.trim() || 'main';
  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: branch,
      recursive: '1',
    });
    if (!Array.isArray(res.data.tree)) return [];
    return res.data.tree
      .filter((entry) => Boolean(entry.path) && (entry.type === 'blob' || entry.type === 'tree'))
      .map((entry) => ({
        path: entry.path || '',
        type: entry.type === 'tree' ? 'tree' : 'blob',
        sha: entry.sha || '',
        size: typeof entry.size === 'number' ? entry.size : 0,
      }));
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 404 || status === 409) {
      return [];
    }
    throw new Error(`Failed to read repository tree (HTTP ${status ?? 'error'}).`);
  }
}

export async function readGitHubFile(params: {
  token?: string;
  repository: string;
  branch: string;
  filePath: string;
}): Promise<GitHubFileData | null> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const cleanPath = sanitizeRepoFilePath(params.filePath);
  const branch = params.branch.trim() || 'main';
  const octokit = createOctokitClient(params.token);

  try {
    const res = await octokit.rest.repos.getContent({
      owner,
      repo,
      path: cleanPath,
      ref: branch,
    });
    if (Array.isArray(res.data) || res.data.type !== 'file') {
      return null;
    }

    let buffer: Buffer;
    if (typeof res.data.content === 'string' && res.data.encoding === 'base64') {
      buffer = Buffer.from(res.data.content.replace(/\n/g, ''), 'base64');
    } else {
      const rawRes = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: cleanPath,
        ref: branch,
        mediaType: { format: 'raw' },
      });
      if (typeof rawRes.data === 'string') {
        buffer = Buffer.from(rawRes.data, 'utf-8');
      } else if (rawRes.data instanceof ArrayBuffer) {
        buffer = Buffer.from(rawRes.data);
      } else {
        buffer = Buffer.from(JSON.stringify(rawRes.data), 'utf-8');
      }
    }

    return {
      sha: res.data.sha || '',
      size: typeof res.data.size === 'number' ? res.data.size : buffer.byteLength,
      buffer,
      text: buffer.toString('utf-8'),
    };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 404) return null;
    throw new Error(`Failed to read "${params.filePath}" from GitHub (HTTP ${status ?? 'error'}).`);
  }
}

export async function upsertGitHubFile(params: {
  token: string;
  repository: string;
  branch: string;
  filePath: string;
  content: Buffer | string;
  message: string;
  mode?: 'create' | 'update' | 'upsert';
}): Promise<{ sha: string; commitSha: string; commitUrl?: string }> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const cleanPath = sanitizeRepoFilePath(params.filePath);
  const branch = params.branch.trim() || 'main';
  const mode = params.mode ?? 'upsert';

  const existing = await readGitHubFile({
    token: params.token,
    repository: params.repository,
    branch,
    filePath: cleanPath,
  });

  if (mode === 'create' && existing) {
    const err = new Error('Document already exists on target branch.');
    (err as Error & { code?: string }).code = 'CONFLICT';
    throw err;
  }

  const contentBuffer =
    typeof params.content === 'string' ? Buffer.from(params.content, 'utf-8') : params.content;

  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.repos.createOrUpdateFileContents({
      owner,
      repo,
      path: cleanPath,
      message: params.message,
      content: contentBuffer.toString('base64'),
      branch,
      ...(existing?.sha ? { sha: existing.sha } : {}),
    });

    return {
      sha: res.data.content?.sha || '',
      commitSha: res.data.commit?.sha || '',
      commitUrl: res.data.commit?.html_url,
    };
  } catch (err) {
    const msg = (err as Error)?.message || 'GitHub commit failed.';
    throw new Error(msg);
  }
}

export async function listGitHubCommitsDetailed(params: {
  token?: string;
  repository: string;
  branch?: string;
  path?: string;
  perPage?: number;
}): Promise<VcsCommit[]> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.repos.listCommits({
      owner,
      repo,
      ...(params.branch?.trim() ? { sha: params.branch.trim() } : {}),
      ...(params.path?.trim() ? { path: params.path.trim() } : {}),
      per_page: Math.min(Math.max(1, params.perPage ?? 30), 100),
    });
    return res.data
      .filter((row) => Boolean(row.sha))
      .map((row) => {
        const rawMsg = row.commit?.message || '';
        const [firstLine, ...restLines] = rawMsg.split('\n');
        const description = restLines.join('\n').trim() || undefined;
        return {
          sha: row.sha,
          shortSha: row.sha.slice(0, 7),
          branch: params.branch?.trim() || 'main',
          message: firstLine?.trim() || 'Commit',
          description,
          author: row.commit?.author?.name || row.author?.login || 'GitHub User',
          avatarUrl: row.author?.avatar_url,
          timestampIso: row.commit?.author?.date || new Date().toISOString(),
          htmlUrl: row.html_url,
          stats: { additions: 0, deletions: 0, totalFiles: 0 },
          files: [],
        };
      });
  } catch {
    return [];
  }
}

export async function getGitHubCommitDetail(params: {
  token?: string;
  repository: string;
  sha: string;
  branch?: string;
}): Promise<VcsCommit | null> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.repos.getCommit({
      owner,
      repo,
      ref: params.sha,
    });
    const data = res.data;
    if (!data.sha) return null;

    const rawMsg = data.commit?.message || '';
    const [firstLine, ...restLines] = rawMsg.split('\n');
    const files: VcsFileChange[] = (data.files || []).map((f) => {
      const status: VcsFileChange['status'] =
        f.status === 'added' ? 'added' : f.status === 'removed' ? 'deleted' : 'modified';
      const patch = typeof f.patch === 'string' ? f.patch : undefined;
      return {
        filePath: f.filename || '',
        status,
        additions: f.additions ?? 0,
        deletions: f.deletions ?? 0,
        patch,
        diff: patch ? parseUnifiedPatchToDiff(patch) : undefined,
      };
    });

    return {
      sha: data.sha,
      shortSha: data.sha.slice(0, 7),
      branch: params.branch?.trim() || 'main',
      message: firstLine?.trim() || 'Commit',
      description: restLines.join('\n').trim() || undefined,
      author: data.commit?.author?.name || data.author?.login || 'GitHub User',
      avatarUrl: data.author?.avatar_url,
      timestampIso: data.commit?.author?.date || new Date().toISOString(),
      htmlUrl: data.html_url,
      stats: {
        additions: data.stats?.additions ?? files.reduce((s, f) => s + f.additions, 0),
        deletions: data.stats?.deletions ?? files.reduce((s, f) => s + f.deletions, 0),
        totalFiles: files.length,
      },
      files,
    };
  } catch {
    return null;
  }
}

export async function listGitHubPullRequests(params: {
  token?: string;
  repository: string;
  state?: 'open' | 'closed' | 'all';
}): Promise<VcsPullRequest[]> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.pulls.list({
      owner,
      repo,
      state: params.state ?? 'all',
      sort: 'updated',
      direction: 'desc',
      per_page: 50,
    });
    return res.data.map((row) => ({
      number: row.number,
      title: row.title || `Pull Request #${row.number}`,
      body: row.body || '',
      sourceBranch: row.head?.ref || '',
      targetBranch: row.base?.ref || 'main',
      status: row.merged_at ? 'merged' : row.state === 'closed' ? 'closed' : 'open',
      author: row.user?.login || 'GitHub User',
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
      mergedAt: row.merged_at || undefined,
      mergeCommitSha: row.merge_commit_sha || undefined,
      htmlUrl: row.html_url,
      commitsCount: 1,
      additions: 0,
      deletions: 0,
      changedFilesCount: 1,
    }));
  } catch {
    return [];
  }
}

export async function createGitHubPullRequest(params: {
  token: string;
  repository: string;
  title: string;
  body: string;
  head: string;
  base: string;
}): Promise<VcsPullRequest> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.pulls.create({
      owner,
      repo,
      title: params.title.trim(),
      body: params.body.trim(),
      head: params.head.trim(),
      base: params.base.trim() || 'main',
    });
    const row = res.data;
    return {
      number: row.number,
      title: row.title,
      body: row.body || '',
      sourceBranch: row.head?.ref || params.head,
      targetBranch: row.base?.ref || params.base,
      status: 'open',
      author: row.user?.login || 'GitHub User',
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || new Date().toISOString(),
      htmlUrl: row.html_url,
      commitsCount: row.commits ?? 1,
      additions: row.additions ?? 0,
      deletions: row.deletions ?? 0,
      changedFilesCount: row.changed_files ?? 1,
    };
  } catch (err) {
    const msg = (err as Error)?.message || 'Unknown error';
    throw new Error(`Failed to create Pull Request: ${msg}`);
  }
}

export async function mergeGitHubPullRequest(params: {
  token: string;
  repository: string;
  number: number;
  mergeMethod?: 'merge' | 'squash' | 'rebase';
  commitTitle?: string;
}): Promise<{ merged: boolean; sha?: string; message: string }> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const octokit = createOctokitClient(params.token);
  try {
    const res = await octokit.rest.pulls.merge({
      owner,
      repo,
      pull_number: params.number,
      merge_method: params.mergeMethod ?? 'squash',
      ...(params.commitTitle?.trim() ? { commit_title: params.commitTitle.trim() } : {}),
    });
    return {
      merged: Boolean(res.data.merged),
      sha: res.data.sha,
      message: res.data.message || `Merged PR #${params.number}`,
    };
  } catch (err) {
    throw new Error((err as Error)?.message || `Failed to merge PR #${params.number}.`);
  }
}

export async function updateGitHubPullRequestState(params: {
  token: string;
  repository: string;
  number: number;
  state: 'open' | 'closed';
}): Promise<boolean> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const octokit = createOctokitClient(params.token);
  try {
    await octokit.rest.pulls.update({
      owner,
      repo,
      pull_number: params.number,
      state: params.state,
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteGitHubFile(params: {
  token: string;
  repository: string;
  branch: string;
  filePath: string;
  message: string;
}): Promise<boolean> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  const cleanPath = sanitizeRepoFilePath(params.filePath);
  const branch = params.branch.trim() || 'main';

  const existing = await readGitHubFile({
    token: params.token,
    repository: params.repository,
    branch,
    filePath: cleanPath,
  });
  if (!existing?.sha) return false;

  const octokit = createOctokitClient(params.token);
  try {
    await octokit.rest.repos.deleteFile({
      owner,
      repo,
      path: cleanPath,
      message: params.message,
      sha: existing.sha,
      branch,
    });
    return true;
  } catch {
    return false;
  }
}

export async function ensureRepositoryWebhook(params: {
  token: string;
  repository: string;
  webhookUrl: string;
  secret?: string;
}): Promise<{ ok: boolean; created: boolean; hookId?: number; message: string }> {
  const { owner, repo } = parseGitHubRepo(params.repository);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(params.webhookUrl);
  } catch {
    return { ok: false, created: false, message: 'Invalid webhook URL.' };
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return { ok: false, created: false, message: 'Webhook URL must use http or https.' };
  }

  const octokit = createOctokitClient(params.token);
  try {
    const listRes = await octokit.rest.repos.listWebhooks({ owner, repo });
    const match = listRes.data.find((hook) => hook.config?.url === params.webhookUrl);
    if (match) {
      return {
        ok: true,
        created: false,
        hookId: match.id,
        message: 'Webhook is already registered on this repository.',
      };
    }
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 403 || status === 404) {
      return {
        ok: false,
        created: false,
        message: 'Your GitHub token needs repo / webhook admin permission on this repository.',
      };
    }
  }

  try {
    const createRes = await octokit.rest.repos.createWebhook({
      owner,
      repo,
      name: 'web',
      active: true,
      events: ['push', 'pull_request'],
      config: {
        url: params.webhookUrl,
        content_type: 'json',
        insecure_ssl: '0',
        ...(params.secret ? { secret: params.secret } : {}),
      },
    });
    return {
      ok: true,
      created: true,
      hookId: createRes.data.id,
      message: 'Webhook registered on GitHub repository.',
    };
  } catch (err) {
    return {
      ok: false,
      created: false,
      message: `GitHub could not register webhook: ${(err as Error)?.message || 'error'}`,
    };
  }
}
