'use client';

import { useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  ExternalLink,
  GripVertical,
  Menu,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_HEADER_NAV,
  createNavItemId,
  reorderList,
  type HeaderNavItem,
  type HeaderNavSubItem,
} from '@/lib/core/header-nav';

interface HeaderMenuEditorProps {
  items: HeaderNavItem[];
  onChange: (next: HeaderNavItem[]) => void;
}

type DragState =
  | { kind: 'top'; index: number }
  | { kind: 'sub'; parentId: string; index: number }
  | null;

export function HeaderMenuEditor({ items, onChange }: HeaderMenuEditorProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    items.forEach((item, idx) => {
      if (idx === 0 || (item.children && item.children.length > 0)) {
        init[item.id] = true;
      }
    });
    return init;
  });
  const [dragState, setDragState] = useState<DragState>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleUpdateTop = (index: number, patch: Partial<HeaderNavItem>) => {
    const next = items.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onChange(next);
  };

  const handleRemoveTop = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  const handleMoveTop = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    onChange(reorderList(items, from, to));
  };

  const handleAddTopItem = () => {
    if (items.length >= 10) return;
    const id = createNavItemId('nav');
    const newItem: HeaderNavItem = {
      id,
      label: 'New Link',
      href: '/docs',
      openInNewTab: false,
      children: [],
    };
    setExpandedIds((prev) => ({ ...prev, [id]: true }));
    onChange([...items, newItem]);
  };

  const handleAddSubItem = (parentIndex: number) => {
    const parent = items[parentIndex];
    if (!parent) return;
    const existing = parent.children ?? [];
    if (existing.length >= 12) return;
    const sub: HeaderNavSubItem = {
      id: createNavItemId('sub'),
      label: 'Sub Link',
      href: '/docs/getting-started/introduction',
      description: '',
      openInNewTab: false,
    };
    setExpandedIds((prev) => ({ ...prev, [parent.id]: true }));
    handleUpdateTop(parentIndex, { children: [...existing, sub] });
  };

  const handleUpdateSub = (
    parentIndex: number,
    subIndex: number,
    patch: Partial<HeaderNavSubItem>
  ) => {
    const parent = items[parentIndex];
    if (!parent) return;
    const nextChildren = (parent.children ?? []).map((sub, i) =>
      i === subIndex ? { ...sub, ...patch } : sub
    );
    handleUpdateTop(parentIndex, { children: nextChildren });
  };

  const handleRemoveSub = (parentIndex: number, subIndex: number) => {
    const parent = items[parentIndex];
    if (!parent) return;
    handleUpdateTop(parentIndex, {
      children: (parent.children ?? []).filter((_, i) => i !== subIndex),
    });
  };

  const handleMoveSub = (parentIndex: number, from: number, to: number) => {
    const parent = items[parentIndex];
    if (!parent) return;
    const children = parent.children ?? [];
    if (to < 0 || to >= children.length) return;
    handleUpdateTop(parentIndex, { children: reorderList(children, from, to) });
  };

  const handleResetMenu = () => {
    const cloned = DEFAULT_HEADER_NAV.map((item) => ({
      ...item,
      children: item.children ? item.children.map((sub) => ({ ...sub })) : [],
    }));
    const expanded: Record<string, boolean> = {};
    cloned.forEach((item) => {
      if (item.children && item.children.length > 0) expanded[item.id] = true;
    });
    setExpandedIds(expanded);
    onChange(cloned);
  };

  // Top-level drag handlers
  const onTopDragStart = (event: DragEvent<HTMLDivElement>, index: number) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `top:${index}`);
    setDragState({ kind: 'top', index });
  };

  const onTopDragOver = (event: DragEvent<HTMLDivElement>, index: number) => {
    if (!dragState || dragState.kind !== 'top') return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const key = `top:${index}`;
    if (dropTargetKey !== key) setDropTargetKey(key);
  };

  const onTopDrop = (event: DragEvent<HTMLDivElement>, toIndex: number) => {
    event.preventDefault();
    if (dragState && dragState.kind === 'top' && dragState.index !== toIndex) {
      onChange(reorderList(items, dragState.index, toIndex));
    }
    setDragState(null);
    setDropTargetKey(null);
  };

  // Sub-menu drag handlers
  const onSubDragStart = (
    event: DragEvent<HTMLDivElement>,
    parentId: string,
    index: number
  ) => {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `sub:${parentId}:${index}`);
    setDragState({ kind: 'sub', parentId, index });
  };

  const onSubDragOver = (
    event: DragEvent<HTMLDivElement>,
    parentId: string,
    index: number
  ) => {
    if (!dragState || dragState.kind !== 'sub' || dragState.parentId !== parentId) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    const key = `sub:${parentId}:${index}`;
    if (dropTargetKey !== key) setDropTargetKey(key);
  };

  const onSubDrop = (
    event: DragEvent<HTMLDivElement>,
    parentIndex: number,
    parentId: string,
    toIndex: number
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (
      dragState &&
      dragState.kind === 'sub' &&
      dragState.parentId === parentId &&
      dragState.index !== toIndex
    ) {
      handleMoveSub(parentIndex, dragState.index, toIndex);
    }
    setDragState(null);
    setDropTargetKey(null);
  };

  const clearDrag = () => {
    setDragState(null);
    setDropTargetKey(null);
  };

  return (
    <section className="flex flex-col gap-4 rounded-[18px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3 dark:border-[#27272A]">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAAE40]/40 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
            <Menu className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-[18px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
              Header Navigation Menu
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetMenu}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1.5 text-[12px] font-semibold text-[#404041] transition-colors hover:border-[#9CA3AF] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-[#52525B] dark:hover:text-[#F4F4F5]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Menu</span>
          </button>
          <button
            type="button"
            onClick={handleAddTopItem}
            disabled={items.length >= 10}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#F38020] px-3 py-1.5 text-[12px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Menu</span>
          </button>
        </div>
      </div>

      <p className="text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
        Customize the top Liquid Glass navbar links, add dropdown sub-menus, and drag items to
        reorder. Changes appear on the landing page after you click{' '}
        <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">Commit</span>.
      </p>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-8 text-center dark:border-[#3F3F46] dark:bg-[#18181B]">
          <p className="text-[13px] font-medium text-[#6B7280] dark:text-[#A1A1AA]">
            No header menu links configured yet.
          </p>
          <button
            type="button"
            onClick={handleAddTopItem}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#F38020] px-3.5 py-2 text-[13px] font-semibold text-[#1D1F20] hover:bg-[#D96B10]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add First Link</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((item, index) => {
            const subItems = item.children ?? [];
            const isExpanded = Boolean(expandedIds[item.id]);
            const isDragging = dragState?.kind === 'top' && dragState.index === index;
            const isDropTarget = dropTargetKey === `top:${index}`;

            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => onTopDragStart(e, index)}
                onDragOver={(e) => onTopDragOver(e, index)}
                onDragLeave={() => {
                  if (dropTargetKey === `top:${index}`) setDropTargetKey(null);
                }}
                onDrop={(e) => onTopDrop(e, index)}
                onDragEnd={clearDrag}
                className={`flex flex-col rounded-[14px] border bg-[#F9FAFB] transition-all dark:bg-[#18181B] ${
                  isDropTarget
                    ? 'border-[#F38020] ring-2 ring-[#F38020]/35'
                    : 'border-[#E5E7EB] dark:border-[#27272A]'
                } ${isDragging ? 'opacity-55 scale-[0.99]' : ''}`}
              >
                {/* Top-level row */}
                <div className="flex flex-wrap items-center gap-2 p-3">
                  <button
                    type="button"
                    aria-label={`Drag ${item.label}`}
                    title="Drag to reorder"
                    className="inline-flex h-8 w-7 cursor-grab items-center justify-center rounded-lg text-[#6B7280] hover:bg-white hover:text-[#1D1F20] active:cursor-grabbing dark:text-[#A1A1AA] dark:hover:bg-[#111114] dark:hover:text-[#F4F4F5]"
                  >
                    <GripVertical className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) => handleUpdateTop(index, { label: e.target.value })}
                    placeholder="Menu label"
                    aria-label="Menu label"
                    className="h-9 w-full min-w-[120px] flex-1 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none sm:max-w-[180px] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                  />

                  <input
                    type="text"
                    value={item.href}
                    onChange={(e) => handleUpdateTop(index, { href: e.target.value })}
                    placeholder="/docs or https://..."
                    aria-label="Menu URL"
                    className="h-9 w-full min-w-[160px] flex-1 rounded-[10px] border border-[#E5E7EB] bg-white px-3 font-mono text-[12px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                  />

                  <div className="flex items-center gap-1 ml-auto">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateTop(index, { openInNewTab: !item.openInNewTab })
                      }
                      title={item.openInNewTab ? 'Opens in new tab' : 'Opens in same tab'}
                      aria-label="Toggle open in new tab"
                      aria-pressed={Boolean(item.openInNewTab)}
                      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                        item.openInNewTab
                          ? 'border-[#F38020] bg-[#F38020]/15 text-[#D96B10] dark:text-[#FDBA74]'
                          : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]'
                      }`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMoveTop(index, index - 1)}
                      disabled={index === 0}
                      aria-label={`Move ${item.label} up`}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#404041] hover:border-[#9CA3AF] disabled:opacity-35 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveTop(index, index + 1)}
                      disabled={index === items.length - 1}
                      aria-label={`Move ${item.label} down`}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#404041] hover:border-[#9CA3AF] disabled:opacity-35 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      aria-expanded={isExpanded}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2 text-[11px] font-bold text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{subItems.length}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemoveTop(index)}
                      aria-label={`Remove ${item.label}`}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#6B7280] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:border-red-500/40 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Nested Sub-Menu Drawer */}
                {isExpanded ? (
                  <div className="flex flex-col gap-2 border-t border-[#E5E7EB] bg-white/60 px-4 py-3 dark:border-[#27272A] dark:bg-[#111114]/60 rounded-b-[14px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#6B7280] dark:text-[#A1A1AA]">
                        <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Dropdown Sub-menu ({subItems.length})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAddSubItem(index)}
                        disabled={subItems.length >= 12}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] disabled:opacity-40 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Add Sub-menu</span>
                      </button>
                    </div>

                    {subItems.length === 0 ? (
                      <p className="text-[12px] text-[#6B7280] dark:text-[#71717A]">
                        No sub-menu links. This item renders as a direct link in the navbar.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {subItems.map((sub, subIndex) => {
                          const isSubDragging =
                            dragState?.kind === 'sub' &&
                            dragState.parentId === item.id &&
                            dragState.index === subIndex;
                          const isSubTarget =
                            dropTargetKey === `sub:${item.id}:${subIndex}`;

                          return (
                            <div
                              key={sub.id}
                              draggable
                              onDragStart={(e) => onSubDragStart(e, item.id, subIndex)}
                              onDragOver={(e) => onSubDragOver(e, item.id, subIndex)}
                              onDragLeave={() => {
                                if (dropTargetKey === `sub:${item.id}:${subIndex}`) {
                                  setDropTargetKey(null);
                                }
                              }}
                              onDrop={(e) => onSubDrop(e, index, item.id, subIndex)}
                              onDragEnd={clearDrag}
                              className={`flex flex-wrap items-center gap-2 rounded-[10px] border bg-[#F9FAFB] p-2 transition-all dark:bg-[#18181B] ${
                                isSubTarget
                                  ? 'border-[#F38020] ring-2 ring-[#F38020]/30'
                                  : 'border-[#E5E7EB] dark:border-[#27272A]'
                              } ${isSubDragging ? 'opacity-50' : ''}`}
                            >
                              <span
                                className="inline-flex h-7 w-6 cursor-grab items-center justify-center text-[#6B7280] active:cursor-grabbing dark:text-[#A1A1AA]"
                                title="Drag sub-menu to reorder"
                              >
                                <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <input
                                type="text"
                                value={sub.label}
                                onChange={(e) =>
                                  handleUpdateSub(index, subIndex, { label: e.target.value })
                                }
                                placeholder="Sub-menu label"
                                aria-label="Sub-menu label"
                                className="h-8 min-w-[110px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[12px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none sm:max-w-[150px] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                              />
                              <input
                                type="text"
                                value={sub.href}
                                onChange={(e) =>
                                  handleUpdateSub(index, subIndex, { href: e.target.value })
                                }
                                placeholder="/docs/..."
                                aria-label="Sub-menu URL"
                                className="h-8 min-w-[140px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 font-mono text-[11px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                              />
                              <input
                                type="text"
                                value={sub.description ?? ''}
                                onChange={(e) =>
                                  handleUpdateSub(index, subIndex, {
                                    description: e.target.value,
                                  })
                                }
                                placeholder="Short note (optional)"
                                aria-label="Sub-menu description"
                                className="h-8 min-w-[130px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[11px] text-[#404041] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#D4D4D8]"
                              />
                              <div className="flex items-center gap-1 ml-auto">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMoveSub(index, subIndex, subIndex - 1)
                                  }
                                  disabled={subIndex === 0}
                                  aria-label={`Move ${sub.label} up`}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#404041] disabled:opacity-35 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]"
                                >
                                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMoveSub(index, subIndex, subIndex + 1)
                                  }
                                  disabled={subIndex === subItems.length - 1}
                                  aria-label={`Move ${sub.label} down`}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#404041] disabled:opacity-35 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]"
                                >
                                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSub(index, subIndex)}
                                  aria-label={`Remove ${sub.label}`}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#6B7280] hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
