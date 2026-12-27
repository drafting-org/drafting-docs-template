export type GitHubAppSetupStage = 'first-time' | 'configured';

export type GitHubCredentialSource = 'env' | 'missing';

/**
 * Exact 6 environment variables for Drafting Docs' zero-database, no-private-key GitHub integration.
 * No GITHUB_PRIVATE_KEY / .pem / JWT signing required.
 */
export type GitHubAppEnvKey =
  | 'GITHUB_APP_ID'
  | 'GITHUB_APP_SLUG'
  | 'GITHUB_CLIENT_ID'
  | 'GITHUB_CLIENT_SECRET'
  | 'GITHUB_WEBHOOK_SECRET'
  | 'SESSION_SECRET';

export interface GitHubAppEnvVarStatus {
  key: GitHubAppEnvKey;
  label: string;
  configured: boolean;
  isSecret: boolean;
  source: GitHubCredentialSource;
  preview: string;
}

export interface GitHubOneTimeEnvBundle {
  GITHUB_APP_ID: string;
  GITHUB_APP_SLUG: string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  GITHUB_WEBHOOK_SECRET: string;
  SESSION_SECRET: string;
  appName?: string;
  org?: string;
  createdAt: string;
}

export interface GitHubActiveAppMeta {
  appId: string;
  appSlug: string;
  appName?: string;
  org?: string;
  installationId?: string;
  repository?: string;
  defaultBranch?: string;
}

export interface GitHubAppConfig {
  configured: boolean;
  envInProcess: boolean;
  appId: string;
  appSlug: string;
  appName: string;
  clientId: string;
  org: string;
  installationId: string;
  installedRepository: string;
  installedBranch: string;
  hasClientSecret: boolean;
  hasWebhookSecret: boolean;
  hasSessionSecret: boolean;
  envVars: GitHubAppEnvVarStatus[];
}

export interface GitHubLiveVerificationResult {
  appVerified: boolean;
  appName: string;
  appSlug: string;
  appHtmlUrl: string;
  oauthConnected: boolean;
  repoConnected: boolean;
  statusMessage: string;
  checkedAt: string;
  latencyMs: number | null;
}

export interface GitHubManifestPayload {
  name: string;
  url: string;
  description: string;
  callback_urls: string[];
  hook_attributes: {
    url: string;
    active: boolean;
  };
  redirect_url: string;
  setup_url: string;
  public: boolean;
  request_oauth_on_install: boolean;
  default_permissions: {
    contents: 'write' | 'read';
    metadata: 'read';
    pull_requests: 'write' | 'read';
  };
  default_events: string[];
}

export interface GitHubManifestConversionResponse {
  id: number;
  slug: string;
  name: string;
  client_id: string;
  client_secret: string;
  webhook_secret: string;
  owner?: {
    login?: string;
    type?: string;
  };
}

export interface GitHubUserProfile {
  login: string;
  name: string;
  avatarUrl: string;
}

export interface GitHubOAuthSession {
  accessToken: string;
  user: GitHubUserProfile;
  expiresAt: number;
}

export interface GitHubRepoSelection {
  repository: string;
  branch: string;
  contentDir: string;
  autoRebuild: boolean;
}

export interface GitHubRepoListItem {
  fullName: string;
  owner: string;
  name: string;
  isPrivate: boolean;
  defaultBranch: string;
  pushedAt: string;
  canPush: boolean;
}

export interface GitHubBranchItem {
  name: string;
  sha: string;
  protected: boolean;
}

export interface GitHubCommitResult {
  sha: string;
  shortSha: string;
  htmlUrl: string;
  message: string;
  branch: string;
}

export interface GitHubPullRequestResult {
  number: number;
  title: string;
  htmlUrl: string;
  state: 'open' | 'closed';
  head: string;
  base: string;
}

export type WebhookSyncStatus = 'connected_syncing' | 'pending' | 'unconfigured';

export interface GitHubAuthState {
  adminAuthenticated: boolean;
  adminAuthMode: 'env' | 'claimed' | 'unclaimed';
  setupStage: GitHubAppSetupStage;
  appConfig: GitHubAppConfig;
  liveVerification: GitHubLiveVerificationResult | null;
  oauthConnected: boolean;
  authMode: 'oauth' | 'env' | 'none';
  user: GitHubUserProfile | null;
  selection: GitHubRepoSelection;
  webhookUrl: string;
  webhookStatus: WebhookSyncStatus;
  connectionLabel: string;
  connectionDetail: string;
}

export const ONE_TIME_ENV_KEYS: ReadonlyArray<GitHubAppEnvKey> = [
  'GITHUB_APP_ID',
  'GITHUB_APP_SLUG',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_WEBHOOK_SECRET',
  'SESSION_SECRET',
];

export function generateShortManifestSuffix(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function sanitizeGitHubOrgName(org?: string): string {
  if (!org) return '';
  return org
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9-]/g, '');
}

export function normalizeBaseOrigin(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://localhost:3000';
  try {
    return new URL(trimmed).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function buildGitHubManifestActionUrl(org?: string): string {
  const cleanOrg = sanitizeGitHubOrgName(org);
  if (cleanOrg) {
    return `https://github.com/organizations/${encodeURIComponent(cleanOrg)}/settings/apps/new`;
  }
  return 'https://github.com/settings/apps/new';
}

export function buildGitHubAppInstallUrl(slug: string): string {
  const cleanSlug = slug.trim().replace(/[^a-zA-Z0-9-]/g, '');
  return `https://github.com/apps/${encodeURIComponent(cleanSlug)}/installations/new`;
}

export function buildGitHubAppDeleteUrl(slug: string, org?: string): string {
  const cleanSlug = slug.trim().replace(/[^a-zA-Z0-9-]/g, '');
  const cleanOrg = sanitizeGitHubOrgName(org);
  if (cleanOrg) {
    return `https://github.com/organizations/${encodeURIComponent(cleanOrg)}/settings/apps/${encodeURIComponent(cleanSlug)}/advanced`;
  }
  return `https://github.com/settings/apps/${encodeURIComponent(cleanSlug)}/advanced`;
}

export function buildGitHubAppSettingsUrl(slug: string, org?: string): string {
  const cleanSlug = slug.trim().replace(/[^a-zA-Z0-9-]/g, '');
  const cleanOrg = sanitizeGitHubOrgName(org);
  if (cleanOrg) {
    return `https://github.com/organizations/${encodeURIComponent(cleanOrg)}/settings/apps/${encodeURIComponent(cleanSlug)}`;
  }
  return `https://github.com/settings/apps/${encodeURIComponent(cleanSlug)}`;
}

export function buildGitHubAppManifest(params: {
  origin: string;
  appName?: string;
  description?: string;
  setupPath?: string;
}): GitHubManifestPayload {
  const baseOrigin = normalizeBaseOrigin(params.origin);
  const cleanName = params.appName?.trim() || `drafting-docs-${generateShortManifestSuffix()}`;
  const cleanSetupPath = params.setupPath?.startsWith('/') ? params.setupPath : '/admin';

  return {
    name: cleanName.slice(0, 34),
    url: baseOrigin,
    description:
      params.description?.trim() ||
      'Git-native MDX documentation studio powered by Drafting Docs.',
    callback_urls: [`${baseOrigin}/api/auth/github/callback`],
    hook_attributes: {
      url: `${baseOrigin}/api/webhooks/github`,
      active: true,
    },
    redirect_url: `${baseOrigin}/api/auth/github/manifest-callback`,
    setup_url: `${baseOrigin}${cleanSetupPath}`,
    public: false,
    request_oauth_on_install: false,
    default_permissions: {
      contents: 'write',
      metadata: 'read',
      pull_requests: 'write',
    },
    default_events: ['push'],
  };
}

export function formatOneTimeEnvText(bundle: GitHubOneTimeEnvBundle): string {
  return [
    `GITHUB_APP_ID=${bundle.GITHUB_APP_ID}`,
    `GITHUB_APP_SLUG=${bundle.GITHUB_APP_SLUG}`,
    `GITHUB_CLIENT_ID=${bundle.GITHUB_CLIENT_ID}`,
    `GITHUB_CLIENT_SECRET=${bundle.GITHUB_CLIENT_SECRET}`,
    `GITHUB_WEBHOOK_SECRET=${bundle.GITHUB_WEBHOOK_SECRET}`,
    `SESSION_SECRET=${bundle.SESSION_SECRET}`,
  ].join('\n');
}
