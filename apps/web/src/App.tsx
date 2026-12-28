import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Loader2, Plus, RefreshCw, X } from 'lucide-react';
import {
  NO_FIND_CRITERIA,
  SAVE_COPY,
  SCRAPE_FUNCTION,
  availableFacets,
  buildBoard,
  buildCollectionTree,
  countByProject,
  computeQuickCounts,
  computeTagStats,
  filterItems,
  parseFindParams,
  parseSearch,
  positionAt,
  sortProjects,
  withFindParams,
  type FindCriteria,
  type Item,
  type ItemType,
  type QuickFilter,
  type ScrapeResult,
  type VerdictId,
} from '@strato/shared';
import {
  parseItemParam,
  parseProjectParam,
  stripItemParam,
  withProjectParam,
} from './lib/deepLink';
import { LINK_EXPIRED, LINK_OFFLINE, LINK_UNUSABLE, isNetworkError } from './lib/authErrors';
import {
  clearRecovery,
  parseStartUrl,
  readRecovery,
  saveRecovery,
  stripResetParam,
} from './lib/recovery';
import { initSupabase, type StratoClient } from './lib/supabase';
import type { AppUser, ThemeMode, ViewMode } from './types/ui';
import { useWorkspaceData } from './hooks/useWorkspaceData';
import { useSettled } from './hooks/useSettled';
import { useProjects } from './hooks/useProjects';
import { ProjectBoard } from './components/ProjectBoard';
import { FindFilters } from './components/FindFilters';
import { AuthScreen, type AuthStart } from './components/AuthScreen';
import { SetNewPassword } from './components/SetNewPassword';
import { SetupError } from './components/SetupError';
import { NavigationDrawer } from './components/NavigationDrawer';
import { TopAppBar } from './components/TopAppBar';
import { MasonryGrid } from './components/MasonryGrid';
import { CompactListView } from './components/CompactListView';
import { Snackbar, type SnackbarState } from './components/Snackbar';

const CaptureDialog = lazy(() =>
  import('./components/CaptureDialog').then((m) => ({ default: m.CaptureDialog }))
);
const CollectionDialog = lazy(() =>
  import('./components/CollectionDialog').then((m) => ({ default: m.CollectionDialog }))
);
const ItemDetailDialog = lazy(() =>
  import('./components/ItemDetailDialog').then((m) => ({ default: m.ItemDetailDialog }))
);

const ProjectDialog = lazy(() =>
  import('./components/ProjectDialog').then((m) => ({ default: m.ProjectDialog }))
);

type TypeFilter = 'all' | ItemType;

const SIGN_IN: AuthStart = { view: 'signin' };

function toAppUser(user: { id: string; email?: string } | undefined): AppUser | null {
  return user ? { id: user.id, email: user.email || 'Account' } : null;
}

/** Read once, before the Supabase client consumes the address. */
function readStartUrl() {
  const start = parseStartUrl(window.location.href);
  if (start.resetRequested) {
    window.history.replaceState(window.history.state, '', stripResetParam(window.location.href));
  }
  return start;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('strato-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    return 'light';
  }
  return 'light';
}

function getInitialViewMode(): ViewMode {
  try {
    const saved = localStorage.getItem('strato-view-mode');
    if (saved === 'list' || saved === 'grid') return saved;
  } catch {
    return 'grid';
  }
  return 'grid';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  // Must stay above initSupabase().
  const [start] = useState(readStartUrl);
  const [{ client: supabase, configError: supabaseConfigError }] = useState(() => initSupabase());
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  // Set while this tab still owes a new password after a reset link.
  const [recoveryUserId, setRecoveryUserId] = useState(() => readRecovery());
  const [authStart, setAuthStart] = useState<AuthStart>(() => {
    if (start.link === 'error') return { view: 'reset', notice: LINK_UNUSABLE };
    return start.resetRequested ? { view: 'reset' } : SIGN_IN;
  });
  const recovering = user !== null && recoveryUserId === user.id;
  /** Null while the new-password screen is up, so nothing of the library loads. */
  const libraryUser = recovering ? null : user;

  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  // `/?project=<uuid>`: the board opens at once and is checked after the first load.
  const [linkedProject, setLinkedProject] = useState(() => parseProjectParam(window.location.search));
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    linkedProject.kind === 'id' ? linkedProject.id : null
  );
  const [quickFilter, setQuickFilter] = useState<QuickFilter | null>(
    linkedProject.kind === 'id' ? null : 'all'
  );
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  // Search and filters start from the address, so a reload or a shared link keeps them.
  const [linkedFind] = useState(() => parseFindParams(window.location.search));
  const [searchQuery, setSearchQuery] = useState(linkedFind.q);
  const [find, setFind] = useState<FindCriteria>(linkedFind.find);
  // Typing stays responsive while a large library filters.
  const deferredQuery = useDeferredValue(searchQuery);
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureInitialTab, setCaptureInitialTab] = useState<ItemType>('link');
  const [pastedImageFile, setPastedImageFile] = useState<File | null>(null);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [collectionDialogParentId, setCollectionDialogParentId] = useState<string | null>(null);
  /** 'new', the id being edited, or closed. */
  const [projectDialog, setProjectDialog] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<Item | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  // `/?item=<uuid>`: read once, resolved after sign-in and the first load.
  const [linkedItem, setLinkedItem] = useState(() => parseItemParam(window.location.search));

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    // The shared tokens follow the OS unless .light says otherwise, so always set one of the two.
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    try {
      localStorage.setItem('strato-theme', theme);
    } catch {
      // Storage unavailable in private browsing
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('strato-view-mode', viewMode);
    } catch {
      // Storage unavailable in private browsing
    }
  }, [viewMode]);

  const showSnackbar = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void, durationMs?: number) => {
      // Messages that offer an action (Undo, View) stay longer so keyboard and screen-reader users can reach them.
      setSnackbar({
        id: Date.now(),
        message,
        actionLabel,
        onAction,
        durationMs: durationMs ?? (actionLabel ? 10000 : 5000),
      });
    },
    []
  );
  const dismissSnackbar = useCallback(() => setSnackbar(null), []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let active = true;
    let started = false;
    let noticeTimer: number | undefined;

    const remember = (userId: string) => {
      saveRecovery(userId);
      setRecoveryUserId(userId);
    };
    const forget = () => {
      clearRecovery();
      setRecoveryUserId(null);
    };

    const startUp = async () => {
      let linkError: unknown = null;
      let session = null;
      try {
        ({ error: linkError } = await supabase.auth.initialize());
        ({ session } = (await supabase.auth.getSession()).data);
      } catch {
        // No readable session: fall through to the sign-in screen.
      }
      if (!active) return;

      let linkFailed = start.link === 'error';
      if (start.link === 'recovery') {
        if (session && !linkError) {
          remember(session.user.id);
        } else {
          linkFailed = true;
          forget();
          setAuthStart({
            view: 'reset',
            notice: isNetworkError(linkError) ? LINK_OFFLINE : LINK_EXPIRED,
          });
        }
      } else if (readRecovery() !== (session?.user.id ?? null)) {
        forget();
      }

      // Someone already signed in stays in their library, so tell them there.
      if (linkFailed && session) {
        noticeTimer = window.setTimeout(
          () => showSnackbar('That link has expired or was already used.', undefined, undefined, 10000),
          150
        );
      }

      setUser(toAppUser(session?.user));
      setAuthReady(true);
      started = true;
    };
    void startUp();

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      // Other tabs' events arrive here too; only the tab that opened the link must act.
      if (event === 'PASSWORD_RECOVERY' && start.link === 'recovery' && nextSession) {
        remember(nextSession.user.id);
      }
      if (!started) return;
      const stored = readRecovery();
      if (stored && stored !== nextSession?.user.id) forget();
      setUser(toAppUser(nextSession?.user));
    });

    // A link pasted into an open tab only changes the hash: start over so it is read.
    const handleHashChange = () => {
      if (parseStartUrl(window.location.href).link !== 'none') window.location.reload();
    };
    window.addEventListener('hashchange', handleHashChange);

    return () => {
      active = false;
      window.clearTimeout(noticeTimer);
      window.removeEventListener('hashchange', handleHashChange);
      listener.subscription.unsubscribe();
    };
  }, [supabase, start, showSnackbar]);

  // The reset form was for getting in; once signed in, the next visit starts at sign-in.
  useEffect(() => {
    if (authReady && user?.id) setAuthStart(SIGN_IN);
  }, [authReady, user?.id]);

  function leaveRecovery(message?: string, durationMs?: number) {
    clearRecovery();
    setRecoveryUserId(null);
    // After the library has mounted, so its live region announces the message.
    window.setTimeout(() => {
      document.getElementById('main-content')?.focus({ preventScroll: true });
      if (message) showSnackbar(message, undefined, undefined, durationMs);
    }, 150);
  }

  async function handleRecoveryExpired() {
    setAuthStart({ view: 'reset', notice: LINK_EXPIRED });
    await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
    clearRecovery();
    setRecoveryUserId(null);
    setUser(null);
  }

  const handleItemSynced = useCallback(
    (syncedItem: Item) => {
      showSnackbar('New reference synced', 'View', () => setActiveItem(syncedItem));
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
    loadedUserId,
    error,
    reload,
    createCollection,
    deleteCollection,
    restoreCollection,
    getImageSrc,
    uploadMediaImage,
    createItem,
    updateItem,
    toggleFavorite,
    softDeleteItem,
    restoreItem,
  } = useWorkspaceData({
    supabase,
    user: libraryUser,
    onItemSynced: handleItemSynced,
    onNotify: handleNotify,
  });

  const {
    projects,
    links,
    loading: projectsLoading,
    loadedUserId: projectsUserId,
    error: projectsError,
    reload: reloadProjects,
    createProject,
    updateProject,
    deleteProject,
    restoreProject,
    addToProject,
    moveOnBoard,
    removeFromProject,
    restoreLink,
  } = useProjects({ supabase, user: libraryUser, onNotify: handleNotify });

  const showBoard = (projectId: string) => {
    setSelectedCollectionId(null);
    setQuickFilter(null);
    setSelectedProjectId(projectId);
  };
  const leaveBoard = useCallback(() => {
    setSelectedProjectId(null);
    setSelectedCollectionId(null);
    setQuickFilter('all');
  }, []);

  // A board that is unknown here, or was deleted elsewhere.
  useEffect(() => {
    if (!user || projectsUserId !== user.id) return;
    const unknown =
      selectedProjectId !== null && !projects.some((p) => p.id === selectedProjectId);
    if (linkedProject.kind !== 'none') setLinkedProject({ kind: 'none' });
    if (!unknown && linkedProject.kind !== 'invalid') return;
    if (unknown) leaveBoard();
    window.history.replaceState(window.history.state, '', withProjectParam(window.location.href, selectedProjectId && !unknown ? selectedProjectId : null));
    showSnackbar("That project was deleted or isn't in this account.");
  }, [user, projectsUserId, projects, selectedProjectId, linkedProject, leaveBoard, showSnackbar]);

  useEffect(() => {
    // A malformed param stays until the check above has explained it.
    if (linkedProject.kind === 'invalid') return;
    const next = withProjectParam(window.location.href, selectedProjectId);
    const { pathname, search, hash } = window.location;
    if (next !== `${pathname}${search}${hash}`) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [selectedProjectId, linkedProject]);

  useEffect(() => {
    if (!user || loadedUserId !== user.id || linkedItem.kind === 'none') return;
    setLinkedItem({ kind: 'none' });
    const found =
      linkedItem.kind === 'id'
        ? items.find((item) => item.id.toLowerCase() === linkedItem.id)
        : undefined;
    if (found) {
      setActiveItem(found);
      return;
    }
    window.history.replaceState(window.history.state, '', stripItemParam(window.location.href));
    showSnackbar("That reference was deleted or isn't in this account.");
  }, [user, loadedUserId, linkedItem, items, showSnackbar]);

  const returnToCard = useRef<string | null>(null);
  useEffect(() => {
    const id = returnToCard.current;
    if (activeItem || !id) return;
    returnToCard.current = null;
    // The dialog falls back to <main> when its opener is gone.
    if (document.activeElement?.id !== 'main-content') return;
    document.querySelector<HTMLElement>(`[data-item-open="${CSS.escape(id)}"]`)?.focus();
  }, [activeItem]);

  const closeDetail = useCallback(() => {
    // A card that changed lanes is a new element: find it again once the dialog is gone.
    returnToCard.current = selectedProjectId ? (activeItem?.id ?? null) : null;
    setActiveItem(null);
    if (parseItemParam(window.location.search).kind !== 'none') {
      window.history.replaceState(window.history.state, '', stripItemParam(window.location.href));
    }
  }, [activeItem, selectedProjectId]);

  const handleDeleteItem = useCallback(
    async (itemId: string) => {
      try {
        await softDeleteItem(itemId);
      } catch (err) {
        showSnackbar(err instanceof Error ? err.message : 'Unable to delete reference.');
        return;
      }
      showSnackbar(
        'Deleted',
        'Undo',
        () => {
          void restoreItem(itemId).catch((err) =>
            showSnackbar(err instanceof Error ? err.message : 'Unable to restore reference.')
          );
        }
      );
    },
    [softDeleteItem, restoreItem, showSnackbar]
  );

  const handleDeleteCollection = useCallback(
    async (collectionId: string) => {
      let restorePoint;
      try {
        restorePoint = await deleteCollection(collectionId);
      } catch (err) {
        showSnackbar(err instanceof Error ? err.message : 'Unable to delete collection.');
        return;
      }
      if (!restorePoint) return;
      const point = restorePoint;
      setSelectedCollectionId((current) => (current === collectionId ? null : current));
      setQuickFilter((current) => (selectedCollectionId === collectionId ? 'all' : current));
      showSnackbar(
        'Collection deleted',
        'Undo',
        () => {
          void restoreCollection(point).catch((err) =>
            showSnackbar(err instanceof Error ? err.message : 'Unable to restore collection.')
          );
        }
      );
    },
    [deleteCollection, restoreCollection, selectedCollectionId, showSnackbar]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      if (projectId === selectedProjectId) leaveBoard();
      try {
        await deleteProject(projectId);
      } catch (err) {
        showSnackbar(err instanceof Error ? err.message : 'Unable to delete project.');
        return;
      }
      showSnackbar('Project deleted', 'Undo', () => {
        void restoreProject(projectId).catch((err) =>
          showSnackbar(err instanceof Error ? err.message : 'Unable to restore project.')
        );
      });
    },
    [deleteProject, restoreProject, selectedProjectId, leaveBoard, showSnackbar]
  );

  const handleRemoveCard = useCallback(
    (linkId: string) => {
      const projectId = links.find((l) => l.id === linkId)?.project_id;
      const name = projects.find((p) => p.id === projectId)?.name ?? 'project';
      const fail = (err: unknown) =>
        showSnackbar(err instanceof Error ? err.message : 'Unable to update the board.');
      removeFromProject(linkId).catch(fail);
      showSnackbar(`Removed from ${name}`, 'Undo', () => void restoreLink(linkId).catch(fail));
    },
    [links, projects, removeFromProject, restoreLink, showSnackbar]
  );

  /** From the reference detail: joins the end of a lane, changes lane, or leaves the board. */
  async function handleSetVerdict(projectId: string, itemId: string, verdict: VerdictId | null) {
    const link = links.find((l) => l.project_id === projectId && l.item_id === itemId);
    if (!verdict) {
      if (link) await removeFromProject(link.id);
      return;
    }
    const lane = buildBoard(projectId, links, items).find((l) => l.id === verdict)!;
    const others = lane.entries.filter((e) => e.item.id !== itemId);
    const position = positionAt(others, others.length);
    if (link) await moveOnBoard(link.id, { verdict, position });
    else await addToProject(projectId, itemId, verdict, position);
  }

  const handleScrape = useCallback(
    async (url: string): Promise<ScrapeResult> => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error: fnError } = await supabase.functions.invoke<ScrapeResult>(
        SCRAPE_FUNCTION,
        { body: { url } }
      );
      if (fnError) {
        let message = 'Could not retrieve metadata for this URL.';
        const response = (fnError as { context?: unknown }).context;
        if (response instanceof Response) {
          try {
            const body = (await response.json()) as { error?: string };
            if (body.error) message = body.error;
          } catch {
            // Non-JSON error body; keep the generic message.
          }
        }
        throw new Error(message);
      }
      if (!data) throw new Error('Could not retrieve metadata for this URL.');
      return data;
    },
    [supabase]
  );

  useEffect(() => {
    if (!libraryUser) return;
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (captureOpen || collectionDialogOpen || activeItem) return;
      // Board dialogs own the keyboard while they are up.
      if (document.querySelector('dialog[open]')) return;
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
  }, [libraryUser, captureOpen, collectionDialogOpen, activeItem]);

  useEffect(() => {
    if (!libraryUser) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (captureOpen || collectionDialogOpen || activeItem) return;
        if (document.querySelector('dialog[open]')) return;
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [libraryUser, captureOpen, collectionDialogOpen, activeItem]);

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
  const sortedProjects = useMemo(() => sortProjects(projects), [projects]);
  const projectCounts = useMemo(() => countByProject(links, items), [links, items]);
  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const editingProject = projects.find((p) => p.id === projectDialog) ?? null;

  useEffect(() => {
    // Debounced: browsers limit how often history may be rewritten.
    const timer = window.setTimeout(() => {
      const next = withFindParams(window.location.href, { find, q: searchQuery });
      const { pathname, search, hash } = window.location;
      if (next !== `${pathname}${search}${hash}`) {
        window.history.replaceState(window.history.state, '', next);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [find, searchQuery]);

  // Filters belong to the account that set them, however the session ends.
  const previousUserId = useRef<string | null>(null);
  useEffect(() => {
    const userId = user?.id ?? null;
    if (previousUserId.current && previousUserId.current !== userId) {
      setSearchQuery('');
      setFind(NO_FIND_CRITERIA);
      leaveBoard();
      setProjectDialog(null);
    }
    previousUserId.current = userId;
  }, [user?.id, leaveBoard]);

  /** Everything in the current library view, before tags, filters and search. */
  const scopeItems = useMemo(
    () =>
      filterItems(items, collections, {
        quickFilter,
        collectionId: selectedCollectionId,
        selectedTags: [],
        searchQuery: '',
      }),
    [items, collections, quickFilter, selectedCollectionId]
  );
  const facets = useMemo(() => availableFacets(scopeItems), [scopeItems]);

  const scopedItems = useMemo(
    () =>
      filterItems(scopeItems, collections, {
        quickFilter,
        collectionId: selectedCollectionId,
        selectedTags,
        searchQuery: deferredQuery,
        find,
      }),
    [scopeItems, collections, quickFilter, selectedCollectionId, selectedTags, deferredQuery, find]
  );

  const filteredItems = useMemo(
    () =>
      typeFilter === 'all'
        ? scopedItems
        : scopedItems.filter((item) => item.type === typeFilter),
    [scopedItems, typeFilter]
  );

  const activeHeading = useMemo(() => {
    if (selectedCollectionId) {
      return collectionsById.get(selectedCollectionId)?.name ?? 'Collection';
    }
    if (quickFilter === 'favorites') return 'Favorites';
    if (quickFilter === 'unsorted') return SAVE_COPY.inbox;
    return 'All References';
  }, [selectedCollectionId, collectionsById, quickFilter]);

  const handleToggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);
  const handleToggleFavorite = useCallback(
    (item: Item) => {
      void toggleFavorite(item).catch((err) => {
        showSnackbar(err instanceof Error ? err.message : 'Unable to update favorite.');
      });
    },
    [toggleFavorite, showSnackbar]
  );
  const handleDeleteFromList = useCallback(
    (id: string) => void handleDeleteItem(id),
    [handleDeleteItem]
  );

  // Memoised so a keystroke does not re-render every card before the deferred filter runs.
  const results = useMemo(() => {
    const View = viewMode === 'grid' ? MasonryGrid : CompactListView;
    return (
      <View
        items={filteredItems}
        getImageSrc={getImageSrc}
        collectionsById={collectionsById}
        onSelectItem={setActiveItem}
        onToggleFavorite={handleToggleFavorite}
        onDeleteItem={handleDeleteFromList}
        onTagClick={handleToggleTag}
      />
    );
  }, [viewMode, filteredItems, getImageSrc, collectionsById, handleToggleFavorite, handleDeleteFromList, handleToggleTag]);

  const activeFilterCount = find.patterns.length + (find.platform ? 1 : 0) + find.colors.length;
  const hasQuery = Boolean(deferredQuery.trim());
  const counting = hasQuery || activeFilterCount > 0;
  const referenceCount = (n: number) => `${n} ${n === 1 ? 'reference' : 'references'}`;
  const countText = counting
    ? `${filteredItems.length} ${filteredItems.length === 1 ? 'match' : 'matches'} in ${referenceCount(scopeItems.length)}`
    : referenceCount(filteredItems.length);
  // The count is a live region: wait for a pause in typing before announcing it.
  const settledQuery = useSettled(deferredQuery, 500);
  const shownCount = useSettled(countText, deferredQuery === settledQuery ? 0 : 500);
  const bestMatchFirst = parseSearch(deferredQuery).terms.length > 0;

  function clearFilters() {
    setSearchQuery('');
    setSelectedTags([]);
    setTypeFilter('all');
    setFind(NO_FIND_CRITERIA);
    // The button that did this goes away.
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }

  function handleSelectQuickFilter(filter: QuickFilter) {
    setSelectedProjectId(null);
    setSelectedCollectionId(null);
    setQuickFilter(filter);
  }

  function handleSelectCollection(colId: string) {
    setSelectedProjectId(null);
    setQuickFilter(null);
    setSelectedCollectionId(colId);
  }

  /** A tag picked in the navigation while on a board shows the library with that tag. */
  function handleDrawerTag(tag: string) {
    if (!selectedProjectId) return handleToggleTag(tag);
    leaveBoard();
    setSelectedTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
  }

  function openCaptureModal() {
    setPastedImageFile(null);
    setCaptureInitialTab(typeFilter === 'all' ? 'link' : typeFilter);
    setCaptureOpen(true);
  }

  async function handleSignOut() {
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      showSnackbar(err instanceof Error ? err.message : 'Unable to sign out cleanly.');
    } finally {
      setUser(null);
    }
  }

  if (!supabase) {
    return <SetupError message={supabaseConfigError ?? 'Supabase is not configured.'} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center">
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)]"
        >
          <Loader2
            className="w-4 h-4 animate-spin text-[var(--accent)]"
            aria-hidden="true"
          />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  if (!user) {
    return (
      <AuthScreen
        supabase={supabase}
        start={authStart}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (recovering) {
    return (
      <SetNewPassword
        supabase={supabase}
        email={user.email}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSaved={(warning) =>
          leaveRecovery(warning ?? 'Password changed.', warning ? 10000 : undefined)
        }
        onKeep={() => leaveRecovery()}
        onExpired={handleRecoveryExpired}
      />
    );
  }

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedTags.length > 0 || typeFilter !== 'all' || activeFilterCount > 0
  );

  const narrowedBy = [
    find.colors.length > 0 && 'colour',
    find.platform && 'platform',
    find.patterns.length > 0 && 'pattern',
    selectedTags.length > 0 && 'tag',
    typeFilter !== 'all' && 'type',
  ].filter((name): name is string => Boolean(name));
  const relax = [
    narrowedBy.length > 0 &&
      `removing the ${new Intl.ListFormat('en', { type: 'disjunction' }).format(narrowedBy)} filter`,
    hasQuery && 'describing it in other words',
  ].filter(Boolean);

  const typeTabs: { id: TypeFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'link', label: 'Links' },
    { id: 'image', label: 'Images' },
    { id: 'note', label: 'Notes' },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[var(--cta-bg)] focus:text-[var(--cta-fg)] text-sm font-medium"
      >
        Skip to main content
      </a>

      <NavigationDrawer
        collapsed={drawerCollapsed}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onToggleCollapse={() => setDrawerCollapsed((prev) => !prev)}
        quickFilter={quickFilter}
        selectedCollectionId={selectedCollectionId}
        selectedTags={selectedTags}
        quickCounts={quickCounts}
        projects={sortedProjects}
        projectCounts={projectCounts}
        selectedProjectId={selectedProjectId}
        projectsLoading={projectsLoading}
        projectsError={projectsError !== null}
        onSelectProject={showBoard}
        onOpenNewProject={() => setProjectDialog('new')}
        onDeleteProject={(id) => void handleDeleteProject(id)}
        onRetryProjects={() => void reloadProjects()}
        onClearTags={() => setSelectedTags([])}
        collectionTree={collectionTree}
        tagStats={tagStats}
        user={user}
        theme={theme}
        onSelectQuickFilter={handleSelectQuickFilter}
        onSelectCollection={handleSelectCollection}
        onToggleTag={handleDrawerTag}
        onOpenNewCollection={(parentId = null) => {
          setCollectionDialogParentId(parentId);
          setCollectionDialogOpen(true);
        }}
        onDeleteCollection={(colId) => void handleDeleteCollection(colId)}
        onToggleTheme={toggleTheme}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopAppBar
          searchInputRef={searchInputRef}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          viewMode={selectedProjectId ? null : viewMode}
          onViewModeChange={setViewMode}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          onOpenCapture={openCaptureModal}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 sm:px-6 lg:px-8 pt-6 pb-16">
          {selectedProjectId ? (
            <ProjectBoard
              key={selectedProjectId}
              project={selectedProject}
              links={links}
              items={items}
              loading={projectsLoading || loading}
              error={projectsError ?? error}
              searchQuery={deferredQuery}
              getImageSrc={getImageSrc}
              onRetry={() => {
                void reloadProjects();
                void reload();
              }}
              onClearSearch={() => setSearchQuery('')}
              onOpenItem={setActiveItem}
              onEdit={() => setProjectDialog(selectedProjectId)}
              onAdd={(itemId, verdict, position) =>
                addToProject(selectedProjectId, itemId, verdict, position)
              }
              onMove={(linkId, verdict, position) => moveOnBoard(linkId, { verdict, position })}
              onRemove={removeFromProject}
              onRemoveCard={handleRemoveCard}
              onNotify={handleNotify}
            />
          ) : (
            <>
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <h1 className="studio-heading-md text-[var(--text-primary)]">
                    {activeHeading}
                  </h1>
                  <span
                    role="status"
                    data-testid="visible-item-count"
                    className="font-mono-code text-xs tabular-nums text-[var(--text-muted)]"
                  >
                    {shownCount}
                  </span>
                  {bestMatchFirst && filteredItems.length > 1 && (
                    <span className="text-xs text-[var(--text-secondary)]">Best match first</span>
                  )}
                </div>

                {selectedTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-xs text-[var(--text-muted)]">Tags:</span>
                    {selectedTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        aria-label={`Remove tag filter ${tag}`}
                        className="min-h-[36px] sm:min-h-[26px] px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] border border-[var(--accent)]/35 text-xs font-medium inline-flex items-center gap-1 ui-transition"
                      >
                        <span>#{tag}</span>
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  role="group"
                  aria-label="Filter by reference type"
                  className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] overflow-x-auto max-w-full"
                >
                  {typeTabs.map((tab) => {
                    const active = typeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTypeFilter(tab.id)}
                        className={`min-h-[44px] sm:min-h-[30px] px-3.5 sm:px-3 rounded-md text-xs font-medium ui-transition whitespace-nowrap ${
                          active
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-xs font-semibold'
                            : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-[44px] sm:min-h-[32px] px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition whitespace-nowrap"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>

            {!loading && !error && (
              <FindFilters find={find} available={facets} onChange={setFind} />
            )}

            {loading ? (
              <div className="space-y-4" role="status" aria-live="polite">
                <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
                  <Loader2
                    className="w-4 h-4 animate-spin text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <span>Loading your references and collections...</span>
                </div>
                <div
                  aria-hidden="true"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5"
                >
                  {Array.from({ length: 8 }).map((_, index) => (
                    <div
                      key={index}
                      className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden"
                    >
                      <div className="aspect-[16/10] bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)]" />
                      <div className="p-3.5 space-y-2">
                        <div className="h-4 w-3/4 rounded bg-[var(--bg-subtle)]" />
                        <div className="h-3 w-1/2 rounded bg-[var(--bg-subtle)]" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : error ? (
              <div
                role="alert"
                className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <h2 className="text-sm font-semibold">Unable to load references</h2>
                  <p className="text-sm mt-1">{error}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void reload()}
                  className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium inline-flex items-center gap-2 ui-transition"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] py-14 px-6 text-center max-w-lg mx-auto mt-8 space-y-4">
                <div className="w-11 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center mx-auto">
                  <Bookmark className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="studio-heading-md text-[var(--text-primary)]">
                    {hasActiveFilters ? 'No matching references' : 'Nothing saved here yet'}
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {hasActiveFilters
                      ? relax.length > 0
                        ? `Try ${relax.join(', or ')}.`
                        : 'Try clearing your filters.'
                      : 'Save a link, paste an image from your clipboard, or save a quick note.'}
                  </p>
                </div>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium hover:bg-[var(--bg-hover)] ui-transition"
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCaptureModal}
                    className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium inline-flex items-center gap-2 ui-transition"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Save first reference</span>
                  </button>
                )}
              </div>
            ) : (
              results
            )}
            </>
          )}
        </main>
      </div>

      {captureOpen && (
        <Suspense fallback={null}>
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
            onScrape={handleScrape}
            onCreateItem={createItem}
          />
        </Suspense>
      )}

      {collectionDialogOpen && (
        <Suspense fallback={null}>
          <CollectionDialog
            open={collectionDialogOpen}
            collections={collections}
            defaultParentId={collectionDialogParentId}
            onClose={() => setCollectionDialogOpen(false)}
            onCreateCollection={createCollection}
          />
        </Suspense>
      )}

      {projectDialog !== null && (projectDialog === 'new' || editingProject) && (
        <Suspense fallback={null}>
          <ProjectDialog
            project={editingProject}
            onClose={() => setProjectDialog(null)}
            onSubmit={async (input) => {
              if (editingProject) {
                await updateProject(editingProject.id, input);
                return;
              }
              const created = await createProject(input);
              showBoard(created.id);
              setMobileDrawerOpen(false);
            }}
          />
        </Suspense>
      )}

      {activeItem && (
        <Suspense fallback={null}>
          <ItemDetailDialog
            item={activeItem}
            imageSrc={getImageSrc(activeItem)}
            collections={collections}
            onClose={closeDetail}
            onUpdate={updateItem}
            onDelete={handleDeleteItem}
            projects={sortedProjects}
            links={links}
            onSetVerdict={handleSetVerdict}
          />
        </Suspense>
      )}

      <Snackbar snackbar={snackbar} onDismiss={dismissSnackbar} />
    </div>
  );
}
