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
    <header className="sticky top-0 z-20 bg-[var(--md-sys-color-surface)]/95 backdrop-blur-md border-b border-[var(--md-sys-color-outline-variant)]/40">
      <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Mobile Menu Trigger (visible < lg) */}
        <div className="flex items-center gap-2 shrink-0 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer cursor-pointer"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Zone 2: Pill-shaped M3 Search Bar */}
        <div className="flex-1 max-w-2xl">
          <div className="relative flex items-center">
            <Search
              className="w-[18px] h-[18px] absolute left-4 text-[var(--md-sys-color-on-surface-variant)] pointer-events-none"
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
              className="w-full h-11 sm:h-12 pl-11 pr-10 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] m3-body-medium border border-transparent focus:border-[var(--md-sys-color-primary)] focus:bg-[var(--md-sys-color-surface-container-lowest)] m3-state-layer"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="w-8 h-8 rounded-full absolute right-2 flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Zone 3: M3 SegmentedButton (Masonry Grid vs Compact List) */}
        <div
          role="group"
          aria-label="Layout view mode"
          className="inline-flex items-center rounded-full border border-[var(--md-sys-color-outline)] overflow-hidden shrink-0"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'grid'}
            onClick={() => onViewModeChange('grid')}
            className={`h-10 px-3.5 sm:px-4 inline-flex items-center gap-1.5 m3-label-large m3-state-layer cursor-pointer whitespace-nowrap ${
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
            aria-pressed={viewMode === 'list'}
            onClick={() => onViewModeChange('list')}
            className={`h-10 px-3.5 sm:px-4 inline-flex items-center gap-1.5 border-l border-[var(--md-sys-color-outline)] m3-label-large m3-state-layer cursor-pointer whitespace-nowrap ${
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
