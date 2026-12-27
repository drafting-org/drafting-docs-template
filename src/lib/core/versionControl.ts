import type { DocRecord, DocStatus } from '@/types/docs';

export type PublishStrategy =
  | 'direct_main'
  | 'new_branch'
  | 'existing_branch'
  | 'new_branch_pr';

export type PullRequestStatus = 'open' | 'merged' | 'closed';

export type DiffLineType = 'context' | 'add' | 'remove';

export interface DiffLine {
  type: DiffLineType;
  oldLine: number | null;
  newLine: number | null;
  content: string;
}

export interface LineDiffSummary {
  additions: number;
  deletions: number;
  lines: DiffLine[];
}

export interface VcsBranch {
  name: string;
  sha: string;
  isDefault: boolean;
  isProtected?: boolean;
  baseBranch?: string;
  createdAt?: string;
  lastCommitMessage?: string;
  lastCommitAuthor?: string;
  lastCommitAt?: string;
  aheadCount?: number;
}

export interface VcsFileChange {
  filePath: string;
  slug?: string;
  status: 'added' | 'modified' | 'deleted';
  additions: number;
  deletions: number;
  patch?: string;
  diff?: LineDiffSummary;
}

export interface VcsCommit {
  sha: string;
  shortSha: string;
  branch: string;
  message: string;
  description?: string;
  author: string;
  avatarUrl?: string;
  timestampIso: string;
  prNumber?: number;
  htmlUrl?: string;
  stats: {
    additions: number;
    deletions: number;
    totalFiles: number;
  };
  files: VcsFileChange[];
}

export interface DocRevision {
  sha: string;
  shortSha: string;
  branch: string;
  message: string;
  description?: string;
  author: string;
  timestampIso: string;
  status: DocStatus;
  title: string;
  serializedContent: string;
  bodyContent: string;
  additions: number;
  deletions: number;
  prNumber?: number;
  htmlUrl?: string;
}

export interface VcsPullRequest {
  number: number;
  title: string;
  body: string;
  sourceBranch: string;
  targetBranch: string;
  status: PullRequestStatus;
  author: string;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string;
  mergedBy?: string;
  mergeCommitSha?: string;
  htmlUrl?: string;
  commitsCount: number;
  additions: number;
  deletions: number;
  changedFilesCount: number;
  commitShas?: string[];
  files?: VcsFileChange[];
}

export interface DocVersionSummary {
  slug: string;
  title: string;
  folder: string;
  status: DocStatus;
  latestSha: string;
  latestShortSha: string;
  branch: string;
  revisionCount: number;
  updatedAt: string;
  author: string;
}

export interface VcsOverviewPayload {
  repository: string;
  defaultBranch: string;
  storageMode: 'github' | 'local';
  source?: 'github' | 'github-public' | 'local' | 'unconnected';
  connected: boolean;
  authRequired?: boolean;
  warning?: string;
  totalCommitCount?: number;
  openPullRequestCount?: number;
  branches: VcsBranch[];
  commits: VcsCommit[];
  pullRequests: VcsPullRequest[];
  docVersions: DocVersionSummary[];
}

export interface DocPublishVcsOptions {
  strategy: PublishStrategy;
  targetBranch?: string;
  baseBranch?: string;
  commitMessage?: string;
  commitDescription?: string;
  createPr?: boolean;
  prTitle?: string;
  prBody?: string;
}

export interface DocPublishResult {
  doc: DocRecord;
  commit: VcsCommit;
  branch: string;
  createdBranch?: string;
  pullRequest?: VcsPullRequest;
  targetIsDefaultBranch: boolean;
  storageMode?: 'github' | 'local';
}

export function sanitizeBranchName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._/-]/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/-{2,}/g, '-')
    .replace(/^[-/.]+|[-/.]+$/g, '');

  if (!cleaned || cleaned.includes('..')) {
    return '';
  }
  return cleaned.slice(0, 80);
}

export function suggestBranchName(folder: string, slug: string): string {
  const cleanFolder = sanitizeBranchName(folder) || 'docs';
  const cleanSlug = sanitizeBranchName(slug) || 'update';
  return sanitizeBranchName(`docs/${cleanFolder}-${cleanSlug}`);
}

export function suggestCommitMessage(
  mode: 'create' | 'update',
  folder: string,
  slug: string,
  title?: string
): string {
  const scope = sanitizeBranchName(folder) || 'docs';
  const file = sanitizeBranchName(slug) || 'document';
  if (mode === 'create') {
    return title?.trim()
      ? `docs(${scope}): publish ${file}.mdx (${title.trim()})`
      : `docs(${scope}): publish ${file}.mdx`;
  }
  return title?.trim()
    ? `docs(${scope}): update ${file}.mdx (${title.trim()})`
    : `docs(${scope}): update ${file}.mdx`;
}

export function formatCommitRelativeTime(
  isoDate: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!isoDate) return 'Just now';
  const parsedMs = Date.parse(isoDate);
  if (Number.isNaN(parsedMs)) return isoDate;
  const diffSec = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return isoDate.slice(0, 10);
}

export function computeLineDiff(oldText: string, newText: string): LineDiffSummary {
  const oldLines = oldText === '' ? [] : oldText.replace(/\r\n/g, '\n').split('\n');
  const newLines = newText === '' ? [] : newText.replace(/\r\n/g, '\n').split('\n');

  if (oldLines.length === 0 && newLines.length === 0) {
    return { additions: 0, deletions: 0, lines: [] };
  }

  // Guard against O(N*M) blowup on unusually huge files
  if (oldLines.length * newLines.length > 250_000) {
    const lines: DiffLine[] = [
      ...oldLines.map((content, idx) => ({
        type: 'remove' as const,
        oldLine: idx + 1,
        newLine: null,
        content,
      })),
      ...newLines.map((content, idx) => ({
        type: 'add' as const,
        oldLine: null,
        newLine: idx + 1,
        content,
      })),
    ];
    return {
      additions: newLines.length,
      deletions: oldLines.length,
      lines,
    };
  }

  const n = oldLines.length;
  const m = newLines.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let additions = 0;
  let deletions = 0;

  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      lines.push({
        type: 'context',
        oldLine: i + 1,
        newLine: j + 1,
        content: oldLines[i],
      });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({
        type: 'remove',
        oldLine: i + 1,
        newLine: null,
        content: oldLines[i],
      });
      deletions += 1;
      i += 1;
    } else {
      lines.push({
        type: 'add',
        oldLine: null,
        newLine: j + 1,
        content: newLines[j],
      });
      additions += 1;
      j += 1;
    }
  }

  while (i < n) {
    lines.push({
      type: 'remove',
      oldLine: i + 1,
      newLine: null,
      content: oldLines[i],
    });
    deletions += 1;
    i += 1;
  }

  while (j < m) {
    lines.push({
      type: 'add',
      oldLine: null,
      newLine: j + 1,
      content: newLines[j],
    });
    additions += 1;
    j += 1;
  }

  return { additions, deletions, lines };
}

export function parseUnifiedPatchToDiff(patch: string): LineDiffSummary {
  if (!patch.trim()) {
    return { additions: 0, deletions: 0, lines: [] };
  }

  const rawLines = patch.replace(/\r\n/g, '\n').split('\n');
  const lines: DiffLine[] = [];
  let oldCursor = 1;
  let newCursor = 1;
  let additions = 0;
  let deletions = 0;

  for (const raw of rawLines) {
    const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunkMatch) {
      oldCursor = Number.parseInt(hunkMatch[1], 10);
      newCursor = Number.parseInt(hunkMatch[2], 10);
      continue;
    }
    if (raw.startsWith('\\ No newline at end of file')) {
      continue;
    }
    if (raw.startsWith('+')) {
      lines.push({
        type: 'add',
        oldLine: null,
        newLine: newCursor,
        content: raw.slice(1),
      });
      newCursor += 1;
      additions += 1;
    } else if (raw.startsWith('-')) {
      lines.push({
        type: 'remove',
        oldLine: oldCursor,
        newLine: null,
        content: raw.slice(1),
      });
      oldCursor += 1;
      deletions += 1;
    } else {
      lines.push({
        type: 'context',
        oldLine: oldCursor,
        newLine: newCursor,
        content: raw.startsWith(' ') ? raw.slice(1) : raw,
      });
      oldCursor += 1;
      newCursor += 1;
    }
  }

  return { additions, deletions, lines };
}
