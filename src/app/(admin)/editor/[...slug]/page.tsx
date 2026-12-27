import { notFound } from 'next/navigation';
import { getDocBySlug, listFolders, resolveActiveGitHubContext } from '@/lib/docs-store';
import { getRepositoryVcsOverview } from '@/lib/db/versionControlStore';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { EditorClient } from '@/components/editor/EditorClient';

export const dynamic = 'force-dynamic';

interface EditDocPageProps {
  params: Promise<{ slug: string[] }>;
  searchParams?: Promise<{ tab?: string }>;
}

export default async function EditDocPage({ params, searchParams }: EditDocPageProps) {
  const { slug } = await params;
  const sParams = (await searchParams) ?? {};
  const [doc, folders, vcsOverview, ctx] = await Promise.all([
    getDocBySlug(slug),
    listFolders(),
    getRepositoryVcsOverview().catch(() => null),
    resolveActiveGitHubContext(),
  ]);

  if (!doc) {
    notFound();
  }

  const adminAuthor = ctx.oauthUser?.login || ctx.oauthUser?.name || '';

  return (
    <>
      <StudioPageConfig breadcrumb={`Editor / ${doc.name}`} />
      <EditorClient
        initialDoc={doc}
        folders={folders}
        initialBranches={vcsOverview?.branches}
        defaultBranch={vcsOverview?.defaultBranch || 'main'}
        repository={vcsOverview?.repository}
        storageMode={vcsOverview?.storageMode || 'local'}
        initialTab={sParams.tab}
        adminAuthor={adminAuthor}
      />
    </>
  );
}
