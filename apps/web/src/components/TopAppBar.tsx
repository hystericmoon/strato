import type { RefObject } from 'react';
import { SAVE_COPY } from '@strato/shared';
import { LayoutGrid, List, Menu, Moon, Plus, Search, Sun, X } from 'lucide-react';
import type { ThemeMode, ViewMode } from '../types/ui';

interface TopAppBarProps {
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  /** Null hides the grid and list switch (project boards). */
  viewMode: ViewMode | null;
  onViewModeChange: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileDrawer: () => void;
  onOpenCapture: () => void;
}

/** Platform-aware label for the search shortcut (the handler accepts both keys). */
function useShortcutLabel(): string {
  const isApple =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '');
  return isApple ? '⌘K' : 'Ctrl K';
}

export function TopAppBar({
  searchInputRef,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  theme,
  onToggleTheme,
  onOpenMobileDrawer,
  onOpenCapture,
}: TopAppBarProps) {
  const shortcutLabel = useShortcutLabel();
  return (
    <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/90 backdrop-blur-md border-b border-[var(--border-subtle)]">
      <div className="px-4 sm:px-6 lg:px-8 py-2.5 sm:py-0 sm:h-14 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4">
        <div className="order-1 flex items-center shrink-0 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            aria-haspopup="dialog"
            className="min-h-[44px] px-3 rounded-lg inline-flex items-center gap-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] active:scale-[0.98] text-sm font-medium ui-transition whitespace-nowrap"
          >
            <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Menu</span>
          </button>
        </div>

        <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 min-w-0 sm:max-w-xl">
          <div role="search" aria-label="Library" className="relative flex items-center">
            <Search
              className="w-4 h-4 absolute left-3 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="workspace-search" className="sr-only">
              Search references, notes, descriptions, URLs, and tags
            </label>
            <input
              ref={searchInputRef}
              id="workspace-search"
              type="search"
              aria-keyshortcuts="Control+K Meta+K"
              autoComplete="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Describe what you remember"
              className="w-full min-w-0 h-11 sm:h-9 pl-9 pr-11 sm:pr-16 rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm border border-[var(--border-input)] focus:border-[var(--accent)] ui-transition"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="w-10 h-10 sm:w-8 sm:h-8 rounded-md absolute right-0.5 flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center gap-0.5 absolute right-2 px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono-code text-[11px] text-[var(--text-muted)] pointer-events-none"
              >
                {shortcutLabel}
              </kbd>
            )}
          </div>
        </div>

        <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
          {viewMode && (
            <div
              role="group"
              aria-label="Layout view mode"
              className="inline-flex items-center p-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] shrink-0"
            >
              <button
                type="button"
                aria-label="Gallery grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => onViewModeChange('grid')}
                className={`min-h-[44px] sm:min-h-[32px] px-3 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium ui-transition whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-xs font-semibold'
                    : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Gallery</span>
              </button>

              <button
                type="button"
                aria-label="Compact list view"
                aria-pressed={viewMode === 'list'}
                onClick={() => onViewModeChange('list')}
                className={`min-h-[44px] sm:min-h-[32px] px-3 rounded-md inline-flex items-center justify-center gap-1.5 text-xs font-medium ui-transition whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-xs font-semibold'
                    : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="hidden sm:inline-flex w-9 h-9 rounded-lg items-center justify-center bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCapture}
            className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-3.5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] active:scale-[0.98] text-sm font-medium inline-flex items-center gap-1.5 ui-transition whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{SAVE_COPY.save}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
