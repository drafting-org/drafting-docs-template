import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import matter from 'gray-matter';
import type { DocRecord, DocStatus, DocSummary } from '@/types/docs';
import { isValidSlugSegment } from '@/lib/format';
import { computeDocMetrics, extractHeadings } from '@/lib/markdown';
import {
  computeLineDiff,
  sanitizeBranchName,
  suggestCommitMessage,
  type DocPublishResult,
  type DocPublishVcsOptions,
  type DocRevision,
  type DocVersionSummary,
  type VcsBranch,
  type VcsCommit,
  type VcsFileChange,
  type VcsOverviewPayload,
  type VcsPullRequest,
} from '@/lib/core/versionControl';
import {
  checkGitHubRealtimeStatus,
  getDocBySlug,
  invalidatePublicReadCache,
  listDocSummaries,
  resolveActiveGitHubContext,
  writeDocStatusEntry,
  type UpsertDocInput,
} from '@/lib/docs-store';
import {
  RESERVED_STATUS_FOLDER,
  isReservedDocFolder,
} from '@/lib/core/docStatusStore';
import {
  countCommitsViaOctokit,
  countOpenPullsViaOctokit,
} from '@/lib/db/octokitClient';
import {
  createGitHubBranch,
  createGitHubPullRequest,
  getGitHubCommitDetail,
  listGitHubCommitsDetailed,
  listGitHubPullRequests,
  listRepositoryBranchesDetailed,
  mergeGitHubPullRequest,
  readGitHubFile,
  updateGitHubPullRequestState,
  upsertGitHubFile,
} from '@/lib/github-content';

const ROOT_DIR = process.cwd();
const CONTENT_DIR = path.resolve(ROOT_DIR, 'content');
const DOCS_DIR = path.resolve(CONTENT_DIR, 'docs');
const RUNTIME_FALLBACK_DOCS_DIR = path.resolve(
  os.tmpdir(),
  'drafting-docs-runtime',
  'docs'
);
const VCS_STATE_PATH = path.resolve(CONTENT_DIR, '.vcs', 'state.json');
const RUNTIME_FALLBACK_VCS_PATH = path.resolve(
  os.tmpdir(),
  'drafting-docs-runtime',
  'vcs-state.json'
);

interface LocalVcsState {
  initialized: boolean;
  defaultBranch: string;
  nextPrNumber: number;
  branches: VcsBranch[];
  commits: VcsCommit[];
  pullRequests: VcsPullRequest[];
  docRevisions: Record<string, DocRevision[]>;
  branchFiles: Record<string, Record<string, string>>;
}

function generateSha(seed: string): string {
  return crypto
    .createHash('sha1')
    .update(`${seed}:${Date.now()}:${crypto.randomBytes(8).toString('hex')}`)
    .digest('hex');
}

function parseSerializedDoc(
  serialized: string,
  folder: string,
  name: string,
  filePath: string
): DocRecord {
  const parsed = matter(serialized);
  const raw = parsed.data as Record<string, unknown>;
  const nowIso = new Date().toISOString();
  const statusRaw = typeof raw.status === 'string' ? raw.status : 'draft';
  const status: DocStatus = statusRaw === 'published' ? 'published' : 'draft';

  const updatedRaw = typeof raw.updatedAt === 'string' ? raw.updatedAt.trim() : '';
  const updatedAt = /^\d{4}-\d{2}-\d{2}/.test(updatedRaw)
    ? updatedRaw.slice(0, 10)
    : nowIso.slice(0, 10);

  const trimmedContent = parsed.content.trim();
  const metrics = computeDocMetrics(trimmedContent);

  return {
    slug: `${folder}/${name}`,
    folder,
    name,
    filePath,
    frontmatter: {
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : name,
      description: typeof raw.description === 'string' ? raw.description.trim() : '',
      category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : folder,
      status,
      author:
        typeof raw.author === 'string' &&
        raw.author.trim() &&
        raw.author.trim().toLowerCase() !== 'arman hossen'
          ? raw.author.trim()
          : '',
      updatedAt,
      tags: Array.isArray(raw.tags)
        ? raw.tags.map((item) => String(item).trim()).filter(Boolean)
        : [],
      order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : 1,
    },
    metrics,
    sizeBytes: Buffer.byteLength(serialized, 'utf-8'),
    mtimeIso: nowIso,
    content: trimmedContent,
    headings: extractHeadings(trimmedContent),
  };
}

function serializeDocInput(input: UpsertDocInput): string {
  const updatedAt =
    input.updatedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.updatedAt)
      ? input.updatedAt
      : new Date().toISOString().slice(0, 10);

  const frontmatterObj: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.folder,
    status: input.status,
    ...(input.author.trim() ? { author: input.author.trim() } : {}),
    updatedAt,
    tags: input.tags.map((t) => t.trim()).filter(Boolean),
    order: typeof input.order === 'number' && Number.isFinite(input.order) ? input.order : 1,
  };

  return matter.stringify(`\n${input.content.trim()}\n`, frontmatterObj);
}

async function readLocalVcsStateRaw(): Promise<LocalVcsState | null> {
  for (const candidate of [RUNTIME_FALLBACK_VCS_PATH, VCS_STATE_PATH]) {
    try {
      const raw = await fs.readFile(candidate, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalVcsState>;
      if (parsed && Array.isArray(parsed.branches) && Array.isArray(parsed.commits)) {
        return {
          initialized: Boolean(parsed.initialized),
          defaultBranch: parsed.defaultBranch || 'main',
          nextPrNumber: typeof parsed.nextPrNumber === 'number' ? parsed.nextPrNumber : 1,
          branches: parsed.branches,
          commits: parsed.commits,
          pullRequests: Array.isArray(parsed.pullRequests) ? parsed.pullRequests : [],
          docRevisions: parsed.docRevisions ?? {},
          branchFiles: parsed.branchFiles ?? {},
        };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function writeLocalVcsState(state: LocalVcsState): Promise<void> {
  const serialized = `${JSON.stringify(state, null, 2)}\n`;
  try {
    await fs.mkdir(path.dirname(VCS_STATE_PATH), { recursive: true });
    await fs.writeFile(VCS_STATE_PATH, serialized, 'utf-8');
    await fs.unlink(RUNTIME_FALLBACK_VCS_PATH).catch(() => undefined);
    return;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EROFS' && code !== 'EACCES' && code !== 'EPERM') {
      throw err;
    }
  }

  await fs.mkdir(path.dirname(RUNTIME_FALLBACK_VCS_PATH), { recursive: true });
  await fs.writeFile(RUNTIME_FALLBACK_VCS_PATH, serialized, 'utf-8');
}

async function writeLocalDocDiskFile(
  folder: string,
  name: string,
  serialized: string
): Promise<void> {
  try {
    const folderPath = path.resolve(DOCS_DIR, folder);
    if (!folderPath.startsWith(DOCS_DIR + path.sep)) {
      throw new Error('Invalid folder path.');
    }
    await fs.mkdir(folderPath, { recursive: true });
    const target = path.resolve(folderPath, `${name}.mdx`);
    if (!target.startsWith(DOCS_DIR + path.sep)) {
      throw new Error('Invalid file path.');
    }
    await fs.writeFile(target, serialized, 'utf-8');
    return;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EROFS' && code !== 'EACCES' && code !== 'EPERM') {
      throw err;
    }
  }

  const fbFolder = path.resolve(RUNTIME_FALLBACK_DOCS_DIR, folder);
  if (!fbFolder.startsWith(RUNTIME_FALLBACK_DOCS_DIR + path.sep)) {
    throw new Error('Invalid folder path.');
  }
  await fs.mkdir(fbFolder, { recursive: true });
  const fbTarget = path.resolve(fbFolder, `${name}.mdx`);
  if (!fbTarget.startsWith(RUNTIME_FALLBACK_DOCS_DIR + path.sep)) {
    throw new Error('Invalid file path.');
  }
  await fs.writeFile(fbTarget, serialized, 'utf-8');
}

async function readLocalDocDiskText(folder: string, name: string): Promise<string | null> {
  for (const baseDir of [RUNTIME_FALLBACK_DOCS_DIR, DOCS_DIR]) {
    for (const ext of ['mdx', 'md']) {
      const target = path.resolve(baseDir, folder, `${name}.${ext}`);
      if (!target.startsWith(baseDir + path.sep)) continue;
      try {
        return await fs.readFile(target, 'utf-8');
      } catch {
        // Try next candidate
      }
    }
  }
  return null;
}

async function ensureLocalVcsState(defaultBranch = 'main'): Promise<LocalVcsState> {
  const existing = await readLocalVcsStateRaw();
  if (existing && existing.initialized) {
    return existing;
  }

  // Never fabricate fake commits or revisions — start clean and only record real mutations.
  const initialState: LocalVcsState = {
    initialized: true,
    defaultBranch,
    nextPrNumber: 1,
    branches: [
      {
        name: defaultBranch,
        sha: '',
        isDefault: true,
        isProtected: true,
        createdAt: new Date().toISOString(),
        aheadCount: 0,
      },
    ],
    commits: [],
    pullRequests: [],
    docRevisions: {},
    branchFiles: {},
  };

  await writeLocalVcsState(initialState);
  return initialState;
}

export async function publishDocumentWithVcs(params: {
  input: UpsertDocInput;
  mode: 'create' | 'update';
  vcs?: DocPublishVcsOptions;
}): Promise<DocPublishResult> {
  const { input, mode, vcs } = params;
  if (isReservedDocFolder(input.folder)) {
    throw new Error(`"${RESERVED_STATUS_FOLDER}" is a reserved system folder for document statuses.`);
  }
  if (!isValidSlugSegment(input.folder) || !isValidSlugSegment(input.name)) {
    throw new Error('Folder and slug must use lowercase letters, numbers, and hyphens only.');
  }

  const ctx = await resolveActiveGitHubContext();
  const defaultBranch = ctx.branch || 'main';
  const strategy = vcs?.strategy ?? 'direct_main';
  const baseBranch = sanitizeBranchName(vcs?.baseBranch || defaultBranch) || defaultBranch;

  let targetBranch = defaultBranch;
  if (strategy === 'existing_branch') {
    targetBranch = sanitizeBranchName(vcs?.targetBranch || defaultBranch) || defaultBranch;
  } else if (strategy === 'new_branch' || strategy === 'new_branch_pr') {
    const requested = sanitizeBranchName(vcs?.targetBranch || '');
    if (!requested || requested === defaultBranch) {
      throw new Error('Provide a valid new branch name (different from the default branch).');
    }
    targetBranch = requested;
  }

  const shouldCreatePr =
    targetBranch !== defaultBranch &&
    (strategy === 'new_branch_pr' || Boolean(vcs?.createPr));

  const serialized = serializeDocInput(input);
  const slug = `${input.folder}/${input.name}`;
  const commitMessage =
    vcs?.commitMessage?.trim() ||
    suggestCommitMessage(mode, input.folder, input.name, input.title);
  const commitDescription = vcs?.commitDescription?.trim() || undefined;
  const fullCommitMsg = commitDescription
    ? `${commitMessage}\n\n${commitDescription}`
    : commitMessage;

  const state = await ensureLocalVcsState(defaultBranch);

  if (ctx.useGitHubStorage) {
    const filePath = `${ctx.repoContentPrefix}/${input.folder}/${input.name}.mdx`;
    let createdBranch: string | undefined;

    if (strategy === 'new_branch' || strategy === 'new_branch_pr') {
      const existingBranches = await listRepositoryBranchesDetailed(
        ctx.token,
        ctx.repository,
        defaultBranch
      );
      const alreadyExists = existingBranches.some((b) => b.name === targetBranch);
      if (alreadyExists) {
        throw new Error(`Branch "${targetBranch}" already exists in ${ctx.repository}.`);
      }
      await createGitHubBranch({
        token: ctx.token,
        repository: ctx.repository,
        newBranch: targetBranch,
        fromBranch: baseBranch,
      });
      createdBranch = targetBranch;
    }

    const previousRemote = await readGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: targetBranch,
      filePath,
    }).catch(() => null);

    const upsertRes = await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: targetBranch,
      filePath,
      content: serialized,
      message: fullCommitMsg,
      mode: strategy === 'new_branch' || strategy === 'new_branch_pr' ? 'upsert' : mode,
    });

    await writeDocStatusEntry({
      slug,
      status: input.status,
      author: ctx.oauthUser?.login || ctx.oauthUser?.name || input.author || 'admin',
      branch: targetBranch,
      commitMessage: `status(${input.folder}): set ${input.name} to ${input.status}`,
    });
    invalidatePublicReadCache(ctx.repository);

    const diff = computeLineDiff(previousRemote?.text ?? '', serialized);
    const nowIso = new Date().toISOString();
    const commitSha = upsertRes.commitSha || generateSha(`${slug}:${targetBranch}`);

    let pullRequest: VcsPullRequest | undefined;
    if (shouldCreatePr) {
      const prTitle =
        vcs?.prTitle?.trim() ||
        `docs(${input.folder}): ${mode === 'create' ? 'add' : 'update'} ${input.title.trim()}`;
      const prBody =
        vcs?.prBody?.trim() ||
        `Automated documentation ${mode === 'create' ? 'publication' : 'update'} from Drafting Docs Studio.\n\n- Document: \`${filePath}\`\n- Branch: \`${targetBranch}\` → \`${baseBranch}\``;

      pullRequest = await createGitHubPullRequest({
        token: ctx.token,
        repository: ctx.repository,
        title: prTitle,
        body: prBody,
        head: targetBranch,
        base: baseBranch,
      });
    }

    const commit: VcsCommit = {
      sha: commitSha,
      shortSha: commitSha.slice(0, 7),
      branch: targetBranch,
      message: commitMessage,
      description: commitDescription,
      author: ctx.oauthUser?.login || ctx.oauthUser?.name || input.author || 'admin',
      avatarUrl: ctx.oauthUser?.avatarUrl,
      timestampIso: nowIso,
      prNumber: pullRequest?.number,
      htmlUrl: upsertRes.commitUrl,
      stats: {
        additions: diff.additions,
        deletions: diff.deletions,
        totalFiles: 1,
      },
      files: [
        {
          filePath,
          slug,
          status: previousRemote ? 'modified' : 'added',
          additions: diff.additions,
          deletions: diff.deletions,
          diff,
        },
      ],
    };

    // Also store local revision snapshot for instant diff/restore
    const prevRevs = state.docRevisions[slug] ?? [];
    state.docRevisions[slug] = [
      {
        sha: commitSha,
        shortSha: commitSha.slice(0, 7),
        branch: targetBranch,
        message: commitMessage,
        description: commitDescription,
        author: commit.author,
        timestampIso: nowIso,
        status: input.status,
        title: input.title.trim(),
        serializedContent: serialized,
        bodyContent: input.content.trim(),
        additions: diff.additions,
        deletions: diff.deletions,
        prNumber: pullRequest?.number,
        htmlUrl: upsertRes.commitUrl,
      },
      ...prevRevs,
    ].slice(0, 50);
    await writeLocalVcsState(state);

    return {
      doc: parseSerializedDoc(serialized, input.folder, input.name, filePath),
      commit,
      branch: targetBranch,
      createdBranch,
      pullRequest,
      targetIsDefaultBranch: targetBranch === defaultBranch,
      storageMode: 'github',
    };
  }

  // Local VCS Mode
  const filePath = `content/docs/${input.folder}/${input.name}.mdx`;
  const nowIso = new Date().toISOString();
  let createdBranch: string | undefined;

  if (strategy === 'new_branch' || strategy === 'new_branch_pr') {
    if (state.branches.some((b) => b.name === targetBranch)) {
      throw new Error(`Branch "${targetBranch}" already exists.`);
    }
    const baseBranchObj = state.branches.find((b) => b.name === baseBranch);
    state.branches.push({
      name: targetBranch,
      sha: baseBranchObj?.sha || generateSha(`branch:${targetBranch}`),
      isDefault: false,
      baseBranch,
      createdAt: nowIso,
      lastCommitMessage: baseBranchObj?.lastCommitMessage,
      lastCommitAuthor: baseBranchObj?.lastCommitAuthor,
      lastCommitAt: baseBranchObj?.lastCommitAt,
      aheadCount: 0,
    });
    if (!state.branchFiles[targetBranch]) {
      state.branchFiles[targetBranch] = { ...(state.branchFiles[baseBranch] ?? {}) };
    }
    createdBranch = targetBranch;
  } else if (!state.branches.some((b) => b.name === targetBranch)) {
    state.branches.push({
      name: targetBranch,
      sha: generateSha(`branch:${targetBranch}`),
      isDefault: targetBranch === defaultBranch,
      baseBranch: defaultBranch,
      createdAt: nowIso,
      aheadCount: 0,
    });
  }

  const prevBranchText =
    targetBranch === defaultBranch
      ? await readLocalDocDiskText(input.folder, input.name)
      : state.branchFiles[targetBranch]?.[slug] ??
        (await readLocalDocDiskText(input.folder, input.name));

  if (mode === 'create' && prevBranchText !== null && targetBranch === defaultBranch) {
    const err = new Error('Document already exists on default branch.');
    (err as Error & { code?: string }).code = 'CONFLICT';
    throw err;
  }

  const diff = computeLineDiff(prevBranchText ?? '', serialized);
  const sha = generateSha(`${slug}:${targetBranch}:${commitMessage}`);

  if (targetBranch === defaultBranch) {
    await writeLocalDocDiskFile(input.folder, input.name, serialized);
  } else {
    state.branchFiles[targetBranch] = {
      ...(state.branchFiles[targetBranch] ?? {}),
      [slug]: serialized,
    };
  }

  const fileChange: VcsFileChange = {
    filePath,
    slug,
    status: prevBranchText ? 'modified' : 'added',
    additions: diff.additions,
    deletions: diff.deletions,
    diff,
  };

  let pullRequest: VcsPullRequest | undefined;
  if (shouldCreatePr) {
    const prNumber = state.nextPrNumber;
    state.nextPrNumber += 1;
    const prTitle =
      vcs?.prTitle?.trim() ||
      `docs(${input.folder}): ${mode === 'create' ? 'add' : 'update'} ${input.title.trim()}`;
    const prBody =
      vcs?.prBody?.trim() ||
      `Created from Drafting Docs Studio.\n\n- Document: \`${filePath}\`\n- Source: \`${targetBranch}\` → \`${baseBranch}\``;

    pullRequest = {
      number: prNumber,
      title: prTitle,
      body: prBody,
      sourceBranch: targetBranch,
      targetBranch: baseBranch,
      status: 'open',
      author: input.author.trim() || 'admin',
      createdAt: nowIso,
      updatedAt: nowIso,
      commitsCount: 1,
      additions: diff.additions,
      deletions: diff.deletions,
      changedFilesCount: 1,
      commitShas: [sha],
      files: [fileChange],
    };
    state.pullRequests.unshift(pullRequest);
  }

  const commit: VcsCommit = {
    sha,
    shortSha: sha.slice(0, 7),
    branch: targetBranch,
    message: commitMessage,
    description: commitDescription,
    author: input.author.trim() || 'admin',
    timestampIso: nowIso,
    prNumber: pullRequest?.number,
    stats: {
      additions: diff.additions,
      deletions: diff.deletions,
      totalFiles: 1,
    },
    files: [fileChange],
  };

  state.commits.unshift(commit);
  state.commits = state.commits.slice(0, 200);

  const branchEntry = state.branches.find((b) => b.name === targetBranch);
  if (branchEntry) {
    branchEntry.sha = sha;
    branchEntry.lastCommitMessage = commitMessage;
    branchEntry.lastCommitAuthor = commit.author;
    branchEntry.lastCommitAt = nowIso;
    if (!branchEntry.isDefault) {
      branchEntry.aheadCount = (branchEntry.aheadCount ?? 0) + 1;
    }
  }

  const prevRevs = state.docRevisions[slug] ?? [];
  state.docRevisions[slug] = [
    {
      sha,
      shortSha: sha.slice(0, 7),
      branch: targetBranch,
      message: commitMessage,
      description: commitDescription,
      author: commit.author,
      timestampIso: nowIso,
      status: input.status,
      title: input.title.trim(),
      serializedContent: serialized,
      bodyContent: input.content.trim(),
      additions: diff.additions,
      deletions: diff.deletions,
      prNumber: pullRequest?.number,
    },
    ...prevRevs,
  ].slice(0, 60);

  await writeLocalVcsState(state);

  return {
    doc: parseSerializedDoc(serialized, input.folder, input.name, filePath),
    commit,
    branch: targetBranch,
    createdBranch,
    pullRequest,
    targetIsDefaultBranch: targetBranch === defaultBranch,
    storageMode: 'local',
  };
}

export async function recordSimpleDocMutationCommit(params: {
  action: 'create' | 'update' | 'delete';
  folder: string;
  name: string;
  title: string;
  author: string;
  status: DocStatus;
  serializedContent: string;
  previousContent?: string;
}): Promise<void> {
  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) return;
  const state = await ensureLocalVcsState(ctx.branch || 'main');
  const slug = `${params.folder}/${params.name}`;
  const filePath = `content/docs/${params.folder}/${params.name}.mdx`;
  const nowIso = new Date().toISOString();
  const diff = computeLineDiff(params.previousContent ?? '', params.serializedContent);
  const sha = generateSha(`${slug}:${params.action}:${nowIso}`);
  const message =
    params.action === 'delete'
      ? `docs(${params.folder}): remove ${params.name}.mdx`
      : suggestCommitMessage(params.action, params.folder, params.name, params.title);

  const commit: VcsCommit = {
    sha,
    shortSha: sha.slice(0, 7),
    branch: state.defaultBranch,
    message,
    author: params.author || 'admin',
    timestampIso: nowIso,
    stats: {
      additions: diff.additions,
      deletions: diff.deletions,
      totalFiles: 1,
    },
    files: [
      {
        filePath,
        slug,
        status: params.action === 'create' ? 'added' : params.action === 'delete' ? 'deleted' : 'modified',
        additions: diff.additions,
        deletions: diff.deletions,
        diff,
      },
    ],
  };

  state.commits.unshift(commit);
  state.commits = state.commits.slice(0, 200);

  if (params.action !== 'delete') {
    const parsed = matter(params.serializedContent);
    const prevRevs = state.docRevisions[slug] ?? [];
    state.docRevisions[slug] = [
      {
        sha,
        shortSha: sha.slice(0, 7),
        branch: state.defaultBranch,
        message,
        author: commit.author,
        timestampIso: nowIso,
        status: params.status,
        title: params.title,
        serializedContent: params.serializedContent,
        bodyContent: parsed.content.trim(),
        additions: diff.additions,
        deletions: diff.deletions,
      },
      ...prevRevs,
    ].slice(0, 60);
  }

  await writeLocalVcsState(state);
}

export async function getRepositoryVcsOverview(branchFilter?: string): Promise<VcsOverviewPayload> {
  const [ctx, docs] = await Promise.all([resolveActiveGitHubContext(), listDocSummaries()]);
  const defaultBranch = ctx.branch || 'main';
  const localState = await ensureLocalVcsState(defaultBranch);
  const activeBranch = branchFilter?.trim() || defaultBranch;
  const visibleDocs = docs.filter((doc) => !isReservedDocFolder(doc.folder));

  if (ctx.useGitHubStorage) {
    const live = await checkGitHubRealtimeStatus(ctx.repository, defaultBranch);
    const commitBranch = activeBranch === 'all' ? defaultBranch : activeBranch;
    const [branches, commits, pullRequests, exactCommitCount, exactOpenPulls] = await Promise.all([
      listRepositoryBranchesDetailed(ctx.token, ctx.repository, defaultBranch),
      listGitHubCommitsDetailed({
        token: ctx.token,
        repository: ctx.repository,
        branch: commitBranch,
        perPage: 50,
      }),
      listGitHubPullRequests({
        token: ctx.token,
        repository: ctx.repository,
        state: 'all',
      }),
      countCommitsViaOctokit({
        token: ctx.token,
        repository: ctx.repository,
        branch: commitBranch,
      }),
      countOpenPullsViaOctokit({
        token: ctx.token,
        repository: ctx.repository,
      }),
    ]);

    const docVersions: DocVersionSummary[] = visibleDocs.map((doc) => {
      const revs = localState.docRevisions[doc.slug] ?? [];
      const latest = revs[0];
      return {
        slug: doc.slug,
        title: doc.frontmatter.title,
        folder: doc.folder,
        status: doc.frontmatter.status,
        latestSha: latest?.sha ?? '',
        latestShortSha: latest?.shortSha ?? 'HEAD',
        branch: latest?.branch ?? defaultBranch,
        revisionCount: revs.length,
        updatedAt: latest?.timestampIso || `${doc.frontmatter.updatedAt}T00:00:00.000Z`,
        author: latest?.author || doc.frontmatter.author,
      };
    });

    const openCountFallback = pullRequests.filter((p) => p.status === 'open').length;

    return {
      repository: ctx.repository,
      defaultBranch,
      storageMode: 'github',
      source: 'github',
      connected: live.connected,
      authRequired: false,
      totalCommitCount: exactCommitCount ?? commits.length,
      openPullRequestCount: exactOpenPulls ?? openCountFallback,
      branches:
        branches.length > 0
          ? branches
          : [{ name: defaultBranch, sha: '', isDefault: true, isProtected: true }],
      commits,
      pullRequests,
      docVersions,
    };
  }

  // Real read-only GitHub API fetch via Octokit for public repositories when no write token is set
  if (ctx.repository && ctx.repository.includes('/')) {
    const commitBranch = activeBranch === 'all' ? defaultBranch : activeBranch;
    const [branches, commits, pullRequests, exactCommitCount, exactOpenPulls] = await Promise.all([
      listRepositoryBranchesDetailed(undefined, ctx.repository, defaultBranch).catch(() => []),
      listGitHubCommitsDetailed({
        repository: ctx.repository,
        branch: commitBranch,
        perPage: 50,
      }).catch(() => []),
      listGitHubPullRequests({
        repository: ctx.repository,
        state: 'all',
      }).catch(() => []),
      countCommitsViaOctokit({
        repository: ctx.repository,
        branch: commitBranch,
      }),
      countOpenPullsViaOctokit({
        repository: ctx.repository,
      }),
    ]);

    const hasRealGitHubData = branches.length > 0 || commits.length > 0 || pullRequests.length > 0;
    const docVersions: DocVersionSummary[] = visibleDocs.map((doc) => {
      const revs = localState.docRevisions[doc.slug] ?? [];
      const latest = revs[0];
      return {
        slug: doc.slug,
        title: doc.frontmatter.title,
        folder: doc.folder,
        status: doc.frontmatter.status,
        latestSha: latest?.sha ?? '',
        latestShortSha: latest?.shortSha ?? '—',
        branch: latest?.branch ?? defaultBranch,
        revisionCount: revs.length,
        updatedAt: latest?.timestampIso || `${doc.frontmatter.updatedAt}T00:00:00.000Z`,
        author: latest?.author || doc.frontmatter.author,
      };
    });

    if (hasRealGitHubData) {
      const openCountFallback = pullRequests.filter((p) => p.status === 'open').length;
      return {
        repository: ctx.repository,
        defaultBranch,
        storageMode: 'local',
        source: 'github-public',
        connected: false,
        authRequired: true,
        totalCommitCount: exactCommitCount ?? commits.length,
        openPullRequestCount: exactOpenPulls ?? openCountFallback,
        warning: `Showing live read-only data from GitHub (${ctx.repository}). Click "Login with GitHub" on GitHub App & Sync (/sync) to create commits, branches, and PRs.`,
        branches:
          branches.length > 0
            ? branches
            : [{ name: defaultBranch, sha: '', isDefault: true, isProtected: true }],
        commits,
        pullRequests,
        docVersions,
      };
    }

    return {
      repository: ctx.repository,
      defaultBranch,
      storageMode: 'local',
      source: 'unconnected',
      connected: false,
      authRequired: true,
      totalCommitCount: 0,
      openPullRequestCount: 0,
      warning: `Could not load commits or PRs from ${ctx.repository}. If this is a private repo (or rate-limited), click "Login with GitHub" on GitHub App & Sync (/sync).`,
      branches: [],
      commits: [],
      pullRequests: [],
      docVersions,
    };
  }

  return {
    repository: 'Not connected',
    defaultBranch,
    storageMode: 'local',
    source: 'unconnected',
    connected: false,
    authRequired: true,
    totalCommitCount: 0,
    openPullRequestCount: 0,
    warning: 'Connect a GitHub App on GitHub App & Sync (/sync) to view real repository commits, branches, and pull requests.',
    branches: [],
    commits: [],
    pullRequests: [],
    docVersions: [],
  };
}

export async function getDocumentVersionHistory(
  slugParts: string[],
  branch?: string
): Promise<{
  slug: string;
  filePath: string;
  storageMode: 'github' | 'local';
  defaultBranch: string;
  branches: VcsBranch[];
  revisions: DocRevision[];
  commits: VcsCommit[];
} | null> {
  if (slugParts.length !== 2) return null;
  const [folder, name] = slugParts;
  if (isReservedDocFolder(folder)) return null;
  if (!isValidSlugSegment(folder) || !isValidSlugSegment(name)) return null;

  const slug = `${folder}/${name}`;
  const ctx = await resolveActiveGitHubContext();
  const defaultBranch = ctx.branch || 'main';
  const localState = await ensureLocalVcsState(defaultBranch);
  const targetBranch = branch?.trim() || defaultBranch;

  if (ctx.useGitHubStorage) {
    const filePath = `${ctx.repoContentPrefix}/${folder}/${name}.mdx`;
    const [branches, commits, currentFile] = await Promise.all([
      listRepositoryBranchesDetailed(ctx.token, ctx.repository, defaultBranch),
      listGitHubCommitsDetailed({
        token: ctx.token,
        repository: ctx.repository,
        branch: targetBranch,
        path: filePath,
        perPage: 25,
      }),
      readGitHubFile({
        token: ctx.token,
        repository: ctx.repository,
        branch: targetBranch,
        filePath,
      }).catch(() => null),
    ]);

    const localRevs = localState.docRevisions[slug] ?? [];
    const localRevBySha = new Map(localRevs.map((r) => [r.sha, r]));

    // Build revisions from GitHub commits, hydrating up to 8 snapshots for diffing
    const hydratedFiles = await Promise.all(
      commits.slice(0, 8).map(async (c) => {
        const cached = localRevBySha.get(c.sha);
        if (cached) return { sha: c.sha, text: cached.serializedContent };
        const fileAtSha = await readGitHubFile({
          token: ctx.token,
          repository: ctx.repository,
          branch: c.sha,
          filePath,
        }).catch(() => null);
        return { sha: c.sha, text: fileAtSha?.text ?? '' };
      })
    );
    const textMap = new Map(hydratedFiles.map((h) => [h.sha, h.text]));

    const revisions: DocRevision[] = commits.map((commit, idx) => {
      const cached = localRevBySha.get(commit.sha);
      const text = textMap.get(commit.sha) ?? (idx === 0 ? currentFile?.text ?? '' : '');
      const prevCommitSha = commits[idx + 1]?.sha;
      const prevText = prevCommitSha ? textMap.get(prevCommitSha) ?? '' : '';
      const diff = text ? computeLineDiff(prevText, text) : { additions: 0, deletions: 0, lines: [] };
      const parsed = text ? parseSerializedDoc(text, folder, name, filePath) : null;

      return {
        sha: commit.sha,
        shortSha: commit.shortSha,
        branch: targetBranch,
        message: commit.message,
        description: commit.description,
        author: commit.author,
        timestampIso: commit.timestampIso,
        status: parsed?.frontmatter.status ?? cached?.status ?? 'published',
        title: parsed?.frontmatter.title ?? cached?.title ?? name,
        serializedContent: text,
        bodyContent: parsed?.content ?? cached?.bodyContent ?? '',
        additions: cached?.additions ?? diff.additions,
        deletions: cached?.deletions ?? diff.deletions,
        prNumber: cached?.prNumber,
        htmlUrl: commit.htmlUrl,
      };
    });

    return {
      slug,
      filePath,
      storageMode: 'github',
      defaultBranch,
      branches,
      revisions: revisions.length > 0 ? revisions : localRevs,
      commits,
    };
  }

  const filePath = `content/docs/${folder}/${name}.mdx`;
  const revs = localState.docRevisions[slug] ?? [];
  const docCommits = localState.commits.filter((c) =>
    c.files.some((f) => f.slug === slug || f.filePath === filePath)
  );

  return {
    slug,
    filePath,
    storageMode: 'local',
    defaultBranch: localState.defaultBranch,
    branches: localState.branches,
    revisions: branch && branch !== 'all' ? revs.filter((r) => r.branch === branch) : revs,
    commits: docCommits,
  };
}

export async function getCommitDetails(sha: string): Promise<VcsCommit | null> {
  const cleanSha = sha.trim();
  if (!cleanSha) return null;
  const ctx = await resolveActiveGitHubContext();
  if (ctx.repository && ctx.repository.includes('/')) {
    const detail = await getGitHubCommitDetail({
      token: ctx.token || undefined,
      repository: ctx.repository,
      sha: cleanSha,
      branch: ctx.branch,
    }).catch(() => null);
    if (detail) return detail;
  }

  const localState = await ensureLocalVcsState(ctx.branch || 'main');
  return localState.commits.find((c) => c.sha === cleanSha || c.shortSha === cleanSha) ?? null;
}

export async function createVcsBranch(params: {
  name: string;
  fromBranch?: string;
}): Promise<VcsBranch> {
  const branchName = sanitizeBranchName(params.name);
  if (!branchName) {
    throw new Error('Branch name must use lowercase letters, numbers, hyphens, or slashes.');
  }

  const ctx = await resolveActiveGitHubContext();
  const defaultBranch = ctx.branch || 'main';
  const fromBranch = sanitizeBranchName(params.fromBranch || defaultBranch) || defaultBranch;

  if (ctx.useGitHubStorage) {
    return createGitHubBranch({
      token: ctx.token,
      repository: ctx.repository,
      newBranch: branchName,
      fromBranch,
    });
  }

  const state = await ensureLocalVcsState(defaultBranch);
  if (state.branches.some((b) => b.name === branchName)) {
    throw new Error(`Branch "${branchName}" already exists.`);
  }
  const source = state.branches.find((b) => b.name === fromBranch);
  const nowIso = new Date().toISOString();
  const created: VcsBranch = {
    name: branchName,
    sha: source?.sha || generateSha(`branch:${branchName}`),
    isDefault: false,
    baseBranch: fromBranch,
    createdAt: nowIso,
    lastCommitMessage: source?.lastCommitMessage,
    lastCommitAuthor: source?.lastCommitAuthor,
    lastCommitAt: source?.lastCommitAt,
    aheadCount: 0,
  };
  state.branches.push(created);
  state.branchFiles[branchName] = { ...(state.branchFiles[fromBranch] ?? {}) };
  await writeLocalVcsState(state);
  return created;
}

export async function createVcsPullRequest(params: {
  title: string;
  body?: string;
  sourceBranch: string;
  targetBranch?: string;
}): Promise<VcsPullRequest> {
  const sourceBranch = sanitizeBranchName(params.sourceBranch);
  const ctx = await resolveActiveGitHubContext();
  const defaultBranch = ctx.branch || 'main';
  const targetBranch = sanitizeBranchName(params.targetBranch || defaultBranch) || defaultBranch;

  if (!sourceBranch || sourceBranch === targetBranch) {
    throw new Error('Source branch must be different from target branch.');
  }
  if (!params.title.trim()) {
    throw new Error('Pull Request title is required.');
  }

  if (ctx.useGitHubStorage) {
    return createGitHubPullRequest({
      token: ctx.token,
      repository: ctx.repository,
      title: params.title,
      body: params.body || '',
      head: sourceBranch,
      base: targetBranch,
    });
  }

  const state = await ensureLocalVcsState(defaultBranch);
  if (!state.branches.some((b) => b.name === sourceBranch)) {
    throw new Error(`Source branch "${sourceBranch}" does not exist.`);
  }

  const branchCommits = state.commits.filter((c) => c.branch === sourceBranch);
  const branchFileMap = state.branchFiles[sourceBranch] ?? {};
  const files: VcsFileChange[] = [];
  let totalAdd = 0;
  let totalDel = 0;

  for (const [slug, newSerialized] of Object.entries(branchFileMap)) {
    const [folder, name] = slug.split('/');
    const baseText =
      targetBranch === defaultBranch
        ? await readLocalDocDiskText(folder, name)
        : state.branchFiles[targetBranch]?.[slug] ??
          (await readLocalDocDiskText(folder, name));
    const diff = computeLineDiff(baseText ?? '', newSerialized);
    totalAdd += diff.additions;
    totalDel += diff.deletions;
    files.push({
      filePath: `content/docs/${slug}.mdx`,
      slug,
      status: baseText ? 'modified' : 'added',
      additions: diff.additions,
      deletions: diff.deletions,
      diff,
    });
  }

  const nowIso = new Date().toISOString();
  const pr: VcsPullRequest = {
    number: state.nextPrNumber,
    title: params.title.trim(),
    body: params.body?.trim() || '',
    sourceBranch,
    targetBranch,
    status: 'open',
    author: branchCommits[0]?.author || 'admin',
    createdAt: nowIso,
    updatedAt: nowIso,
    commitsCount: Math.max(1, branchCommits.length),
    additions: totalAdd,
    deletions: totalDel,
    changedFilesCount: files.length,
    commitShas: branchCommits.map((c) => c.sha),
    files,
  };

  state.nextPrNumber += 1;
  state.pullRequests.unshift(pr);
  await writeLocalVcsState(state);
  return pr;
}

export async function mergeVcsPullRequest(params: {
  number: number;
  mergeMethod?: 'merge' | 'squash' | 'rebase';
  commitTitle?: string;
}): Promise<{ pr: VcsPullRequest; mergeCommitSha: string }> {
  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    const merged = await mergeGitHubPullRequest({
      token: ctx.token,
      repository: ctx.repository,
      number: params.number,
      mergeMethod: params.mergeMethod,
      commitTitle: params.commitTitle,
    });
    const prs = await listGitHubPullRequests({
      token: ctx.token,
      repository: ctx.repository,
      state: 'all',
    });
    const matched = prs.find((p) => p.number === params.number);
    return {
      pr: matched ?? {
        number: params.number,
        title: params.commitTitle || `PR #${params.number}`,
        body: '',
        sourceBranch: '',
        targetBranch: ctx.branch || 'main',
        status: 'merged',
        author: ctx.oauthUser?.login || 'GitHub User',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        mergedAt: new Date().toISOString(),
        mergeCommitSha: merged.sha,
        commitsCount: 1,
        additions: 0,
        deletions: 0,
        changedFilesCount: 1,
      },
      mergeCommitSha: merged.sha || '',
    };
  }

  const state = await ensureLocalVcsState(ctx.branch || 'main');
  const pr = state.pullRequests.find((p) => p.number === params.number);
  if (!pr) {
    throw new Error(`Pull Request #${params.number} not found.`);
  }
  if (pr.status !== 'open') {
    throw new Error(`Pull Request #${params.number} is already ${pr.status}.`);
  }

  const nowIso = new Date().toISOString();
  const sourceFiles = state.branchFiles[pr.sourceBranch] ?? {};
  const mergedChanges: VcsFileChange[] = [];
  let totalAdd = 0;
  let totalDel = 0;

  for (const [slug, serialized] of Object.entries(sourceFiles)) {
    const [folder, name] = slug.split('/');
    if (!folder || !name) continue;
    const prevText =
      pr.targetBranch === state.defaultBranch
        ? await readLocalDocDiskText(folder, name)
        : state.branchFiles[pr.targetBranch]?.[slug] ??
          (await readLocalDocDiskText(folder, name));

    if (pr.targetBranch === state.defaultBranch) {
      await writeLocalDocDiskFile(folder, name, serialized);
    } else {
      state.branchFiles[pr.targetBranch] = {
        ...(state.branchFiles[pr.targetBranch] ?? {}),
        [slug]: serialized,
      };
    }

    const diff = computeLineDiff(prevText ?? '', serialized);
    totalAdd += diff.additions;
    totalDel += diff.deletions;
    mergedChanges.push({
      filePath: `content/docs/${slug}.mdx`,
      slug,
      status: prevText ? 'modified' : 'added',
      additions: diff.additions,
      deletions: diff.deletions,
      diff,
    });
  }

  const mergeSha = generateSha(`merge:${pr.number}:${nowIso}`);
  const mergeMsg =
    params.commitTitle?.trim() ||
    `Merge pull request #${pr.number} from ${pr.sourceBranch} (${pr.title})`;

  const mergeCommit: VcsCommit = {
    sha: mergeSha,
    shortSha: mergeSha.slice(0, 7),
    branch: pr.targetBranch,
    message: mergeMsg,
    description: pr.body || undefined,
    author: 'admin',
    timestampIso: nowIso,
    prNumber: pr.number,
    stats: {
      additions: totalAdd,
      deletions: totalDel,
      totalFiles: mergedChanges.length,
    },
    files: mergedChanges,
  };

  state.commits.unshift(mergeCommit);
  state.commits = state.commits.slice(0, 200);

  for (const change of mergedChanges) {
    if (!change.slug) continue;
    const serialized = sourceFiles[change.slug];
    if (!serialized) continue;
    const [folder, name] = change.slug.split('/');
    const doc = parseSerializedDoc(serialized, folder, name, change.filePath);
    const prevRevs = state.docRevisions[change.slug] ?? [];
    state.docRevisions[change.slug] = [
      {
        sha: mergeSha,
        shortSha: mergeSha.slice(0, 7),
        branch: pr.targetBranch,
        message: mergeMsg,
        author: mergeCommit.author,
        timestampIso: nowIso,
        status: doc.frontmatter.status,
        title: doc.frontmatter.title,
        serializedContent: serialized,
        bodyContent: doc.content,
        additions: change.additions,
        deletions: change.deletions,
        prNumber: pr.number,
      },
      ...prevRevs,
    ].slice(0, 60);
  }

  pr.status = 'merged';
  pr.mergedAt = nowIso;
  pr.updatedAt = nowIso;
  pr.mergedBy = 'admin';
  pr.mergeCommitSha = mergeSha;

  const targetBranchEntry = state.branches.find((b) => b.name === pr.targetBranch);
  if (targetBranchEntry) {
    targetBranchEntry.sha = mergeSha;
    targetBranchEntry.lastCommitMessage = mergeMsg;
    targetBranchEntry.lastCommitAuthor = mergeCommit.author;
    targetBranchEntry.lastCommitAt = nowIso;
  }

  const srcBranchEntry = state.branches.find((b) => b.name === pr.sourceBranch);
  if (srcBranchEntry) {
    srcBranchEntry.aheadCount = 0;
  }

  await writeLocalVcsState(state);
  return { pr, mergeCommitSha: mergeSha };
}

export async function closeVcsPullRequest(number: number): Promise<boolean> {
  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    return updateGitHubPullRequestState({
      token: ctx.token,
      repository: ctx.repository,
      number,
      state: 'closed',
    });
  }

  const state = await ensureLocalVcsState(ctx.branch || 'main');
  const pr = state.pullRequests.find((p) => p.number === number);
  if (!pr || pr.status !== 'open') return false;
  pr.status = 'closed';
  pr.updatedAt = new Date().toISOString();
  await writeLocalVcsState(state);
  return true;
}

export async function restoreDocumentRevision(params: {
  slugParts: string[];
  sha: string;
  targetBranch?: string;
  commitMessage?: string;
}): Promise<DocPublishResult> {
  if (params.slugParts.length !== 2) {
    throw new Error('Invalid document slug.');
  }
  const [folder, name] = params.slugParts;
  if (isReservedDocFolder(folder)) {
    throw new Error(`"${RESERVED_STATUS_FOLDER}" is a reserved system folder.`);
  }
  if (!isValidSlugSegment(folder) || !isValidSlugSegment(name)) {
    throw new Error('Invalid document slug.');
  }

  const history = await getDocumentVersionHistory([folder, name]);
  const revision = history?.revisions.find(
    (r) => r.sha === params.sha || r.shortSha === params.sha
  );

  let serialized = revision?.serializedContent || '';
  if (!serialized) {
    const ctx = await resolveActiveGitHubContext();
    if (ctx.useGitHubStorage) {
      const filePath = `${ctx.repoContentPrefix}/${folder}/${name}.mdx`;
      const remoteAtSha = await readGitHubFile({
        token: ctx.token,
        repository: ctx.repository,
        branch: params.sha,
        filePath,
      });
      serialized = remoteAtSha?.text || '';
    }
  }

  if (!serialized) {
    throw new Error('Revision content could not be found.');
  }

  const doc = parseSerializedDoc(
    serialized,
    folder,
    name,
    `content/docs/${folder}/${name}.mdx`
  );

  const ctx = await resolveActiveGitHubContext();
  const branch = params.targetBranch?.trim() || ctx.branch || 'main';
  const defaultBranch = ctx.branch || 'main';

  return publishDocumentWithVcs({
    input: {
      folder,
      name,
      title: doc.frontmatter.title,
      description: doc.frontmatter.description,
      status: doc.frontmatter.status,
      author: doc.frontmatter.author,
      tags: doc.frontmatter.tags,
      order: doc.frontmatter.order,
      content: doc.content,
    },
    mode: 'update',
    vcs: {
      strategy: branch === defaultBranch ? 'direct_main' : 'existing_branch',
      targetBranch: branch,
      baseBranch: defaultBranch,
      commitMessage:
        params.commitMessage?.trim() ||
        `docs(${folder}): restore ${name}.mdx to ${params.sha.slice(0, 7)}`,
    },
  });
}

export async function getAllDocLatestVersionMap(): Promise<
  Record<string, { shortSha: string; branch: string; revisionCount: number; lastMessage: string }>
> {
  const ctx = await resolveActiveGitHubContext();
  const state = await ensureLocalVcsState(ctx.branch || 'main');
  const map: Record<
    string,
    { shortSha: string; branch: string; revisionCount: number; lastMessage: string }
  > = {};

  for (const [slug, revs] of Object.entries(state.docRevisions)) {
    const latest = revs[0];
    if (!latest) continue;
    map[slug] = {
      shortSha: latest.shortSha,
      branch: latest.branch,
      revisionCount: revs.length,
      lastMessage: latest.message,
    };
  }
  return map;
}
