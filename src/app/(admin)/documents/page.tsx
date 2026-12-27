import { listDocSummaries, listFolders } from '@/lib/docs-store';
import { getAllDocLatestVersionMap } from '@/lib/db/versionControlStore';
import type { DocStatus } from '@/types/docs';
import { DOC_STATUSES } from '@/lib/format';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { DocumentsClient } from '@/components/documents/DocumentsClient';

export const dynamic = 'force-dynamic';

interface DocumentsPageProps {
  searchParams?: Promise<{ folder?: string; status?: string; q?: string }>;
}

export default async function DocumentsPage({ searchParams }: DocumentsPageProps) {
  const params = (await searchParams) ?? {};
  const [docs, folders, versionMap] = await Promise.all([
    listDocSummaries(),
    listFolders(),
    getAllDocLatestVersionMap().catch(() => ({})),
  ]);

  const initialFolder =
    typeof params.folder === 'string' && folders.some((f) => f.name === params.folder)
      ? params.folder
      : 'all';
  const initialStatus: 'all' | DocStatus =
    typeof params.status === 'string' && DOC_STATUSES.includes(params.status as DocStatus)
      ? (params.status as DocStatus)
      : 'all';
  const initialQuery = typeof params.q === 'string' ? params.q : '';

  return (
    <>
      <StudioPageConfig breadcrumb="Documents" />
      <DocumentsClient
        initialDocs={docs}
        folders={folders}
        versionMap={versionMap}
        initialFolder={initialFolder}
        initialStatus={initialStatus}
        initialQuery={initialQuery}
      />
    </>
  );
}
