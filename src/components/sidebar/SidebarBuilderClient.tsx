'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderPlus,
  GitCommitHorizontal,
  GitFork,
  GripVertical,
  Layers,
  Link2,
  Pin,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DocSummary,
  FolderSummary,
  SidebarConfig,
  SidebarGroup,
  SiteSettings,
} from '@/types/docs';
import { slugifySegment } from '@/lib/format';
import { isReservedDocFolder } from '@/lib/core/docStatusStore';
import {
  SIDEBAR_ICON_OPTIONS,
  resolveDefaultGroupIcon,
} from '@/lib/core/sidebar-icons';
import { SidebarLucideIcon } from '@/components/docs/SidebarLucideIcon';
import { copyTextSafely } from '@/components/ui/clipboard';
import { ModalPortal } from '@/components/ui/ModalPortal';
import { invalidateCachePrefix } from '@/lib/core/browser-cache';

const SIDEBAR_ICONS_KEY = 'drafting_sidebar_icons';

interface SidebarBuilderClientProps {
  initialConfig: SidebarConfig;
  docs: DocSummary[];
  folders?: FolderSummary[];
  settings: SiteSettings;
}

type SortMode = 'custom' | 'pinned' | 'az' | 'za';

const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: 'custom', label: 'Custom (Drag)' },
  { value: 'pinned', label: 'Pinned First' },
  { value: 'az', label: 'Alphabetical (A–Z)' },
  { value: 'za', label: 'Alphabetical (Z–A)' },
];

function readLocalIconMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SIDEBAR_ICONS_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalIconMap(map: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_ICONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function SidebarBuilderClient({
  initialConfig,
  docs,
  folders = [],
  settings,
}: SidebarBuilderClientProps) {
  const [config, setConfig] = useState<SidebarConfig>(initialConfig);
  const branch = settings.branch || 'main';
  const [sortMode, setSortMode] = useState<SortMode>('custom');
  const [previewTab, setPreviewTab] = useState<'docs' | 'json'>('docs');
  const [saving, setSaving] = useState(false);

  const [sortOpen, setSortOpen] = useState(false);
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Icon picker modal state
  const [iconPickerTarget, setIconPickerTarget] = useState<{
    groupIndex: number;
    groupId: string;
    groupTitle: string;
    defaultIcon: string;
  } | null>(null);
  const [iconSearch, setIconSearch] = useState('');
  const [localIconOverrides, setLocalIconOverrides] = useState<Record<string, string>>({});

  // Drag state
  const [draggedGroupIndex, setDraggedGroupIndex] = useState<number | null>(null);
  const [draggedItem, setDraggedItem] = useState<{
    groupIndex: number;
    itemIndex: number;
  } | null>(null);
  const [dragOverGroupIndex, setDragOverGroupIndex] = useState<number | null>(null);

  const sortRef = useRef<HTMLDivElement>(null);

  const validSlugs = useMemo(() => new Set(docs.map((d) => d.slug)), [docs]);

  const availableFolders = useMemo(() => {
    const names = new Set<string>();
    for (const f of folders) {
      if (f.name && !isReservedDocFolder(f.name)) names.add(f.name);
    }
    for (const d of docs) {
      if (d.folder && !isReservedDocFolder(d.folder)) names.add(d.folder);
    }
    return Array.from(names)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({
        name,
        docCount: docs.filter((d) => d.folder === name).length,
      }));
  }, [docs, folders]);

  const allGroupsCollapsed = useMemo(
    () => config.groups.length > 0 && config.groups.every((g) => Boolean(collapsedGroups[g.id])),
    [config.groups, collapsedGroups]
  );

  const toggleGroupCollapse = (groupId: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const toggleAllGroupsCollapse = () => {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of config.groups) {
        next[g.id] = true;
      }
      setCollapsedGroups(next);
    }
  };

  const showToast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ kind, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    setLocalIconOverrides(readLocalIconMap());
    const handleClick = (event: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(event.target as Node)) {
        setSortOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSortOpen(false);
        setIconPickerTarget(null);
        setAddGroupOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleEsc);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const totalLinks = useMemo(
    () => config.groups.reduce((sum, g) => sum + g.items.length, 0),
    [config.groups]
  );

  const totalPinned = useMemo(
    () =>
      config.groups.reduce(
        (sum, g) => sum + (g.pinned ? 1 : 0) + g.items.filter((i) => i.pinned).length,
        0
      ),
    [config.groups]
  );

  const getEffectiveGroupIcon = (group: SidebarGroup) =>
    localIconOverrides[`group:${group.id}`] || resolveDefaultGroupIcon(group.id, group.icon);

  const applySort = (mode: SortMode, label: string) => {
    setSortMode(mode);
    setSortOpen(false);
    if (mode === 'custom') {
      showToast(`Sorted sidebar: ${label}`);
      return;
    }
    const nextGroups = [...config.groups];
    if (mode === 'pinned') {
      nextGroups.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    } else if (mode === 'az') {
      nextGroups.sort((a, b) => a.title.localeCompare(b.title));
    } else if (mode === 'za') {
      nextGroups.sort((a, b) => b.title.localeCompare(a.title));
    }
    const sorted = nextGroups.map((group) => {
      const items = [...group.items];
      if (mode === 'pinned') {
        items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
      } else if (mode === 'az') {
        items.sort((a, b) => a.label.localeCompare(b.label));
      } else if (mode === 'za') {
        items.sort((a, b) => b.label.localeCompare(a.label));
      }
      return { ...group, items };
    });
    setConfig({ groups: sorted });
    showToast(`Sorted sidebar: ${label}`);
  };

  const toggleGroupPin = (groupIndex: number) => {
    const nextGroups = [...config.groups];
    const target = { ...nextGroups[groupIndex], pinned: !nextGroups[groupIndex].pinned };
    nextGroups.splice(groupIndex, 1);
    if (target.pinned) {
      nextGroups.unshift(target);
      showToast(`Pinned "${target.title}" to top`);
    } else {
      nextGroups.splice(groupIndex, 0, target);
      showToast(`Unpinned "${target.title}"`);
    }
    setConfig({ groups: nextGroups });
  };

  const toggleItemPin = (groupIndex: number, itemIndex: number) => {
    const nextGroups = [...config.groups];
    const group = nextGroups[groupIndex];
    const nextItems = [...group.items];
    const target = { ...nextItems[itemIndex], pinned: !nextItems[itemIndex].pinned };
    nextItems.splice(itemIndex, 1);
    if (target.pinned) {
      nextItems.unshift(target);
      showToast(`Pinned "${target.label}" to top`);
    } else {
      nextItems.splice(itemIndex, 0, target);
      showToast(`Unpinned "${target.label}"`);
    }
    nextGroups[groupIndex] = { ...group, items: nextItems };
    setConfig({ groups: nextGroups });
  };

  const addGroup = () => {
    const title = newGroupTitle.trim();
    if (!title) return;
    const baseId = slugifySegment(title) || `group-${Date.now()}`;
    const id = config.groups.some((g) => g.id === baseId) ? `${baseId}-${Date.now()}` : baseId;
    const defaultIcon = resolveDefaultGroupIcon(id);
    setConfig({
      groups: [...config.groups, { id, title, icon: defaultIcon, pinned: false, items: [] }],
    });
    setNewGroupTitle('');
    setAddGroupOpen(false);
    showToast(`Created folder group "${title}"`);
  };

  const removeGroup = (groupIndex: number) => {
    const title = config.groups[groupIndex]?.title || 'Group';
    setConfig({ groups: config.groups.filter((_, i) => i !== groupIndex) });
    showToast(`Removed group "${title}"`);
  };

  const addDocToGroup = (groupIndex: number, slug: string) => {
    const matched = docs.find((doc) => doc.slug === slug);
    if (!matched) return;
    const targetGroup = config.groups[groupIndex];
    if (targetGroup.items.some((item) => item.slug === matched.slug)) {
      showToast(`"${matched.frontmatter.title}" is already in "${targetGroup.title}"`);
      return;
    }
    const nextGroups = [...config.groups];
    nextGroups[groupIndex] = {
      ...targetGroup,
      items: [
        ...targetGroup.items,
        {
          label: matched.frontmatter.title,
          slug: matched.slug,
          pinned: false,
        },
      ],
    };
    setConfig({ groups: nextGroups });
    showToast(`Added "${matched.frontmatter.title}"`);
  };

  const addFolderToGroup = (groupIndex: number, folderName: string) => {
    if (!folderName) return;
    const targetGroup = config.groups[groupIndex];
    const folderDocs = docs.filter((doc) => doc.folder === folderName);
    if (folderDocs.length === 0) {
      showToast(`Folder "${folderName}" has no documents yet`, 'err');
      return;
    }
    const existingSlugs = new Set(targetGroup.items.map((item) => item.slug));
    const toAdd = folderDocs
      .filter((doc) => !existingSlugs.has(doc.slug))
      .map((doc) => ({
        label: doc.frontmatter.title,
        slug: doc.slug,
        pinned: false,
      }));
    if (toAdd.length === 0) {
      showToast(`All files from "${folderName}" are already in "${targetGroup.title}"`);
      return;
    }
    const nextGroups = [...config.groups];
    nextGroups[groupIndex] = {
      ...targetGroup,
      items: [...targetGroup.items, ...toAdd],
    };
    setConfig({ groups: nextGroups });
    showToast(
      `Added ${toAdd.length} ${toAdd.length === 1 ? 'file' : 'files'} from "${folderName}"`
    );
  };

  const removeItem = (groupIndex: number, itemIndex: number) => {
    const nextGroups = [...config.groups];
    nextGroups[groupIndex] = {
      ...nextGroups[groupIndex],
      items: nextGroups[groupIndex].items.filter((_, i) => i !== itemIndex),
    };
    setConfig({ groups: nextGroups });
  };

  // Drag & Drop handlers for groups
  const handleGroupDrop = (targetGroupIndex: number) => {
    setDragOverGroupIndex(null);
    if (draggedItem !== null) {
      // Dropped an item onto a group container -> move item to end of target group
      const { groupIndex: srcGroupIdx, itemIndex: srcItemIdx } = draggedItem;
      const nextGroups = config.groups.map((g) => ({ ...g, items: [...g.items] }));
      const [moved] = nextGroups[srcGroupIdx].items.splice(srcItemIdx, 1);
      if (moved) {
        nextGroups[targetGroupIndex].items.push(moved);
        setConfig({ groups: nextGroups });
      }
      setDraggedItem(null);
      return;
    }
    if (draggedGroupIndex === null || draggedGroupIndex === targetGroupIndex) {
      setDraggedGroupIndex(null);
      return;
    }
    const nextGroups = [...config.groups];
    const [moved] = nextGroups.splice(draggedGroupIndex, 1);
    nextGroups.splice(targetGroupIndex, 0, moved);
    setConfig({ groups: nextGroups });
    setDraggedGroupIndex(null);
    showToast('Reordered sidebar groups');
  };

  // Drag & Drop handlers for items
  const handleItemDrop = (targetGroupIndex: number, targetItemIndex: number) => {
    if (!draggedItem) return;
    const { groupIndex: srcGroupIdx, itemIndex: srcItemIdx } = draggedItem;
    if (srcGroupIdx === targetGroupIndex && srcItemIdx === targetItemIndex) {
      setDraggedItem(null);
      return;
    }
    const nextGroups = config.groups.map((g) => ({ ...g, items: [...g.items] }));
    const [moved] = nextGroups[srcGroupIdx].items.splice(srcItemIdx, 1);
    if (moved) {
      nextGroups[targetGroupIndex].items.splice(targetItemIndex, 0, moved);
      setConfig({ groups: nextGroups });
    }
    setDraggedItem(null);
    setDragOverGroupIndex(null);
  };

  // Icon picker helpers
  const selectIconForTarget = (iconName: string) => {
    if (!iconPickerTarget) return;
    const nextGroups = [...config.groups];
    nextGroups[iconPickerTarget.groupIndex] = {
      ...nextGroups[iconPickerTarget.groupIndex],
      icon: iconName,
    };
    setConfig({ groups: nextGroups });

    const nextMap = { ...localIconOverrides, [`group:${iconPickerTarget.groupId}`]: iconName };
    setLocalIconOverrides(nextMap);
    writeLocalIconMap(nextMap);
    showToast(`Updated icon to "${iconName}"`);
  };

  const resetSingleIcon = () => {
    if (!iconPickerTarget) return;
    const fallback = resolveDefaultGroupIcon(iconPickerTarget.groupId);
    const nextGroups = [...config.groups];
    nextGroups[iconPickerTarget.groupIndex] = {
      ...nextGroups[iconPickerTarget.groupIndex],
      icon: fallback,
    };
    setConfig({ groups: nextGroups });

    const nextMap = { ...localIconOverrides };
    delete nextMap[`group:${iconPickerTarget.groupId}`];
    setLocalIconOverrides(nextMap);
    writeLocalIconMap(nextMap);
    showToast(`Reset icon to "${fallback}"`);
  };

  const resetAllIcons = () => {
    const nextGroups = config.groups.map((g) => ({
      ...g,
      icon: resolveDefaultGroupIcon(g.id),
      items: g.items.map((item) => ({
        label: item.label,
        slug: item.slug,
        ...(item.pinned ? { pinned: true } : {}),
      })),
    }));
    setConfig({ groups: nextGroups });
    setLocalIconOverrides({});
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SIDEBAR_ICONS_KEY);
    }
    showToast('Reset all group icons to defaults');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: SidebarConfig = {
        groups: config.groups.map((g) => ({
          id: g.id,
          title: g.title,
          icon: getEffectiveGroupIcon(g),
          pinned: Boolean(g.pinned),
          items: g.items.map((item) => ({
            label: item.label,
            slug: item.slug,
            ...(item.pinned ? { pinned: true } : {}),
          })),
        })),
      };
      const res = await fetch('/api/sidebar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        showToast('Failed to save content/sidebar.json', 'err');
        return;
      }
      invalidateCachePrefix('fetch:');
      showToast(`Committed sidebar.json to ${branch}`);
    } finally {
      setSaving(false);
    }
  };

  const jsonPreviewText = useMemo(
    () =>
      JSON.stringify(
        {
          groups: config.groups.map((g) => ({
            id: g.id,
            title: g.title,
            icon: getEffectiveGroupIcon(g),
            ...(g.pinned ? { pinned: true } : {}),
            items: g.items.map((item) => ({
              label: item.label,
              slug: item.slug,
              ...(item.pinned ? { pinned: true } : {}),
            })),
          })),
        },
        null,
        2
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, localIconOverrides]
  );

  const handleCopyJson = async () => {
    const ok = await copyTextSafely(jsonPreviewText);
    showToast(ok ? 'Copied sidebar.json to clipboard' : 'Clipboard blocked — copy manually');
  };

  const filteredIcons = useMemo(() => {
    const q = iconSearch.trim().toLowerCase();
    return q
      ? SIDEBAR_ICON_OPTIONS.filter((name) => name.includes(q))
      : [...SIDEBAR_ICON_OPTIONS];
  }, [iconSearch]);

  const activeSortLabel = SORT_OPTIONS.find((s) => s.value === sortMode)?.label ?? 'Custom (Drag)';
  const currentPickerIcon = iconPickerTarget
    ? getEffectiveGroupIcon(config.groups[iconPickerTarget.groupIndex] ?? {
        id: iconPickerTarget.groupId,
        title: iconPickerTarget.groupTitle,
        items: [],
      })
    : 'rocket';

  return (
    <div className="motion-page-enter flex flex-col gap-6 pb-16">
      {/* Page Title & Action Controls */}
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
            Sidebar Manager
          </h1>
          <p className="text-[14px] font-medium text-[#404041] dark:text-[#A1A1AA]">
            Drag and drop, pin priority items, or customize Lucide icons to update{' '}
            <code className="font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#E4E4E7]">
              sidebar.json
            </code>{' '}
            and{' '}
            <Link
              href="/docs"
              className="underline decoration-[#F38020]/60 underline-offset-4 hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
            >
              Docs Reader
            </Link>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetAllIcons}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
          >
            <RotateCcw className="h-4 w-4 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
            <span>Reset Icons</span>
          </button>

          {/* Sort Dropdown */}
          <div ref={sortRef} className="relative">
            <button
              type="button"
              onClick={() => setSortOpen((open) => !open)}
              aria-label="Sort sidebar items"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
            >
              <ArrowUpDown
                className="h-4 w-4 text-[#404041] dark:text-[#A1A1AA]"
                aria-hidden="true"
              />
              <span>{activeSortLabel}</span>
              <ChevronDown
                className={`h-4 w-4 text-[#404041] transition-transform duration-150 dark:text-[#A1A1AA] ${
                  sortOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {sortOpen ? (
              <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-[12px] border border-[#E5E7EB] bg-white py-1 shadow-lg dark:border-[#27272A] dark:bg-[#18181B]">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => applySort(opt.value, opt.label)}
                    className={`w-full px-3.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#27272A] ${
                      sortMode === opt.value
                        ? 'font-semibold text-[#1D1F20] dark:text-[#F4F4F5]'
                        : 'font-medium text-[#404041] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Configured Target Branch */}
          <span className="inline-flex h-9 items-center rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 font-mono text-[12px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]">
            {branch}
          </span>

          <button
            type="button"
            onClick={() => setAddGroupOpen(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] transition-all hover:border-[#F38020] hover:bg-[#F9FAFB] active:scale-[0.98] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            <span>Add Folder Group</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] bg-[#F38020] px-3.5 text-[13px] font-semibold text-[#1D1F20] shadow-xs transition-all hover:bg-[#D96B10] active:scale-[0.98] disabled:opacity-60"
          >
            <GitCommitHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Commit sidebar.json'}</span>
          </button>
        </div>
      </section>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="flex items-start justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Sidebar Groups
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display text-[22px] font-bold leading-tight tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                {config.groups.length}
              </span>
              <span className="font-mono text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                sections
              </span>
            </div>
            <p className="mt-1 text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Customizable group icons
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FAAE40]/35 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
            <Layers className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Total Nav Links
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display text-[22px] font-bold leading-tight tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                {totalLinks}
              </span>
              <span className="font-mono text-[12px] text-[#404041] dark:text-[#A1A1AA]">routes</span>
            </div>
            <p className="mt-1 text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Mapped MDX pages
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300">
            <Link2 className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Pinned Priority
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display text-[22px] font-bold leading-tight tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                {totalPinned}
              </span>
              <span className="font-mono text-[12px] font-semibold text-[#B45309] dark:text-amber-400">
                top
              </span>
            </div>
            <p className="mt-1 text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Pinned groups &amp; pages
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300">
            <Pin className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Icon Sync
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display text-[22px] font-bold leading-tight text-[#1D1F20] dark:text-[#F4F4F5]">
                Lucide
              </span>
              <span className="font-mono text-[12px] font-semibold text-[#15803D] dark:text-emerald-400">
                live
              </span>
            </div>
            <p className="mt-1 text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Synced with Docs Reader
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
            <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
        </div>
      </section>

      {/* Main 12-Col Split: Tree Builder + Live Preview */}
      <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Tree Builder */}
        <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white lg:col-span-7 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3 dark:border-[#27272A] dark:bg-[#16161A]">
            <div className="flex items-center gap-2">
              <GitFork className="h-4 w-4 text-orange-700 dark:text-[#FDBA74]" aria-hidden="true" />
              <span className="text-[14px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                Sidebar Structure
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-[12px] text-[#404041] sm:inline dark:text-[#A1A1AA]">
                Drag to reorder · Group icons only
              </span>
              {config.groups.length > 0 ? (
                <button
                  type="button"
                  onClick={toggleAllGroupsCollapse}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 text-[11px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                >
                  {allGroupsCollapsed ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Expand All</span>
                    </>
                  ) : (
                    <>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Collapse All</span>
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-5 p-5">
            {config.groups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E5E7EB] px-4 py-8 text-center text-[13px] text-[#6B7280] dark:border-[#27272A] dark:text-[#A1A1AA]">
                No sidebar groups yet. Click <span className="font-semibold">Add Folder Group</span>{' '}
                to create your first section.
              </div>
            ) : null}
            {config.groups.map((group, groupIndex) => {
              const groupIconName = getEffectiveGroupIcon(group);
              const isDropTarget = dragOverGroupIndex === groupIndex;
              const isCollapsed = Boolean(collapsedGroups[group.id]);

              return (
                <div
                  key={group.id}
                  draggable
                  onDragStart={(e) => {
                    if (draggedItem) return;
                    setDraggedGroupIndex(groupIndex);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverGroupIndex(groupIndex);
                  }}
                  onDragLeave={() => {
                    if (dragOverGroupIndex === groupIndex) setDragOverGroupIndex(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleGroupDrop(groupIndex);
                  }}
                  onDragEnd={() => {
                    setDraggedGroupIndex(null);
                    setDraggedItem(null);
                    setDragOverGroupIndex(null);
                  }}
                  className={`flex flex-col gap-2 rounded-[12px] border p-2 transition-colors ${
                    isDropTarget
                      ? 'border-[#F38020] bg-[#F38020]/5'
                      : 'border-transparent'
                  }`}
                >
                  {/* Group Header */}
                  <div className="flex cursor-grab items-center justify-between gap-2 border-b border-[#E5E7EB] pb-2 active:cursor-grabbing dark:border-[#27272A]">
                    <span className="flex min-w-0 items-center gap-2">
                      <GripVertical
                        className="h-[18px] w-[18px] shrink-0 text-[#6B7280] dark:text-[#71717A]"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => toggleGroupCollapse(group.id)}
                        aria-expanded={!isCollapsed}
                        aria-label={isCollapsed ? `Expand ${group.title}` : `Collapse ${group.title}`}
                        title={isCollapsed ? 'Expand group' : 'Collapse group'}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIconSearch('');
                          setIconPickerTarget({
                            groupIndex,
                            groupId: group.id,
                            groupTitle: group.title,
                            defaultIcon: resolveDefaultGroupIcon(group.id),
                          });
                        }}
                        aria-label={`Change ${group.title} icon`}
                        title="Change group Lucide icon"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] bg-[#F9FAFB] text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                      >
                        <SidebarLucideIcon
                          name={groupIconName}
                          fallback="folder"
                          className="h-[15px] w-[15px]"
                        />
                      </button>
                      <span className="truncate text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                        {group.title}
                      </span>
                    </span>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                        {group.items.length} {group.items.length === 1 ? 'file' : 'files'}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleGroupPin(groupIndex)}
                        aria-label={`Pin ${group.title}`}
                        title={group.pinned ? 'Unpin group' : 'Pin to top'}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                          group.pinned
                            ? 'border-[#F38020]/50 bg-[#FAAE40]/25 text-orange-700 dark:bg-[#F38020]/20 dark:text-[#FDBA74]'
                            : 'border-[#E5E7EB] text-[#6B7280] hover:border-[#F38020] hover:text-orange-700 dark:border-[#27272A] dark:text-[#A1A1AA]'
                        }`}
                      >
                        <Pin
                          className="h-[14px] w-[14px]"
                          fill={group.pinned ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeGroup(groupIndex)}
                        aria-label={`Remove ${group.title}`}
                        title="Remove group"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-[#6B7280] transition-colors hover:bg-red-50 hover:text-red-700 dark:text-[#A1A1AA] dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-[14px] w-[14px]" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Group Items */}
                  {!isCollapsed ? (
                    <div className="flex min-h-[2.25rem] flex-col gap-1.5 pl-3 pt-0.5">
                      {group.items.map((item, itemIndex) => {
                        const isValid = validSlugs.has(item.slug);
                        return (
                          <div
                            key={`${item.slug}-${itemIndex}`}
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              setDraggedItem({ groupIndex, itemIndex });
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleItemDrop(groupIndex, itemIndex);
                            }}
                            className="flex cursor-grab items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 transition-all hover:border-[#F38020] active:cursor-grabbing dark:border-[#27272A] dark:bg-[#18181B]"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <GripVertical
                                className="h-[16px] w-[16px] shrink-0 text-[#6B7280] dark:text-[#71717A]"
                                aria-hidden="true"
                              />
                              {!isValid ? (
                                <AlertTriangle
                                  className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                                  aria-label="Missing document"
                                />
                              ) : null}
                              <span className="truncate text-[13px] font-medium text-[#1D1F20] dark:text-[#F4F4F5]">
                                {item.label}
                              </span>
                            </span>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="hidden truncate font-mono text-[11px] font-medium text-[#6B7280] sm:inline dark:text-[#A1A1AA]">
                                {item.slug}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleItemPin(groupIndex, itemIndex)}
                                aria-label={`Pin ${item.label}`}
                                title={item.pinned ? 'Unpin page' : 'Pin to top'}
                                className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                                  item.pinned
                                    ? 'border-[#F38020]/50 bg-[#FAAE40]/25 text-orange-700 dark:bg-[#F38020]/20 dark:text-[#FDBA74]'
                                    : 'border-[#E5E7EB] text-[#6B7280] hover:border-[#F38020] hover:text-orange-700 dark:border-[#27272A] dark:text-[#A1A1AA]'
                                }`}
                              >
                                <Pin
                                  className="h-[13px] w-[13px]"
                                  fill={item.pinned ? 'currentColor' : 'none'}
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeItem(groupIndex, itemIndex)}
                                aria-label={`Remove ${item.label}`}
                                title="Remove link"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-red-50 hover:text-red-700 dark:text-[#A1A1AA] dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-[13px] w-[13px]" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                        <select
                          defaultValue=""
                          aria-label={`Add folder to ${group.title}`}
                          onChange={(e) => {
                            if (e.target.value) {
                              addFolderToGroup(groupIndex, e.target.value);
                              e.target.value = '';
                            }
                          }}
                          className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                        >
                          <option value="">+ Add folder...</option>
                          {availableFolders.map((folder) => (
                            <option key={folder.name} value={folder.name}>
                              {folder.name} ({folder.docCount}{' '}
                              {folder.docCount === 1 ? 'file' : 'files'})
                            </option>
                          ))}
                        </select>

                        <select
                          defaultValue=""
                          aria-label={`Add file to ${group.title}`}
                          onChange={(e) => {
                            if (e.target.value) {
                              addDocToGroup(groupIndex, e.target.value);
                              e.target.value = '';
                            }
                          }}
                          className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                        >
                          <option value="">+ Add file...</option>
                          {docs.map((doc) => (
                            <option key={doc.slug} value={doc.slug}>
                              {doc.frontmatter.title} ({doc.slug})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Preview & sidebar.json Panel */}
        <div className="flex flex-col gap-3 lg:sticky lg:top-0 lg:col-span-5">
          <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 dark:border-[#27272A] dark:bg-[#16161A]">
              <div
                className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white p-0.5 dark:border-[#27272A] dark:bg-[#111114]"
                role="tablist"
                aria-label="Preview mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'docs'}
                  onClick={() => setPreviewTab('docs')}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-bold transition-colors ${
                    previewTab === 'docs'
                      ? 'bg-[#F38020] text-[#1D1F20]'
                      : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  Docs Preview
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'json'}
                  onClick={() => setPreviewTab('json')}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-bold transition-colors ${
                    previewTab === 'json'
                      ? 'bg-[#F38020] text-[#1D1F20]'
                      : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  sidebar.json
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-bold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy JSON</span>
              </button>
            </div>

            {previewTab === 'docs' ? (
              <div className="flex max-h-[600px] flex-col gap-3 overflow-y-auto bg-white p-4 dark:bg-[#111114]">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2 dark:border-[#27272A]">
                  <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                    Docs Reader Sidebar
                  </span>
                  <Link
                    href="/docs"
                    className="inline-flex items-center gap-1 text-[12px] font-bold text-orange-700 hover:underline dark:text-[#FDBA74]"
                  >
                    <span>Open Reader</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>

                <div className="flex flex-col gap-3">
                  {config.groups.map((group, gi) => (
                    <div key={group.id} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between px-2 py-1 text-[#1D1F20] dark:text-[#F4F4F5]">
                        <span className="flex items-center gap-1.5 text-[12px] font-bold">
                          <SidebarLucideIcon
                            name={getEffectiveGroupIcon(group)}
                            fallback="folder"
                            className="h-3.5 w-3.5 text-orange-700 dark:text-[#FDBA74]"
                          />
                          <span>{group.title}</span>
                        </span>
                        {group.pinned ? (
                          <span className="rounded border border-orange-200 bg-orange-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-orange-900 dark:border-[#F38020]/30 dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                            Pinned
                          </span>
                        ) : null}
                      </div>

                      <div className="ml-3 flex flex-col gap-0.5 border-l border-[#E5E7EB] pl-3 dark:border-[#27272A]">
                        {group.items.map((item, fi) => {
                          const isActive = gi === 0 && fi === 0;
                          return (
                            <div
                              key={`${item.slug}-${fi}`}
                              className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px] ${
                                isActive
                                  ? 'bg-[#F38020]/15 font-semibold text-[#1D1F20] dark:text-[#F4F4F5]'
                                  : 'font-medium text-[#404041] dark:text-[#A1A1AA]'
                              }`}
                            >
                              <span className="truncate">{item.label}</span>
                              {item.pinned ? (
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F38020]"
                                  title="Pinned"
                                />
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2 bg-[#0C0C0F] p-4 text-[#F4F4F5]">
                <div className="flex items-center justify-between border-b border-[#27272A] pb-2">
                  <span className="font-mono text-[12px] font-semibold">/content/sidebar.json</span>
                  <span className="text-[11px] font-bold text-[#A1A1AA]">Branch: {branch}</span>
                </div>
                <pre className="max-h-[540px] overflow-auto font-mono text-[12px] leading-5 text-[#D4D4D8]">
                  <code>{jsonPreviewText}</code>
                </pre>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Add Folder Group Modal */}
      {addGroupOpen ? (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-xs"
            onClick={() => setAddGroupOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="addGroupTitle"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111114]"
            >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#27272A]">
              <h2
                id="addGroupTitle"
                className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]"
              >
                Add Folder Group
              </h2>
              <button
                type="button"
                onClick={() => setAddGroupOpen(false)}
                aria-label="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#404041] hover:bg-[#F3F4F6] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-3 p-5">
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                <span>Group Title</span>
                <input
                  type="text"
                  autoFocus
                  value={newGroupTitle}
                  onChange={(e) => setNewGroupTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addGroup();
                  }}
                  placeholder="e.g. Authentication, Webhooks, Deployment"
                  className="h-10 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddGroupOpen(false)}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#404041] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!newGroupTitle.trim()}
                  onClick={addGroup}
                  className="rounded-lg bg-[#F38020] px-4 py-1.5 text-[13px] font-semibold text-[#1D1F20] hover:bg-[#D96B10] disabled:opacity-50"
                >
                  Create Group
                </button>
              </div>
            </div>
          </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* Lucide Icon Picker Modal */}
      {iconPickerTarget ? (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-xs"
            onClick={() => setIconPickerTarget(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="lucideModalTitle"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111114]"
            >
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] px-6 py-4 dark:border-[#27272A]">
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <h2
                    id="lucideModalTitle"
                    className="truncate text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]"
                  >
                    Select Lucide Icon
                  </h2>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#FAAE40] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1D1F20] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    {SIDEBAR_ICON_OPTIONS.length} icons
                  </span>
                </div>
                <p className="truncate text-[13px] text-[#404041] dark:text-[#A1A1AA]">
                  Target:{' '}
                  <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    {iconPickerTarget.groupTitle}
                  </span>{' '}
                  · Current:{' '}
                  <span className="font-mono text-[12px] font-semibold text-orange-700 dark:text-[#FDBA74]">
                    {currentPickerIcon}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIconPickerTarget(null)}
                aria-label="Close icon picker"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-2.5 border-b border-[#E5E7EB] bg-[#F9FAFB] p-4 dark:border-[#27272A] dark:bg-[#16161A]">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-[#404041] dark:text-[#A1A1AA]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  autoFocus
                  value={iconSearch}
                  onChange={(e) => setIconSearch(e.target.value)}
                  placeholder="Search Lucide icons (e.g. rocket, shield, database, terminal, webhook, key)..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-3 text-[13px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </div>
              <div className="flex items-center justify-between text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                <span>
                  {filteredIcons.length === 0
                    ? 'No matching icons'
                    : `Showing ${filteredIcons.length} Lucide icons`}
                </span>
                <span>Syncs live with Docs Reader</span>
              </div>
            </div>

            <div className="grid flex-1 grid-cols-4 gap-2 overflow-y-auto p-4 sm:grid-cols-6">
              {filteredIcons.map((name) => {
                const isSelected = name === currentPickerIcon;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => selectIconForTarget(name)}
                    title={name}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border p-2.5 text-center transition-colors ${
                      isSelected
                        ? 'border-[#F38020] bg-[#FAAE40]/30 text-[#1D1F20] dark:bg-[#F38020]/20 dark:text-[#F4F4F5]'
                        : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <SidebarLucideIcon name={name} className="h-5 w-5" />
                    <span className="w-full truncate font-mono text-[10px] leading-tight">
                      {name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#F9FAFB] px-6 py-3 dark:border-[#27272A] dark:bg-[#16161A]">
              <button
                type="button"
                onClick={resetSingleIcon}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[12px] font-bold text-[#404041] transition-colors hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                Reset Default
              </button>
              <button
                type="button"
                onClick={() => setIconPickerTarget(null)}
                className="rounded-lg bg-[#F38020] px-4 py-1.5 text-[12px] font-bold text-[#1D1F20] transition-colors hover:bg-[#D96B10]"
              >
                Done
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* Bottom-Right Toast Notification */}
      {toast ? (
        <ModalPortal>
          <div
            role="status"
            className={`fixed bottom-6 right-6 z-[110] flex items-center gap-2 rounded-[12px] border bg-white px-4 py-2.5 shadow-lg dark:bg-[#111114] ${
              toast.kind === 'ok'
                ? 'border-[#F38020]'
                : 'border-red-500'
            }`}
          >
            {toast.kind === 'ok' ? (
              <CheckCircle2 className="h-[18px] w-[18px] text-[#1D1F20] dark:text-[#F4F4F5]" />
            ) : (
              <AlertTriangle className="h-[18px] w-[18px] text-red-600 dark:text-red-400" />
            )}
            <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
              {toast.text}
            </span>
          </div>
        </ModalPortal>
      ) : null}
    </div>
  );
}
