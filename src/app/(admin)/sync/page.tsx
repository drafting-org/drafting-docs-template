import { getAdminGitHubAuthState, getGitHubSyncSnapshot } from '@/lib/docs-store';
import { SyncPageBridge } from './SyncPageBridge';

export const dynamic = 'force-dynamic';

export default async function GitHubSyncPage() {
  const [snapshot, authState] = await Promise.all([
    getGitHubSyncSnapshot(),
    getAdminGitHubAuthState(),
  ]);

  return <SyncPageBridge initialSnapshot={snapshot} initialAuthState={authState} />;
}
