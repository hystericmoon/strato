import { Check, LayoutGrid, List, Menu, Search, X } from 'lucide-react';
import type { ViewMode } from '../types/models';

interface TopAppBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onOpenMobileDrawer: () => void;
}

export function TopAppBar({
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  onOpenMobileDrawer,
}: TopAppBarProps) {
  return (
    <header className="sticky top-0 z-20 bg-[var(--md-sys-color-surface)]/95 backdrop-blur-md border-b border-[var(--md-sys-color-outline-variant)]/45">
      <div className="px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2.5 sm:gap-6">
        <div className="flex items-center shrink-0 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            className="min-h-[44px] px-3 rounded-full inline-flex items-center gap-1.5 text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)] active:scale-[0.98] m3-label-large m3-state-layer whitespace-nowrap"
          >
            <Menu className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Menu</span>
          </button>
        </div>

        <div className="flex-1 min-w-0 max-w-2xl">
          <div className="relative flex items-center">
            <Search
              className="w-[18px] h-[18px] absolute left-3.5 sm:left-4 text-[var(--md-sys-color-on-surface-variant)] pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="workspace-search" className="sr-only">
              Search bookmarks, descriptions, URLs, and tags
            </label>
            <input
              id="workspace-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search titles, URLs, or tags..."
              className="w-full h-11 sm:h-12 pl-10 sm:pl-11 pr-11 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] m3-body-medium border border-transparent focus:border-[var(--md-sys-color-primary)] focus:bg-[var(--md-sys-color-surface-container-lowest)] m3-state-layer"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="w-10 h-10 rounded-full absolute right-1 flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label="Layout view mode"
          className="inline-flex items-center rounded-full border border-[var(--md-sys-color-outline)] overflow-hidden shrink-0"
        >
          <button
            type="button"
            aria-label="Moodboard grid view"
            aria-pressed={viewMode === 'grid'}
            onClick={() => onViewModeChange('grid')}
            className={`min-h-[44px] sm:min-h-[40px] px-3 sm:px-4 inline-flex items-center justify-center gap-1.5 m3-label-large m3-state-layer whitespace-nowrap ${
              viewMode === 'grid'
                ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                : 'bg-transparent text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)]'
            }`}
          >
            {viewMode === 'grid' ? (
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Moodboard</span>
          </button>

          <button
            type="button"
            aria-label="Compact list view"
            aria-pressed={viewMode === 'list'}
            onClick={() => onViewModeChange('list')}
            className={`min-h-[44px] sm:min-h-[40px] px-3 sm:px-4 inline-flex items-center justify-center gap-1.5 border-l border-[var(--md-sys-color-outline)] m3-label-large m3-state-layer whitespace-nowrap ${
              viewMode === 'list'
                ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                : 'bg-transparent text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)]'
            }`}
          >
            {viewMode === 'list' ? (
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <List className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">List</span>
          </button>
        </div>
      </div>
    </header>
  );
}
