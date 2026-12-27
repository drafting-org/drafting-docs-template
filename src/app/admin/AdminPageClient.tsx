'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { GitHubAuthState, GitHubRepoSelection } from '@/lib/core/githubTypes';
import type { ShellCounts, SiteSettings } from '@/types/docs';
import type { GitHubSyncSnapshot, ShellSyncStatus } from '@/lib/core/github-sync';
import { AdminLoginGate } from '@/components/admin/AdminLoginGate';
import { GitHubSetupView } from '@/components/admin/GitHubSetupView';
import {
  STUDIO_SETTINGS_EVENT,
  STUDIO_SYNC_STATUS_EVENT,
  StudioShell,
} from '@/components/layout/StudioShell';

interface AdminPageClientProps {
  initialState: GitHubAuthState;
  initialSyncSnapshot: GitHubSyncSnapshot;
  settings: SiteSettings;
  counts: ShellCounts;
  syncStatus: ShellSyncStatus;
}

export function AdminPageClient({
  initialState,
  initialSyncSnapshot,
  settings,
  counts,
  syncStatus,
}: AdminPageClientProps) {
  const router = useRouter();
  const [state, setState] = useState<GitHubAuthState>(initialState);

  const refreshAdminState = async (): Promise<GitHubAuthState | null> => {
    try {
      const res = await fetch('/api/admin/auth', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        authenticated?: boolean;
        state?: GitHubAuthState;
      };
      if (data.authenticated && data.state) {
        setState(data.state);
        window.dispatchEvent(
          new CustomEvent(STUDIO_SYNC_STATUS_EVENT, {
            detail: {
              connectionState:
                data.state.webhookStatus === 'connected_syncing'
                  ? 'connected'
                  : 'not_configured',
              statusLabel: data.state.connectionLabel,
              statusDetail: data.state.connectionDetail,
              repository: data.state.selection.repository,
              branch: data.state.selection.branch,
              authMode: data.state.authMode,
              appInstalled: data.state.appConfig.configured,
              appSlug: data.state.appConfig.appSlug || undefined,
              checkedAt: new Date().toISOString(),
            } satisfies ShellSyncStatus,
          })
        );
        return data.state;
      }
      return null;
    } catch {
      return null;
    }
  };

  const handleAuthenticated = () => {
    void refreshAdminState().then(() => {
      router.refresh();
    });
  };

  const handleAdminLogout = async () => {
    await fetch('/api/admin/auth', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setState((prev) => ({
      ...prev,
      adminAuthenticated: false,
    }));
    router.refresh();
  };

  const handleRepoSaved = (selection: GitHubRepoSelection) => {
    window.dispatchEvent(
      new CustomEvent(STUDIO_SETTINGS_EVENT, {
        detail: {
          repository: selection.repository,
          branch: selection.branch,
        },
      })
    );
    router.refresh();
  };

  const handleStatusUpdated = (status: ShellSyncStatus) => {
    window.dispatchEvent(new CustomEvent(STUDIO_SYNC_STATUS_EVENT, { detail: status }));
  };

  if (!state.adminAuthenticated) {
    return (
      <AdminLoginGate
        siteName={settings.siteName}
        authMode={state.adminAuthMode}
        homeHref="/"
        docsHref="/docs"
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <StudioShell
      settings={settings}
      counts={counts}
      syncStatus={syncStatus}
      breadcrumb="GitHub App & Sync"
      badge={state.appConfig.appSlug || undefined}
    >
      <GitHubSetupView
        initialState={state}
        initialSyncSnapshot={initialSyncSnapshot}
        siteName={settings.siteName}
        setupPath="/admin"
        links={{
          dashboard: '/dashboard',
          documents: '/documents',
          sync: '/sync',
          commits: '/commits',
          docs: '/docs',
          home: '/',
        }}
        onRefreshState={refreshAdminState}
        onRepoSaved={handleRepoSaved}
        onStatusUpdated={handleStatusUpdated}
        onWorkspaceReloadNeeded={() => router.refresh()}
        onAdminLogout={handleAdminLogout}
      />
    </StudioShell>
  );
}
