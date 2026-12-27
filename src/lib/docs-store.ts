import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cookies, headers } from 'next/headers';
import matter from 'gray-matter';
import type {
  AnalyticsSnapshot,
  AuthorStat,
  DocFrontmatter,
  DocRecord,
  DocStatus,
  DocSummary,
  FolderStatPoint,
  FolderSummary,
  HealthIssue,
  MediaAsset,
  RepoCommit,
  ShellCounts,
  SidebarConfig,
  SiteSettings,
  StatusPoint,
  TimelinePoint,
} from '@/types/docs';
import {
  DOC_STATUSES,
  STATUS_META,
  formatAxisDate,
  formatFolderLabel,
  isValidSlugSegment,
} from '@/lib/format';
import { computeDocMetrics, extractHeadings } from '@/lib/markdown';
import { DEFAULT_HEADER_NAV, normalizeHeaderNav } from '@/lib/core/header-nav';
import {
  buildWebhookEndpoint,
  computeStorageBreakdown,
  formatRelativeSyncTime,
  maskSecretPresence,
  normalizeRepoIdentifier,
  type GitHubAccountProfile,
  type GitHubAuthMode,
  type GitHubSyncConfig,
  type GitHubSyncSnapshot,
  type ShellSyncStatus,
  type SyncConnectionState,
  type SyncEnvVariable,
  type WebhookDelivery,
} from '@/lib/core/github-sync';
import {
  REPO_CONFIG_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  decodeRepoConfigCookie,
  getAppUrl,
  isGitHubOAuthConfigured,
  readOAuthSession,
} from '@/lib/oauth';
import {
  deleteGitHubFile,
  listGitHubCommitsDetailed,
  listGitHubTreeBlobs,
  readGitHubFile,
  upsertGitHubFile,
} from '@/lib/github-content';
import {
  ACTIVE_APP_META_COOKIE_NAME,
  APP_DISCONNECTED_COOKIE_NAME,
  getGitHubAppConfig,
  getResolvedGitHubAppSecrets,
  unsealActiveAppMetaCookie,
  verifyGitHubAppLive,
} from '@/lib/db/githubManifest';
import {
  ADMIN_SESSION_COOKIE_NAME,
  getAdminAuthMode,
  verifyAdminSessionToken,
} from '@/lib/db/githubAuth';
import type { GitHubActiveAppMeta, GitHubAuthState } from '@/lib/core/githubTypes';
import {
  RESERVED_STATUS_FOLDER,
  STATUS_MANIFEST_RELATIVE_PATH,
  createEmptyStatusManifest,
  getEffectiveDocStatus,
  isReservedDocFolder,
  parseStatusManifest,
  removeStatusManifestEntry,
  serializeStatusManifest,
  upsertStatusManifestEntry,
  type DocStatusManifest,
} from '@/lib/core/docStatusStore';
import {
  countCommitsViaOctokit,
  countOpenPullsViaOctokit,
  createOctokitClient,
  fetchFileAuthorsViaOctokit,
  fetchGitHubContributorsViaOctokit,
  fetchRepoStatsViaOctokit,
  parseGitHubRepo,
} from '@/lib/db/octokitClient';

const execFileAsync = promisify(execFile);

const ROOT_DIR = process.cwd();
const CONTENT_DIR = path.resolve(ROOT_DIR, 'content');
const RUNTIME_FALLBACK_DIR = path.resolve(os.tmpdir(), 'drafting-docs-runtime');
const RUNTIME_FALLBACK_DOCS_DIR = path.resolve(RUNTIME_FALLBACK_DIR, 'docs');
const DOCS_DIR = path.resolve(CONTENT_DIR, 'docs');
const SIDEBAR_PATH = path.resolve(CONTENT_DIR, 'sidebar.json');
const SETTINGS_PATH = path.resolve(CONTENT_DIR, 'site-settings.json');
const SYNC_CONFIG_PATH = path.resolve(CONTENT_DIR, 'sync-config.json');
const WEBHOOK_DELIVERIES_PATH = path.resolve(CONTENT_DIR, 'webhook-deliveries.json');
const MEDIA_DIR = path.resolve(ROOT_DIR, 'public', 'media');

const publicReadCache = (globalThis as typeof globalThis & {
  __draftingPublicGhCache?: Map<string, { data: unknown; expiresAtMs: number }>;
}).__draftingPublicGhCache ?? new Map<string, { data: unknown; expiresAtMs: number }>();

(globalThis as typeof globalThis & {
  __draftingPublicGhCache?: Map<string, { data: unknown; expiresAtMs: number }>;
}).__draftingPublicGhCache = publicReadCache;

function getCachedPublic<T>(key: string): T | undefined {
  const entry = publicReadCache.get(key);
  if (!entry || entry.expiresAtMs <= Date.now()) {
    publicReadCache.delete(key);
    return undefined;
  }
  return entry.data as T;
}

function setCachedPublic(key: string, data: unknown, ttlMs: number): void {
  publicReadCache.set(key, { data, expiresAtMs: Date.now() + ttlMs });
}

export function invalidatePublicReadCache(repository?: string): void {
  if (!repository) {
    publicReadCache.clear();
    return;
  }
  for (const key of publicReadCache.keys()) {
    if (key.includes(repository)) {
      publicReadCache.delete(key);
    }
  }
}

const DEFAULT_SETTINGS: SiteSettings = {
  siteName: 'Drafting Docs',
  domain: 'docs.drafting.dev',
  tagline: 'Git-backed MDX documentation workspace and developer portal.',
  repository: 'thearmanhossen/drafting-docs',
  branch: 'main',
  defaultTheme: 'light',
  themeModePreference: 'light',
  logoPreset: 'orange-book',
  customLogoDataUrl: '',
  accentColor: '#F38020',
  accentPreset: 'orange',
  fontPairing: 'redhat-instrument',
  codeTheme: 'github-dark',
  cornerRadius: '14px',
  buttonStyle: 'solid',
  enableSearch: true,
  enableCopyMarkdown: true,
  enableToc: true,
  enableFeedback: true,
  cursorEffect: 'none',
  buttonZoomEffect: 'none',
  buttonHoverEffect: 'none',
  headerNav: DEFAULT_HEADER_NAV,
};

function assertInsideDir(baseDir: string, targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Resolved path escapes allowed directory.');
  }
  return resolved;
}

function normalizeStatus(value: unknown): DocStatus {
  if (typeof value === 'string' && DOC_STATUSES.includes(value as DocStatus)) {
    return value as DocStatus;
  }
  return 'draft';
}

function parseFrontmatter(
  raw: Record<string, unknown>,
  folder: string,
  name: string,
  mtimeIso: string
): DocFrontmatter {
  const fallbackTitle = formatFolderLabel(name);
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((item) => String(item).trim()).filter(Boolean)
    : [];
  const updatedRaw = typeof raw.updatedAt === 'string' ? raw.updatedAt.trim() : '';
  const updatedAt = /^\d{4}-\d{2}-\d{2}/.test(updatedRaw)
    ? updatedRaw.slice(0, 10)
    : mtimeIso.slice(0, 10);

  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : fallbackTitle,
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    category:
      typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : folder,
    status: normalizeStatus(raw.status),
    author:
      typeof raw.author === 'string' &&
      raw.author.trim() &&
      raw.author.trim().toLowerCase() !== 'arman hossen'
        ? raw.author.trim()
        : '',
    updatedAt,
    tags,
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : 99,
  };
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

async function readJsonWithFallback<T>(primaryPath: string): Promise<T | null> {
  const fileName = path.basename(primaryPath);
  const tmpPath = path.join(RUNTIME_FALLBACK_DIR, fileName);
  for (const candidate of [tmpPath, primaryPath]) {
    try {
      const raw = await fs.readFile(candidate, 'utf-8');
      return JSON.parse(raw) as T;
    } catch {
      // Try next location
    }
  }
  return null;
}

async function writeJsonWithFallback(primaryPath: string, data: unknown): Promise<void> {
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  const fileName = path.basename(primaryPath);
  const tmpPath = path.join(RUNTIME_FALLBACK_DIR, fileName);

  try {
    await ensureDir(path.dirname(primaryPath));
    await fs.writeFile(primaryPath, serialized, 'utf-8');
    await fs.unlink(tmpPath).catch(() => undefined);
    return;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EROFS' && code !== 'EACCES' && code !== 'EPERM') {
      throw err;
    }
  }

  await ensureDir(RUNTIME_FALLBACK_DIR);
  await fs.writeFile(tmpPath, serialized, 'utf-8');
}

interface PersistedSyncConfig {
  contentDir?: string;
  autoRebuild?: boolean;
  lastSyncedAt?: string;
  lastLatencyMs?: number;
  appMeta?: GitHubActiveAppMeta | null;
  appDisconnected?: boolean;
}

async function readPersistedSyncConfig(): Promise<PersistedSyncConfig> {
  const parsed = await readJsonWithFallback<PersistedSyncConfig>(SYNC_CONFIG_PATH);
  return parsed ?? {};
}

export async function saveGitHubAppMeta(meta: GitHubActiveAppMeta): Promise<void> {
  const prev = await readPersistedSyncConfig();
  const cleanSlug = meta.appSlug.trim().replace(/[^a-zA-Z0-9-]/g, '');
  if (!cleanSlug) return;
  const cleanRepo = (meta.repository || '').trim().replace(/^\/+|\/+$/g, '');
  const sanitized: GitHubActiveAppMeta = {
    appId: (meta.appId || '').trim().replace(/[^\d]/g, ''),
    appSlug: cleanSlug,
    appName: meta.appName?.trim() || undefined,
    org: meta.org?.trim() || undefined,
    installationId: (meta.installationId || '').trim().replace(/[^\d]/g, '') || undefined,
    repository: cleanRepo.includes('/') ? cleanRepo : prev.appMeta?.repository,
    defaultBranch: meta.defaultBranch?.trim() || prev.appMeta?.defaultBranch || 'main',
  };
  await writeJsonWithFallback(SYNC_CONFIG_PATH, {
    ...prev,
    appDisconnected: false,
    appMeta: {
      ...prev.appMeta,
      ...sanitized,
    },
  });
}

export async function clearGitHubAppMeta(): Promise<void> {
  const prev = await readPersistedSyncConfig();
  const { appMeta: _removed, ...rest } = prev;
  await writeJsonWithFallback(SYNC_CONFIG_PATH, {
    ...rest,
    appDisconnected: true,
  });
}

export async function setGitHubAppDisconnected(disconnected: boolean): Promise<void> {
  const prev = await readPersistedSyncConfig();
  await writeJsonWithFallback(SYNC_CONFIG_PATH, {
    ...prev,
    appDisconnected: disconnected,
  });
}

async function readLocalSiteSettings(): Promise<SiteSettings> {
  const parsed = await readJsonWithFallback<Partial<SiteSettings>>(SETTINGS_PATH);
  if (!parsed) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    cursorEffect: parsed.cursorEffect ?? 'none',
    buttonZoomEffect: parsed.buttonZoomEffect ?? 'none',
    buttonHoverEffect: parsed.buttonHoverEffect ?? 'none',
    headerNav: normalizeHeaderNav(parsed.headerNav),
  };
}

export interface ActiveGitHubContext {
  authMode: GitHubAuthMode;
  token: string;
  oauthUser: GitHubAccountProfile | null;
  oauthConfigured: boolean;
  envTokenConfigured: boolean;
  repository: string;
  branch: string;
  contentDir: string;
  repoContentPrefix: string;
  repoConfigBase: string;
  autoRebuild: boolean;
  useGitHubStorage: boolean;
  envRepo: string;
  envBranch: string;
  envContentDir: string;
  disconnectedCookie?: string;
  activeMetaCookie?: string;
  persistedAppMeta?: GitHubActiveAppMeta | null;
}

function cleanRepoPathPrefix(dir: string): string {
  const trimmed = dir.trim().replace(/^\/+|\/+$/g, '');
  return trimmed || 'content/docs';
}

function resolveConfigBasePrefix(contentPrefix: string): string {
  const parts = contentPrefix.split('/').filter(Boolean);
  if (parts.length <= 1) return '';
  return parts.slice(0, -1).join('/');
}

function repoJsonPath(ctx: ActiveGitHubContext, fileName: string): string {
  return ctx.repoConfigBase ? `${ctx.repoConfigBase}/${fileName}` : fileName;
}

export async function resolveActiveGitHubContext(
  forceDisconnected?: '1' | '0'
): Promise<ActiveGitHubContext> {
  let sessionCookieVal: string | undefined;
  let repoCookieVal: string | undefined;
  let disconnectedCookie: string | undefined;
  let activeMetaCookie: string | undefined;
  try {
    const cookieStore = await cookies();
    sessionCookieVal = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    repoCookieVal = cookieStore.get(REPO_CONFIG_COOKIE_NAME)?.value;
    disconnectedCookie = cookieStore.get(APP_DISCONNECTED_COOKIE_NAME)?.value;
    activeMetaCookie = cookieStore.get(ACTIVE_APP_META_COOKIE_NAME)?.value;
  } catch {
    // Called outside request scope (e.g., build/static generation)
  }

  const oauthSession = readOAuthSession(sessionCookieVal);
  const repoCookie = decodeRepoConfigCookie(repoCookieVal);
  const envToken = process.env['GITHUB_TOKEN']?.trim() || '';
  const envRepo = normalizeRepoIdentifier(process.env['GITHUB_REPO'] || '');
  const envBranch = process.env['GITHUB_BRANCH']?.trim() || '';
  const envContentDir = process.env['DOCS_CONTENT_DIR']?.trim() || '';

  const [localSettings, persisted] = await Promise.all([
    readLocalSiteSettings(),
    readPersistedSyncConfig(),
  ]);

  const effectiveDisconnected =
    forceDisconnected === '1'
      ? '1'
      : forceDisconnected === '0'
        ? undefined
        : disconnectedCookie === '1' || persisted.appDisconnected === true
          ? '1'
          : undefined;

  const cookieMeta =
    effectiveDisconnected === '1' ? null : unsealActiveAppMetaCookie(activeMetaCookie);
  const persistedAppMeta =
    effectiveDisconnected === '1' ? null : persisted.appMeta?.appSlug ? persisted.appMeta : null;
  const activeMeta = cookieMeta || persistedAppMeta;

  const repository = normalizeRepoIdentifier(
    repoCookie?.repository ||
      activeMeta?.repository ||
      envRepo ||
      localSettings.repository ||
      ''
  );
  const branch = (
    repoCookie?.branch ||
    activeMeta?.defaultBranch ||
    envBranch ||
    localSettings.branch ||
    'main'
  ).trim();
  const rawContentDir = (
    repoCookie?.contentDir ||
    envContentDir ||
    persisted.contentDir ||
    '/content/docs'
  ).trim();
  const contentDir = rawContentDir.startsWith('/') ? rawContentDir : `/${rawContentDir}`;
  const repoContentPrefix = cleanRepoPathPrefix(contentDir);
  const repoConfigBase = resolveConfigBasePrefix(repoContentPrefix);
  const autoRebuild = repoCookie ? repoCookie.autoRebuild : persisted.autoRebuild !== false;

  const authMode: GitHubAuthMode = oauthSession
    ? 'oauth'
    : envToken
      ? 'env'
      : 'none';
  const token = oauthSession?.accessToken || envToken;

  const useGitHubStorage = Boolean(
    token && repository && repository.includes('/')
  );

  return {
    authMode,
    token,
    oauthUser: oauthSession?.user ?? null,
    oauthConfigured: isGitHubOAuthConfigured(effectiveDisconnected),
    envTokenConfigured: Boolean(envToken),
    repository,
    branch,
    contentDir,
    repoContentPrefix,
    repoConfigBase,
    autoRebuild,
    useGitHubStorage,
    envRepo,
    envBranch,
    envContentDir,
    disconnectedCookie: effectiveDisconnected,
    activeMetaCookie,
    persistedAppMeta,
  };
}

async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkResults = await Promise.all(chunk.map(fn));
    results.push(...chunkResults);
  }
  return results;
}

function getStatusManifestRepoPath(ctx: ActiveGitHubContext): string {
  return `${ctx.repoContentPrefix}/${STATUS_MANIFEST_RELATIVE_PATH}`;
}

export async function readDocStatusManifest(
  ctxOverride?: ActiveGitHubContext,
  branchOverride?: string
): Promise<DocStatusManifest> {
  const ctx = ctxOverride ?? (await resolveActiveGitHubContext());
  const targetBranch = branchOverride?.trim() || ctx.branch || 'main';

  if (ctx.repository && ctx.repository.includes('/')) {
    const cacheKey = ctx.token
      ? null
      : `status-manifest:${ctx.repository}:${targetBranch}:${ctx.repoContentPrefix}`;
    if (cacheKey) {
      const cached = getCachedPublic<DocStatusManifest>(cacheKey);
      if (cached) return cached;
    }
    try {
      const remote = await readGitHubFile({
        token: ctx.token || undefined,
        repository: ctx.repository,
        branch: targetBranch,
        filePath: getStatusManifestRepoPath(ctx),
      });
      if (remote) {
        const parsed = parseStatusManifest(remote.text);
        if (cacheKey) setCachedPublic(cacheKey, parsed, 60_000);
        return parsed;
      }
    } catch {
      // Manifest may not exist yet or repo may be unreachable
    }
  }

  for (const baseDir of [RUNTIME_FALLBACK_DOCS_DIR, DOCS_DIR]) {
    try {
      const fullPath = assertInsideDir(
        baseDir,
        path.join(baseDir, RESERVED_STATUS_FOLDER, 'index.json')
      );
      const raw = await fs.readFile(fullPath, 'utf-8');
      return parseStatusManifest(raw);
    } catch {
      // Continue
    }
  }

  return createEmptyStatusManifest();
}

async function writeLocalStatusManifest(manifest: DocStatusManifest): Promise<void> {
  const serialized = serializeStatusManifest(manifest);
  for (const baseDir of [DOCS_DIR, RUNTIME_FALLBACK_DOCS_DIR]) {
    try {
      const dir = assertInsideDir(baseDir, path.join(baseDir, RESERVED_STATUS_FOLDER));
      await ensureDir(dir);
      const target = assertInsideDir(dir, path.join(dir, 'index.json'));
      await fs.writeFile(target, serialized, 'utf-8');
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EROFS' && code !== 'EACCES' && code !== 'EPERM') {
        throw err;
      }
    }
  }
}

export async function writeDocStatusEntry(params: {
  slug: string;
  status: DocStatus;
  author?: string;
  branch?: string;
  commitMessage?: string;
}): Promise<DocStatusManifest> {
  const ctx = await resolveActiveGitHubContext();
  const targetBranch = params.branch?.trim() || ctx.branch || 'main';
  const current = await readDocStatusManifest(ctx, targetBranch);
  const next = upsertStatusManifestEntry(current, params.slug, {
    status: params.status,
    updatedAt: new Date().toISOString(),
    author: params.author,
  });
  const serialized = serializeStatusManifest(next);

  if (ctx.useGitHubStorage) {
    await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: targetBranch,
      filePath: getStatusManifestRepoPath(ctx),
      content: serialized,
      message: params.commitMessage || `status: mark ${params.slug} as ${params.status}`,
      mode: 'upsert',
    });
    invalidatePublicReadCache(ctx.repository);
    return next;
  }

  if (targetBranch === (ctx.branch || 'main')) {
    await writeLocalStatusManifest(next);
  }
  return next;
}

export async function removeDocStatusEntry(params: {
  slug: string;
  branch?: string;
}): Promise<void> {
  const ctx = await resolveActiveGitHubContext();
  const targetBranch = params.branch?.trim() || ctx.branch || 'main';
  const current = await readDocStatusManifest(ctx, targetBranch);
  if (!(params.slug in current.statuses)) return;
  const next = removeStatusManifestEntry(current, params.slug);
  const serialized = serializeStatusManifest(next);

  if (ctx.useGitHubStorage) {
    await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: targetBranch,
      filePath: getStatusManifestRepoPath(ctx),
      content: serialized,
      message: `status: remove ${params.slug}`,
      mode: 'upsert',
    }).catch(() => undefined);
    invalidatePublicReadCache(ctx.repository);
    return;
  }

  if (targetBranch === (ctx.branch || 'main')) {
    await writeLocalStatusManifest(next).catch(() => undefined);
  }
}

export async function listDocSummaries(): Promise<DocSummary[]> {
  const ctx = await resolveActiveGitHubContext();
  if (!ctx.repository || !ctx.repository.includes('/')) {
    return [];
  }

  const cacheKey = ctx.token
    ? null
    : `docs-list:${ctx.repository}:${ctx.branch}:${ctx.repoContentPrefix}`;
  if (cacheKey) {
    const cached = getCachedPublic<DocSummary[]>(cacheKey);
    if (cached) return cached;
  }

  try {
    const [blobs, statusManifest] = await Promise.all([
      listGitHubTreeBlobs({
        token: ctx.token || undefined,
        repository: ctx.repository,
        branch: ctx.branch,
      }),
      readDocStatusManifest(ctx),
    ]);
    const prefix = `${ctx.repoContentPrefix}/`;
    const docEntries = blobs.filter((blob) => {
      if (blob.type !== 'blob' || !blob.path.startsWith(prefix)) return false;
      const rel = blob.path.slice(prefix.length);
      const parts = rel.split('/');
      if (parts.length !== 2) return false;
      const [folder, fileName] = parts;
      if (isReservedDocFolder(folder)) return false;
      if (!/\.(mdx|md)$/i.test(fileName)) return false;
      const name = fileName.replace(/\.(mdx|md)$/i, '');
      return isValidSlugSegment(folder) && isValidSlugSegment(name);
    });

    const nowIso = new Date().toISOString();
    const authorMapPromise = fetchFileAuthorsViaOctokit({
      token: ctx.token || undefined,
      repository: ctx.repository,
      branch: ctx.branch,
      filePaths: docEntries.map((entry) => entry.path),
    });

    const [loaded, fileAuthors] = await Promise.all([
      mapInBatches(docEntries, 8, async (entry) => {
        const rel = entry.path.slice(prefix.length);
        const [folder, fileName] = rel.split('/');
        const name = fileName.replace(/\.(mdx|md)$/i, '');
        const slug = `${folder}/${name}`;
        const fileData = await readGitHubFile({
          token: ctx.token || undefined,
          repository: ctx.repository,
          branch: ctx.branch,
          filePath: entry.path,
        });
        if (!fileData) return null;
        const parsed = matter(fileData.text);
        const rawFrontmatter = parseFrontmatter(
          parsed.data as Record<string, unknown>,
          folder,
          name,
          nowIso
        );
        const effectiveStatus = getEffectiveDocStatus(
          statusManifest,
          slug,
          rawFrontmatter.status
        );
        const frontmatter: DocFrontmatter = {
          ...rawFrontmatter,
          status: effectiveStatus,
        };
        const metrics = computeDocMetrics(parsed.content);
        return {
          slug,
          folder,
          name,
          filePath: entry.path,
          frontmatter,
          metrics,
          sizeBytes: fileData.size,
          mtimeIso: `${frontmatter.updatedAt}T00:00:00.000Z`,
        } satisfies DocSummary;
      }),
      authorMapPromise,
    ]);

    for (const item of loaded) {
      if (!item) continue;
      const ghAuthor = fileAuthors.get(item.filePath);
      if (ghAuthor?.author) {
        item.frontmatter.author = ghAuthor.author;
      }
      if (ghAuthor?.date && /^\d{4}-\d{2}-\d{2}/.test(ghAuthor.date)) {
        item.mtimeIso = ghAuthor.date;
      }
    }

    const sorted = loaded
      .filter((item): item is DocSummary => item !== null)
      .sort((a, b) => {
        const dateCompare = b.frontmatter.updatedAt.localeCompare(a.frontmatter.updatedAt);
        if (dateCompare !== 0) return dateCompare;
        return a.slug.localeCompare(b.slug);
      });

    if (cacheKey) setCachedPublic(cacheKey, sorted, 60_000);
    return sorted;
  } catch {
    return [];
  }
}

export async function getDocBySlug(slugParts: string[]): Promise<DocRecord | null> {
  if (slugParts.length !== 2) return null;
  const [folder, name] = slugParts;
  if (isReservedDocFolder(folder)) return null;
  if (!isValidSlugSegment(folder) || !isValidSlugSegment(name)) return null;

  const ctx = await resolveActiveGitHubContext();
  if (!ctx.repository || !ctx.repository.includes('/')) {
    return null;
  }

  const statusManifest = await readDocStatusManifest(ctx);
  const slug = `${folder}/${name}`;

  for (const ext of ['mdx', 'md']) {
    const filePath = `${ctx.repoContentPrefix}/${folder}/${name}.${ext}`;
    try {
      const fileData = await readGitHubFile({
        token: ctx.token || undefined,
        repository: ctx.repository,
        branch: ctx.branch,
        filePath,
      });
      if (!fileData) continue;
      const parsed = matter(fileData.text);
      const nowIso = new Date().toISOString();
      const rawFrontmatter = parseFrontmatter(
        parsed.data as Record<string, unknown>,
        folder,
        name,
        nowIso
      );
      const authorMap = await fetchFileAuthorsViaOctokit({
        token: ctx.token || undefined,
        repository: ctx.repository,
        branch: ctx.branch,
        filePaths: [filePath],
      });
      const ghAuthor = authorMap.get(filePath);
      const frontmatter: DocFrontmatter = {
        ...rawFrontmatter,
        author: ghAuthor?.author || rawFrontmatter.author || '',
        status: getEffectiveDocStatus(statusManifest, slug, rawFrontmatter.status),
      };
      const metrics = computeDocMetrics(parsed.content);
      const headings = extractHeadings(parsed.content);
      return {
        slug,
        folder,
        name,
        filePath,
        frontmatter,
        metrics,
        sizeBytes: fileData.size,
        mtimeIso: ghAuthor?.date || `${frontmatter.updatedAt}T00:00:00.000Z`,
        content: parsed.content.trim(),
        headings,
      };
    } catch {
      // Try next extension
    }
  }
  return null;
}

export interface UpsertDocInput {
  folder: string;
  name: string;
  title: string;
  description: string;
  status: DocStatus;
  author: string;
  updatedAt?: string;
  tags: string[];
  order?: number;
  content: string;
}

export async function writeDocFile(
  input: UpsertDocInput,
  mode: 'create' | 'update'
): Promise<DocRecord> {
  if (isReservedDocFolder(input.folder)) {
    throw new Error(`"${RESERVED_STATUS_FOLDER}" is a reserved system folder for document statuses.`);
  }
  if (!isValidSlugSegment(input.folder) || !isValidSlugSegment(input.name)) {
    throw new Error('Folder and slug must use lowercase letters, numbers, and hyphens only.');
  }

  const updatedAt =
    input.updatedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.updatedAt)
      ? input.updatedAt
      : new Date().toISOString().slice(0, 10);

  const ctx = await resolveActiveGitHubContext();
  const resolvedAuthor =
    ctx.oauthUser?.login || ctx.oauthUser?.name || input.author.trim() || '';

  const frontmatterObj: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.folder,
    status: input.status,
    ...(resolvedAuthor ? { author: resolvedAuthor } : {}),
    updatedAt,
    tags: input.tags.map((t) => t.trim()).filter(Boolean),
    order: typeof input.order === 'number' && Number.isFinite(input.order) ? input.order : 1,
  };

  const serialized = matter.stringify(`\n${input.content.trim()}\n`, frontmatterObj);
  const slug = `${input.folder}/${input.name}`;

  if (ctx.useGitHubStorage) {
    const filePath = `${ctx.repoContentPrefix}/${input.folder}/${input.name}.mdx`;
    await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath,
      content: serialized,
      message: `docs(${input.folder}): ${mode === 'create' ? 'create' : 'update'} ${input.name}.mdx`,
      mode,
    });

    await writeDocStatusEntry({
      slug,
      status: input.status,
      author: String(frontmatterObj.author),
      branch: ctx.branch,
      commitMessage: `status(${input.folder}): set ${input.name} to ${input.status}`,
    });

    invalidatePublicReadCache(ctx.repository);

    const trimmedContent = input.content.trim();
    const nowIso = new Date().toISOString();
    return {
      slug,
      folder: input.folder,
      name: input.name,
      filePath,
      frontmatter: parseFrontmatter(frontmatterObj, input.folder, input.name, nowIso),
      metrics: computeDocMetrics(trimmedContent),
      sizeBytes: Buffer.byteLength(serialized, 'utf-8'),
      mtimeIso: nowIso,
      content: trimmedContent,
      headings: extractHeadings(trimmedContent),
    };
  }

  throw new Error('Connect and login with GitHub on /sync to create or edit documents.');
}

export async function deleteDocFile(slugParts: string[]): Promise<boolean> {
  if (slugParts.length !== 2) return false;
  const [folder, name] = slugParts;
  if (isReservedDocFolder(folder)) return false;
  if (!isValidSlugSegment(folder) || !isValidSlugSegment(name)) return false;

  const ctx = await resolveActiveGitHubContext();
  if (!ctx.useGitHubStorage) {
    throw new Error('Connect and login with GitHub on /sync to delete documents.');
  }

  for (const ext of ['mdx', 'md']) {
    const filePath = `${ctx.repoContentPrefix}/${folder}/${name}.${ext}`;
    const ok = await deleteGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath,
      message: `docs(${folder}): remove ${name}.${ext}`,
    });
    if (ok) {
      await removeDocStatusEntry({
        slug: `${folder}/${name}`,
        branch: ctx.branch,
      });
      invalidatePublicReadCache(ctx.repository);
      return true;
    }
  }
  return false;
}

export async function listFolders(): Promise<FolderSummary[]> {
  const ctx = await resolveActiveGitHubContext();
  if (!ctx.repository || !ctx.repository.includes('/')) {
    return [];
  }

  const cacheKey = ctx.token
    ? null
    : `folders-list:${ctx.repository}:${ctx.branch}:${ctx.repoContentPrefix}`;
  if (cacheKey) {
    const cached = getCachedPublic<FolderSummary[]>(cacheKey);
    if (cached) return cached;
  }

  const [blobs, docs] = await Promise.all([
    listGitHubTreeBlobs({
      token: ctx.token || undefined,
      repository: ctx.repository,
      branch: ctx.branch,
    }).catch(() => []),
    listDocSummaries(),
  ]);

  const prefix = `${ctx.repoContentPrefix}/`;
  const map = new Map<string, FolderSummary>();
  for (const blob of blobs) {
    if (!blob.path.startsWith(prefix)) continue;
    const rel = blob.path.slice(prefix.length);
    const firstSeg = rel.split('/')[0];
    if (!firstSeg || isReservedDocFolder(firstSeg) || !isValidSlugSegment(firstSeg)) continue;
    if (!map.has(firstSeg)) {
      map.set(firstSeg, {
        name: firstSeg,
        label: formatFolderLabel(firstSeg),
        docCount: 0,
        publishedCount: 0,
        draftCount: 0,
        totalWords: 0,
        lastUpdated: '',
      });
    }
  }

  for (const doc of docs) {
    if (isReservedDocFolder(doc.folder)) continue;
    const bucket = map.get(doc.folder) ?? {
      name: doc.folder,
      label: formatFolderLabel(doc.folder),
      docCount: 0,
      publishedCount: 0,
      draftCount: 0,
      totalWords: 0,
      lastUpdated: '',
    };
    bucket.docCount += 1;
    bucket.totalWords += doc.metrics.wordCount;
    if (doc.frontmatter.status === 'published') {
      bucket.publishedCount += 1;
    } else {
      bucket.draftCount += 1;
    }
    if (!bucket.lastUpdated || doc.frontmatter.updatedAt > bucket.lastUpdated) {
      bucket.lastUpdated = doc.frontmatter.updatedAt;
    }
    map.set(doc.folder, bucket);
  }

  const sorted = Array.from(map.values()).sort(
    (a, b) => b.docCount - a.docCount || a.name.localeCompare(b.name)
  );
  if (cacheKey) setCachedPublic(cacheKey, sorted, 60_000);
  return sorted;
}

export async function createFolder(name: string): Promise<FolderSummary> {
  if (isReservedDocFolder(name)) {
    throw new Error(`"${RESERVED_STATUS_FOLDER}" is a reserved system folder for document statuses.`);
  }
  if (!isValidSlugSegment(name)) {
    throw new Error('Folder name must use lowercase letters, numbers, and hyphens only.');
  }

  const ctx = await resolveActiveGitHubContext();
  if (!ctx.useGitHubStorage) {
    throw new Error('Connect and login with GitHub on /sync to create folders.');
  }

  const blobs = await listGitHubTreeBlobs({
    token: ctx.token,
    repository: ctx.repository,
    branch: ctx.branch,
  }).catch(() => []);
  const folderPrefix = `${ctx.repoContentPrefix}/${name}/`;
  if (blobs.some((blob) => blob.path.startsWith(folderPrefix))) {
    const err = new Error('Folder already exists.');
    (err as Error & { code?: string }).code = 'CONFLICT';
    throw err;
  }
  await upsertGitHubFile({
    token: ctx.token,
    repository: ctx.repository,
    branch: ctx.branch,
    filePath: `${ctx.repoContentPrefix}/${name}/.gitkeep`,
    content: '',
    message: `docs: create folder ${name}`,
    mode: 'create',
  });
  invalidatePublicReadCache(ctx.repository);
  return {
    name,
    label: formatFolderLabel(name),
    docCount: 0,
    publishedCount: 0,
    draftCount: 0,
    totalWords: 0,
    lastUpdated: '',
  };
}

export async function getSidebarConfig(): Promise<SidebarConfig> {
  const ctx = await resolveActiveGitHubContext();
  if (!ctx.repository || !ctx.repository.includes('/')) {
    return { groups: [] };
  }

  const cacheKey = ctx.token ? null : `sidebar:${ctx.repository}:${ctx.branch}:${ctx.repoConfigBase}`;
  if (cacheKey) {
    const cached = getCachedPublic<SidebarConfig>(cacheKey);
    if (cached) return cached;
  }

  try {
    const fileData = await readGitHubFile({
      token: ctx.token || undefined,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath: repoJsonPath(ctx, 'sidebar.json'),
    });
    if (fileData) {
      const parsed = JSON.parse(fileData.text) as SidebarConfig;
      if (parsed && Array.isArray(parsed.groups)) {
        const cleaned: SidebarConfig = {
          groups: parsed.groups.map((group) => ({
            ...group,
            items: Array.isArray(group.items)
              ? group.items.filter((item) => !isReservedDocFolder(item.slug.split('/')[0] || ''))
              : [],
          })),
        };
        if (cacheKey) setCachedPublic(cacheKey, cleaned, 60_000);
        return cleaned;
      }
    }
    return { groups: [] };
  } catch {
    return { groups: [] };
  }
}

export async function saveSidebarConfig(config: SidebarConfig): Promise<SidebarConfig> {
  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath: repoJsonPath(ctx, 'sidebar.json'),
      content: `${JSON.stringify(config, null, 2)}\n`,
      message: 'docs: update sidebar navigation',
      mode: 'upsert',
    });
    invalidatePublicReadCache(ctx.repository);
    return config;
  }

  throw new Error('Connect and login with GitHub on /sync to update sidebar navigation.');
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    try {
      const fileData = await readGitHubFile({
        token: ctx.token,
        repository: ctx.repository,
        branch: ctx.branch,
        filePath: repoJsonPath(ctx, 'site-settings.json'),
      });
      if (fileData) {
        const parsed = JSON.parse(fileData.text) as Partial<SiteSettings>;
        return {
          ...DEFAULT_SETTINGS,
          repository: ctx.repository,
          branch: ctx.branch,
          ...parsed,
          headerNav: normalizeHeaderNav(parsed.headerNav),
        };
      }
      return {
        ...DEFAULT_SETTINGS,
        repository: ctx.repository,
        branch: ctx.branch,
      };
    } catch {
      return {
        ...DEFAULT_SETTINGS,
        repository: ctx.repository,
        branch: ctx.branch,
      };
    }
  }

  return readLocalSiteSettings();
}

export interface SaveSettingsResult {
  settings: SiteSettings;
  storageMode: 'github' | 'local';
  branch: string;
  repository: string;
  commitSha?: string;
  commitUrl?: string;
  warning?: string;
}

export async function saveSiteSettingsWithMeta(settings: SiteSettings): Promise<SaveSettingsResult> {
  const ctx = await resolveActiveGitHubContext();
  const normalizedRepo = normalizeRepoIdentifier(settings.repository) || ctx.repository;
  const normalizedBranch = (settings.branch || ctx.branch || 'main').trim();
  const nextSettings: SiteSettings = {
    ...settings,
    repository: normalizedRepo,
    branch: normalizedBranch,
  };

  if (ctx.useGitHubStorage) {
    const res = await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath: repoJsonPath(ctx, 'site-settings.json'),
      content: `${JSON.stringify(nextSettings, null, 2)}\n`,
      message: 'docs: update site settings',
      mode: 'upsert',
    });
    // Also mirror locally so reader/shell stays immediately consistent
    await writeJsonWithFallback(SETTINGS_PATH, nextSettings).catch(() => undefined);
    return {
      settings: nextSettings,
      storageMode: 'github',
      branch: ctx.branch,
      repository: ctx.repository,
      commitSha: res.commitSha || undefined,
      commitUrl: res.commitUrl,
    };
  }

  await writeJsonWithFallback(SETTINGS_PATH, nextSettings);
  return {
    settings: nextSettings,
    storageMode: 'local',
    branch: normalizedBranch,
    repository: normalizedRepo,
    warning:
      'Saved locally only. Click "Login with GitHub" on GitHub App & Sync (/sync) to commit settings directly to GitHub.',
  };
}

export async function saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  const result = await saveSiteSettingsWithMeta(settings);
  return result.settings;
}

const IMAGE_EXTENSIONS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif']);

export async function listMediaAssets(): Promise<MediaAsset[]> {
  const ctx = await resolveActiveGitHubContext();
  if (!ctx.repository || !ctx.repository.includes('/')) {
    return [];
  }

  const cacheKey = ctx.token ? null : `media-list:${ctx.repository}:${ctx.branch}`;
  if (cacheKey) {
    const cached = getCachedPublic<MediaAsset[]>(cacheKey);
    if (cached) return cached;
  }

  try {
    const blobs = await listGitHubTreeBlobs({
      token: ctx.token || undefined,
      repository: ctx.repository,
      branch: ctx.branch,
    });
    const nowIso = new Date().toISOString();
    const assets: MediaAsset[] = [];
    for (const blob of blobs) {
      if (blob.type !== 'blob' || !blob.path.startsWith('public/media/')) continue;
      const fileName = blob.path.slice('public/media/'.length);
      if (!fileName || fileName.includes('/')) continue;
      const ext = path.extname(fileName).toLowerCase();
      if (!IMAGE_EXTENSIONS.has(ext)) continue;
      assets.push({
        name: fileName,
        url: `/api/media/${encodeURIComponent(fileName)}`,
        sizeBytes: blob.size,
        extension: ext.replace('.', '').toUpperCase(),
        updatedAt: nowIso,
      });
    }
    const sorted = assets.sort((a, b) => a.name.localeCompare(b.name));
    if (cacheKey) setCachedPublic(cacheKey, sorted, 60_000);
    return sorted;
  } catch {
    return [];
  }
}

export async function readMediaAssetBuffer(
  fileName: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeBase = path.basename(fileName);
  if (safeBase !== fileName || !/^[a-zA-Z0-9._-]+$/.test(safeBase)) return null;
  const ext = path.extname(safeBase).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) return null;

  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
  };
  const mimeType = mimeMap[ext] || 'application/octet-stream';

  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    const fileData = await readGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath: `public/media/${safeBase}`,
    }).catch(() => null);
    if (fileData) {
      return { buffer: fileData.buffer, mimeType };
    }
  }

  try {
    const target = assertInsideDir(MEDIA_DIR, path.join(MEDIA_DIR, safeBase));
    const buffer = await fs.readFile(target);
    return { buffer, mimeType };
  } catch {
    return null;
  }
}

export async function deleteMediaAsset(fileName: string): Promise<boolean> {
  const safeBase = path.basename(fileName);
  if (safeBase !== fileName || !/^[a-zA-Z0-9._-]+$/.test(safeBase)) return false;

  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    return deleteGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath: `public/media/${safeBase}`,
      message: `media: delete ${safeBase}`,
    });
  }

  const target = assertInsideDir(MEDIA_DIR, path.join(MEDIA_DIR, safeBase));
  try {
    await fs.unlink(target);
    return true;
  } catch {
    return false;
  }
}

export async function saveMediaAsset(fileName: string, buffer: Buffer): Promise<MediaAsset> {
  const safeBase = path.basename(fileName).toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  const ext = path.extname(safeBase).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file type. Upload PNG, JPG, WebP, GIF, or SVG.');
  }

  const ctx = await resolveActiveGitHubContext();
  if (ctx.useGitHubStorage) {
    await upsertGitHubFile({
      token: ctx.token,
      repository: ctx.repository,
      branch: ctx.branch,
      filePath: `public/media/${safeBase}`,
      content: buffer,
      message: `media: upload ${safeBase}`,
      mode: 'upsert',
    });
    return {
      name: safeBase,
      url: `/api/media/${encodeURIComponent(safeBase)}`,
      sizeBytes: buffer.byteLength,
      extension: ext.replace('.', '').toUpperCase(),
      updatedAt: new Date().toISOString(),
    };
  }

  await ensureDir(MEDIA_DIR);
  const target = assertInsideDir(MEDIA_DIR, path.join(MEDIA_DIR, safeBase));
  await fs.writeFile(target, buffer);
  const stat = await fs.stat(target);
  return {
    name: safeBase,
    url: `/media/${encodeURIComponent(safeBase)}`,
    sizeBytes: stat.size,
    extension: ext.replace('.', '').toUpperCase(),
    updatedAt: stat.mtime.toISOString(),
  };
}

async function fetchGitHubCommits(
  repository: string,
  branch: string,
  token: string | undefined,
  limit: number
): Promise<RepoCommit[] | null> {
  if (!repository || !repository.includes('/')) return null;
  const cacheKey = token ? null : `commits:${repository}:${branch}:${limit}`;
  if (cacheKey) {
    const cached = getCachedPublic<RepoCommit[]>(cacheKey);
    if (cached) return cached;
  }
  try {
    const { owner, repo } = parseGitHubRepo(repository);
    const octokit = createOctokitClient(token);
    const res = await octokit.rest.repos.listCommits({
      owner,
      repo,
      sha: branch.trim() || undefined,
      per_page: Math.min(Math.max(1, limit), 100),
    });
    if (!Array.isArray(res.data)) return null;
    const mapped: RepoCommit[] = res.data.map((row) => {
      const sha = row.sha || '';
      const rawMessage = row.commit?.message || '';
      const firstLine = rawMessage.split('\n')[0]?.trim() || 'Commit';
      return {
        hash: sha,
        shortHash: sha.slice(0, 7),
        author: row.commit?.author?.name || row.author?.login || 'GitHub User',
        date: row.commit?.author?.date || '',
        message: firstLine,
      };
    });
    if (cacheKey) {
      setCachedPublic(cacheKey, mapped, 60_000);
    }
    return mapped;
  } catch {
    return null;
  }
}

export async function getTotalCommitCount(branchOverride?: string): Promise<number> {
  const ctx = await resolveActiveGitHubContext();
  const targetBranch = branchOverride?.trim() || ctx.branch || 'main';
  if (ctx.repository && ctx.repository.includes('/')) {
    const remoteCount = await countCommitsViaOctokit({
      token: ctx.token || undefined,
      repository: ctx.repository,
      branch: targetBranch,
    });
    if (remoteCount !== null) return remoteCount;
  }

  try {
    const { stdout } = await execFileAsync('git', ['rev-list', '--count', 'HEAD'], {
      cwd: ROOT_DIR,
      timeout: 5000,
    });
    const parsed = Number.parseInt(stdout.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  } catch {
    // Git CLI unavailable
  }

  return 0;
}

export async function listRepoCommits(limit = 30): Promise<RepoCommit[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
  const ctx = await resolveActiveGitHubContext();

  // Always prefer real GitHub repository commits via Octokit
  if (ctx.repository && ctx.repository.includes('/')) {
    const remoteCommits = await fetchGitHubCommits(
      ctx.repository,
      ctx.branch,
      ctx.token || undefined,
      safeLimit
    );
    if (remoteCommits) return remoteCommits;
  }

  // Fallback only to real git log history if available; never fabricate fake commits
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['log', `-n`, `${safeLimit}`, '--pretty=format:%H%x1f%h%x1f%an%x1f%aI%x1f%s'],
      { cwd: ROOT_DIR, timeout: 5000 }
    );
    const parsed = stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [hash, shortHash, author, date, message] = line.split('\x1f');
        return {
          hash: hash || '',
          shortHash: shortHash || '',
          author: author || 'Unknown',
          date: date || '',
          message: message || '',
        };
      });
    if (parsed.length > 0) return parsed;
  } catch {
    // Git CLI unavailable
  }

  return [];
}

export async function getShellCounts(): Promise<ShellCounts> {
  const ctx = await resolveActiveGitHubContext();
  const [docs, folders, media, totalCommits, openPulls] = await Promise.all([
    listDocSummaries(),
    listFolders(),
    listMediaAssets(),
    getTotalCommitCount(),
    ctx.repository && ctx.repository.includes('/')
      ? countOpenPullsViaOctokit({
          token: ctx.token || undefined,
          repository: ctx.repository,
        })
      : Promise.resolve(0),
  ]);
  return {
    docs: docs.length,
    folders: folders.length,
    media: media.length,
    commits: totalCommits,
    openPulls: openPulls ?? 0,
  };
}

export async function listWebhookDeliveries(): Promise<WebhookDelivery[]> {
  const rows = await readJsonWithFallback<WebhookDelivery[]>(WEBHOOK_DELIVERIES_PATH);
  if (!Array.isArray(rows)) return [];
  const nowMs = Date.now();
  return rows.slice(0, 15).map((item) => ({
    ...item,
    timeAgo: formatRelativeSyncTime(item.timestampIso, nowMs),
  }));
}

export async function recordWebhookDelivery(entry: Omit<WebhookDelivery, 'timeAgo'>): Promise<void> {
  const existing = (await readJsonWithFallback<WebhookDelivery[]>(WEBHOOK_DELIVERIES_PATH)) ?? [];
  const next: WebhookDelivery[] = [
    { ...entry, timeAgo: 'Just now' },
    ...existing.filter((item) => item.id !== entry.id),
  ].slice(0, 25);
  await writeJsonWithFallback(WEBHOOK_DELIVERIES_PATH, next);
}

async function fileSizeSafe(targetPath: string): Promise<number> {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

async function resolveRuntimeHostDomain(settingsDomain: string): Promise<string> {
  try {
    const reqHeaders = await headers();
    const appUrl = getAppUrl(reqHeaders);
    if (appUrl && !appUrl.includes('localhost:3000')) {
      return appUrl;
    }
  } catch {
    // No active request headers
  }
  const siteUrl = process.env['NEXT_PUBLIC_SITE_URL']?.trim();
  if (siteUrl) return siteUrl;
  const vercelProd = process.env['VERCEL_PROJECT_PRODUCTION_URL']?.trim();
  if (vercelProd) return vercelProd;
  const vercelUrl = process.env['VERCEL_URL']?.trim();
  if (vercelUrl) return vercelUrl;
  return settingsDomain;
}

export interface RealtimeGitHubCheck {
  connected: boolean;
  connectionState: SyncConnectionState;
  statusLabel: string;
  statusDetail: string;
  latencyMs: number | null;
  repoVisibility?: 'public' | 'private';
  defaultBranch?: string;
  latestCommitIso?: string;
  missingRequiredKeys: string[];
  checkedAt: string;
}

export async function checkGitHubRealtimeStatus(
  repoOverride?: string,
  branchOverride?: string
): Promise<RealtimeGitHubCheck> {
  const checkedAt = new Date().toISOString();
  const ctx = await resolveActiveGitHubContext();
  const token = ctx.token;
  const repository = normalizeRepoIdentifier(repoOverride || ctx.repository || '');
  const branch = (branchOverride || ctx.branch || 'main').trim();

  const appConfig = getGitHubAppConfig(
    ctx.disconnectedCookie,
    ctx.activeMetaCookie,
    ctx.persistedAppMeta
  );
  const missingRequiredKeys: string[] = [];
  if (!token) {
    if (appConfig.configured) {
      missingRequiredKeys.push('Host .env Deployment Keys');
    } else {
      missingRequiredKeys.push('GitHub App Manifest Setup');
    }
  }
  if (!repository || !repository.includes('/')) {
    missingRequiredKeys.push('GITHUB_REPO');
  }

  if (!token) {
    const allEnvReady =
      Boolean(appConfig.appId) &&
      Boolean(appConfig.appSlug) &&
      Boolean(appConfig.clientId) &&
      appConfig.hasClientSecret &&
      appConfig.hasWebhookSecret;

    if (appConfig.configured && allEnvReady) {
      return {
        connected: false,
        connectionState: 'not_configured',
        statusLabel: 'Login Required',
        statusDetail: `GitHub App @${appConfig.appSlug} is ready. Click "Login with GitHub" to authorize commits, branches, and PRs using your User OAuth token.`,
        latencyMs: null,
        missingRequiredKeys: ['User OAuth Login'],
        checkedAt,
      };
    }

    if (appConfig.configured) {
      return {
        connected: false,
        connectionState: 'not_configured',
        statusLabel: 'Add Host .env Keys',
        statusDetail: `GitHub App @${appConfig.appSlug} created. Add all 6 generated env variables (including SESSION_SECRET) to your host environment, redeploy, and click "Login with GitHub".`,
        latencyMs: null,
        missingRequiredKeys,
        checkedAt,
      };
    }

    return {
      connected: false,
      connectionState: 'not_configured',
      statusLabel: 'Not Connected',
      statusDetail: 'Create a private GitHub App via Manifest to connect your repository automatically.',
      latencyMs: null,
      missingRequiredKeys,
      checkedAt,
    };
  }

  if (!repository || !repository.includes('/')) {
    return {
      connected: false,
      connectionState: 'not_configured',
      statusLabel: 'Select Repo',
      statusDetail: 'Install the GitHub App on a repository to bind it automatically.',
      latencyMs: null,
      missingRequiredKeys,
      checkedAt,
    };
  }

  const startedAt = Date.now();
  try {
    const { owner, repo } = parseGitHubRepo(repository);
    const octokit = createOctokitClient(token);
    const repoRes = await octokit.rest.repos.get({ owner, repo });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const repoData = repoRes.data;

    try {
      await octokit.rest.repos.getBranch({ owner, repo, branch });
    } catch (branchErr) {
      const bStatus = (branchErr as { status?: number }).status;
      if (bStatus === 404) {
        return {
          connected: false,
          connectionState: 'error',
          statusLabel: 'Branch Missing',
          statusDetail: `Branch "${branch}" was not found in ${repository}.`,
          latencyMs,
          repoVisibility: repoData.private ? 'private' : 'public',
          defaultBranch: repoData.default_branch,
          missingRequiredKeys,
          checkedAt,
        };
      }
    }

    return {
      connected: true,
      connectionState: 'connected',
      statusLabel: 'Connected',
      statusDetail:
        ctx.authMode === 'oauth' && ctx.oauthUser
          ? `Connected as @${ctx.oauthUser.login} · ${repository} @ ${branch} (${latencyMs} ms)`
          : `Verified ${repository} @ ${branch} (${latencyMs} ms)`,
      latencyMs,
      repoVisibility: repoData.private ? 'private' : 'public',
      defaultBranch: repoData.default_branch,
      latestCommitIso: repoData.pushed_at ?? undefined,
      missingRequiredKeys: [],
      checkedAt,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const status = (err as { status?: number }).status;
    if (status === 401) {
      return {
        connected: false,
        connectionState: 'error',
        statusLabel: 'Session Expired',
        statusDetail: 'GitHub rejected the token (401). Reconnect your GitHub account.',
        latencyMs,
        missingRequiredKeys,
        checkedAt,
      };
    }
    if (status === 403) {
      return {
        connected: false,
        connectionState: 'error',
        statusLabel: 'Access Denied',
        statusDetail: 'GitHub token lacks repository permission or rate limit exceeded (403).',
        latencyMs,
        missingRequiredKeys,
        checkedAt,
      };
    }
    if (status === 404) {
      return {
        connected: false,
        connectionState: 'error',
        statusLabel: 'Repo Not Found',
        statusDetail: `Repository "${repository}" not found or inaccessible (404).`,
        latencyMs,
        missingRequiredKeys,
        checkedAt,
      };
    }
    if (typeof status === 'number') {
      return {
        connected: false,
        connectionState: 'error',
        statusLabel: `HTTP ${status}`,
        statusDetail: `GitHub API returned status ${status}.`,
        latencyMs,
        missingRequiredKeys,
        checkedAt,
      };
    }
    return {
      connected: false,
      connectionState: 'error',
      statusLabel: 'Unreachable',
      statusDetail: 'Could not reach api.github.com.',
      latencyMs: null,
      missingRequiredKeys,
      checkedAt,
    };
  }
}

export async function getShellSyncStatus(): Promise<ShellSyncStatus> {
  const ctx = await resolveActiveGitHubContext();
  const appConfig = getGitHubAppConfig(
    ctx.disconnectedCookie,
    ctx.activeMetaCookie,
    ctx.persistedAppMeta
  );
  const live = await checkGitHubRealtimeStatus(ctx.repository, ctx.branch);

  return {
    connectionState: live.connectionState,
    statusLabel: live.statusLabel,
    statusDetail: live.statusDetail,
    repository: ctx.repository,
    branch: ctx.branch,
    authMode: ctx.authMode,
    appInstalled: appConfig.configured,
    appSlug: appConfig.appSlug || undefined,
    oauthUserLogin: ctx.oauthUser?.login,
    oauthUserName: ctx.oauthUser?.name,
    oauthUserAvatarUrl: ctx.oauthUser?.avatarUrl,
    checkedAt: live.checkedAt,
  };
}

export async function getGitHubSyncSnapshot(
  forceDisconnected?: '1' | '0'
): Promise<GitHubSyncSnapshot> {
  const ctx = await resolveActiveGitHubContext(forceDisconnected);
  const [localSettings, persisted, docs, media, deliveries, sidebarSize, settingsSize, syncSize] =
    await Promise.all([
      readLocalSiteSettings(),
      readPersistedSyncConfig(),
      listDocSummaries(),
      listMediaAssets(),
      listWebhookDeliveries(),
      fileSizeSafe(SIDEBAR_PATH),
      fileSizeSafe(SETTINGS_PATH),
      fileSizeSafe(SYNC_CONFIG_PATH),
    ]);

  const webhookUrl = buildWebhookEndpoint(await resolveRuntimeHostDomain(localSettings.domain));
  const live = await checkGitHubRealtimeStatus(ctx.repository, ctx.branch);

  const lastSyncedAt = live.connected
    ? persisted.lastSyncedAt || live.latestCommitIso || live.checkedAt
    : persisted.lastSyncedAt ?? null;
  const lastLatencyMs =
    live.latencyMs ??
    (typeof persisted.lastLatencyMs === 'number' && persisted.lastLatencyMs > 0
      ? Math.round(persisted.lastLatencyMs)
      : null);

  const config: GitHubSyncConfig = {
    repository: ctx.repository,
    branch: ctx.branch,
    contentDir: ctx.contentDir,
    autoRebuild: ctx.autoRebuild,
    webhookUrl,
    lastSyncedAt,
    lastLatencyMs,
  };

  const resolvedApp = getResolvedGitHubAppSecrets(ctx.disconnectedCookie);
  const appIdEnv = resolvedApp.appId;
  const appSlugEnv = resolvedApp.appSlug;
  const clientIdEnv = resolvedApp.clientId;
  const clientSecretEnv = resolvedApp.clientSecret;
  const webhookSecretEnv = resolvedApp.webhookSecret;
  const adminPasswordEnv = process.env['ADMIN_PASSWORD']?.trim();

  const envVariables: SyncEnvVariable[] = [
    {
      key: 'GITHUB_APP_ID',
      description: 'GitHub App numeric ID (generated via App Manifest)',
      scope: 'All Envs',
      isSecret: false,
      required: true,
      configured: Boolean(appIdEnv),
      source: appIdEnv ? 'env' : 'missing',
      displayValue: appIdEnv || 'Not set in environment',
    },
    {
      key: 'GITHUB_APP_SLUG',
      description: 'GitHub App slug (repository installation & settings URL)',
      scope: 'All Envs',
      isSecret: false,
      required: true,
      configured: Boolean(appSlugEnv),
      source: appSlugEnv ? 'env' : 'missing',
      displayValue: appSlugEnv || 'Not set in environment',
    },
    {
      key: 'GITHUB_CLIENT_ID',
      description: 'GitHub App Client ID (generated via App Manifest)',
      scope: 'All Envs',
      isSecret: false,
      required: true,
      configured: Boolean(clientIdEnv),
      source: clientIdEnv ? 'env' : 'missing',
      displayValue: clientIdEnv || 'Not set in environment',
    },
    {
      key: 'GITHUB_CLIENT_SECRET',
      description: 'GitHub App Client Secret (server-side verification)',
      scope: 'Secret',
      isSecret: true,
      required: true,
      configured: Boolean(clientSecretEnv),
      source: clientSecretEnv ? 'env' : 'missing',
      displayValue: clientSecretEnv
        ? maskSecretPresence(clientSecretEnv)
        : 'Not set in environment',
    },
    {
      key: 'GITHUB_WEBHOOK_SECRET',
      description: 'HMAC SHA-256 secret for /api/webhooks/github',
      scope: 'Secret',
      isSecret: true,
      required: true,
      configured: Boolean(webhookSecretEnv),
      source: webhookSecretEnv ? 'env' : 'missing',
      displayValue: webhookSecretEnv
        ? maskSecretPresence(webhookSecretEnv)
        : 'Not set in environment',
    },
    {
      key: 'SESSION_SECRET',
      description: '32-byte key encrypting the HttpOnly User OAuth session cookie (AES-256-GCM)',
      scope: 'Secret',
      isSecret: true,
      required: true,
      configured: Boolean(resolvedApp.sessionSecret),
      source: resolvedApp.sessionSecret ? 'env' : 'missing',
      displayValue: resolvedApp.sessionSecret
        ? maskSecretPresence(resolvedApp.sessionSecret)
        : 'Not set in environment',
    },
    {
      key: 'ADMIN_PASSWORD',
      description: 'Admin panel access password',
      scope: 'Secret',
      isSecret: true,
      required: false,
      configured: Boolean(adminPasswordEnv),
      source: adminPasswordEnv ? 'env' : 'missing',
      displayValue: adminPasswordEnv
        ? maskSecretPresence(adminPasswordEnv)
        : 'Claimed or set in .env',
    },
  ];

  const readyEnvCount = envVariables.filter((item) => item.source === 'env').length;
  const mdxBytes = docs.reduce((sum, doc) => sum + doc.sizeBytes, 0);
  const mediaBytes = media.reduce((sum, asset) => sum + asset.sizeBytes, 0);
  const configBytes = sidebarSize + settingsSize + syncSize;

  const storage = computeStorageBreakdown({
    mdxBytes,
    mediaBytes,
    configBytes,
    docCount: docs.length,
    mediaCount: media.length,
  });

  return {
    config,
    connected: live.connected,
    connectionState: live.connectionState,
    statusLabel: live.statusLabel,
    statusDetail: live.statusDetail,
    authMode: ctx.authMode,
    oauthConfigured: ctx.oauthConfigured,
    oauthUser: ctx.oauthUser,
    storageMode: ctx.useGitHubStorage ? 'github' : 'local',
    repoVisibility: live.repoVisibility,
    defaultBranch: live.defaultBranch,
    lastCheckedAt: live.checkedAt,
    missingRequiredKeys: live.missingRequiredKeys,
    readyEnvCount,
    totalEnvCount: envVariables.length,
    envVariables,
    storage,
    deliveries,
  };
}

export async function saveGitHubSyncConfig(input: {
  repository: string;
  branch: string;
  contentDir: string;
  autoRebuild: boolean;
  lastSyncedAt?: string;
  lastLatencyMs?: number;
}): Promise<GitHubSyncSnapshot> {
  const [settings, prevSync] = await Promise.all([
    readLocalSiteSettings(),
    readPersistedSyncConfig(),
  ]);
  const cleanRepo = normalizeRepoIdentifier(input.repository) || settings.repository;
  const cleanBranch = input.branch.trim() || 'main';
  const cleanDir = input.contentDir.trim().startsWith('/')
    ? input.contentDir.trim()
    : `/${input.contentDir.trim() || 'content/docs'}`;

  await Promise.all([
    writeJsonWithFallback(SETTINGS_PATH, {
      ...settings,
      repository: cleanRepo,
      branch: cleanBranch,
    }),
    writeJsonWithFallback(SYNC_CONFIG_PATH, {
      ...prevSync,
      contentDir: cleanDir,
      autoRebuild: input.autoRebuild,
      lastSyncedAt: input.lastSyncedAt ?? prevSync.lastSyncedAt,
      lastLatencyMs: input.lastLatencyMs ?? prevSync.lastLatencyMs,
    }),
  ]);

  return getGitHubSyncSnapshot();
}

export async function testGitHubConnection(): Promise<{
  ok: boolean;
  connectionState: SyncConnectionState;
  statusLabel: string;
  latencyMs: number | null;
  message: string;
}> {
  const live = await checkGitHubRealtimeStatus();
  return {
    ok: live.connected,
    connectionState: live.connectionState,
    statusLabel: live.statusLabel,
    latencyMs: live.latencyMs,
    message: live.statusDetail,
  };
}

export async function getAdminGitHubAuthState(
  forceDisconnected?: '1' | '0'
): Promise<GitHubAuthState> {
  let adminCookie: string | undefined;
  try {
    const cookieStore = await cookies();
    adminCookie = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  } catch {
    // Outside request scope
  }

  const [adminAuthMode, ctx, localSettings] = await Promise.all([
    getAdminAuthMode(),
    resolveActiveGitHubContext(forceDisconnected),
    readLocalSiteSettings(),
  ]);

  const adminAuthenticated = verifyAdminSessionToken(adminCookie);
  const appConfig = getGitHubAppConfig(
    ctx.disconnectedCookie,
    ctx.activeMetaCookie,
    ctx.persistedAppMeta
  );
  const webhookUrl = buildWebhookEndpoint(await resolveRuntimeHostDomain(localSettings.domain));
  const live = await checkGitHubRealtimeStatus(ctx.repository, ctx.branch);

  const liveVerification = appConfig.configured
    ? await verifyGitHubAppLive({
        appId: appConfig.appId,
        appSlug: appConfig.appSlug,
        clientId: appConfig.clientId,
        hasClientSecret: appConfig.hasClientSecret,
        hasWebhookSecret: appConfig.hasWebhookSecret,
        oauthConnected: ctx.authMode === 'oauth',
        repoConnected: live.connected,
      })
    : null;

  const repoBoundViaApp = Boolean(
    appConfig.installedRepository ||
      appConfig.installationId ||
      (liveVerification?.appVerified && ctx.repository)
  );

  const webhookStatus =
    appConfig.configured && appConfig.hasWebhookSecret && (live.connected || repoBoundViaApp)
      ? 'connected_syncing'
      : appConfig.configured
        ? 'pending'
        : 'unconfigured';

  return {
    adminAuthenticated,
    adminAuthMode,
    setupStage: appConfig.configured ? 'configured' : 'first-time',
    appConfig,
    liveVerification,
    oauthConnected: ctx.authMode === 'oauth',
    authMode: ctx.authMode,
    user: ctx.oauthUser,
    selection: {
      repository: ctx.repository,
      branch: ctx.branch,
      contentDir: ctx.contentDir,
      autoRebuild: ctx.autoRebuild,
    },
    webhookUrl,
    webhookStatus,
    connectionLabel: live.statusLabel,
    connectionDetail: live.statusDetail,
  };
}

export async function getAnalyticsSnapshot(windowDays = 30): Promise<AnalyticsSnapshot> {
  const ctx = await resolveActiveGitHubContext();
  let source: AnalyticsSnapshot['source'] = ctx.useGitHubStorage ? 'github' : 'unconnected';
  let authRequired = !ctx.useGitHubStorage;
  let warning: string | undefined;

  let docs: DocSummary[] = [];
  let folders: FolderSummary[] = [];
  let media: MediaAsset[] = [];
  let sidebar: SidebarConfig = { groups: [] };
  let repoStats: Awaited<ReturnType<typeof fetchRepoStatsViaOctokit>> = null;
  let contributors: Array<{ login: string; avatarUrl: string; contributions: number }> = [];
  let recentCommits: RepoCommit[] = [];
  let totalCommits = 0;

  if (ctx.repository && ctx.repository.includes('/')) {
    const [
      loadedDocs,
      loadedFolders,
      loadedMedia,
      loadedSidebar,
      fetchedRepoStats,
      fetchedContributors,
      fetchedCommits,
      fetchedCommitCount,
    ] = await Promise.all([
      listDocSummaries(),
      listFolders(),
      listMediaAssets(),
      ctx.useGitHubStorage
        ? getSidebarConfig()
        : readGitHubFile({
            repository: ctx.repository,
            branch: ctx.branch,
            filePath: repoJsonPath(ctx, 'sidebar.json'),
          })
            .then((file) => {
              if (!file) return { groups: [] } as SidebarConfig;
              const parsed = JSON.parse(file.text) as SidebarConfig;
              return Array.isArray(parsed?.groups) ? parsed : { groups: [] };
            })
            .catch(() => ({ groups: [] }) as SidebarConfig),
      fetchRepoStatsViaOctokit({
        token: ctx.token || undefined,
        repository: ctx.repository,
      }),
      fetchGitHubContributorsViaOctokit({
        token: ctx.token || undefined,
        repository: ctx.repository,
      }),
      fetchGitHubCommits(ctx.repository, ctx.branch, ctx.token || undefined, 100),
      countCommitsViaOctokit({
        token: ctx.token || undefined,
        repository: ctx.repository,
        branch: ctx.branch,
      }),
    ]);

    docs = loadedDocs;
    folders = loadedFolders;
    media = loadedMedia;
    sidebar = loadedSidebar;
    repoStats = fetchedRepoStats;
    contributors = fetchedContributors;
    recentCommits = fetchedCommits ?? [];
    totalCommits = fetchedCommitCount ?? recentCommits.length;

    if (ctx.useGitHubStorage) {
      source = 'github';
      authRequired = false;
    } else if (repoStats || docs.length > 0 || recentCommits.length > 0) {
      source = 'github-public';
      authRequired = true;
      warning = `Showing live data from ${ctx.repository}@${ctx.branch}. Sign in with GitHub on /sync to unlock editing and private repository access.`;
    } else {
      source = 'unconnected';
      authRequired = true;
      warning = `Could not reach ${ctx.repository} without credentials (private repository or rate limit). Sign in with GitHub on /sync.`;
    }
  } else {
    source = 'unconnected';
    authRequired = true;
    warning = 'No GitHub repository is connected yet. Connect your GitHub App on /sync to view real repository analytics.';
  }

  const slugSet = new Set(docs.map((doc) => doc.slug));
  let sidebarItemCount = 0;
  let brokenSidebarLinks = 0;
  for (const group of sidebar.groups) {
    for (const item of group.items) {
      const folder = item.slug.split('/')[0] || '';
      if (isReservedDocFolder(folder)) continue;
      sidebarItemCount += 1;
      if (!slugSet.has(item.slug)) brokenSidebarLinks += 1;
    }
  }

  let publishedDocs = 0;
  let draftDocs = 0;
  let totalWords = 0;
  let totalReadingMinutes = 0;
  let totalCodeBlocks = 0;
  let totalHeadings = 0;
  let totalLinks = 0;
  let totalTables = 0;
  let totalLists = 0;
  let totalInternalLinks = 0;
  let totalExternalLinks = 0;

  const authorMap = new Map<string, AuthorStat>();
  const healthChecks: HealthIssue[] = [];
  const latestTimestamp = docs.length > 0
    ? Math.max(...docs.map((d) => new Date(`${d.frontmatter.updatedAt}T00:00:00Z`).getTime()))
    : Date.now();
  const staleCutoffMs = latestTimestamp - 90 * 24 * 60 * 60 * 1000;

  // Seed real GitHub contributors first
  for (const contrib of contributors) {
    authorMap.set(contrib.login, {
      author: contrib.login,
      avatarUrl: contrib.avatarUrl || undefined,
      docs: 0,
      published: 0,
      words: 0,
      codeBlocks: 0,
      commits: contrib.contributions,
    });
  }

  for (const doc of docs) {
    if (doc.frontmatter.status === 'published') {
      publishedDocs += 1;
    } else {
      draftDocs += 1;
    }

    totalWords += doc.metrics.wordCount;
    totalReadingMinutes += doc.metrics.readingMinutes;
    totalCodeBlocks += doc.metrics.codeBlockCount;
    totalHeadings += doc.metrics.headingCount;
    totalLinks += doc.metrics.linkCount;
    totalTables += doc.metrics.tableCount;
    totalLists += doc.metrics.listCount;
    totalInternalLinks += doc.metrics.internalLinkCount;
    totalExternalLinks += doc.metrics.externalLinkCount;

    const docAuthor = doc.frontmatter.author.trim();
    if (docAuthor && docAuthor.toLowerCase() !== 'arman hossen') {
      const matchedKey = Array.from(authorMap.keys()).find(
        (key) => key.toLowerCase() === docAuthor.toLowerCase()
      );
      const keyToUse = matchedKey ?? docAuthor;
      const existingAuthor = authorMap.get(keyToUse) ?? {
        author: keyToUse,
        docs: 0,
        published: 0,
        words: 0,
        codeBlocks: 0,
        commits: 0,
      };
      existingAuthor.docs += 1;
      if (doc.frontmatter.status === 'published') existingAuthor.published += 1;
      existingAuthor.words += doc.metrics.wordCount;
      existingAuthor.codeBlocks += doc.metrics.codeBlockCount;
      authorMap.set(keyToUse, existingAuthor);
    }

    if (!doc.frontmatter.description) {
      healthChecks.push({
        slug: doc.slug,
        title: doc.frontmatter.title,
        severity: 'warning',
        issue: 'Missing description',
        detail: 'Add a concise frontmatter description for search and reader previews.',
      });
    }
    if (doc.frontmatter.tags.length === 0) {
      healthChecks.push({
        slug: doc.slug,
        title: doc.frontmatter.title,
        severity: 'info',
        issue: 'No tags assigned',
        detail: 'Add topic tags in frontmatter to improve filtering.',
      });
    }
    if (doc.metrics.wordCount < 100) {
      healthChecks.push({
        slug: doc.slug,
        title: doc.frontmatter.title,
        severity: 'warning',
        issue: 'Short document',
        detail: `Contains only ${doc.metrics.wordCount} prose words.`,
      });
    }
    const docDateMs = new Date(`${doc.frontmatter.updatedAt}T00:00:00Z`).getTime();
    if (docDateMs < staleCutoffMs) {
      healthChecks.push({
        slug: doc.slug,
        title: doc.frontmatter.title,
        severity: 'info',
        issue: 'Review overdue (>90 days)',
        detail: `Last updated on ${doc.frontmatter.updatedAt}.`,
      });
    }
  }

  for (const group of sidebar.groups) {
    for (const item of group.items) {
      const folder = item.slug.split('/')[0] || '';
      if (isReservedDocFolder(folder)) continue;
      if (!slugSet.has(item.slug)) {
        healthChecks.push({
          slug: item.slug,
          title: item.label,
          severity: 'warning',
          issue: 'Broken sidebar reference',
          detail: `Group "${group.title}" points to a missing MDX file.`,
        });
      }
    }
  }

  const statusBreakdown: StatusPoint[] = [
    { status: 'published', label: STATUS_META.published.label, count: publishedDocs, color: STATUS_META.published.color },
    { status: 'draft', label: STATUS_META.draft.label, count: draftDocs, color: STATUS_META.draft.color },
  ];

  const folderStats: FolderStatPoint[] = folders.map((folder) => ({
    folder: folder.name,
    label: folder.label,
    docs: folder.docCount,
    published: folder.publishedCount,
    draft: folder.draftCount,
    words: folder.totalWords,
  }));

  const dateMap = new Map<string, { docs: number; words: number }>();
  for (const doc of docs) {
    const key = doc.frontmatter.updatedAt;
    const prev = dateMap.get(key) ?? { docs: 0, words: 0 };
    prev.docs += 1;
    prev.words += doc.metrics.wordCount;
    dateMap.set(key, prev);
  }

  const sortedDates = Array.from(dateMap.keys()).sort((a, b) => a.localeCompare(b));
  const cutoffDateMs = latestTimestamp - windowDays * 24 * 60 * 60 * 1000;
  let runningDocs = 0;
  const fullTimeline: TimelinePoint[] = sortedDates.map((date) => {
    const bucket = dateMap.get(date)!;
    runningDocs += bucket.docs;
    return {
      date,
      label: formatAxisDate(date),
      updatedDocs: bucket.docs,
      cumulativeDocs: runningDocs,
      words: bucket.words,
    };
  });

  const timeline =
    windowDays >= 365
      ? fullTimeline
      : fullTimeline.filter((point) => new Date(`${point.date}T00:00:00Z`).getTime() >= cutoffDateMs);

  // Real commit activity timeline from Octokit commits
  const commitDateMap = new Map<string, number>();
  const nowMs = Date.now();
  const commitCutoffMs = windowDays >= 365 ? 0 : nowMs - windowDays * 24 * 60 * 60 * 1000;
  for (const commit of recentCommits) {
    if (!commit.date) continue;
    const dateKey = commit.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    const commitMs = new Date(`${dateKey}T00:00:00Z`).getTime();
    if (commitMs < commitCutoffMs) continue;
    commitDateMap.set(dateKey, (commitDateMap.get(dateKey) ?? 0) + 1);
  }
  const commitTimeline = Array.from(commitDateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, commits]) => ({
      date,
      label: formatAxisDate(date),
      commits,
    }));

  const repoMeta = repoStats
    ? {
        fullName: repoStats.fullName,
        defaultBranch: repoStats.defaultBranch,
        visibility: repoStats.visibility,
        stars: repoStats.stars,
        forks: repoStats.forks,
        openIssues: repoStats.openIssues,
        openPulls: repoStats.openPulls ?? 0,
        branchesCount: repoStats.branchesCount ?? 0,
        sizeKb: repoStats.sizeKb,
        language: repoStats.language,
        pushedAt: repoStats.pushedAt,
        totalCommits,
      }
    : undefined;

  return {
    generatedAt: new Date().toISOString(),
    windowDays,
    source,
    repository: ctx.repository || undefined,
    branch: ctx.branch,
    authRequired,
    warning,
    repoMeta,
    totals: {
      totalDocs: docs.length,
      publishedDocs,
      draftDocs,
      totalFolders: folders.length,
      totalWords,
      avgWordsPerDoc: docs.length > 0 ? Math.round(totalWords / docs.length) : 0,
      totalReadingMinutes,
      totalCodeBlocks,
      totalHeadings,
      totalLinks,
      totalTables,
      mediaCount: media.length,
      sidebarItemCount,
      brokenSidebarLinks,
      totalCommits,
    },
    statusBreakdown,
    folderStats,
    timeline: timeline.length > 0 ? timeline : fullTimeline,
    commitTimeline,
    contentStructure: [
      { element: 'Headings', count: totalHeadings },
      { element: 'Lists', count: totalLists },
      { element: 'Code blocks', count: totalCodeBlocks },
      { element: 'Internal links', count: totalInternalLinks },
      { element: 'Tables', count: totalTables },
      { element: 'External links', count: totalExternalLinks },
    ],
    authors: Array.from(authorMap.values()).sort(
      (a, b) => (b.commits ?? 0) - (a.commits ?? 0) || b.words - a.words
    ),
    healthChecks,
    recentDocs: docs.slice(0, 8),
  };
}
