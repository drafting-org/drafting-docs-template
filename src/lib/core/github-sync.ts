export type SyncEnvScope = 'Secret' | 'Production' | 'All Envs';

export type SyncConnectionState = 'connected' | 'not_configured' | 'error';

export type SyncEnvSource = 'env' | 'oauth' | 'settings' | 'default' | 'missing';

export type GitHubAuthMode = 'oauth' | 'env' | 'none';

export interface GitHubAccountProfile {
  login: string;
  name: string;
  avatarUrl: string;
}

export interface GitHubRepoOption {
  fullName: string;
  owner: string;
  name: string;
  isPrivate: boolean;
  defaultBranch: string;
  pushedAt: string;
  canPush: boolean;
}

export interface SyncEnvVariable {
  key: string;
  description: string;
  scope: SyncEnvScope;
  isSecret: boolean;
  required: boolean;
  configured: boolean;
  source: SyncEnvSource;
  displayValue: string;
}

export interface SyncStorageSlice {
  id: 'mdx' | 'media' | 'config';
  label: string;
  countLabel: string;
  bytes: number;
  percent: number;
}

export interface WebhookDelivery {
  id: string;
  event: string;
  summary: string;
  timeAgo: string;
  timestampIso: string;
  durationMs: number;
  statusCode: number;
}

export interface GitHubSyncConfig {
  repository: string;
  branch: string;
  contentDir: string;
  autoRebuild: boolean;
  webhookUrl: string;
  lastSyncedAt: string | null;
  lastLatencyMs: number | null;
}

export interface ShellSyncStatus {
  connectionState: SyncConnectionState;
  statusLabel: string;
  statusDetail: string;
  repository: string;
  branch: string;
  authMode: GitHubAuthMode;
  appInstalled?: boolean;
  appSlug?: string;
  oauthUserLogin?: string;
  oauthUserName?: string;
  oauthUserAvatarUrl?: string;
  checkedAt: string;
}

export interface GitHubSyncSnapshot {
  config: GitHubSyncConfig;
  connected: boolean;
  connectionState: SyncConnectionState;
  statusLabel: string;
  statusDetail: string;
  authMode: GitHubAuthMode;
  oauthConfigured: boolean;
  oauthUser: GitHubAccountProfile | null;
  storageMode: 'github' | 'local';
  repoVisibility?: 'public' | 'private';
  defaultBranch?: string;
  lastCheckedAt: string;
  missingRequiredKeys: string[];
  readyEnvCount: number;
  totalEnvCount: number;
  envVariables: SyncEnvVariable[];
  storage: {
    totalBytes: number;
    quotaBytes: number;
    quotaPercent: number;
    docCount: number;
    mediaCount: number;
    slices: SyncStorageSlice[];
  };
  deliveries: WebhookDelivery[];
}

export const DEFAULT_SYNC_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB

export function normalizeRepoIdentifier(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/github\.com\/([^/\s]+\/[^/\s#?]+)/i);
  if (urlMatch?.[1]) {
    return urlMatch[1].replace(/\.git$/i, '');
  }
  return trimmed.replace(/^\/+|\/+$/g, '');
}

export function buildGitHubRepoUrl(repository: string): string {
  const slug = normalizeRepoIdentifier(repository);
  if (!slug) return 'https://github.com';
  return `https://github.com/${slug}`;
}

export function buildWebhookEndpoint(domain: string): string {
  const cleanDomain = domain
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/g, '');
  const host = cleanDomain || 'docs.drafting.dev';
  return `https://${host}/api/webhooks/github`;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatRelativeSyncTime(isoDate: string | null | undefined, nowMs: number = Date.now()): string {
  if (!isoDate) return 'Never';
  const targetMs = Date.parse(isoDate);
  if (Number.isNaN(targetMs)) return 'Never';
  const diffSec = Math.max(0, Math.floor((nowMs - targetMs) / 1000));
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

export function computeStorageBreakdown(params: {
  mdxBytes: number;
  mediaBytes: number;
  configBytes: number;
  docCount: number;
  mediaCount: number;
  quotaBytes?: number;
}): GitHubSyncSnapshot['storage'] {
  const quotaBytes = params.quotaBytes ?? DEFAULT_SYNC_QUOTA_BYTES;
  const totalBytes = Math.max(0, params.mdxBytes + params.mediaBytes + params.configBytes);
  const safeTotal = Math.max(1, totalBytes);

  const mdxPercent = totalBytes > 0 ? Math.max(4, Math.round((params.mdxBytes / safeTotal) * 100)) : 0;
  const mediaPercent =
    totalBytes > 0 && params.mediaBytes > 0
      ? Math.max(4, Math.round((params.mediaBytes / safeTotal) * 100))
      : 0;
  const configPercent =
    totalBytes > 0 ? Math.max(0, 100 - mdxPercent - mediaPercent) : 0;

  const quotaPercent = totalBytes > 0 ? Number(((totalBytes / quotaBytes) * 100).toFixed(2)) : 0;

  return {
    totalBytes,
    quotaBytes,
    quotaPercent,
    docCount: params.docCount,
    mediaCount: params.mediaCount,
    slices: [
      {
        id: 'mdx',
        label: `MDX Documents (${params.docCount})`,
        countLabel: formatStorageBytes(params.mdxBytes),
        bytes: params.mdxBytes,
        percent: mdxPercent,
      },
      {
        id: 'media',
        label: `Media & Diagrams (${params.mediaCount})`,
        countLabel: formatStorageBytes(params.mediaBytes),
        bytes: params.mediaBytes,
        percent: mediaPercent,
      },
      {
        id: 'config',
        label: 'Config & Build Cache',
        countLabel: formatStorageBytes(params.configBytes),
        bytes: params.configBytes,
        percent: configPercent,
      },
    ],
  };
}

export function maskSecretPresence(value: string | undefined, prefix = ''): string {
  if (!value || !value.trim()) return 'Not set in environment';
  const trimmed = value.trim();
  const tail = trimmed.length >= 4 ? trimmed.slice(-4) : '';
  return `${prefix}••••••••••••${tail}`;
}
