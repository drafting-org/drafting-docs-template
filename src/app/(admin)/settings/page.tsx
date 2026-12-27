import { getSiteSettings } from '@/lib/docs-store';
import { StudioPageConfig } from '@/components/layout/StudioShell';
import { SettingsClient, type SettingsTabId } from '@/components/settings/SettingsClient';

export const dynamic = 'force-dynamic';

const VALID_TABS: SettingsTabId[] = [
  'all',
  'brand',
  'navigation',
  'theme',
  'components',
  'effects',
  'repo',
];

interface SettingsPageProps {
  searchParams?: Promise<{ tab?: string }>;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const [settings, resolvedParams] = await Promise.all([
    getSiteSettings(),
    searchParams ?? Promise.resolve({ tab: undefined }),
  ]);

  const rawTab = resolvedParams?.tab ?? 'all';
  const initialTab: SettingsTabId = VALID_TABS.includes(rawTab as SettingsTabId)
    ? (rawTab as SettingsTabId)
    : 'all';

  return (
    <>
      <StudioPageConfig
        breadcrumb="Site & Theme Settings"
        badge="theme.config.json"
        showSearch={false}
      />
      <SettingsClient initialSettings={settings} initialTab={initialTab} />
    </>
  );
}
