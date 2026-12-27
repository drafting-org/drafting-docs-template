import { listFolders, resolveActiveGitHubContext } from '@/lib/docs-store';
import { getRepositoryVcsOverview } from '@/lib/db/versionControlStore';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { EditorClient } from '@/components/editor/EditorClient';

export const dynamic = 'force-dynamic';

interface NewEditorPageProps {
  searchParams?: Promise<{ folder?: string }>;
}

export default async function NewEditorPage({ searchParams }: NewEditorPageProps) {
  const params = (await searchParams) ?? {};
  const [folders, vcsOverview, ctx] = await Promise.all([
    listFolders(),
    getRepositoryVcsOverview().catch(() => null),
    resolveActiveGitHubContext(),
  ]);

  const initialFolder =
    typeof params.folder === 'string' && folders.some((f) => f.name === params.folder)
      ? params.folder
      : undefined;

  const adminAuthor = ctx.oauthUser?.login || ctx.oauthUser?.name || '';

  return (
    <>
      <StudioPageConfig breadcrumb="Editor / New" />
      <EditorClient
        initialDoc={null}
        folders={folders}
        initialFolder={initialFolder}
        initialBranches={vcsOverview?.branches}
        defaultBranch={vcsOverview?.defaultBranch || 'main'}
        repository={vcsOverview?.repository}
        storageMode={vcsOverview?.storageMode || 'local'}
        adminAuthor={adminAuthor}
      />
    </>
  );
}
