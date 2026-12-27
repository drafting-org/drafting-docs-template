'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  GitCommit,
  HardDrive,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unplug,
  Webhook,
  Zap,
} from 'lucide-react';
import {
  ONE_TIME_ENV_KEYS,
  buildGitHubAppDeleteUrl,
  buildGitHubAppInstallUrl,
  buildGitHubAppManifest,
  buildGitHubAppSettingsUrl,
  buildGitHubManifestActionUrl,
  formatOneTimeEnvText,
  type GitHubAppEnvKey,
  type GitHubAuthState,
  type GitHubBranchItem,
  type GitHubOneTimeEnvBundle,
  type GitHubRepoListItem,
  type GitHubRepoSelection,
} from '@/lib/core/githubTypes';
import {
  buildGitHubRepoUrl,
  formatRelativeSyncTime,
  formatStorageBytes,
  type GitHubSyncSnapshot,
  type ShellSyncStatus,
} from '@/lib/core/github-sync';
import { copyTextSafely } from '@/components/ui/clipboard';

export interface AdminNavigationLinks {
  dashboard?: string;
  documents?: string;
  sync?: string;
  commits?: string;
  docs?: string;
  home?: string;
  admin?: string;
}

export interface GitHubSetupViewProps {
  initialState: GitHubAuthState;
  initialSyncSnapshot?: GitHubSyncSnapshot | null;
  siteName?: string;
  setupPath?: '/sync' | '/admin';
  links?: AdminNavigationLinks;
  onRefreshState?: () => Promise<GitHubAuthState | null>;
  onRepoSaved?: (selection: GitHubRepoSelection) => void;
  onStatusUpdated?: (status: ShellSyncStatus) => void;
  onWorkspaceReloadNeeded?: () => void;
  onAdminLogout?: () => Promise<void>;
}

const SETUP_SIGNAL_KEY = 'drafting_gh_app_connected_ping';

const ENV_KEY_LABELS: Record<GitHubAppEnvKey, string> = {
  GITHUB_APP_ID: 'GitHub App ID',
  GITHUB_APP_SLUG: 'GitHub App Slug',
  GITHUB_CLIENT_ID: 'App Client ID',
  GITHUB_CLIENT_SECRET: 'App Client Secret',
  GITHUB_WEBHOOK_SECRET: 'Webhook Secret',
  SESSION_SECRET: 'Session Encryption Secret',
};

const ENV_KEY_HINTS: Record<GitHubAppEnvKey, string> = {
  GITHUB_APP_ID: 'GitHub App → General → App ID',
  GITHUB_APP_SLUG: 'The slug in github.com/apps/<slug>',
  GITHUB_CLIENT_ID: 'GitHub App → General → Client ID',
  GITHUB_CLIENT_SECRET: 'GitHub App → General → Client secrets',
  GITHUB_WEBHOOK_SECRET: 'GitHub App → Webhook → Secret',
  SESSION_SECRET: 'Any 64-char random hex string (generate below)',
};

function generateRandomHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const BTN_PRIMARY =
  'inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-[10px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-150 hover:bg-[#D96B10] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38020]/50 disabled:cursor-not-allowed disabled:opacity-55';

const BTN_PRIMARY_SM =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-[10px] bg-[#F38020] px-3.5 text-[12px] font-semibold text-[#1D1F20] shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-150 hover:bg-[#D96B10] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38020]/50 disabled:cursor-not-allowed disabled:opacity-55';

const BTN_SECONDARY =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-[12px] font-semibold text-[#1D1F20] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all duration-150 hover:border-[#F38020] hover:bg-[#F9FAFB] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38020]/40 disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:hover:border-[#F38020] dark:hover:bg-[#27272A]';

const BTN_GHOST =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-[10px] border border-transparent bg-transparent px-3 text-[12px] font-semibold text-[#404041] transition-colors duration-150 hover:bg-[#F3F4F6] hover:text-[#1D1F20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38020]/40 disabled:cursor-not-allowed disabled:opacity-55 dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#F4F4F5]';

const BTN_DANGER_SUBTLE =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[12px] font-semibold text-[#404041] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all duration-150 hover:border-red-300 hover:bg-red-50/80 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400';

const BTN_DANGER =
  'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-[10px] border border-red-200 bg-red-50/70 px-3.5 text-[12px] font-semibold text-red-700 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all duration-150 hover:border-red-300 hover:bg-red-100/80 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 disabled:cursor-not-allowed disabled:opacity-55 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300 dark:hover:border-red-800 dark:hover:bg-red-950/60';

function GitHubGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0 fill-current`} aria-hidden="true">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

function downloadDotEnvFile(bundle: GitHubOneTimeEnvBundle, fileName = '.env') {
  const text = `${formatOneTimeEnvText(bundle)}\n`;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function GitHubSetupView({
  initialState,
  initialSyncSnapshot = null,
  siteName = 'Drafting Docs',
  setupPath = '/admin',
  links,
  onRefreshState,
  onRepoSaved,
  onStatusUpdated,
  onWorkspaceReloadNeeded,
  onAdminLogout,
}: GitHubSetupViewProps) {
  const [state, setState] = useState<GitHubAuthState>(initialState);
  const [syncSnapshot, setSyncSnapshot] = useState<GitHubSyncSnapshot | null>(initialSyncSnapshot);
  const [oneTimeEnv, setOneTimeEnv] = useState<GitHubOneTimeEnvBundle | null>(null);
  const [installationNotice, setInstallationNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [origin, setOrigin] = useState<string>('');
  const [orgName, setOrgName] = useState<string>(initialState.appConfig.org || '');
  const [appNameInput, setAppNameInput] = useState<string>('');
  const [setupMode, setSetupMode] = useState<'create' | 'existing'>('create');
  const [generatedSessionSecret, setGeneratedSessionSecret] = useState<string>('');
  const [awaitingManifestReturn, setAwaitingManifestReturn] = useState(false);
  const [showRecoveryManifest, setShowRecoveryManifest] = useState(false);

  // User OAuth login & repo selector state
  const [loggingIn, setLoggingIn] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [repos, setRepos] = useState<GitHubRepoListItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [branches, setBranches] = useState<GitHubBranchItem[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState(initialState.selection.repository || '');
  const [selectedBranch, setSelectedBranch] = useState(initialState.selection.branch || 'main');
  const [savingRepo, setSavingRepo] = useState(false);

  const [disconnectingApp, setDisconnectingApp] = useState(false);
  const [reconnectingEnv, setReconnectingEnv] = useState(false);
  const [verifyingLive, setVerifyingLive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const onceFetchedRef = useRef(false);
  const oauthPopupRef = useRef<Window | null>(null);
  const hiddenFormRef = useRef<HTMLFormElement | null>(null);
  const hiddenManifestInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const emitShellStatus = useCallback(
    (nextSnapshot: GitHubSyncSnapshot | null, nextState?: GitHubAuthState) => {
      if (nextSnapshot) {
        onStatusUpdated?.({
          connectionState: nextSnapshot.connectionState,
          statusLabel: nextSnapshot.statusLabel,
          statusDetail: nextSnapshot.statusDetail,
          repository: nextSnapshot.config.repository,
          branch: nextSnapshot.config.branch,
          authMode: nextSnapshot.authMode,
          appInstalled: nextState?.appConfig.configured ?? Boolean(nextSnapshot.config.repository),
          appSlug: nextState?.appConfig.appSlug || undefined,
          checkedAt: nextSnapshot.lastCheckedAt,
        });
      } else if (nextState) {
        onStatusUpdated?.({
          connectionState: nextState.oauthConnected ? 'connected' : 'not_configured',
          statusLabel: nextState.connectionLabel,
          statusDetail: nextState.connectionDetail,
          repository: nextState.selection.repository,
          branch: nextState.selection.branch,
          authMode: nextState.authMode,
          appInstalled: nextState.appConfig.configured,
          appSlug: nextState.appConfig.appSlug || undefined,
          checkedAt: new Date().toISOString(),
        });
      }
    },
    [onStatusUpdated]
  );

  const refreshCombinedState = useCallback(async () => {
    setRefreshing(true);
    try {
      const [syncRes, parentState] = await Promise.all([
        fetch('/api/sync', { credentials: 'include', cache: 'no-store' }).catch(() => null),
        onRefreshState ? onRefreshState() : Promise.resolve(null),
      ]);

      let nextState: GitHubAuthState | null = parentState;
      let nextSnap: GitHubSyncSnapshot | null = null;

      if (syncRes && syncRes.ok) {
        const data = (await syncRes.json()) as {
          snapshot?: GitHubSyncSnapshot;
          appState?: GitHubAuthState;
        };
        if (data.snapshot) nextSnap = data.snapshot;
        if (data.appState && !nextState) nextState = data.appState;
      }

      if (nextState) {
        setState(nextState);
        if (nextState.selection.repository) setSelectedRepo(nextState.selection.repository);
        if (nextState.selection.branch) setSelectedBranch(nextState.selection.branch);
        if (nextState.appConfig.configured) {
          setAwaitingManifestReturn(false);
        }
      }
      if (nextSnap) setSyncSnapshot(nextSnap);
      if (nextSnap || nextState) {
        emitShellStatus(nextSnap, nextState ?? undefined);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setRefreshing(false);
    }
  }, [emitShellStatus, onRefreshState]);

  const loadRepositories = useCallback(async () => {
    setLoadingRepos(true);
    try {
      const res = await fetch('/api/github/repos', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { repos?: GitHubRepoListItem[] };
      const list = Array.isArray(data.repos) ? data.repos : [];
      setRepos(list);
      setSelectedRepo((prev) => {
        if (prev && list.some((r) => r.fullName === prev)) return prev;
        return prev || list[0]?.fullName || '';
      });
    } catch {
      // Ignore transient error
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  const loadBranches = useCallback(async (repoFullName: string) => {
    if (!repoFullName || !repoFullName.includes('/')) {
      setBranches([]);
      return;
    }
    setLoadingBranches(true);
    try {
      const res = await fetch(`/api/github/branches?repo=${encodeURIComponent(repoFullName)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { branches?: Array<string | GitHubBranchItem> };
      const list: GitHubBranchItem[] = Array.isArray(data.branches)
        ? data.branches.map((item) =>
            typeof item === 'string'
              ? { name: item, sha: '', protected: false }
              : item
          )
        : [];
      setBranches(list);
      if (list.length > 0) {
        setSelectedBranch((prev) =>
          prev && list.some((b) => b.name === prev) ? prev : list[0].name
        );
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoadingBranches(false);
    }
  }, []);

  // Capture origin, read one-time manifest bundle (strictly deleted on first read),
  // and notify other tabs once connected.
  useEffect(() => {
    setOrigin(window.location.origin);

    if (onceFetchedRef.current) return;
    onceFetchedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const installationId = params.get('installation_id')?.trim() || '';
    const setupAction = params.get('setup_action')?.trim() || '';

    if (installationId) {
      setInstallationNotice(
        setupAction === 'update'
          ? `Repository access updated on GitHub (Installation #${installationId}).`
          : `GitHub App installed on GitHub (Installation #${installationId}).`
      );
      if (window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    void (async () => {
      try {
        const endpoint = installationId
          ? `/api/auth/github/manifest-once?installation_id=${encodeURIComponent(installationId)}`
          : '/api/auth/github/manifest-once';
        const res = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          oneTimeEnv?: GitHubOneTimeEnvBundle | null;
        };

        if (data.oneTimeEnv) {
          setOneTimeEnv(data.oneTimeEnv);
          setAwaitingManifestReturn(false);
          setShowRecoveryManifest(false);
          try {
            window.localStorage.setItem(SETUP_SIGNAL_KEY, String(Date.now()));
          } catch {
            // Ignore storage restrictions
          }
          await refreshCombinedState();
          onWorkspaceReloadNeeded?.();
        } else if (installationId) {
          await refreshCombinedState();
          onWorkspaceReloadNeeded?.();
        }
      } catch {
        // No pending one-time manifest bundle
      }
    })();
  }, [onWorkspaceReloadNeeded, refreshCombinedState]);

  // Listen for popup OAuth postMessage strictly enforcing exact same origin
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (oauthPopupRef.current && event.source && event.source !== oauthPopupRef.current) return;
      const payload = event.data as { type?: string; error?: string } | null;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        setLoggingIn(false);
        oauthPopupRef.current = null;
        showToast('Logged in with GitHub successfully');
        void refreshCombinedState().then(() => {
          void loadRepositories();
          onWorkspaceReloadNeeded?.();
        });
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        setLoggingIn(false);
        oauthPopupRef.current = null;
        showToast(payload.error || 'GitHub login failed.', 'err');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadRepositories, onWorkspaceReloadNeeded, refreshCombinedState, showToast]);

  // Auto-load repos/branches when logged in with GitHub OAuth
  useEffect(() => {
    if (state.oauthConnected) {
      void loadRepositories();
    }
  }, [loadRepositories, state.oauthConnected]);

  useEffect(() => {
    if (state.oauthConnected && selectedRepo) {
      void loadBranches(selectedRepo);
    }
  }, [loadBranches, selectedRepo, state.oauthConnected]);

  // Cross-tab detection when manifest flow finishes in another tab
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SETUP_SIGNAL_KEY) {
        void refreshCombinedState();
      }
    };
    window.addEventListener('storage', onStorage);
    const interval = awaitingManifestReturn
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            void refreshCombinedState();
          }
        }, 3000)
      : null;

    return () => {
      window.removeEventListener('storage', onStorage);
      if (interval) window.clearInterval(interval);
    };
  }, [awaitingManifestReturn, refreshCombinedState]);

  const manifestActionUrl = useMemo(() => buildGitHubManifestActionUrl(orgName), [orgName]);
  const manifestPreview = useMemo(() => {
    if (!origin) return null;
    return buildGitHubAppManifest({
      origin,
      appName: appNameInput.trim() || undefined,
      setupPath,
    });
  }, [appNameInput, origin, setupPath]);

  const markCopied = (tag: string) => {
    setCopiedKey(tag);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === tag ? null : prev));
    }, 2000);
  };

  const handleCopyAllBundle = async (bundle: GitHubOneTimeEnvBundle, tag: string) => {
    await copyTextSafely(formatOneTimeEnvText(bundle));
    markCopied(tag);
    showToast('All 6 environment variables copied');
  };

  const handleCopySingleVar = async (key: string, value: string, tag: string) => {
    await copyTextSafely(`${key}=${value}`);
    markCopied(tag);
    showToast(`${key} copied`);
  };

  const handleCopySingleValue = async (key: string, value: string, tag: string) => {
    await copyTextSafely(value);
    markCopied(tag);
    showToast(`${key} value copied`);
  };

  const handleCopyWebhookUrl = async () => {
    const activeUrl = origin ? `${origin}/api/webhooks/github` : state.webhookUrl;
    await copyTextSafely(activeUrl);
    markCopied('WEBHOOK_URL');
    showToast('Webhook URL copied');
  };

  const handleCopyCallbackUrl = async () => {
    const activeUrl = origin ? `${origin}/api/auth/github/callback` : '/api/auth/github/callback';
    await copyTextSafely(activeUrl);
    markCopied('CALLBACK_URL');
    showToast('Callback URL copied');
  };

  const handleGenerateSessionSecret = () => {
    const nextSecret = generateRandomHex(32);
    setGeneratedSessionSecret(nextSecret);
    showToast('Generated a fresh SESSION_SECRET');
  };

  const handleCopyExistingTemplate = async () => {
    const template = ONE_TIME_ENV_KEYS.map((key) => {
      if (key === 'SESSION_SECRET' && generatedSessionSecret) {
        return `${key}=${generatedSessionSecret}`;
      }
      return `${key}=`;
    }).join('\n');
    await copyTextSafely(template);
    markCopied('EXISTING_TEMPLATE');
    showToast('.env template copied');
  };

  const handleCreateGitHubApp = () => {
    const currentOrigin = origin || window.location.origin;
    const manifest = buildGitHubAppManifest({
      origin: currentOrigin,
      appName: appNameInput.trim() || undefined,
      setupPath,
    });
    const form = hiddenFormRef.current;
    const input = hiddenManifestInputRef.current;
    if (!form || !input) return;

    setAwaitingManifestReturn(true);
    form.action = manifestActionUrl;
    input.value = JSON.stringify(manifest);
    form.submit();
  };

  const handleLoginWithGitHub = async () => {
    setLoggingIn(true);
    try {
      const res = await fetch('/api/auth/github/login', {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setLoggingIn(false);
        showToast(data.error || 'Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET first.', 'err');
        return;
      }

      const popup = window.open(
        data.url,
        'github_oauth_popup',
        'width=640,height=740,menubar=no,toolbar=no,status=no'
      );
      if (!popup) {
        setLoggingIn(false);
        showToast('Popup blocked — allow popups for this site and click Login with GitHub again.', 'err');
        return;
      }

      oauthPopupRef.current = popup;
      const pollTimer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(pollTimer);
          oauthPopupRef.current = null;
          setLoggingIn(false);
          void refreshCombinedState();
        }
      }, 600);
    } catch {
      setLoggingIn(false);
      showToast('Network error while starting GitHub login.', 'err');
    }
  };

  const handleLogoutGitHub = async () => {
    setLoggingOut(true);
    try {
      const res = await fetch('/api/auth/github/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        showToast('Failed to sign out from GitHub.', 'err');
        return;
      }
      setRepos([]);
      setBranches([]);
      await refreshCombinedState();
      onWorkspaceReloadNeeded?.();
      showToast('Signed out from GitHub');
    } catch {
      showToast('Network error while signing out.', 'err');
    } finally {
      setLoggingOut(false);
    }
  };

  const handleSaveRepoSelection = async () => {
    if (!selectedRepo || !selectedRepo.includes('/')) {
      showToast('Select a valid repository first.', 'err');
      return;
    }
    setSavingRepo(true);
    try {
      const selection: GitHubRepoSelection = {
        repository: selectedRepo,
        branch: selectedBranch || 'main',
        contentDir: state.selection.contentDir || '/content/docs',
        autoRebuild: state.selection.autoRebuild !== false,
      };
      const res = await fetch('/api/sync', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selection),
      });
      const data = (await res.json().catch(() => ({}))) as {
        snapshot?: GitHubSyncSnapshot;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error || 'Failed to save repository selection.', 'err');
        return;
      }
      if (data.snapshot) {
        setSyncSnapshot(data.snapshot);
        emitShellStatus(data.snapshot, state);
      }
      setState((prev) => ({ ...prev, selection }));
      onRepoSaved?.(selection);
      onWorkspaceReloadNeeded?.();
      showToast(`Active repo set to ${selection.repository} (${selection.branch})`);
    } catch {
      showToast('Network error while saving repository selection.', 'err');
    } finally {
      setSavingRepo(false);
    }
  };

  const handleVerifyLive = async () => {
    setVerifyingLive(true);
    try {
      let res = await fetch('/api/admin/github-env', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify' }),
      });

      if (res.status === 401) {
        res = await fetch('/api/sync', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'verify' }),
        });
      }

      const raw = await res.text();
      let data: {
        state?: GitHubAuthState;
        snapshot?: GitHubSyncSnapshot;
        error?: string;
      } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok) {
        showToast(data.error || `Verification failed (HTTP ${res.status}).`, 'err');
        return;
      }

      if (data.state) setState(data.state);
      if (data.snapshot) setSyncSnapshot(data.snapshot);
      if (data.state || data.snapshot) emitShellStatus(data.snapshot ?? null, data.state);

      const live = data.state?.liveVerification;
      const detail = live?.statusMessage || data.snapshot?.statusDetail || 'Live status refreshed';
      const isOk = Boolean(live?.appVerified || data.snapshot?.connected);
      showToast(live?.appVerified ? 'GitHub App verified live' : detail, isOk ? 'ok' : 'err');
    } catch {
      showToast('Network error during live verification.', 'err');
    } finally {
      setVerifyingLive(false);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const raw = await res.text();
      let data: {
        snapshot?: GitHubSyncSnapshot;
        result?: { ok: boolean; message: string };
        error?: string;
      } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        data = {};
      }
      if (data.snapshot) {
        setSyncSnapshot(data.snapshot);
        emitShellStatus(data.snapshot, state);
      }
      if (!res.ok) {
        showToast(data.error || `Failed to sync repository (HTTP ${res.status}).`, 'err');
        return;
      }
      showToast(
        data.result?.message ?? 'Sync status checked',
        data.result?.ok === false ? 'err' : 'ok'
      );
      if (data.result?.ok) onWorkspaceReloadNeeded?.();
    } catch {
      showToast('Network error while syncing.', 'err');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnectApp = async () => {
    setDisconnectingApp(true);
    try {
      const res = await fetch('/api/admin/github-env', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect_app' }),
      });
      const raw = await res.text();
      let data: {
        ok?: boolean;
        state?: GitHubAuthState;
        snapshot?: GitHubSyncSnapshot;
        error?: string;
      } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok) {
        if (res.status === 401) {
          showToast('Sign in on /admin first to disconnect the GitHub App.', 'err');
          return;
        }
        showToast(data.error || `Failed to disconnect GitHub App (HTTP ${res.status}).`, 'err');
        return;
      }

      setOneTimeEnv(null);
      setInstallationNotice(null);
      setAwaitingManifestReturn(false);
      setShowRecoveryManifest(false);
      setRepos([]);
      setBranches([]);

      if (data.state) {
        setState(data.state);
      } else {
        setState((prev) => ({
          ...prev,
          setupStage: 'first-time',
          oauthConnected: false,
          authMode: 'none',
          user: null,
          webhookStatus: 'unconfigured',
          liveVerification: null,
          appConfig: {
            ...prev.appConfig,
            configured: false,
            appId: '',
            appSlug: '',
            appName: '',
            clientId: '',
            installationId: '',
            installedRepository: '',
            installedBranch: 'main',
            hasClientSecret: false,
            hasWebhookSecret: false,
            hasSessionSecret: false,
          },
        }));
      }

      if (data.snapshot) setSyncSnapshot(data.snapshot);
      if (data.snapshot || data.state) emitShellStatus(data.snapshot ?? null, data.state);
      try {
        window.localStorage.removeItem(SETUP_SIGNAL_KEY);
      } catch {
        // Ignore storage restrictions
      }
      onWorkspaceReloadNeeded?.();
      showToast('GitHub App disconnected — you can now create a new GitHub App.');
    } catch {
      showToast('Network error while disconnecting GitHub App.', 'err');
    } finally {
      setDisconnectingApp(false);
    }
  };

  const handleReconnectEnvApp = async () => {
    setReconnectingEnv(true);
    try {
      const res = await fetch('/api/admin/github-env', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconnect_env' }),
      });
      const raw = await res.text();
      let data: {
        ok?: boolean;
        state?: GitHubAuthState;
        snapshot?: GitHubSyncSnapshot;
        error?: string;
      } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 401) {
          showToast('Sign in on /admin first to restore host .env app.', 'err');
          return;
        }
        showToast(data.error || `Could not restore host .env app (HTTP ${res.status}).`, 'err');
        return;
      }
      if (data.state) setState(data.state);
      if (data.snapshot) setSyncSnapshot(data.snapshot);
      if (data.snapshot || data.state) emitShellStatus(data.snapshot ?? null, data.state);
      onWorkspaceReloadNeeded?.();
      const restoredCount = data.state?.appConfig.envVars.filter((v) => v.configured).length ?? 0;
      if (data.state?.appConfig.configured) {
        setSetupMode('create');
        setShowRecoveryManifest(false);
        showToast('Existing GitHub App connected — continue to Step 2 to sign in.');
      } else if (restoredCount > 0) {
        showToast(
          `Found ${restoredCount} of ${ONE_TIME_ENV_KEYS.length} environment variables. Add the remaining keys and restart.`,
          'err'
        );
      } else {
        showToast('No GitHub App environment variables detected yet. Add all 6 keys first.', 'err');
      }
    } catch {
      showToast('Network error while checking environment variables.', 'err');
    } finally {
      setReconnectingEnv(false);
    }
  };

  const isAppConnected = Boolean(
    state.appConfig.configured ||
      state.appConfig.appSlug ||
      state.appConfig.appId ||
      oneTimeEnv
  );

  const liveApp = state.liveVerification;
  const activeAppSlug = state.appConfig.appSlug || oneTimeEnv?.GITHUB_APP_SLUG || '';
  const activeAppId = state.appConfig.appId || oneTimeEnv?.GITHUB_APP_ID || '';
  const activeAppName =
    liveApp?.appName || state.appConfig.appName || oneTimeEnv?.appName || activeAppSlug;
  const effectiveOrg = state.appConfig.org || oneTimeEnv?.org || orgName.trim() || undefined;
  const configuredVarsCount = state.appConfig.envVars.filter((v) => v.configured).length;
  const allEnvAdded =
    state.appConfig.envVars.length > 0 && configuredVarsCount === state.appConfig.envVars.length;
  const canLoginWithGitHub = Boolean(
    state.appConfig.clientId && state.appConfig.hasClientSecret
  );
  const connectedRepoName = state.selection.repository || state.appConfig.installedRepository || '';
  const resolvedWebhookUrl = origin ? `${origin}/api/webhooks/github` : state.webhookUrl;
  const repoUrl = buildGitHubRepoUrl(connectedRepoName);
  const lastSyncedLabel = formatRelativeSyncTime(syncSnapshot?.config.lastSyncedAt ?? null);
  const deliveries = syncSnapshot?.deliveries ?? [];
  const storage = syncSnapshot?.storage ?? null;

  const resolvedCallbackUrl = origin
    ? `${origin}/api/auth/github/callback`
    : '/api/auth/github/callback';
  const existingAppsUrl = orgName.trim()
    ? `https://github.com/organizations/${encodeURIComponent(orgName.trim())}/settings/apps`
    : 'https://github.com/settings/apps';

  const renderManifestCreationCard = (isRecovery = false) => (
    <section className="overflow-hidden rounded-[14px] border border-[#F38020]/45 bg-white dark:border-[#F38020]/40 dark:bg-[#111114]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F38020] font-display text-[14px] font-bold text-[#1D1F20]">
            1
          </span>
          <div className="flex flex-col">
            <h2 className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
              {setupMode === 'existing'
                ? 'Step 1 · Connect Existing GitHub App'
                : isRecovery
                  ? 'Step 1 · Create New GitHub App'
                  : 'Step 1 · Set Up GitHub App'}
            </h2>
            <span className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              {setupMode === 'existing'
                ? 'Follow these quick steps to connect a GitHub App you already created.'
                : 'Create a new private GitHub App in one click, or connect one you already have.'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="GitHub App setup mode"
            className="inline-flex rounded-[10px] border border-[#E5E7EB] bg-white p-0.5 dark:border-[#27272A] dark:bg-[#18181B]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={setupMode === 'create'}
              onClick={() => setSetupMode('create')}
              className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                setupMode === 'create'
                  ? 'bg-[#F38020] text-[#1D1F20]'
                  : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              Create New App
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={setupMode === 'existing'}
              onClick={() => setSetupMode('existing')}
              className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                setupMode === 'existing'
                  ? 'bg-[#F38020] text-[#1D1F20]'
                  : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              Connect Existing
            </button>
          </div>

          {isRecovery ? (
            <button
              type="button"
              onClick={() => setShowRecoveryManifest(false)}
              className={BTN_GHOST}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </header>

      {setupMode === 'create' ? (
        <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-5">
          <div className="flex flex-col gap-5 lg:col-span-3">
            <p className="text-[14px] leading-[22px] text-[#404041] dark:text-[#A1A1AA]">
              Connect{' '}
              <strong className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                {siteName}
              </strong>{' '}
              to your GitHub repositories with a private GitHub App. Sign-in works through your own
              GitHub account — no extra database or private key file needed.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                  GitHub Organization (Optional)
                </span>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Leave blank for personal account"
                  className="h-10 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-[13px] font-medium text-[#1D1F20] transition-colors focus:border-[#F38020] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F38020]/25 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:focus:bg-[#111114]"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                  GitHub App Name (Optional)
                </span>
                <input
                  type="text"
                  value={appNameInput}
                  onChange={(e) => setAppNameInput(e.target.value)}
                  placeholder="Auto: drafting-docs-<id>"
                  className="h-10 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 font-mono text-[12px] font-medium text-[#1D1F20] transition-colors focus:border-[#F38020] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F38020]/25 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:focus:bg-[#111114]"
                />
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                Site URL (Auto-detected)
              </span>
              <div className="flex h-10 items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 font-mono text-[12px] text-[#404041] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#D4D4D8]">
                <span className="truncate">{origin || 'Detecting site URL...'}</span>
                <span className="ml-3 shrink-0 text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  ready
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={handleCreateGitHubApp}
                disabled={!origin}
                className={BTN_PRIMARY}
              >
                <GitHubGlyph className="h-4 w-4" />
                <span>Create GitHub App</span>
                <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSetupMode('existing')}
                className="cursor-pointer inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C2410C] transition-colors hover:underline dark:text-[#FB923C]"
              >
                <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Already have a GitHub App? Connect existing</span>
              </button>

              {isRecovery && activeAppSlug ? (
                <a
                  href={buildGitHubAppDeleteUrl(activeAppSlug, effectiveOrg)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={BTN_DANGER_SUBTLE}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Delete Old GitHub App</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : null}

              {awaitingManifestReturn ? (
                <span className="inline-flex items-center gap-2 text-[12px] font-medium text-[#B45309] dark:text-amber-400">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Waiting for GitHub setup to finish...
                </span>
              ) : null}
            </div>

            {!isRecovery && state.appConfig.envInProcess ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-[12px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <span>Existing GitHub App environment variables were found on this host.</span>
                <button
                  type="button"
                  onClick={() => void handleReconnectEnvApp()}
                  disabled={reconnectingEnv}
                  className={BTN_SECONDARY}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 shrink-0 ${reconnectingEnv ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Restore Existing App</span>
                </button>
              </div>
            ) : null}

            <form
              ref={hiddenFormRef}
              method="POST"
              action={manifestActionUrl}
              target="_blank"
              className="hidden"
            >
              <input ref={hiddenManifestInputRef} type="hidden" name="manifest" defaultValue="" />
            </form>
          </div>

          <div className="flex flex-col gap-3 border-t border-[#E5E7EB] pt-5 lg:col-span-2 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-[#27272A]">
            <span className="text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
              What gets configured automatically
            </span>
            <dl className="divide-y divide-[#E5E7EB] text-[12px] dark:divide-[#27272A]">
              <div className="flex items-start justify-between gap-3 py-2.5">
                <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Target Account</dt>
                <dd className="max-w-[210px] truncate text-right font-mono font-medium text-[#1D1F20] dark:text-[#E4E4E7]">
                  {orgName.trim() ? `org/${orgName.trim()}` : 'Personal Account'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 py-2.5">
                <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Callback Path</dt>
                <dd className="max-w-[210px] truncate text-right font-mono text-[#1D1F20] dark:text-[#E4E4E7]">
                  /api/auth/github/callback
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 py-2.5">
                <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Webhook Path</dt>
                <dd className="max-w-[210px] truncate text-right font-mono text-[#1D1F20] dark:text-[#E4E4E7]">
                  /api/webhooks/github
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 py-2.5">
                <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Permissions</dt>
                <dd className="text-right font-mono text-[#1D1F20] dark:text-[#E4E4E7]">
                  Contents &amp; PRs (write) · Metadata (read)
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 py-2.5">
                <dt className="text-[#6B7280] dark:text-[#A1A1AA]">Visibility</dt>
                <dd className="text-right font-mono text-[#1D1F20] dark:text-[#E4E4E7]">
                  {manifestPreview?.public ? 'Public' : 'Private'} · User OAuth
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6 p-6">
          {/* Quick 3-part guide for connecting an existing GitHub App */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Sub-step A: Open app & verify URLs */}
            <div className="flex flex-col gap-4 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB]/60 p-5 dark:border-[#27272A] dark:bg-[#18181B]/45">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[#C2410C] dark:text-[#FB923C]">
                    1. Check GitHub App Settings
                  </span>
                  <p className="text-[13px] leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
                    Open your existing app on GitHub and make sure these two URLs, permissions, and
                    the <code className="font-mono text-[12px]">Push</code> event are set.
                  </p>
                </div>
                <a
                  href={existingAppsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={BTN_SECONDARY}
                >
                  <GitHubGlyph className="h-3.5 w-3.5" />
                  <span>Open Apps</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                </a>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-[#1D1F20] dark:text-[#E4E4E7]">
                    Callback URL
                  </span>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] text-[#1D1F20] select-all dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#E4E4E7]">
                      {resolvedCallbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyCallbackUrl()}
                      className={BTN_SECONDARY}
                    >
                      {copiedKey === 'CALLBACK_URL' ? (
                        <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'CALLBACK_URL' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-[#1D1F20] dark:text-[#E4E4E7]">
                    Webhook URL
                  </span>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-[12px] text-[#1D1F20] select-all dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#E4E4E7]">
                      {resolvedWebhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyWebhookUrl()}
                      className={BTN_SECONDARY}
                    >
                      {copiedKey === 'WEBHOOK_URL' ? (
                        <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'WEBHOOK_URL' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-[12px] leading-[19px] text-[#404041] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]">
                <strong className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Required Permissions:
                </strong>{' '}
                Contents (Read &amp; write), Metadata (Read-only), Pull requests (Read &amp; write).
                <br />
                <strong className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Subscribe to event:
                </strong>{' '}
                Push.
                <br />
                <strong className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Repository Access:
                </strong>{' '}
                Install the app on the repositories you want to edit in {siteName}.
              </div>
            </div>

            {/* Sub-step B: Add 6 host environment variables */}
            <div className="flex flex-col gap-3 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB]/60 p-5 dark:border-[#27272A] dark:bg-[#18181B]/45">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[#C2410C] dark:text-[#FB923C]">
                    2. Add 6 Host Environment Variables
                  </span>
                  <p className="text-[13px] leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
                    Copy these keys from your GitHub App settings into your hosting environment,
                    then restart or redeploy.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyExistingTemplate()}
                  className={BTN_SECONDARY}
                >
                  {copiedKey === 'EXISTING_TEMPLATE' ? (
                    <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'EXISTING_TEMPLATE' ? 'Copied' : 'Copy Template'}</span>
                </button>
              </div>

              <div className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111114]">
                {ONE_TIME_ENV_KEYS.map((key) => {
                  const statusItem = state.appConfig.envVars.find((v) => v.key === key);
                  const isSet = Boolean(statusItem?.configured);
                  return (
                    <div key={key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]">
                      <div className="flex min-w-0 flex-col">
                        <span className="font-mono font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                          {key}
                        </span>
                        <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                          {ENV_KEY_HINTS[key]}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {key === 'SESSION_SECRET' ? (
                          <button
                            type="button"
                            onClick={handleGenerateSessionSecret}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-[#E4E4E7] bg-[#F9FAFB] px-2 text-[11px] font-semibold text-[#18181B] hover:border-[#F38020] hover:text-[#C2410C] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                          >
                            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{generatedSessionSecret ? 'Regenerate' : 'Generate'}</span>
                          </button>
                        ) : null}
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isSet
                              ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-[#F3F4F6] text-[#6B7280] dark:bg-[#27272A] dark:text-[#A1A1AA]'
                          }`}
                        >
                          {isSet ? 'Added' : 'Missing'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {generatedSessionSecret ? (
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 font-mono text-[11px] text-amber-950 select-all dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    SESSION_SECRET={generatedSessionSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopySingleVar('SESSION_SECRET', generatedSessionSecret, 'GEN_SESSION')
                    }
                    className={BTN_SECONDARY}
                  >
                    {copiedKey === 'GEN_SESSION' ? (
                      <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'GEN_SESSION' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Sub-step C: Verify & activate existing app */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E5E7EB] pt-5 dark:border-[#27272A]">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[#C2410C] dark:text-[#FB923C]">
                3. Check &amp; Connect
              </span>
              <span className="text-[13px] text-[#404041] dark:text-[#A1A1AA]">
                {configuredVarsCount} / {ONE_TIME_ENV_KEYS.length} environment variables detected on
                this host. Once added, click below to unlock Step 2.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSetupMode('create')}
                className={BTN_GHOST}
              >
                Create New App Instead
              </button>
              <button
                type="button"
                onClick={() => void handleReconnectEnvApp()}
                disabled={reconnectingEnv}
                className={BTN_PRIMARY}
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 ${reconnectingEnv ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {reconnectingEnv ? 'Checking...' : 'Check & Connect Existing App'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="motion-page-enter flex flex-col gap-6 pb-12">
      {/* Header Row */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
              GitHub App &amp; Sync
            </h1>
            {state.oauthConnected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#14532D] whitespace-nowrap dark:bg-emerald-500/20 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Connected · @{state.user?.login || 'github'}</span>
              </span>
            ) : isAppConnected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-[#E0F2FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#0C4A6E] whitespace-nowrap dark:bg-sky-500/20 dark:text-sky-300">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>App Configured{activeAppSlug ? ` · @${activeAppSlug}` : ''}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#78350F] whitespace-nowrap dark:bg-amber-500/20 dark:text-amber-300">
                <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>First-Time Setup</span>
              </span>
            )}
          </div>
          <p className="text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            {state.oauthConnected
              ? 'Signed in with your GitHub account — commits, branches, and PRs run directly on your selected repository.'
              : isAppConnected
                ? 'Your GitHub App is ready. Sign in with GitHub in Step 2 to start committing and opening PRs.'
                : 'Follow Step 1 and Step 2 below to connect your GitHub repository — no extra database or private key needed.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAppConnected && connectedRepoName ? (
            <a
              href={repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={BTN_SECONDARY}
            >
              <GitHubGlyph className="h-3.5 w-3.5" />
              <span>Open Repo</span>
              <ExternalLink className="h-3 w-3 text-[#71717A]" aria-hidden="true" />
            </a>
          ) : null}

          {state.oauthConnected ? (
            <button
              type="button"
              onClick={() => void handleManualSync()}
              disabled={syncing}
              className={BTN_PRIMARY_SM}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() =>
              void (isAppConnected && activeAppSlug ? handleVerifyLive() : refreshCombinedState())
            }
            disabled={refreshing || verifyingLive}
            className={BTN_SECONDARY}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${refreshing || verifyingLive ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{verifyingLive ? 'Verifying...' : 'Verify Live'}</span>
          </button>

          {onAdminLogout ? (
            <button
              type="button"
              onClick={() => void onAdminLogout()}
              className={BTN_GHOST}
            >
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Lock Admin</span>
            </button>
          ) : null}
        </div>
      </section>

      {/* Navigation Strip */}
      <nav
        aria-label="GitHub Suite Navigation"
        className="-mt-2 flex items-center gap-1 border-b border-[#E5E7EB] dark:border-[#27272A]"
      >
        <span className="flex items-center gap-2 border-b-2 border-[#F38020] px-4 py-2.5 text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
          <GitHubGlyph className="h-4 w-4 text-[#F38020]" />
          <span>GitHub App &amp; Sync</span>
        </span>
        <a
          href={links?.commits || '/commits'}
          className="flex items-center gap-2 border-b-2 border-transparent px-4 py-2.5 text-[13px] font-semibold text-[#404041] transition-colors hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
        >
          <GitCommit className="h-4 w-4" aria-hidden="true" />
          <span>Commits &amp; PRs</span>
        </a>
        <a
          href={links?.dashboard || '/dashboard'}
          className="flex items-center gap-2 border-b-2 border-transparent px-4 py-2.5 text-[13px] font-semibold text-[#404041] transition-colors hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
        >
          <span>Overview</span>
        </a>
      </nav>

      {/* Installation confirmation banner */}
      {installationNotice ? (
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-emerald-200 bg-emerald-50/80 px-5 py-3 text-[13px] font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{installationNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setInstallationNotice(null)}
            className={BTN_GHOST}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Notice if admin session is locked */}
      {state.adminAuthMode !== 'unclaimed' && !state.adminAuthenticated ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-amber-200 bg-amber-50/80 px-5 py-3 text-[13px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <span className="flex items-center gap-2 font-medium">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Admin session is locked. Sign in to reveal one-time credentials or disconnect the
              GitHub App.
            </span>
          </span>
          <a href={links?.admin || '/admin'} className={BTN_PRIMARY_SM}>
            <span>Unlock Admin</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      ) : null}

      {/* STRICT ONE-TIME .ENV CARD (Exact 6 vars, no private key, vanish permanently on refresh) */}
      {oneTimeEnv ? (
        <section className="overflow-hidden rounded-[14px] border border-amber-300 bg-white dark:border-amber-800/70 dark:bg-[#111114]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/70 px-6 py-4 dark:border-amber-900/50 dark:bg-amber-950/25">
            <div className="flex items-center gap-2.5">
              <ShieldAlert
                className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden="true"
              />
              <div className="flex flex-col">
                <h2 className="font-display text-[16px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                  One-Time .env Credentials
                  {oneTimeEnv.appName
                    ? ` · ${oneTimeEnv.appName}`
                    : ` · ${oneTimeEnv.GITHUB_APP_SLUG}`}
                </h2>
                <span className="text-[12px] font-medium text-amber-900 dark:text-amber-200">
                  Exact 6 environment variables · No private key required
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyAllBundle(oneTimeEnv, 'ONCE_ALL')}
                className={BTN_PRIMARY_SM}
              >
                {copiedKey === 'ONCE_ALL' ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedKey === 'ONCE_ALL' ? 'Copied All' : 'Copy All (.env)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadDotEnvFile(oneTimeEnv, '.env');
                  showToast('.env file downloaded');
                }}
                className={BTN_SECONDARY}
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Download .env</span>
              </button>
            </div>
          </header>

          <div className="flex flex-col gap-4 p-6">
            <div
              role="alert"
              className="flex items-start gap-3 rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] font-medium leading-[20px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Add these 6 variables to your hosting environment settings now. For security, they
                vanish permanently once you refresh this page.
              </span>
            </div>

            <div className="divide-y divide-[#E5E7EB] rounded-[12px] border border-[#E5E7EB] dark:divide-[#27272A] dark:border-[#27272A]">
              {ONE_TIME_ENV_KEYS.map((key) => {
                const value = oneTimeEnv[key];
                const tag = `ONCE_${key}`;
                const valTag = `ONCE_VAL_${key}`;
                const isCopied = copiedKey === tag;
                const isValCopied = copiedKey === valTag;
                return (
                  <div
                    key={key}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2 text-[12px]">
                        <span className="font-mono font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                          {key}
                        </span>
                        <span aria-hidden="true" className="text-[#9CA3AF]">
                          ·
                        </span>
                        <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                          {ENV_KEY_LABELS[key]}
                        </span>
                      </div>
                      <code className="block overflow-x-auto rounded-lg bg-[#F9FAFB] px-3 py-1.5 font-mono text-[12px] text-[#1D1F20] select-all dark:bg-[#09090B] dark:text-[#E4E4E7]">
                        {value}
                      </code>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopySingleValue(key, value, valTag)}
                        className={BTN_SECONDARY}
                      >
                        {isValCopied ? (
                          <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isValCopied ? 'Copied' : 'Copy Value'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySingleVar(key, value, tag)}
                        className={BTN_SECONDARY}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isCopied ? 'Copied' : 'Copy Line'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* STEP 1 BOX: Create GitHub App / Configured App Summary */}
      {!isAppConnected ? (
        renderManifestCreationCard(false)
      ) : showRecoveryManifest ? (
        renderManifestCreationCard(true)
      ) : (
        <section className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
                <Check className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <h2 className="font-display text-[16px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Step 1 · GitHub App Configured
                  </h2>
                  {activeAppSlug ? (
                    <>
                      <span aria-hidden="true" className="text-[#9CA3AF]">
                        ·
                      </span>
                      <span className="font-mono text-[#6B7280] dark:text-[#A1A1AA]">
                        @{activeAppSlug}
                      </span>
                    </>
                  ) : null}
                  {activeAppId ? (
                    <>
                      <span aria-hidden="true" className="text-[#9CA3AF]">
                        ·
                      </span>
                      <span className="font-mono text-[#6B7280] tabular-nums dark:text-[#A1A1AA]">
                        ID {activeAppId}
                      </span>
                    </>
                  ) : null}
                </div>
                <p className="text-[12px] text-[#6B7280] dark:text-[#A1A1AA]">
                  {activeAppName ? `${activeAppName} · ` : ''}
                  {configuredVarsCount} / {state.appConfig.envVars.length} host env keys added
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeAppSlug ? (
                <>
                  <a
                    href={buildGitHubAppInstallUrl(activeAppSlug)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={BTN_SECONDARY}
                  >
                    <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Repo Access</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#71717A]" aria-hidden="true" />
                  </a>
                  <a
                    href={buildGitHubAppSettingsUrl(activeAppSlug, effectiveOrg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={BTN_SECONDARY}
                  >
                    <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>App Settings</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#71717A]" aria-hidden="true" />
                  </a>
                  <a
                    href={buildGitHubAppDeleteUrl(activeAppSlug, effectiveOrg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={BTN_DANGER_SUBTLE}
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Delete Old App</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </>
              ) : null}

              <button
                type="button"
                onClick={() => setShowRecoveryManifest(true)}
                className={BTN_SECONDARY}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Create New App</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDisconnectApp()}
                disabled={disconnectingApp}
                className={BTN_DANGER}
              >
                <Unplug className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{disconnectingApp ? 'Disconnecting...' : 'Disconnect App'}</span>
              </button>
            </div>
          </header>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F9FAFB]/60 px-6 py-3 text-[12px] dark:bg-[#18181B]/40">
            <div className="flex min-w-0 items-center gap-2">
              <Webhook className="h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#A1A1AA]" aria-hidden="true" />
              <span className="truncate font-mono text-[#6B7280] dark:text-[#A1A1AA]">
                {resolvedWebhookUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyWebhookUrl()}
              className={BTN_SECONDARY}
            >
              {copiedKey === 'WEBHOOK_URL' ? (
                <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === 'WEBHOOK_URL' ? 'Copied' : 'Copy Webhook URL'}</span>
            </button>
          </div>
        </section>
      )}

      {/* STEP 2 BOX: Login with GitHub & Select Repository (Always separate & below Step 1) */}
      <section
        className={`overflow-hidden rounded-[14px] border bg-white dark:bg-[#111114] ${
          isAppConnected && canLoginWithGitHub && !state.oauthConnected
            ? 'border-[#F38020]/50 dark:border-[#F38020]/45'
            : 'border-[#E5E7EB] dark:border-[#27272A]'
        }`}
      >
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
          <div className="flex items-center gap-3">
            {state.oauthConnected ? (
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
                <Check className="h-4 w-4" aria-hidden="true" />
              </span>
            ) : (
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-[14px] font-bold ${
                  canLoginWithGitHub
                    ? 'bg-[#F38020] text-[#111827]'
                    : 'border border-[#D1D5DB] bg-[#F9FAFB] text-[#6B7280] dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-[#A1A1AA]'
                }`}
              >
                2
              </span>
            )}
            <div className="flex min-w-0 flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[16px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Step 2 · Login with GitHub
                </h2>
                {state.oauthConnected ? (
                  <span className="rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
                    Connected · @{state.user?.login || 'github'}
                  </span>
                ) : canLoginWithGitHub ? (
                  <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300">
                    Ready to Login
                  </span>
                ) : (
                  <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-semibold text-[#6B7280] dark:bg-[#27272A] dark:text-[#A1A1AA]">
                    Complete Step 1 First
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#6B7280] dark:text-[#A1A1AA]">
                {state.oauthConnected
                  ? 'Signed in with your User OAuth token — select your active repository & branch below to commit and open PRs.'
                  : canLoginWithGitHub
                    ? 'Authorize your GitHub account via User OAuth Token (no private key needed).'
                    : 'Create your GitHub App in Step 1 and add the 6 generated environment variables to unlock Login with GitHub.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {state.oauthConnected ? (
              <button
                type="button"
                onClick={() => void handleLogoutGitHub()}
                disabled={loggingOut}
                className={BTN_SECONDARY}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{loggingOut ? 'Signing Out...' : 'Sign Out GitHub'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleLoginWithGitHub()}
                disabled={loggingIn || !canLoginWithGitHub}
                className={BTN_PRIMARY}
              >
                <GitHubGlyph className="h-4 w-4" />
                <span>{loggingIn ? 'Waiting for GitHub...' : 'Login with GitHub'}</span>
              </button>
            )}
          </div>
        </header>

        {state.oauthConnected ? (
          <>
            <div className="grid grid-cols-1 gap-4 border-b border-[#E5E7EB] bg-[#F9FAFB]/70 px-6 py-4 md:grid-cols-[1fr_220px_auto] md:items-end dark:border-[#27272A] dark:bg-[#18181B]/45">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                  Active Repository
                </span>
                <select
                  value={selectedRepo}
                  onChange={(e) => setSelectedRepo(e.target.value)}
                  disabled={loadingRepos}
                  className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono text-[12px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none focus:ring-2 focus:ring-[#F38020]/25 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                >
                  {repos.length === 0 ? (
                    <option value={selectedRepo}>
                      {loadingRepos ? 'Loading repositories...' : selectedRepo || 'No repositories found'}
                    </option>
                  ) : (
                    repos.map((r) => (
                      <option key={r.fullName} value={r.fullName}>
                        {r.fullName} {r.isPrivate ? '(private)' : ''}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                  Branch
                </span>
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  disabled={loadingBranches}
                  className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono text-[12px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none focus:ring-2 focus:ring-[#F38020]/25 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                >
                  {branches.length === 0 ? (
                    <option value={selectedBranch}>
                      {loadingBranches ? 'Loading...' : selectedBranch || 'main'}
                    </option>
                  ) : (
                    branches.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <button
                type="button"
                onClick={() => void handleSaveRepoSelection()}
                disabled={savingRepo || !selectedRepo}
                className={BTN_PRIMARY_SM}
              >
                <span>{savingRepo ? 'Saving...' : 'Use Repository'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 divide-y divide-[#E5E7EB] bg-[#F9FAFB]/60 text-[13px] sm:grid-cols-2 lg:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:bg-[#18181B]/40">
              <div className="flex flex-col gap-1 px-6 py-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#6B7280] dark:text-[#A1A1AA]">
                  OAuth Session
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap text-[#15803D] dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Signed in (@{state.user?.login})</span>
                </span>
              </div>

              <div className="flex flex-col gap-1 px-6 py-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#6B7280] dark:text-[#A1A1AA]">
                  Active Repository
                </span>
                <span className="truncate font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  {connectedRepoName
                    ? `${connectedRepoName} · ${state.selection.branch || 'main'}`
                    : 'Not selected yet'}
                </span>
              </div>

              <div className="flex flex-col gap-1 px-6 py-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#6B7280] dark:text-[#A1A1AA]">
                  Host Env Keys
                </span>
                <span className="font-mono text-[12px] font-semibold text-[#1D1F20] tabular-nums dark:text-[#F4F4F5]">
                  {configuredVarsCount} / {state.appConfig.envVars.length} Added
                </span>
              </div>

              <div className="flex flex-col gap-1 px-6 py-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#6B7280] dark:text-[#A1A1AA]">
                  Last Synced
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  <Zap className="h-3.5 w-3.5 shrink-0 text-[#F38020]" aria-hidden="true" />
                  <span>{lastSyncedLabel}</span>
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3 px-6 py-4 text-[13px] text-[#404041] dark:text-[#A1A1AA]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#A1A1AA]" aria-hidden="true" />
            <span>
              {canLoginWithGitHub
                ? 'Your GitHub OAuth access token is encrypted with SESSION_SECRET inside an HttpOnly cookie — never saved to any database or disk.'
                : 'Once GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are added to your host environment and restarted, this button activates automatically.'}
            </span>
          </div>
        )}
      </section>

      {/* Host Environment Status & Storage/Webhooks Grid */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <section className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white lg:col-span-2 dark:border-[#27272A] dark:bg-[#111114]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
            <div className="flex items-center gap-2.5">
              <Server className="h-4 w-4 text-[#6B7280] dark:text-[#A1A1AA]" aria-hidden="true" />
              <div className="flex flex-col">
                <h2 className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Host Environment Status
                </h2>
                <span className="text-[12px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Live status for the 6 required {siteName} GitHub keys (secret values are never
                  shown).
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                  allEnvAdded
                    ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300'
                }`}
              >
                {configuredVarsCount} / {state.appConfig.envVars.length} Added
              </span>
              <button
                type="button"
                onClick={() => void handleVerifyLive()}
                disabled={verifyingLive}
                className="cursor-pointer text-[12px] font-bold text-[#C2410C] transition-colors hover:underline disabled:opacity-60 dark:text-[#FB923C]"
              >
                {verifyingLive ? 'Checking...' : 'Check Live'}
              </button>
            </div>
          </header>

          <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
            {state.appConfig.envVars.map((item) => (
              <div
                key={item.key}
                className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#18181B]/60"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="font-mono font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      {item.key}
                    </span>
                    <span aria-hidden="true" className="text-[#9CA3AF]">
                      ·
                    </span>
                    <span className="text-[#6B7280] dark:text-[#A1A1AA]">{item.label}</span>
                  </div>
                  <span className="font-mono text-[12px] text-[#404041] dark:text-[#D4D4D8]">
                    {item.preview}
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                    item.source === 'env'
                      ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300'
                  }`}
                >
                  {item.source === 'env' ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Added in Host .env</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Not added yet</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-6">
          {storage ? (
            <section className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
              <header className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
                <div className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-[#6B7280] dark:text-[#A1A1AA]" aria-hidden="true" />
                  <h2 className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Storage Breakdown
                  </h2>
                </div>
                <span className="font-mono text-[12px] font-semibold text-[#6B7280] tabular-nums dark:text-[#A1A1AA]">
                  {formatStorageBytes(storage.totalBytes)}
                </span>
              </header>

              <div className="flex flex-col gap-4 p-6">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#F3F4F6] dark:bg-[#27272A]">
                  {storage.slices.map((slice) => {
                    if (slice.percent <= 0) return null;
                    const bg =
                      slice.id === 'mdx'
                        ? 'bg-[#F38020]'
                        : slice.id === 'media'
                          ? 'bg-sky-500'
                          : 'bg-[#9CA3AF] dark:bg-[#52525B]';
                    return (
                      <div
                        key={slice.id}
                        className={`h-full ${bg} border-l border-white first:border-l-0 dark:border-[#111114]`}
                        style={{ width: `${slice.percent}%` }}
                        title={slice.label}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-col gap-3">
                  {storage.slices.map((slice) => {
                    const dot =
                      slice.id === 'mdx'
                        ? 'bg-[#F38020]'
                        : slice.id === 'media'
                          ? 'bg-sky-500'
                          : 'bg-[#9CA3AF] dark:bg-[#52525B]';
                    return (
                      <div
                        key={slice.id}
                        className="flex items-center justify-between gap-2 text-[13px]"
                      >
                        <span className="flex items-center gap-2.5 font-medium text-[#1D1F20] dark:text-[#E4E4E7]">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                          <span>{slice.label}</span>
                        </span>
                        <span className="font-mono text-[12px] font-semibold text-[#6B7280] tabular-nums dark:text-[#A1A1AA]">
                          {slice.countLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : null}

          <section className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
            <header className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
              <h2 className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                Webhook Deliveries
              </h2>
              <a
                href={links?.commits || '/commits'}
                className="text-[12px] font-bold text-[#C2410C] hover:underline dark:text-[#FB923C]"
              >
                View Commits
              </a>
            </header>

            {deliveries.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                  <Webhook className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  No webhook deliveries yet
                </p>
                <p className="max-w-[240px] text-[12px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Push commits to your connected repository to receive live GitHub webhook
                  deliveries here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
                {deliveries.map((delivery) => (
                  <div
                    key={delivery.id}
                    className="flex items-center justify-between gap-3 px-6 py-3.5 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#18181B]/70"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                        {delivery.summary}
                      </span>
                      <span className="text-[12px] font-medium text-[#6B7280] tabular-nums dark:text-[#A1A1AA]">
                        {delivery.timeAgo} · {delivery.durationMs} ms
                      </span>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                        delivery.statusCode >= 200 && delivery.statusCode < 300
                          ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-300'
                      }`}
                    >
                      {delivery.statusCode} {delivery.statusCode === 200 ? 'OK' : 'ERR'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Toast Notification */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-[12px] border bg-white px-4 py-3 shadow-lg dark:bg-[#111114] ${
            toast.kind === 'err'
              ? 'border-red-500 text-red-700 dark:text-red-300'
              : 'border-[#F38020] text-[#1D1F20] dark:text-[#F4F4F5]'
          }`}
        >
          {toast.kind === 'err' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#15803D] dark:text-emerald-400"
              aria-hidden="true"
            />
          )}
          <span className="text-[13px] font-semibold">{toast.text}</span>
        </div>
      ) : null}
    </div>
  );
}
