'use client';

import {
  LandingPageView,
  type LandingSearchDoc,
} from '@/components/docs/LandingPageView';
import { useTheme } from '@/components/theme/ThemeProvider';
import type { HeaderNavItem } from '@/lib/core/header-nav';

interface LandingPageClientProps {
  siteName: string;
  customLogoUrl?: string;
  accentColor?: string;
  headerNav?: HeaderNavItem[];
  searchDocs: LandingSearchDoc[];
}

export function LandingPageClient({
  siteName,
  customLogoUrl,
  accentColor,
  headerNav,
  searchDocs,
}: LandingPageClientProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <LandingPageView
      siteName={siteName}
      customLogoUrl={customLogoUrl}
      accentColor={accentColor}
      headerNav={headerNav}
      theme={theme}
      onToggleTheme={toggleTheme}
      searchDocs={searchDocs}
      links={{
        home: '/',
        docs: '/docs',
      }}
    />
  );
}
