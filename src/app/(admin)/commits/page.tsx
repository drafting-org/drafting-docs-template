import { listDocSummaries } from '@/lib/docs-store';
import { getRepositoryVcsOverview } from '@/lib/db/versionControlStore';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { CommitsClient } from '@/components/commits/CommitsClient';

export const dynamic = 'force-dynamic';

export default async function CommitsPage() {
  const [overview, docs] = await Promise.all([
    getRepositoryVcsOverview(),
    listDocSummaries(),
  ]);

  return (
    <>
      <StudioPageConfig breadcrumb="Commits & PRs" />
      <CommitsClient initialOverview={overview} recentDocs={docs.slice(0, 12)} />
    </>
  );
}
