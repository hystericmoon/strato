import { useState, type FormEvent } from 'react';
import {
  Bookmark,
  Check,
  Folder,
  FolderOpen,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Upload,
  AlertCircle,
  CheckCircle2,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  SAMPLE_TABS,
  type ChromeBookmarkNode,
  type RuntimeSnapshot,
  type SimulatedTab,
} from '../lib/simulatorRuntime';

interface PopupViewProps {
  snapshot: RuntimeSnapshot;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenOptions: () => void;
  onSaveTab: (payload: {
    title: string;
    url: string;
    collection_id: string | null;
    tags: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSyncNow: () => Promise<{ ok: boolean; summary?: any; error?: string; reason?: string }>;
  onImportChrome: () => Promise<{
    ok: boolean;
    importedCollections?: number;
    importedBookmarks?: number;
    error?: string;
  }>;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Never synced';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never synced';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function BookmarkTreeNode({
  node,
  depth = 0,
  managedRootId,
}: {
  node: ChromeBookmarkNode;
  depth?: number;
  managedRootId: string | null;
}) {
  const isFolder = !node.url;
  const isManagedRoot = node.id === managedRootId;

  return (
    <li>
      <div
        className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-sm"
        style={{
          paddingLeft: `${depth * 18 + 10}px`,
          backgroundColor: isManagedRoot
            ? 'var(--md-sys-color-primary-container)'
            : 'transparent',
          color: isManagedRoot
            ? 'var(--md-sys-color-on-primary-container)'
            : 'var(--md-sys-color-on-surface)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {isFolder ? (
            isManagedRoot ? (
              <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Folder
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--md-sys-color-primary)' }}
                aria-hidden="true"
              />
            )
          ) : (
            <Bookmark
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              aria-hidden="true"
            />
          )}
          <span className="truncate font-medium">{node.title}</span>
        </div>
        <span
          className="shrink-0 font-mono text-xs tabular-nums"
          style={{
            color: isManagedRoot
              ? 'var(--md-sys-color-on-primary-container)'
              : 'var(--md-sys-color-on-surface-variant)',
          }}
        >
          {isManagedRoot ? 'Managed Root' : `#${node.id}`}
        </span>
      </div>
      {node.children && node.children.length > 0 && (
        <ul className="space-y-0.5">
          {node.children.map((child) => (
            <BookmarkTreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              managedRootId={managedRootId}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function PopupView({
  snapshot,
  isDark,
  onToggleTheme,
  onOpenOptions,
  onSaveTab,
  onSyncNow,
  onImportChrome,
}: PopupViewProps) {
  const [activeTabPreset, setActiveTabPreset] = useState<SimulatedTab>(SAMPLE_TABS[0]);
  const [title, setTitle] = useState(SAMPLE_TABS[0].title);
  const [url, setUrl] = useState(SAMPLE_TABS[0].url);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(
    snapshot.collections.find((c) => !c.deleted_at)?.id || null
  );
  const [tags, setTags] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'sync' | 'import' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const activeCollections = snapshot.collections.filter((c) => !c.deleted_at);
  const collectionNameById = new Map(activeCollections.map((c) => [c.id, c.name]));

  function handleSelectPreset(tab: SimulatedTab) {
    setActiveTabPreset(tab);
    setTitle(tab.title);
    setUrl(tab.url);
    setFeedback(null);
  }

  async function handleSaveSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !url.trim()) {
      setFeedback({ kind: 'error', text: 'Title and URL are required to save a bookmark.' });
      return;
    }
    try {
      new URL(url.trim());
    } catch {
      setFeedback({ kind: 'error', text: 'Enter a valid URL starting with https:// or http://.' });
      return;
    }

    setBusyAction('save');
    setFeedback(null);
    const res = await onSaveTab({
      title: title.trim(),
      url: url.trim(),
      collection_id: selectedCollectionId,
      tags,
    });
    setBusyAction(null);

    if (res.ok) {
      setTags('');
      setFeedback({
        kind: 'success',
        text: 'Saved to Supabase items and mirrored into Chrome Bookmarks.',
      });
    } else {
      setFeedback({ kind: 'error', text: res.error || 'Could not save current tab.' });
    }
  }

  async function handleSyncClick() {
    setBusyAction('sync');
    setFeedback(null);
    const res = await onSyncNow();
    setBusyAction(null);
    if (res.ok && res.summary) {
      const s = res.summary;
      setFeedback({
        kind: 'success',
        text: `Synced: ${s.foldersCreated} folders created, ${s.bookmarksCreated} bookmarks added, ${s.bookmarksRemoved} removed.`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text: res.error || res.reason || 'Sync could not complete.',
      });
    }
  }

  async function handleImportClick() {
    setBusyAction('import');
    setFeedback(null);
    const res = await onImportChrome();
    setBusyAction(null);
    if (res.ok) {
      setFeedback({
        kind: 'success',
        text: `Seeded ${res.importedCollections ?? 0} folders and ${res.importedBookmarks ?? 0} bookmarks from Chrome.`,
      });
    } else {
      setFeedback({ kind: 'error', text: res.error || 'Import failed.' });
    }
  }

  const mappedCollectionEntries = Object.entries(snapshot.syncState.sync_map.collections);
  const mappedItemEntries = Object.entries(snapshot.syncState.sync_map.items);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* Workspace Intro & Active Tab Switcher */}
      <div className="mb-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Action Popup &amp; Live Sync State</h1>
          <p
            className="mt-1 text-sm"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            Test the 400px Material Design 3 popup alongside live Chrome Bookmarks and{' '}
            <code className="font-mono text-xs">chrome.storage.local</code> persistence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center gap-1 rounded-full p-1"
            style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
            role="group"
            aria-label="Simulated active browser tab"
          >
            {SAMPLE_TABS.map((tab, idx) => {
              const selected = activeTabPreset.id === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectPreset(tab)}
                  aria-pressed={selected}
                  className="rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: selected
                      ? 'var(--md-sys-color-surface-container-lowest)'
                      : 'transparent',
                    color: selected
                      ? 'var(--md-sys-color-on-surface)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  Tab {idx + 1}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="m3-btn-outlined inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap"
            aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Light Theme</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dark Theme</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split: 400px Extension Popup on Left + Chrome Bookmarks & Storage Inspector on Right */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[400px_1fr]">
        {/* Authentic 400px Chrome Extension Popup Frame */}
        <section
          aria-label="Chrome Extension Popup (400px)"
          className="w-full max-w-[400px] rounded-[28px] border p-4 shadow-sm"
          style={{
            backgroundColor: 'var(--md-sys-color-surface)',
            borderColor: 'var(--md-sys-color-outline-variant)',
          }}
        >
          {/* Popup Top Bar */}
          <div className="mb-3.5 flex items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-base font-bold tracking-tight">Hub Sync</h2>
              <p
                className="text-xs"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                {snapshot.session?.user?.email || 'Not signed in'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOptions}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors hover:opacity-80"
              style={{ color: 'var(--md-sys-color-primary)' }}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Options</span>
            </button>
          </div>

          {/* Active Tab Quick-Save Card (28px M3 shape on surfaceContainerLow) */}
          <form
            onSubmit={handleSaveSubmit}
            className="m3-surface-low rounded-[28px] p-4 space-y-3.5"
          >
            <div>
              <label
                htmlFor="popup-tab-title"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                Page Title
              </label>
              <input
                id="popup-tab-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Page title"
                className="m3-pill-input h-10 w-full px-4 text-sm"
                required
              />
            </div>

            <div>
              <label
                htmlFor="popup-tab-url"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                URL
              </label>
              <input
                id="popup-tab-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="m3-pill-input h-10 w-full px-4 font-mono text-xs"
                required
              />
            </div>

            <div>
              <span
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                Collection
              </span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Collection FilterChips">
                <button
                  type="button"
                  aria-pressed={selectedCollectionId === null}
                  onClick={() => setSelectedCollectionId(null)}
                  className="m3-filter-chip inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap"
                >
                  {selectedCollectionId === null && (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Unsorted</span>
                </button>
                {activeCollections.map((col) => {
                  const isSelected = selectedCollectionId === col.id;
                  const parentName = col.parent_id ? collectionNameById.get(col.parent_id) : null;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCollectionId(col.id)}
                      className="m3-filter-chip inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap"
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{parentName ? `${parentName} / ${col.name}` : col.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="popup-tab-tags"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                Tags (comma-separated)
              </label>
              <input
                id="popup-tab-tags"
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="m3, tokens, reference"
                className="m3-pill-input h-10 w-full px-4 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busyAction !== null}
              className="m3-btn-filled inline-flex h-10 w-full items-center justify-center gap-2 text-sm font-semibold disabled:opacity-60"
            >
              <Bookmark className="h-4 w-4" aria-hidden="true" />
              <span>{busyAction === 'save' ? 'Saving...' : 'Save to Hub'}</span>
            </button>
          </form>

          {/* Sync Status Row (16px M3 shape on surfaceContainerLow) */}
          <div className="m3-surface-low mt-3.5 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Last synced · Every {snapshot.alarmPeriodMinutes}m
              </span>
              <span className="font-mono font-medium tabular-nums" data-testid="last-synced-time">
                {formatSyncTime(snapshot.syncState.last_synced_at)}
              </span>
            </div>

            {(feedback || snapshot.syncState.last_error) && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-2xl px-3 py-2.5 text-xs leading-relaxed"
                style={{
                  backgroundColor:
                    feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error)
                      ? 'var(--md-sys-color-error-container)'
                      : 'var(--md-sys-color-success-container)',
                  color:
                    feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error)
                      ? 'var(--md-sys-color-on-error-container)'
                      : 'var(--md-sys-color-on-success-container)',
                }}
              >
                {feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error) ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{feedback?.text || snapshot.syncState.last_error}</span>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleSyncClick}
                disabled={busyAction !== null}
                className="m3-btn-tonal inline-flex h-10 w-full items-center justify-center gap-2 px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{busyAction === 'sync' ? 'Syncing...' : 'Sync Now'}</span>
              </button>

              <button
                type="button"
                onClick={handleImportClick}
                disabled={busyAction !== null}
                className="m3-btn-outlined inline-flex h-10 w-full items-center justify-center gap-2 px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === 'import' ? 'Importing...' : 'Import Chrome Bookmarks'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right Side: Live Chrome Bookmarks Tree + chrome.storage.local Sync Map */}
        <div className="space-y-6">
          {/* Chrome Bookmarks Bar Tree */}
          <section
            aria-label="Chrome Bookmarks Bar"
            className="m3-surface-low rounded-[28px] border p-6"
            style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
          >
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Chrome Bookmarks Bar</h2>
                <p
                  className="text-xs"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Managed folder &ldquo;{snapshot.config.rootFolderName}&rdquo; mirrors Supabase
                  collections &amp; link items.
                </p>
              </div>
              <span
                className="font-mono text-xs tabular-nums"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                {mappedCollectionEntries.length} folders · {mappedItemEntries.length} synced links
              </span>
            </div>

            <div
              className="rounded-2xl p-3"
              style={{
                backgroundColor: 'var(--md-sys-color-surface)',
              }}
            >
              <ul className="space-y-0.5" data-testid="chrome-bookmarks-tree">
                <BookmarkTreeNode
                  node={snapshot.chromeTree}
                  managedRootId={snapshot.syncState.root_folder_id}
                />
              </ul>
            </div>
          </section>

          {/* Persisted chrome.storage.local Sync State */}
          <section
            aria-label="Persisted chrome.storage.local State"
            className="m3-surface-low rounded-[28px] border p-6"
            style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Persisted chrome.storage.local State</h2>
                <p
                  className="text-xs"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Survives MV3 service worker suspension across periodic sync alarms.
                </p>
              </div>
              <div
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                {snapshot.syncState.sync_lock.active ? (
                  <>
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sync Lock Active</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sync Lock Idle</span>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div
                className="rounded-2xl p-3.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
              >
                <div
                  className="text-xs"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  last_synced_at
                </div>
                <div className="mt-1 truncate font-mono text-xs font-semibold tabular-nums">
                  {snapshot.syncState.last_synced_at || 'null'}
                </div>
              </div>

              <div
                className="rounded-2xl p-3.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
              >
                <div
                  className="text-xs"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  root_folder_id
                </div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {snapshot.syncState.root_folder_id || 'Uncreated'}
                </div>
              </div>

              <div
                className="rounded-2xl p-3.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
              >
                <div
                  className="text-xs"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  chrome.alarms interval
                </div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {snapshot.alarmPeriodMinutes} min
                </div>
              </div>
            </div>

            {/* sync_map Table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--md-sys-color-outline-variant)',
                      color: 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    <th className="py-2 pr-4 font-semibold">Entity</th>
                    <th className="py-2 pr-4 font-semibold">Supabase ID</th>
                    <th className="py-2 text-right font-semibold">Chrome Node ID</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y font-mono tabular-nums"
                  style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
                >
                  {mappedCollectionEntries.length === 0 && mappedItemEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-4 text-center font-sans"
                        style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                      >
                        No entries mapped yet. Click &ldquo;Sync Now&rdquo; in the popup to populate{' '}
                        <code className="font-mono">sync_map</code>.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {mappedCollectionEntries.map(([colId, folderId]) => (
                        <tr key={`col-${colId}`}>
                          <td className="py-2 pr-4 font-sans">collection_id</td>
                          <td className="py-2 pr-4">{colId}</td>
                          <td className="py-2 text-right">folder #{folderId}</td>
                        </tr>
                      ))}
                      {mappedItemEntries.map(([itemId, bookmarkId]) => (
                        <tr key={`item-${itemId}`}>
                          <td className="py-2 pr-4 font-sans">item_id</td>
                          <td className="py-2 pr-4">{itemId}</td>
                          <td className="py-2 text-right">bookmark #{bookmarkId}</td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
