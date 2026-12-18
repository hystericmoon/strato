import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Heart,
  Inbox,
  Layers,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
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
import { StratoMark } from './StratoMark';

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

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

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
    icon: typeof Layers;
  }[] = [
    { id: 'all', label: 'All Items', count: quickCounts.all, icon: Layers },
    { id: 'favorites', label: 'Favorites', count: quickCounts.favorites, icon: Heart },
    { id: 'unsorted', label: 'Unsorted', count: quickCounts.unsorted, icon: Inbox },
  ];

  function renderCollectionNode(node: CollectionNode) {
    const isActive = selectedCollectionId === node.id;
    const hasChildren = node.children.length > 0;
    const isExpanded = !collapsedIds.has(node.id);
    // Keep depth-0 icons aligned on the exact 10px rail used by quick scopes and headings
    const paddingLeft = 10 + node.depth * 16;

    return (
      <div key={node.id}>
        <div
          className={`group flex items-center rounded-lg pr-1.5 border ui-transition ${
            isActive
              ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-subtle)] font-semibold'
              : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
          }`}
          style={{ paddingLeft: `${paddingLeft}px` }}
        >
          <button
            type="button"
            onClick={() => {
              onSelectCollection(node.id);
              onCloseMobile();
            }}
            aria-current={isActive ? 'page' : undefined}
            className="flex-1 min-w-0 min-h-[44px] sm:min-h-[36px] flex items-center gap-2.5 text-left"
          >
            <CollectionIcon
              name={node.icon}
              color={node.color}
              className="w-4 h-4 shrink-0"
            />
            <span className="text-sm truncate">{node.name}</span>
          </button>

          {hasChildren && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(node.id);
              }}
              aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
              aria-expanded={isExpanded}
              className="w-11 h-11 sm:w-6 sm:h-6 rounded-md flex items-center justify-center shrink-0 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] ui-transition"
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}

          <span
            className={`font-mono-code text-xs tabular-nums px-1.5 shrink-0 ${
              isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            {node.totalCount}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteCollection(node.id);
            }}
            aria-label={`Delete collection ${node.name}`}
            className="flex sm:hidden sm:group-hover:flex sm:group-focus-within:flex w-11 h-11 sm:w-6 sm:h-6 rounded-md items-center justify-center text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] ui-transition shrink-0"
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
    <div className="h-full flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] border-r border-[var(--border-subtle)]">
      <div
        className={`h-14 px-3 border-b border-[var(--border-subtle)] flex items-center ${
          isRail ? 'justify-center' : 'justify-between'
        } shrink-0`}
      >
        {!isRail && (
          <button
            type="button"
            onClick={() => {
              onSelectQuickFilter('all');
              onCloseMobile();
            }}
            className="min-h-[44px] sm:min-h-[40px] px-2.5 -ml-0.5 rounded-lg flex items-center gap-2.5 min-w-0 hover:bg-[var(--bg-subtle)] ui-transition"
          >
            <span className="w-7 h-7 rounded-md bg-[var(--cta-bg)] text-[var(--cta-fg)] flex items-center justify-center shrink-0">
              <StratoMark className="w-3.5 h-3.5" />
            </span>
            <span className="font-display text-[1rem] font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              Strato
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!isRail}
          aria-label={isRail ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
          className="hidden lg:flex w-8 h-8 rounded-md items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
        >
          {isRail ? (
            <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden w-11 h-11 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll px-3 py-4 space-y-6">
        <nav aria-label="Library scopes" className="space-y-1">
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
                  className={`w-full h-10 rounded-lg flex items-center justify-center border ui-transition ${
                    active
                      ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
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
                className={`w-full min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border flex items-center justify-between gap-2.5 ui-transition ${
                  active
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-subtle)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)] font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active && entry.id === 'favorites'
                        ? 'text-[var(--accent)] fill-[var(--accent)]'
                        : active
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-sm truncate">{entry.label}</span>
                </span>
                <span
                  className={`font-mono-code text-xs tabular-nums shrink-0 ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {entry.count}
                </span>
              </button>
            );
          })}
        </nav>

        {!isRail ? (
          <section aria-label="Collections" className="space-y-1.5">
            <div className="px-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
                Collections
              </h2>
              <button
                type="button"
                onClick={() => onOpenNewCollection(null)}
                className="min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 rounded-md text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1 ui-transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>

            {collectionTree.length === 0 ? (
              <p className="px-2.5 py-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                No collections yet. Create one to group related bookmarks.
              </p>
            ) : (
              <div className="space-y-0.5">
                {collectionTree.map((node) => renderCollectionNode(node))}
              </div>
            )}
          </section>
        ) : (
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col items-center">
            <button
              type="button"
              onClick={() => onOpenNewCollection(null)}
              aria-label="New Collection"
              className="w-10 h-10 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center hover:bg-[var(--bg-subtle)] ui-transition"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {!isRail && (
          <section
            aria-label="Tags"
            className="space-y-2.5 pt-4 border-t border-[var(--border-subtle)]"
          >
            <div className="px-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-[var(--text-secondary)]">Tags</h2>
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => selectedTags.forEach((t) => onToggleTag(t))}
                  className="text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Clear ({selectedTags.length})
                </button>
              )}
            </div>

            {tagStats.length === 0 ? (
              <p className="px-2.5 text-xs text-[var(--text-muted)]">
                Tags from saved items appear here.
              </p>
            ) : (
              <div
                className="px-2 pb-1 max-h-56 overflow-y-auto studio-scroll flex flex-wrap gap-1.5"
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
                      className={`min-h-[44px] sm:min-h-[30px] px-3 sm:px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border ui-transition whitespace-nowrap ${
                        selected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] border-[var(--accent)]/45 font-semibold'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                      <span>#{tag}</span>
                      <span
                        className={`font-mono-code text-[11px] tabular-nums ${
                          selected ? 'text-[var(--accent-soft-fg)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2 shrink-0">
        {isRail ? (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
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
              className="w-10 h-10 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg flex items-center justify-between text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
            >
              <span className="flex items-center gap-2.5">
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                )}
                <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
              </span>
            </button>

            <div className="px-2.5 py-1 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {user.email}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">Personal studio</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition shrink-0"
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
      <aside
        aria-label="Workspace navigation"
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {drawerInner(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[var(--scrim)] !cursor-default"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-10 w-[290px] max-w-[85vw] h-full shadow-xl"
          >
            {drawerInner(false)}
          </aside>
        </div>
      )}
    </>
  );
}
