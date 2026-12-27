import {
  getAdminGitHubAuthState,
  getGitHubSyncSnapshot,
  getShellCounts,
  getShellSyncStatus,
  getSiteSettings,
} from '@/lib/docs-store';
import { AdminPageClient } from './AdminPageClient';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const [initialState, initialSyncSnapshot, settings, counts, syncStatus] = await Promise.all([
    getAdminGitHubAuthState(),
    getGitHubSyncSnapshot(),
    getSiteSettings(),
    getShellCounts(),
    getShellSyncStatus(),
  ]);

  return (
    <AdminPageClient
      initialState={initialState}
      initialSyncSnapshot={initialSyncSnapshot}
      settings={settings}
      counts={counts}
      syncStatus={syncStatus}
    />
  );
}
