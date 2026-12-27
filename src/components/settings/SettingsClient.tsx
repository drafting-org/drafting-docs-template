'use client';

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BadgeCheck,
  Blocks,
  BookMarked,
  BookOpen,
  Code2,
  Contrast,
  Copy,
  ExternalLink,
  GitBranch,
  Maximize2,
  Moon,
  MousePointerClick,
  Palette,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AccentPresetId,
  ButtonHoverEffectOption,
  ButtonStyleOption,
  ButtonZoomEffectOption,
  CornerRadiusOption,
  CursorEffectOption,
  LogoPresetId,
  SiteSettings,
  ThemeMode,
  ThemePreference,
} from '@/types/docs';
import { useTheme } from '@/components/theme/ThemeProvider';
import { BrandMark } from '@/components/ui/BrandMark';
import { copyTextSafely } from '@/components/ui/clipboard';
import { invalidateCachePrefix } from '@/lib/core/browser-cache';
import { DEFAULT_HEADER_NAV, normalizeHeaderNav } from '@/lib/core/header-nav';
import { HeaderMenuEditor } from '@/components/settings/HeaderMenuEditor';

export type SettingsTabId = 'all' | 'brand' | 'navigation' | 'theme' | 'components' | 'effects' | 'repo';

interface SettingsClientProps {
  initialSettings: SiteSettings;
  initialTab?: SettingsTabId;
}

const DEFAULT_SETTINGS_VALUES: SiteSettings = {
  siteName: 'Drafting Docs',
  domain: 'docs.drafting.dev',
  tagline: 'Git-backed MDX documentation workspace and developer portal.',
  repository: 'thearmanhossen/drafting-docs',
  branch: 'main',
  defaultTheme: 'light',
  themeModePreference: 'light',
  logoPreset: 'orange-book',
  customLogoDataUrl: '',
  accentColor: '#F38020',
  accentPreset: 'orange',
  fontPairing: 'redhat-instrument',
  codeTheme: 'github-dark',
  cornerRadius: '14px',
  buttonStyle: 'solid',
  enableSearch: true,
  enableCopyMarkdown: true,
  enableToc: true,
  enableFeedback: true,
  cursorEffect: 'none',
  buttonZoomEffect: 'none',
  buttonHoverEffect: 'none',
  headerNav: DEFAULT_HEADER_NAV,
};

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'all', label: 'All Settings' },
  { id: 'brand', label: 'Brand & Domain' },
  { id: 'navigation', label: 'Header Menu' },
  { id: 'theme', label: 'Theme & Typography' },
  { id: 'components', label: 'Components' },
  { id: 'effects', label: 'Cursor & Effects' },
  { id: 'repo', label: 'Repository' },
];

const LOGO_PRESETS: Array<{ id: LogoPresetId; label: string; bg: string; fg: string }> = [
  { id: 'orange-book', label: 'Classic', bg: '#F38020', fg: '#1D1F20' },
  { id: 'emerald-code', label: 'Emerald', bg: '#10B981', fg: '#09090B' },
  { id: 'amber-spark', label: 'Amber', bg: '#FAAE40', fg: '#1D1F20' },
  { id: 'slate-minimal', label: 'Slate', bg: '#1D1F20', fg: '#FFFFFF' },
];

const ACCENT_OPTIONS: Array<{
  id: AccentPresetId;
  label: string;
  hex: string;
  text: string;
}> = [
  { id: 'orange', label: 'Drafting Orange', hex: '#F38020', text: '#1D1F20' },
  { id: 'amber', label: 'Warm Amber', hex: '#FAAE40', text: '#1D1F20' },
  { id: 'emerald', label: 'Emerald', hex: '#10B981', text: '#09090B' },
  { id: 'ocean', label: 'Ocean Blue', hex: '#0EA5E9', text: '#09090B' },
];

const RADIUS_OPTIONS: Array<{ value: CornerRadiusOption; label: string }> = [
  { value: '8px', label: 'Subtle (8px)' },
  { value: '14px', label: 'Rounded (14px)' },
  { value: '18px', label: 'Soft (18px)' },
  { value: '24px', label: 'Extra (24px)' },
];

const BUTTON_STYLES: Array<{ value: ButtonStyleOption; label: string }> = [
  { value: 'solid', label: 'Solid CTA' },
  { value: 'soft', label: 'Soft Tinted' },
  { value: 'pill', label: 'Full Pill' },
];

const CURSOR_EFFECT_OPTIONS: Array<{
  id: CursorEffectOption;
  label: string;
  description: string;
}> = [
  { id: 'none', label: 'Off (Default)', description: 'Clean OS cursor' },
  { id: 'ring', label: 'Precision Ring', description: 'Crisp ring halo' },
  { id: 'dot-trail', label: 'Magnetic Dot', description: 'Trailing focus dot' },
  { id: 'spotlight', label: 'Soft Spotlight', description: 'Neutral surface light' },
  { id: 'crosshair', label: 'Dev Crosshair', description: 'Minimal reticle' },
];

const BUTTON_ZOOM_OPTIONS: Array<{
  id: ButtonZoomEffectOption;
  label: string;
  description: string;
}> = [
  { id: 'none', label: 'Off (Default)', description: 'Static button scale' },
  { id: 'dock-subtle', label: 'Subtle Zoom', description: '1.06× lift + neighbors' },
  { id: 'dock-macos', label: 'macOS Dock Wave', description: '1.13× app-bar zoom' },
  { id: 'magnetic-pop', label: 'Magnetic Pop', description: 'Spring pop + elevation' },
];

const BUTTON_HOVER_OPTIONS: Array<{
  id: ButtonHoverEffectOption;
  label: string;
  description: string;
}> = [
  { id: 'none', label: 'Off (Default)', description: 'Standard hover state' },
  { id: 'fill-sweep', label: 'Sweep Fill', description: 'Left-to-right color wipe' },
  { id: 'fill-rising', label: 'Rising Fill', description: 'Bottom-up shutter fill' },
  { id: 'fill-radial', label: 'Radial Fill', description: 'Center ink expansion' },
  { id: 'fill-shine', label: 'Glass Sheen', description: 'Diagonal gloss sweep' },
];

function resolveSystemTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function normalizeRepoSlug(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/github\.com\/([^/\s]+\/[^/\s#?]+)/i);
  if (match?.[1]) {
    return match[1].replace(/\.git$/i, '');
  }
  return trimmed;
}

function normalizeSettings(input: SiteSettings): SiteSettings {
  return {
    ...DEFAULT_SETTINGS_VALUES,
    ...input,
    themeModePreference: input.themeModePreference ?? input.defaultTheme ?? 'light',
    accentPreset: input.accentPreset ?? 'orange',
    fontPairing: input.fontPairing ?? 'redhat-instrument',
    codeTheme: input.codeTheme ?? 'github-dark',
    cornerRadius: input.cornerRadius ?? '14px',
    buttonStyle: input.buttonStyle ?? 'solid',
    enableCopyMarkdown: input.enableCopyMarkdown !== false,
    enableFeedback: input.enableFeedback !== false,
    cursorEffect: input.cursorEffect ?? 'none',
    buttonZoomEffect: input.buttonZoomEffect ?? 'none',
    buttonHoverEffect: input.buttonHoverEffect ?? 'none',
    customLogoDataUrl: input.customLogoDataUrl ?? '',
    headerNav: normalizeHeaderNav(input.headerNav),
  };
}

export function SettingsClient({ initialSettings, initialTab = 'all' }: SettingsClientProps) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [settings, setSettings] = useState<SiteSettings>(() => normalizeSettings(initialSettings));
  const [repoUrlInput, setRepoUrlInput] = useState<string>(
    `https://github.com/${initialSettings.repository}`
  );
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ kind, text });
  };

  const updateSettings = (patch: Partial<SiteSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (
        patch.cursorEffect !== undefined ||
        patch.buttonZoomEffect !== undefined ||
        patch.buttonHoverEffect !== undefined
      ) {
        window.dispatchEvent(new CustomEvent('studio:settings-updated', { detail: next }));
      }
      return next;
    });
    setDirty(true);
  };

  const activeAccent = useMemo(
    () =>
      ACCENT_OPTIONS.find((opt) => opt.id === settings.accentPreset) ??
      ACCENT_OPTIONS[0],
    [settings.accentPreset]
  );

  const previewThemeMode: ThemeMode = useMemo(() => {
    const pref = settings.themeModePreference ?? settings.defaultTheme;
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return resolveSystemTheme();
  }, [settings.defaultTheme, settings.themeModePreference]);

  const configJson = useMemo(
    () =>
      JSON.stringify(
        {
          logo: settings.customLogoDataUrl ? 'custom' : settings.logoPreset,
          mode: settings.themeModePreference ?? settings.defaultTheme,
          accent: settings.accentPreset ?? 'orange',
          fonts: settings.fontPairing ?? 'redhat-instrument',
          codeTheme: settings.codeTheme ?? 'github-dark',
          radius: settings.cornerRadius ?? '14px',
          button: settings.buttonStyle ?? 'solid',
          components: {
            search: settings.enableSearch,
            copyMarkdown: settings.enableCopyMarkdown !== false,
            toc: settings.enableToc,
            feedback: settings.enableFeedback !== false,
          },
          effects: {
            cursor: settings.cursorEffect ?? 'none',
            buttonZoom: settings.buttonZoomEffect ?? 'none',
            buttonHover: settings.buttonHoverEffect ?? 'none',
          },
          headerNav: (settings.headerNav ?? []).map((item) => ({
            label: item.label,
            href: item.href,
            ...(item.children && item.children.length > 0
              ? { children: item.children.map((c) => ({ label: c.label, href: c.href })) }
              : {}),
          })),
        },
        null,
        2
      ),
    [settings]
  );

  const persistSettings = async (next: SiteSettings, message: string) => {
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const rawText = await res.text();
      let data: {
        settings?: SiteSettings;
        storageMode?: 'github' | 'local';
        commitSha?: string;
        branch?: string;
        warning?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { error: res.ok ? 'Unexpected server response.' : `Request failed (HTTP ${res.status}).` };
      }
      if (!res.ok || !data.settings) {
        showToast(data.error ?? 'Failed to save settings.', 'err');
        return;
      }
      const normalized = normalizeSettings(data.settings);
      setSettings(normalized);
      setRepoUrlInput(`https://github.com/${normalized.repository}`);
      setTheme(normalized.defaultTheme);
      setDirty(false);
      invalidateCachePrefix('fetch:');
      window.dispatchEvent(new CustomEvent('studio:settings-updated', { detail: normalized }));
      if (data.storageMode === 'github') {
        const shortSha = data.commitSha ? ` (${data.commitSha.slice(0, 7)})` : '';
        showToast(`Committed site-settings.json to GitHub ${data.branch || normalized.branch}${shortSha}`, 'ok');
      } else {
        showToast(
          data.warning || `${message} (saved locally — add GitHub write credentials on /sync to push).`,
          'ok'
        );
      }
      router.refresh();
    } catch {
      showToast('Network error while saving settings.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanedRepo = normalizeRepoSlug(repoUrlInput) || settings.repository;
    await persistSettings(
      { ...settings, repository: cleanedRepo },
      `Saved site-settings.json`
    );
  };

  const handleSaveRepoLink = async () => {
    const cleanedRepo = normalizeRepoSlug(repoUrlInput);
    if (!cleanedRepo) {
      showToast('Enter a valid GitHub repository URL or owner/repo.', 'err');
      return;
    }
    const next = { ...settings, repository: cleanedRepo };
    await persistSettings(next, `Saved GitHub link (${cleanedRepo})`);
  };

  const handleResetDefaults = async () => {
    const next = { ...DEFAULT_SETTINGS_VALUES };
    setSettings(next);
    setRepoUrlInput(`https://github.com/${next.repository}`);
    setTheme(next.defaultTheme);
    window.dispatchEvent(new CustomEvent('studio:settings-updated', { detail: next }));
    await persistSettings(next, 'Reset theme.config.json to defaults');
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 180 * 1024) {
      showToast('Logo image must be under 180 KB.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (!result.startsWith('data:image/')) {
        showToast('Please select a valid PNG, JPG, WebP, GIF, or SVG file.', 'err');
        return;
      }
      updateSettings({ customLogoDataUrl: result });
      showToast('Custom logo uploaded — commit to save across all screens');
    };
    reader.readAsDataURL(file);
  };

  const handleSelectMode = (pref: ThemePreference) => {
    const resolved: ThemeMode = pref === 'system' ? resolveSystemTheme() : pref;
    updateSettings({ themeModePreference: pref, defaultTheme: resolved });
    setTheme(resolved);
  };

  const handleCopyJson = async () => {
    await copyTextSafely(configJson);
    showToast('Copied theme.config.json to clipboard');
  };

  const isSectionVisible = (section: Exclude<SettingsTabId, 'all'>) =>
    activeTab === 'all' || activeTab === section;

  const previewRadius = settings.cornerRadius ?? '14px';
  const previewBtnStyle = settings.buttonStyle ?? 'solid';
  const isPreviewDark = previewThemeMode === 'dark';

  return (
    <form
      id="site-settings-form"
      onSubmit={handleSubmit}
      className="motion-page-enter flex flex-col gap-6 pb-16"
    >
      {/* Page Intro */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
            Site &amp; Theme Settings
          </h1>
          <p className="text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            Customize brand identity, theme polarity, typography, and documentation components synced
            to{' '}
            <code className="rounded bg-[#E5E7EB]/60 px-1 py-0.5 font-mono text-[12px] text-[#1D1F20] dark:bg-[#27272A] dark:text-[#E4E4E7]">
              theme.config.json
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/docs"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5] dark:hover:border-[#F38020]"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span>Preview Docs Site</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleResetDefaults()}
            disabled={saving}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] disabled:opacity-50 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:border-[#F38020] dark:hover:text-[#F4F4F5]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] bg-[#F38020] px-3.5 text-[13px] font-semibold text-[#1D1F20] shadow-xs transition-all hover:bg-[#D96B10] active:scale-[0.98] disabled:opacity-60"
          >
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : `Save & Commit${dirty ? ' *' : ''}`}</span>
          </button>
        </div>
      </section>

      {/* Category Filter Tabs */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[#E5E7EB] bg-white p-2 dark:border-[#27272A] dark:bg-[#111114]">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Settings categories">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`cursor-pointer rounded-[10px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'bg-[#F38020] text-[#1D1F20]'
                    : 'text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span
          className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold sm:inline-flex ${
            dirty
              ? 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300'
              : 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${dirty ? 'bg-amber-500' : 'bg-emerald-600'}`}
            aria-hidden="true"
          />
          {dirty ? 'Unsaved changes' : 'Synced to disk'}
        </span>
      </section>

      {/* Main Split: Left Settings Cards + Sticky Right Live Preview */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_430px]">
        {/* Left Controls Column */}
        <div className="flex flex-col gap-6">
          {/* 1. Brand Identity & Favicon */}
          {isSectionVisible('brand') ? (
            <section className="flex flex-col gap-4 rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAAE40]/40 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Brand Identity &amp; Favicon
                  </h2>
                </div>
                <span className="font-mono text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  synced across all screens
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#E5E7EB] bg-[#F9FAFB] p-4 dark:border-[#27272A] dark:bg-[#18181B]">
                <div className="flex items-center gap-3">
                  <BrandMark
                    preset={settings.logoPreset}
                    customLogoUrl={settings.customLogoDataUrl}
                    size="lg"
                    alt={settings.siteName}
                  />
                  <div className="flex flex-col">
                    <span className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                      {settings.siteName || 'Drafting Docs'} Mark
                    </span>
                    <span className="text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      Applied to landing page, docs reader &amp; admin rail
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {settings.customLogoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => updateSettings({ customLogoDataUrl: '' })}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-[12px] font-semibold text-[#404041] hover:border-red-400 hover:text-red-600 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]"
                      title="Remove custom logo"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  ) : null}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Upload Logo / SVG</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {LOGO_PRESETS.map((preset) => {
                  const selected =
                    !settings.customLogoDataUrl && settings.logoPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateSettings({ logoPreset: preset.id, customLogoDataUrl: '' })
                      }
                      className={`flex cursor-pointer items-center gap-2 rounded-[12px] px-3 py-2 text-[12px] font-bold transition-colors ${
                        selected
                          ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                          : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                      }`}
                    >
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded"
                        style={{ backgroundColor: preset.bg, color: preset.fg }}
                      >
                        {preset.id === 'emerald-code' && <Code2 className="h-3 w-3" />}
                        {preset.id === 'amber-spark' && <Sparkles className="h-3 w-3" />}
                        {preset.id === 'slate-minimal' && <BookMarked className="h-3 w-3" />}
                        {preset.id === 'orange-book' && <BookOpen className="h-3 w-3" />}
                      </span>
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                    Site Title
                  </span>
                  <input
                    type="text"
                    value={settings.siteName}
                    onChange={(e) => updateSettings({ siteName: e.target.value })}
                    className="h-10 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                    Custom Domain{' '}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      · SSL Active
                    </span>
                  </span>
                  <input
                    type="text"
                    value={settings.domain}
                    onChange={(e) => updateSettings({ domain: e.target.value })}
                    className="h-10 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 font-mono text-[12px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                  Tagline
                </span>
                <textarea
                  rows={2}
                  value={settings.tagline}
                  onChange={(e) => updateSettings({ tagline: e.target.value })}
                  className="rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>
            </section>
          ) : null}

          {/* 2. Theme, Colors & Typography */}
          {isSectionVisible('theme') ? (
            <section className="flex flex-col gap-4 rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAAE40]/40 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    <Palette className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Theme, Colors &amp; Typography
                  </h2>
                </div>
                <span className="font-mono text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  theme.colors
                </span>
              </div>

              {/* Default Color Mode */}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Default Color Mode
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      { id: 'light', label: 'Light Studio' },
                      { id: 'dark', label: 'Dark Docs' },
                      { id: 'system', label: 'System Auto' },
                    ] as Array<{ id: ThemePreference; label: string }>
                  ).map((mode) => {
                    const selected =
                      (settings.themeModePreference ?? settings.defaultTheme) === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => handleSelectMode(mode.id)}
                        className={`flex cursor-pointer flex-col gap-2 rounded-[12px] p-3 text-left transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {mode.id === 'light' ? (
                          <div className="flex h-10 w-full flex-col justify-between rounded border border-[#E5E7EB] bg-white p-1.5">
                            <span className="h-1.5 w-10 rounded-full bg-[#F38020]" />
                            <span className="h-1.5 w-16 rounded-full bg-[#E5E7EB]" />
                          </div>
                        ) : mode.id === 'dark' ? (
                          <div className="flex h-10 w-full flex-col justify-between rounded border border-[#27272A] bg-[#0C0C0F] p-1.5">
                            <span className="h-1.5 w-10 rounded-full bg-[#F38020]" />
                            <span className="h-1.5 w-16 rounded-full bg-[#27272A]" />
                          </div>
                        ) : (
                          <div className="flex h-10 w-full overflow-hidden rounded border border-[#E5E7EB] dark:border-[#27272A]">
                            <div className="flex w-1/2 flex-col justify-between bg-white p-1.5">
                              <span className="h-1.5 w-5 rounded-full bg-[#F38020]" />
                            </div>
                            <div className="flex w-1/2 flex-col justify-between bg-[#0C0C0F] p-1.5">
                              <span className="h-1.5 w-5 rounded-full bg-[#27272A]" />
                            </div>
                          </div>
                        )}
                        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                          {mode.id === 'light' && <Sun className="h-3.5 w-3.5" aria-hidden="true" />}
                          {mode.id === 'dark' && <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
                          {mode.id === 'system' && (
                            <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{mode.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Accent Color */}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Primary Accent Color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_OPTIONS.map((opt) => {
                    const selected = (settings.accentPreset ?? 'orange') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ accentPreset: opt.id, accentColor: opt.hex })}
                        className={`inline-flex cursor-pointer items-center gap-2 rounded-[12px] px-3 py-2 text-[13px] font-semibold transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-white text-[#1D1F20] dark:bg-[#18181B] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-white text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        <span
                          className="h-4 w-4 rounded-full"
                          style={{ backgroundColor: opt.hex }}
                          aria-hidden="true"
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Typography & Code Block Theme */}
              <div className="grid grid-cols-1 gap-4 border-t border-[#E5E7EB] pt-4 sm:grid-cols-2 dark:border-[#27272A]">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                    Font Pairing
                  </span>
                  <select
                    value={settings.fontPairing ?? 'redhat-instrument'}
                    onChange={(e) => updateSettings({ fontPairing: e.target.value })}
                    className="h-10 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <option value="redhat-instrument">Red Hat Text + Instrument Sans</option>
                    <option value="inter-geist">Inter + Geist Sans</option>
                    <option value="plusjakarta-ibm">Plus Jakarta Sans + IBM Plex</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                    Code Block Theme
                  </span>
                  <select
                    value={settings.codeTheme ?? 'github-dark'}
                    onChange={(e) => updateSettings({ codeTheme: e.target.value })}
                    className="h-10 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <option value="github-dark">GitHub Dark / Light</option>
                    <option value="vitesse">Vitesse Dual</option>
                    <option value="one-dark-pro">One Dark Pro</option>
                  </select>
                </label>
              </div>
            </section>
          ) : null}

          {/* 3. Buttons & Box Corners */}
          {isSectionVisible('components') ? (
            <section className="flex flex-col gap-4 rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAAE40]/40 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    <Square className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Buttons &amp; Box Corners
                  </h2>
                </div>
                <span className="font-mono text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  theme.shapes
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Card &amp; Box Corner Radius
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {RADIUS_OPTIONS.map((opt) => {
                    const selected = (settings.cornerRadius ?? '14px') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateSettings({ cornerRadius: opt.value })}
                        className={`cursor-pointer rounded-[12px] px-3 py-2 text-[13px] font-semibold transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Primary Button Style
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {BUTTON_STYLES.map((opt) => {
                    const selected = (settings.buttonStyle ?? 'solid') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateSettings({ buttonStyle: opt.value })}
                        className={`cursor-pointer rounded-[12px] px-3 py-2 text-[13px] font-semibold transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : null}

          {/* 4. Docs Site Components */}
          {isSectionVisible('components') ? (
            <section className="flex flex-col gap-4 rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAAE40]/40 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    <Blocks className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Docs Site Components
                  </h2>
                </div>
                <span className="font-mono text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  theme.components
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] p-3 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#18181B]">
                  <span className="flex flex-col">
                    <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      Cmd+K Search
                    </span>
                    <span className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      Quick search palette in Docs Reader
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.enableSearch}
                    onChange={(e) => updateSettings({ enableSearch: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#F38020]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] p-3 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#18181B]">
                  <span className="flex flex-col">
                    <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      Copy Markdown
                    </span>
                    <span className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      One-click raw .mdx copy button
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.enableCopyMarkdown !== false}
                    onChange={(e) => updateSettings({ enableCopyMarkdown: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#F38020]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] p-3 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#18181B]">
                  <span className="flex flex-col">
                    <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      On This Page TOC
                    </span>
                    <span className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      Right-hand sticky heading index
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.enableToc}
                    onChange={(e) => updateSettings({ enableToc: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#F38020]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] p-3 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#18181B]">
                  <span className="flex flex-col">
                    <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      Page Feedback
                    </span>
                    <span className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      Good / Bad rating at bottom
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.enableFeedback !== false}
                    onChange={(e) => updateSettings({ enableFeedback: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#F38020]"
                  />
                </label>
              </div>
            </section>
          ) : null}

          {/* 4b. Cursor, macOS Dock Zoom & Button Hover Fill Effects (All OFF by default) */}
          {isSectionVisible('effects') || isSectionVisible('components') ? (
            <section className="flex flex-col gap-5 rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAAE40]/40 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    <Wand2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col">
                    <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                      Cursor &amp; Button Interaction Effects
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      cursorEffect: 'none',
                      buttonZoomEffect: 'none',
                      buttonHoverEffect: 'none',
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1 text-[12px] font-semibold text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                >
                  Turn All Off
                </button>
              </div>

              <p className="text-[13px] text-[#404041] dark:text-[#A1A1AA]">
                All pointer and button animations start <strong className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">Off by default</strong>. Enable and mix any cursor follower, macOS Dock zoom, or button hover fill effect below — changes preview immediately.
              </p>

              {/* 1. Mouse Cursor Effect */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    <MousePointerClick className="h-3.5 w-3.5 text-[#F38020]" aria-hidden="true" />
                    <span>Mouse Cursor Effect</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    {(settings.cursorEffect ?? 'none') === 'none' ? 'Off' : 'Active'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {CURSOR_EFFECT_OPTIONS.map((opt) => {
                    const selected = (settings.cursorEffect ?? 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ cursorEffect: opt.id })}
                        className={`flex cursor-pointer flex-col gap-0.5 rounded-[12px] px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        <span className="text-[12px] font-bold">{opt.label}</span>
                        <span className="text-[11px] opacity-80">{opt.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. macOS Dock Button Zoom Effect */}
              <div className="flex flex-col gap-2 border-t border-[#E5E7EB] pt-4 dark:border-[#27272A]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    <Maximize2 className="h-3.5 w-3.5 text-[#F38020]" aria-hidden="true" />
                    <span>macOS Dock Button Zoom</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    {(settings.buttonZoomEffect ?? 'none') === 'none' ? 'Off' : 'Active'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BUTTON_ZOOM_OPTIONS.map((opt) => {
                    const selected = (settings.buttonZoomEffect ?? 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ buttonZoomEffect: opt.id })}
                        className={`flex cursor-pointer flex-col gap-0.5 rounded-[12px] px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        <span className="text-[12px] font-bold">{opt.label}</span>
                        <span className="text-[11px] opacity-80">{opt.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Button Hover Fill Effect */}
              <div className="flex flex-col gap-2 border-t border-[#E5E7EB] pt-4 dark:border-[#27272A]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    <Sparkles className="h-3.5 w-3.5 text-[#F38020]" aria-hidden="true" />
                    <span>Button Hover Fill Effect</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    {(settings.buttonHoverEffect ?? 'none') === 'none' ? 'Off' : 'Active'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {BUTTON_HOVER_OPTIONS.map((opt) => {
                    const selected = (settings.buttonHoverEffect ?? 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ buttonHoverEffect: opt.id })}
                        className={`flex cursor-pointer flex-col gap-0.5 rounded-[12px] px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? 'border-2 border-[#F38020] bg-[#F38020]/10 text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        <span className="text-[12px] font-bold">{opt.label}</span>
                        <span className="text-[11px] opacity-80">{opt.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Playground Strip (Tests macOS Dock Zoom + Button Hover Fill Live) */}
              <div className="flex flex-col gap-2.5 rounded-[14px] border border-[#E5E7EB] bg-[#F9FAFB] p-4 dark:border-[#27272A] dark:bg-[#18181B]">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Interactive Playground — Hover buttons to test zoom &amp; fill effects live
                  </span>
                  <span className="font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    Live preview
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-4 text-[13px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                  >
                    <span>Docs</span>
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-4 text-[13px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                  >
                    <span>API Reference</span>
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-4 text-[13px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                  >
                    <span>Quickstart</span>
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-4 text-[13px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                  >
                    <span>Changelog</span>
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {/* 5. GitHub Repository Link */}
          {isSectionVisible('repo') ? (
            <section className="flex flex-col gap-4 rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]">
                    <GitBranch className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                    GitHub Repository Link
                  </h2>
                </div>
                <span className="font-mono text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  repo.origin
                </span>
              </div>

              <p className="text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                Target URL opened by the GitHub icon across the admin panel and Docs Reader header.
              </p>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="url"
                  value={repoUrlInput}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setRepoUrlInput(nextUrl);
                    const parsed = normalizeRepoSlug(nextUrl);
                    if (parsed) updateSettings({ repository: parsed });
                  }}
                  placeholder="https://github.com/org/repo"
                  aria-label="GitHub Repository URL"
                  className="h-10 min-w-0 flex-1 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 font-mono text-[12px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveRepoLink()}
                  disabled={saving}
                  className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-[12px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10] disabled:opacity-50"
                >
                  Save Link
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                    Repository Slug
                  </span>
                  <input
                    type="text"
                    value={settings.repository}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSettings({ repository: val });
                      setRepoUrlInput(`https://github.com/${val}`);
                    }}
                    className="h-10 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 font-mono text-[12px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                    Default Branch
                  </span>
                  <input
                    type="text"
                    value={settings.branch}
                    onChange={(e) => updateSettings({ branch: e.target.value })}
                    className="h-10 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 font-mono text-[12px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  />
                </label>
              </div>
            </section>
          ) : null}

          {/* 5. Header Navigation Menu Builder */}
          {isSectionVisible('navigation') ? (
            <HeaderMenuEditor
              items={settings.headerNav ?? DEFAULT_HEADER_NAV}
              onChange={(nextNav) => updateSettings({ headerNav: nextNav })}
            />
          ) : null}
        </div>

        {/* Sticky Right Column: Browser-Framed Live Docs Preview */}
        <aside className="flex flex-col gap-4 xl:sticky xl:top-0">
          <div className="flex flex-col overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 dark:border-[#27272A] dark:bg-[#16161A]">
              <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[#404041] dark:text-[#A1A1AA]">
                Live Docs Preview
              </span>
              <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
                {dirty ? 'Previewing' : 'Synced'}
              </span>
            </div>

            <div className="flex flex-col gap-4 p-4">
              {/* Mini Browser Frame */}
              <div
                className={`flex flex-col overflow-hidden border transition-colors ${
                  isPreviewDark
                    ? 'border-[#27272A] bg-[#09090B] text-[#F4F4F5]'
                    : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#1D1F20]'
                }`}
                style={{ borderRadius: previewRadius }}
              >
                {/* Chrome Bar */}
                <div
                  className={`flex items-center justify-between gap-2 border-b px-3 py-2 ${
                    isPreviewDark
                      ? 'border-[#27272A] bg-[#111114]'
                      : 'border-[#E5E7EB] bg-[#F3F4F6]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  </div>
                  <div
                    className={`flex max-w-[200px] items-center gap-1.5 truncate rounded border px-2 py-0.5 font-mono text-[11px] ${
                      isPreviewDark
                        ? 'border-[#27272A] bg-[#09090B] text-[#A1A1AA]'
                        : 'border-[#E5E7EB] bg-white text-[#404041]'
                    }`}
                  >
                    <BrandMark
                      preset={settings.logoPreset}
                      customLogoUrl={settings.customLogoDataUrl}
                      size="xs"
                    />
                    <span className="truncate">{settings.domain || 'docs.drafting.dev'}</span>
                  </div>
                  <span className="w-8" />
                </div>

                {/* Preview Body */}
                <div className="flex flex-col gap-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <BrandMark
                        preset={settings.logoPreset}
                        customLogoUrl={settings.customLogoDataUrl}
                        size="sm"
                      />
                      <span className="truncate text-[14px] font-bold">
                        {settings.siteName || 'Drafting Docs'}
                      </span>
                    </div>
                    {settings.enableSearch ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          isPreviewDark
                            ? 'border-[#27272A] bg-[#18181B] text-[#A1A1AA]'
                            : 'border-[#E5E7EB] bg-white text-[#404041]'
                        }`}
                      >
                        ⌘K Search
                      </span>
                    ) : null}
                  </div>

                  {/* Preview Card */}
                  <div
                    className={`flex flex-col gap-2.5 border p-3.5 ${
                      isPreviewDark
                        ? 'border-[#27272A] bg-[#111114]'
                        : 'border-[#E5E7EB] bg-white'
                    }`}
                    style={{ borderRadius: previewRadius }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <span className="text-[14px] font-bold">Quick Start Guide</span>
                        <p
                          className={`text-[12px] leading-[17px] ${
                            isPreviewDark ? 'text-[#A1A1AA]' : 'text-[#404041]'
                          }`}
                        >
                          Connect your GitHub repository and publish MDX pages in seconds.
                        </p>
                      </div>
                      {settings.enableToc ? (
                        <div
                          className={`hidden shrink-0 flex-col gap-1 border-l pl-2.5 text-[10px] font-semibold sm:flex ${
                            isPreviewDark
                              ? 'border-[#27272A] text-[#A1A1AA]'
                              : 'border-[#E5E7EB] text-[#404041]'
                          }`}
                        >
                          <span className={isPreviewDark ? 'text-[#F4F4F5]' : 'text-[#1D1F20]'}>
                            On this page
                          </span>
                          <span>Installation</span>
                          <span>First Commit</span>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span
                        className="px-3 py-1.5 text-[12px] font-bold"
                        style={{
                          borderRadius: previewBtnStyle === 'pill' ? '9999px' : previewRadius,
                          backgroundColor:
                            previewBtnStyle === 'soft'
                              ? `${activeAccent.hex}24`
                              : activeAccent.hex,
                          color:
                            previewBtnStyle === 'soft'
                              ? isPreviewDark
                                ? '#F4F4F5'
                                : '#1D1F20'
                              : activeAccent.text,
                          border:
                            previewBtnStyle === 'soft'
                              ? `1px solid ${activeAccent.hex}`
                              : '1px solid transparent',
                        }}
                      >
                        Get Started
                      </span>
                      {settings.enableCopyMarkdown !== false ? (
                        <span
                          className={`border px-2.5 py-1.5 text-[12px] font-semibold ${
                            isPreviewDark
                              ? 'border-[#27272A] bg-[#18181B] text-[#E4E4E7]'
                              : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#1D1F20]'
                          }`}
                          style={{
                            borderRadius: previewBtnStyle === 'pill' ? '9999px' : previewRadius,
                          }}
                        >
                          Copy Markdown
                        </span>
                      ) : null}
                    </div>

                    {settings.enableFeedback !== false ? (
                      <div
                        className={`mt-0.5 flex items-center justify-between border-t pt-2 text-[11px] font-semibold ${
                          isPreviewDark
                            ? 'border-[#27272A] text-[#A1A1AA]'
                            : 'border-[#E5E7EB] text-[#404041]'
                        }`}
                      >
                        <span>Was this page helpful?</span>
                        <span className="inline-flex items-center gap-1">
                          <span
                            className={`rounded border px-1.5 py-0.5 ${
                              isPreviewDark ? 'border-[#27272A]' : 'border-[#E5E7EB]'
                            }`}
                          >
                            Good
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 ${
                              isPreviewDark ? 'border-[#27272A]' : 'border-[#E5E7EB]'
                            }`}
                          >
                            Bad
                          </span>
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* JSON Config Preview */}
              <div className="overflow-hidden rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#18181B]">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] px-3 py-1.5 dark:border-[#27272A]">
                  <span className="font-mono text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                    theme.config.json
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyJson()}
                    className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-bold text-[#D96B10] hover:underline dark:text-[#FDBA74]"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-[18px] text-[#1D1F20] dark:text-[#E4E4E7]">
                  {configJson}
                </pre>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom-right Toast */}
      {toast ? (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-50 rounded-[12px] px-4 py-2.5 text-[13px] font-semibold shadow-lg ${
            toast.kind === 'ok'
              ? 'bg-[#1D1F20] text-white dark:bg-[#F38020] dark:text-[#1D1F20]'
              : 'bg-red-600 text-white'
          }`}
        >
          {toast.text}
        </div>
      ) : null}
    </form>
  );
}
