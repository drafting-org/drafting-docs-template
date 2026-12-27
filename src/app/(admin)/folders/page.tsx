import { listFolders } from '@/lib/docs-store';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { FoldersClient } from '@/components/folders/FoldersClient';

export const dynamic = 'force-dynamic';

export default async function FoldersPage() {
  const folders = await listFolders();

  return (
    <>
      <StudioPageConfig breadcrumb="Folders" />
      <FoldersClient initialFolders={folders} />
    </>
  );
}
