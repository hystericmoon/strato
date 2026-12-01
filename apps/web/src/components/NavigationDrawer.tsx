import { useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Heart,
  Inbox,
  LayoutGrid,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppUser,
  CollectionNode,
  QuickFilter,
  TagStat,
  ThemeMode,
} from '../types/models';
import type { QuickCounts } from '../utils/collections';
import { CollectionIcon } from './CollectionIcon';

interface NavigationDrawerProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
  quickFilter: QuickFilter | null;
  selectedCollectionId: string | null;
  selectedTags: string[];
  quickCounts: QuickCounts;
  collectionTree: CollectionNode[];
  tagStats: TagStat[];
  user: AppUser;
  theme: ThemeMode;
  onSelectQuickFilter: (filter: QuickFilter) => void;
  onSelectCollection: (collectionId: string) => void;
  onToggleTag: (tag: string) => void;
  onOpenNewCollection: (parentId?: string | null) => void;
  onDeleteCollection: (collectionId: string) => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

export function NavigationDrawer({
  collapsed,
  mobileOpen,
  onCloseMobile,
  onToggleCollapse,
  quickFilter,
  selectedCollectionId,
  selectedTags,
  quickCounts,
  collectionTree,
  tagStats,
  user,
  theme,
  onSelectQuickFilter,
  onSelectCollection,
  onToggleTag,
  onOpenNewCollection,
  onDeleteCollection,
  onToggleTheme,
  onSignOut,
}: NavigationDrawerProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  function toggleExpand(id: string) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const quickNavItems: {
    id: QuickFilter;
    label: string;
    count: number;
    icon: typeof LayoutGrid;
  }[] = [
    { id: 'all', label: 'All Items', count: quickCounts.all, icon: LayoutGrid },
    { id: 'favorites', label: 'Favorites', count: quickCounts.favorites, icon: Heart },
    { id: 'unsorted', label: 'Unsorted', count: quickCounts.unsorted, icon: Inbox },
  ];

  function renderCollectionNode(node: CollectionNode) {
    const isActive = selectedCollectionId === node.id;
    const hasChildren = node.children.length > 0;
    const isExpanded = !collapsedIds.has(node.id);
    const paddingLeft = 12 + node.depth * 18;

    return (
      <div key={node.id}>
        <div
          className={`group flex items-center rounded-full pr-2 m3-state-layer ${
            isActive
              ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
              : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)]'
          }`}
          style={{ paddingLeft: `${paddingLeft}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(node.id)}
              aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
              aria-expanded={isExpanded}
              className="w-6 h-6 -ml-1 mr-0.5 rounded-full flex items-center justify-center shrink-0 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="w-5 shrink-0" aria-hidden="true" />
          )}

          <button
            type="button"
            onClick={() => {
              onSelectCollection(node.id);
              onCloseMobile();
            }}
            className="flex-1 min-w-0 h-10 flex items-center gap-2.5 text-left cursor-pointer"
          >
            <CollectionIcon name={node.icon} color={node.color} className="w-4 h-4 shrink-0" />
            <span className="m3-label-large truncate">{node.name}</span>
          </button>

          <span className="m3-label-medium tabular-nums text-[var(--md-sys-color-on-surface-variant)] px-1.5 shrink-0">
            {node.totalCount}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteCollection(node.id);
            }}
            aria-label={`Delete collection ${node.name}`}
            className="hidden group-hover:flex group-focus-within:flex w-7 h-7 rounded-full items-center justify-center hover:bg-[var(--md-sys-color-error-container)] hover:text-[var(--md-sys-color-on-error-container)] m3-state-layer cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderCollectionNode(child))}
          </div>
        )}
      </div>
    );
  }

  const drawerInner = (isRail: boolean) => (
    <div className="h-full flex flex-col bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)] border-r border-[var(--md-sys-color-outline-variant)]/50">
      {/* Brand Row */}
      <div
        className={`h-16 px-4 flex items-center ${
          isRail ? 'justify-center' : 'justify-between'
        } shrink-0`}
      >
        {!isRail && (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[12px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center shrink-0">
              <Bookmark className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="m3-title-large text-[var(--md-sys-color-on-surface)] whitespace-nowrap">
              Pebble
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isRail ? 'Expand navigation drawer' : 'Collapse to navigation rail'}
          className="hidden lg:flex w-10 h-10 rounded-full items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer cursor-pointer"
        >
          {isRail ? (
            <PanelLeftOpen className="w-5 h-5" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="w-5 h-5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Nav Content */}
      <div className="flex-1 overflow-y-auto m3-scroll px-3 pb-4 space-y-6">
        {/* Quick Filters */}
        <nav aria-label="Quick filters" className="space-y-1">
          {quickNavItems.map((entry) => {
            const Icon = entry.icon;
            const active = selectedCollectionId === null && quickFilter === entry.id;

            if (isRail) {
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelectQuickFilter(entry.id)}
                  aria-label={`${entry.label} (${entry.count})`}
                  aria-current={active ? 'page' : undefined}
                  className="w-full py-2 flex flex-col items-center gap-1 cursor-pointer group"
                >
                  <span
                    className={`w-14 h-8 rounded-full flex items-center justify-center m3-state-layer ${
                      active
                        ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                        : 'text-[var(--md-sys-color-on-surface-variant)] group-hover:bg-[var(--md-sys-color-surface-container-high)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="m3-label-small text-[var(--md-sys-color-on-surface-variant)]">
                    {entry.label.split(' ')[0]}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  onSelectQuickFilter(entry.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full h-11 px-4 rounded-full flex items-center justify-between gap-3 m3-state-layer cursor-pointer ${
                  active
                    ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                  <span className="m3-label-large truncate">{entry.label}</span>
                </span>
                <span className="m3-label-medium tabular-nums shrink-0">{entry.count}</span>
              </button>
            );
          })}
        </nav>

        {/* Nested Collections Tree */}
        {!isRail ? (
          <section aria-label="Collections" className="space-y-2">
            <div className="px-3 flex items-center justify-between">
              <h2 className="m3-label-medium text-[var(--md-sys-color-on-surface-variant)]">
                Collections
              </h2>
              <button
                type="button"
                onClick={() => onOpenNewCollection(null)}
                className="h-8 px-2.5 rounded-full text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/50 m3-label-medium inline-flex items-center gap-1 m3-state-layer cursor-pointer whitespace-nowrap"
              >
                <span>+ New Collection</span>
              </button>
            </div>

            {collectionTree.length === 0 ? (
              <p className="px-3 py-2 m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                No collections yet. Create one to organize bookmarks.
              </p>
            ) : (
              <div className="space-y-0.5">
                {collectionTree.map((node) => renderCollectionNode(node))}
              </div>
            )}
          </section>
        ) : (
          <div className="pt-2 border-t border-[var(--md-sys-color-outline-variant)]/60 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenNewCollection(null)}
              aria-label="New Collection"
              className="w-12 h-12 rounded-[16px] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-primary)] flex items-center justify-center hover:opacity-90 m3-state-layer cursor-pointer"
            >
              <FolderPlus className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Scrollable M3 FilterChip List for Tags */}
        {!isRail && (
          <section aria-label="Tags" className="space-y-2.5 pt-2 border-t border-[var(--md-sys-color-outline-variant)]/50">
            <div className="px-3 flex items-center justify-between">
              <h2 className="m3-label-medium text-[var(--md-sys-color-on-surface-variant)]">
                Tags
              </h2>
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => selectedTags.forEach((t) => onToggleTag(t))}
                  className="m3-label-small text-[var(--md-sys-color-primary)] hover:underline cursor-pointer"
                >
                  Clear ({selectedTags.length})
                </button>
              )}
            </div>

            {tagStats.length === 0 ? (
              <p className="px-3 m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                Tags from saved items appear here.
              </p>
            ) : (
              <div
                className="px-2 pb-2 max-h-56 overflow-y-auto m3-scroll flex flex-wrap gap-2"
                role="group"
                aria-label="Filter by tags"
              >
                {tagStats.map(({ tag, count }) => {
                  const selected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        onToggleTag(tag);
                        onCloseMobile();
                      }}
                      className={`h-8 px-3 rounded-[8px] m3-label-medium inline-flex items-center gap-1.5 border m3-state-layer cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] border-transparent'
                          : 'bg-transparent text-[var(--md-sys-color-on-surface-variant)] border-[var(--md-sys-color-outline-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)]'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                      <span>{tag}</span>
                      <span className="tabular-nums opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Footer Controls: Theme Toggle & Account */}
      <div className="p-3 border-t border-[var(--md-sys-color-outline-variant)]/50 space-y-2 shrink-0">
        {isRail ? (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-full h-10 px-3.5 rounded-full flex items-center justify-between text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)] m3-label-large m3-state-layer cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
              </span>
            </button>

            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="m3-label-medium text-[var(--md-sys-color-on-surface)] truncate">
                  {user.email}
                </p>
                <p className="m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                  {user.mode === 'supabase' ? 'Supabase synced' : 'Local preview'}
                </p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)] m3-state-layer cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Navigation Drawer / Rail */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${
          collapsed ? 'w-20' : 'w-[280px]'
        }`}
      >
        {drawerInner(collapsed)}
      </aside>

      {/* Mobile Modal Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[var(--md-sys-color-scrim)] cursor-default"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-10 w-[300px] max-w-[85vw] h-full shadow-xl"
          >
            {drawerInner(false)}
          </aside>
        </div>
      )}
    </>
  );
}
