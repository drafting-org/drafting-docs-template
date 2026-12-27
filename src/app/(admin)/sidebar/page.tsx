import {
  getSidebarConfig,
  getSiteSettings,
  listDocSummaries,
  listFolders,
} from '@/lib/docs-store';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { SidebarBuilderClient } from '@/components/sidebar/SidebarBuilderClient';

export const dynamic = 'force-dynamic';

export default async function SidebarPage() {
  const [sidebar, docs, folders, settings] = await Promise.all([
    getSidebarConfig(),
    listDocSummaries(),
    listFolders(),
    getSiteSettings(),
  ]);

  return (
    <>
      <StudioPageConfig
        breadcrumb="Sidebar"
        badge={`sidebar.json · ${settings.branch}`}
        showSearch={false}
      />
      <SidebarBuilderClient
        initialConfig={sidebar}
        docs={docs}
        folders={folders}
        settings={settings}
      />
    </>
  );
}
