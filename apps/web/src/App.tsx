import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Bookmark, Loader2, Plus, RefreshCw, X } from 'lucide-react';
import { initSupabase } from './lib/supabase';
import { LOCAL_USER_ID } from './data/seedData';
import type {
  AppUser,
  Item,
  ItemType,
  QuickFilter,
  ThemeMode,
  ViewMode,
} from './types/models';
import {
  buildCollectionTree,
  computeQuickCounts,
  computeTagStats,
  filterItems,
} from './utils/collections';
import { useWorkspaceData } from './hooks/useWorkspaceData';
import { AuthScreen } from './components/AuthScreen';
import { NavigationDrawer } from './components/NavigationDrawer';
import { TopAppBar } from './components/TopAppBar';
import { MasonryGrid } from './components/MasonryGrid';
import { CompactListView } from './components/CompactListView';
import { CaptureDialog } from './components/CaptureDialog';
import { CollectionDialog } from './components/CollectionDialog';
import { ItemDetailDialog } from './components/ItemDetailDialog';
import { Snackbar, type SnackbarState } from './components/Snackbar';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('pebble-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // fallback to light
  }
  return 'light';
}

function getInitialViewMode(): ViewMode {
  try {
    const saved = localStorage.getItem('pebble-view-mode');
    if (saved === 'list' || saved === 'grid') return saved;
  } catch {
    // fallback to grid
  }
  return 'grid';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [isSupabaseConfigured, setIsSupabaseConfigured] = useState(false);
  const [supabaseConfigError, setSupabaseConfigError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);

  // Navigation & filter state
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [quickFilter, setQuickFilter] = useState<QuickFilter | null>('all');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);

  // Dialog & Snackbar state
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureInitialTab, setCaptureInitialTab] = useState<ItemType>('link');
  const [pastedImageFile, setPastedImageFile] = useState<File | null>(null);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [collectionDialogParentId, setCollectionDialogParentId] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<Item | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);

  // Sync theme to <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('pebble-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('pebble-view-mode', viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  const showSnackbar = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void) => {
      if (snackbarTimerRef.current) {
        window.clearTimeout(snackbarTimerRef.current);
      }
      setSnackbar({
        id: Date.now(),
        message,
        actionLabel,
        onAction,
      });
      snackbarTimerRef.current = window.setTimeout(() => {
        setSnackbar(null);
      }, 4500);
    },
    []
  );

  // Initialize Supabase client & Auth session
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function bootstrapAuth() {
      try {
        const { client, isConfigured, configError } = await initSupabase();
        if (!active) return;
        setSupabase(client);
        setIsSupabaseConfigured(isConfigured);
        setSupabaseConfigError(configError);

        const params = new URLSearchParams(window.location.search);
        const autostart = params.get('autostart') === '1';

        if (!client || !isConfigured) {
          let localSession = false;
          try {
            localSession = localStorage.getItem('pebble-local-session') === '1';
          } catch {
            localSession = false;
          }
          if (autostart || localSession) {
            setUser({
              id: LOCAL_USER_ID,
              email: 'studio@pebble.local',
              mode: 'local',
            });
          }
          return;
        }

        const {
          data: { session },
        } = await client.auth.getSession();

        if (!active) return;

        if (session?.user) {
          setUser({
            id: session.user.id,
            email: session.user.email || 'Account',
            mode: 'supabase',
          });
        }

        const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
          if (!active) return;
          if (nextSession?.user) {
            setUser({
              id: nextSession.user.id,
              email: nextSession.user.email || 'Account',
              mode: 'supabase',
            });
          } else {
            setUser(null);
          }
        });

        unsubscribe = () => listener.subscription.unsubscribe();
      } catch (err) {
        if (!active) return;
        setSupabaseConfigError(
          err instanceof Error ? err.message : 'Unable to initialize authentication.'
        );
      } finally {
        if (active) setAuthReady(true);
      }
    }

    void bootstrapAuth();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const handleItemSynced = useCallback(
    (syncedItem: Item) => {
      showSnackbar('New item synced', 'View', () => setActiveItem(syncedItem));
    },
    [showSnackbar]
  );

  const handleNotify = useCallback(
    (message: string) => {
      showSnackbar(message);
    },
    [showSnackbar]
  );

  const {
    collections,
    items,
    loading,
    error,
    reload,
    createCollection,
    deleteCollection,
    uploadMediaImage,
    createItem,
    updateItem,
    toggleFavorite,
    softDeleteItem,
  } = useWorkspaceData({
    supabase,
    user,
    onItemSynced: handleItemSynced,
    onNotify: handleNotify,
  });

  // Global clipboard paste listener for quick image capture
  useEffect(() => {
    if (!user) return;
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (captureOpen || collectionDialogOpen || activeItem) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const entry of Array.from(clipItems)) {
        if (entry.type.startsWith('image/')) {
          const file = entry.getAsFile();
          if (file) {
            e.preventDefault();
            setPastedImageFile(file);
            setCaptureInitialTab('image');
            setCaptureOpen(true);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [user, captureOpen, collectionDialogOpen, activeItem]);

  const collectionsById = useMemo(
    () => new Map(collections.map((c) => [c.id, c])),
    [collections]
  );
  const collectionTree = useMemo(
    () => buildCollectionTree(collections, items),
    [collections, items]
  );
  const quickCounts = useMemo(() => computeQuickCounts(items), [items]);
  const tagStats = useMemo(() => computeTagStats(items), [items]);

  const filteredItems = useMemo(
    () =>
      filterItems(items, collections, {
        quickFilter,
        collectionId: selectedCollectionId,
        selectedTags,
        searchQuery,
      }),
    [items, collections, quickFilter, selectedCollectionId, selectedTags, searchQuery]
  );

  const activeHeading = useMemo(() => {
    if (selectedCollectionId) {
      return collectionsById.get(selectedCollectionId)?.name ?? 'Collection';
    }
    if (quickFilter === 'favorites') return 'Favorites';
    if (quickFilter === 'unsorted') return 'Unsorted';
    return 'All Items';
  }, [selectedCollectionId, collectionsById, quickFilter]);

  function handleSelectQuickFilter(filter: QuickFilter) {
    setSelectedCollectionId(null);
    setQuickFilter(filter);
  }

  function handleSelectCollection(colId: string) {
    setQuickFilter(null);
    setSelectedCollectionId(colId);
  }

  function handleToggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  function handleEnterLocalPreview() {
    try {
      localStorage.setItem('pebble-local-session', '1');
    } catch {
      // ignore
    }
    setUser({
      id: LOCAL_USER_ID,
      email: 'studio@pebble.local',
      mode: 'local',
    });
  }

  async function handleSignOut() {
    if (user?.mode === 'supabase' && supabase) {
      await supabase.auth.signOut();
    } else {
      try {
        localStorage.removeItem('pebble-local-session');
      } catch {
        // ignore
      }
      setUser(null);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] flex items-center justify-center">
        <div className="flex items-center gap-3 text-[var(--md-sys-color-on-surface-variant)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--md-sys-color-primary)]" />
          <span className="m3-body-medium">Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        supabase={supabase}
        isSupabaseConfigured={isSupabaseConfigured}
        configError={supabaseConfigError}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onEnterLocalPreview={handleEnterLocalPreview}
      />
    );
  }

  const hasActiveFilters = Boolean(searchQuery.trim() || selectedTags.length > 0);

  return (
    <div className="min-h-screen bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] flex">
      {/* Left Sidebar: M3 Navigation Drawer / Rail */}
      <NavigationDrawer
        collapsed={drawerCollapsed}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onToggleCollapse={() => setDrawerCollapsed((prev) => !prev)}
        quickFilter={quickFilter}
        selectedCollectionId={selectedCollectionId}
        selectedTags={selectedTags}
        quickCounts={quickCounts}
        collectionTree={collectionTree}
        tagStats={tagStats}
        user={user}
        theme={theme}
        onSelectQuickFilter={handleSelectQuickFilter}
        onSelectCollection={handleSelectCollection}
        onToggleTag={handleToggleTag}
        onOpenNewCollection={(parentId = null) => {
          setCollectionDialogParentId(parentId);
          setCollectionDialogOpen(true);
        }}
        onDeleteCollection={async (colId) => {
          if (selectedCollectionId === colId) {
            setSelectedCollectionId(null);
            setQuickFilter('all');
          }
          await deleteCollection(colId);
        }}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onSignOut={() => void handleSignOut()}
      />

      {/* Right Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <TopAppBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-6 pb-28">
          {/* Contextual View Title & Active Filters Bar */}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-baseline gap-3">
                <h1 className="m3-headline-small text-[var(--md-sys-color-on-surface)]">
                  {activeHeading}
                </h1>
                <span
                  data-testid="visible-item-count"
                  className="m3-body-medium tabular-nums text-[var(--md-sys-color-on-surface-variant)]"
                >
                  {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              {selectedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                    Filtered by:
                  </span>
                  {selectedTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleToggleTag(tag)}
                      aria-label={`Remove tag filter ${tag}`}
                      className="h-7 px-2.5 rounded-[8px] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] m3-label-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>#{tag}</span>
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedTags([]);
                }}
                className="h-9 px-4 rounded-full text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/40 m3-label-large m3-state-layer cursor-pointer whitespace-nowrap"
              >
                Reset filters
              </button>
            )}
          </div>

          {/* Content States: Loading / Error / Empty / Populated */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-[16px] bg-[var(--md-sys-color-surface-container-low)] overflow-hidden animate-pulse"
                >
                  <div className="h-48 bg-[var(--md-sys-color-surface-container-high)]" />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 w-3/4 rounded bg-[var(--md-sys-color-surface-container-high)]" />
                    <div className="h-3 w-full rounded bg-[var(--md-sys-color-surface-container-high)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-[16px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] p-6 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <h2 className="m3-title-medium">Unable to load items</h2>
                <p className="m3-body-medium mt-1">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => void reload()}
                className="h-10 px-5 rounded-full bg-[var(--md-sys-color-on-error-container)] text-[var(--md-sys-color-error-container)] m3-label-large inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-[24px] bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/45 py-16 px-6 text-center max-w-lg mx-auto mt-8 space-y-4">
              <div className="w-12 h-12 rounded-[16px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center mx-auto">
                <Bookmark className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="m3-title-large text-[var(--md-sys-color-on-surface)]">
                  {hasActiveFilters ? 'No matching items' : 'Nothing saved here yet'}
                </h2>
                <p className="m3-body-medium text-[var(--md-sys-color-on-surface-variant)]">
                  {hasActiveFilters
                    ? 'Try clearing your search query or selected tag chips.'
                    : 'Capture a bookmark URL, paste an image from your clipboard, or jot down a quick note.'}
                </p>
              </div>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedTags([]);
                  }}
                  className="h-10 px-6 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] m3-label-large hover:opacity-90 m3-state-layer cursor-pointer"
                >
                  Clear filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPastedImageFile(null);
                    setCaptureInitialTab('link');
                    setCaptureOpen(true);
                  }}
                  className="h-10 px-6 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] m3-label-large inline-flex items-center gap-2 hover:opacity-95 m3-state-layer cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Capture first item</span>
                </button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <MasonryGrid
              items={filteredItems}
              collectionsById={collectionsById}
              onSelectItem={setActiveItem}
              onToggleFavorite={(item) => void toggleFavorite(item)}
              onDeleteItem={(id) => void softDeleteItem(id)}
            />
          ) : (
            <CompactListView
              items={filteredItems}
              collectionsById={collectionsById}
              onSelectItem={setActiveItem}
              onToggleFavorite={(item) => void toggleFavorite(item)}
              onDeleteItem={(id) => void softDeleteItem(id)}
            />
          )}
        </main>
      </div>

      {/* Prominent M3 Extended FAB ("+ Capture") */}
      <button
        type="button"
        onClick={() => {
          setPastedImageFile(null);
          setCaptureInitialTab('link');
          setCaptureOpen(true);
        }}
        className="fixed bottom-6 right-6 z-30 h-14 pl-4 pr-5 rounded-[16px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] shadow-[var(--md-sys-elevation-3)] hover:brightness-95 dark:hover:brightness-110 active:scale-[0.98] inline-flex items-center gap-3 m3-label-large font-semibold m3-state-layer cursor-pointer whitespace-nowrap"
      >
        <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span>Capture</span>
      </button>

      {/* Dialogs & Snackbar */}
      <CaptureDialog
        open={captureOpen}
        initialTab={captureInitialTab}
        initialPastedFile={pastedImageFile}
        defaultCollectionId={selectedCollectionId}
        collections={collections}
        existingItems={items}
        onClose={() => {
          setCaptureOpen(false);
          setPastedImageFile(null);
        }}
        onInspectExisting={(existing) => setActiveItem(existing)}
        onUploadImage={uploadMediaImage}
        onCreateItem={createItem}
      />

      <CollectionDialog
        open={collectionDialogOpen}
        collections={collections}
        defaultParentId={collectionDialogParentId}
        onClose={() => setCollectionDialogOpen(false)}
        onCreateCollection={createCollection}
      />

      <ItemDetailDialog
        item={activeItem}
        collections={collections}
        onClose={() => setActiveItem(null)}
        onUpdate={updateItem}
        onDelete={softDeleteItem}
      />

      <Snackbar snackbar={snackbar} onDismiss={() => setSnackbar(null)} />
    </div>
  );
}
