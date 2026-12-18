import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  Folder,
  FolderOpen,
  Lock,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Unlock,
  Upload,
} from 'lucide-react';
import type { ChromeBookmarkNode, RuntimeSnapshot } from '../lib/hubRuntime';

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
        className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-[13px] transition-colors hover:bg-[var(--bg-surface-elevated)]"
        style={{
          paddingLeft: `${depth * 18 + 10}px`,
          backgroundColor: isManagedRoot ? 'var(--accent-soft)' : undefined,
          color: isManagedRoot ? 'var(--accent-text)' : 'var(--text-primary)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {isFolder ? (
            isManagedRoot ? (
              <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Folder
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--accent-text)' }}
                aria-hidden="true"
              />
            )
          ) : (
            <Bookmark
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
          )}
          <span className="truncate font-medium">{node.title}</span>
        </div>
        <span
          className="shrink-0 font-mono text-[11px] tabular-nums"
          style={{
            color: isManagedRoot ? 'var(--accent-text)' : 'var(--text-muted)',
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
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [tags, setTags] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'sync' | 'import' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const activeCollections = snapshot.collections.filter((c) => !c.deleted_at);
  const collectionNameById = new Map(activeCollections.map((c) => [c.id, c.name]));

  async function handleSaveSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !url.trim()) {
      setFeedback({ kind: 'error', text: 'Title and URL are required to save a bookmark.' });
      return;
    }
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setFeedback({ kind: 'error', text: 'Enter a valid URL starting with https:// or http://.' });
        return;
      }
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
      setTitle('');
      setUrl('');
      setTags('');
      setFeedback({
        kind: 'success',
        text: 'Saved to Supabase items and mirrored into Chrome Bookmarks.',
      });
    } else {
      setFeedback({ kind: 'error', text: res.error || 'Could not save bookmark.' });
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
        text: `Imported ${res.importedCollections ?? 0} folders and ${res.importedBookmarks ?? 0} bookmarks to Supabase.`,
      });
    } else {
      setFeedback({ kind: 'error', text: res.error || 'Import failed.' });
    }
  }

  const mappedCollectionEntries = Object.entries(snapshot.syncState.sync_map.collections);
  const mappedItemEntries = Object.entries(snapshot.syncState.sync_map.items);
  const needsSetup = !snapshot.bakedEnv.isConfigured || !snapshot.session;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Page Header */}
      <div className="mb-8 max-w-2xl">
        <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
          Action Popup and Live Sync Inspector
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Save bookmarks into nested collections, mirror changes to Chrome Bookmarks, and inspect
          persisted extension storage connected to{' '}
          {snapshot.bakedEnv.projectHost ? (
            <code
              className="rounded px-1.5 py-0.5 font-mono text-xs"
              style={{
                backgroundColor: 'var(--bg-surface-elevated)',
                color: 'var(--text-primary)',
              }}
            >
              {snapshot.bakedEnv.projectHost}
            </code>
          ) : (
            'your Supabase project'
          )}
          .
        </p>
      </div>

      {/* Main Split: 21st.dev Framed Popup Stage on Left + Bookmark & Storage Inspector on Right */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[448px_minmax(0,1fr)]">
        {/* Framed Interactive Component Stage */}
        <section
          aria-label="Chrome Extension Popup preview stage"
          className="ds-stage overflow-hidden rounded-2xl"
        >
          {/* Stage Chrome Toolbar */}
          <div
            className="flex items-center justify-between gap-3 border-b px-4 py-2.5"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div
              className="flex items-center gap-2 text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                Extension Popup
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums">400px</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Switch popup to Light theme' : 'Switch popup to Dark theme'}
                className="ds-btn-ghost inline-flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap sm:h-7 sm:min-h-0"
              >
                {isDark ? (
                  <>
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dark</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenOptions}
                className="ds-btn-ghost inline-flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap sm:h-7 sm:min-h-0"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Options</span>
              </button>
            </div>
          </div>

          {/* Stage Canvas Holding Authentic 400px Popup */}
          <div className="flex justify-center p-4 sm:p-6">
            <div
              aria-label="Chrome Extension Popup (400px)"
              className="ds-popup-frame w-full max-w-[400px] overflow-hidden rounded-xl"
            >
              {/* Popup Header */}
              <div
                className="flex items-center justify-between gap-2 border-b px-4 py-3.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold tracking-tight">Strato Sphere</h2>
                  <p
                    className="truncate font-mono text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {snapshot.session?.user?.email || 'Sign in via Options'}
                  </p>
                </div>
                <span
                  className="shrink-0 font-mono text-[11px] tabular-nums"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Every {snapshot.alarmPeriodMinutes}m
                </span>
              </div>

              {/* Quick-Save Bookmark Form */}
              <form onSubmit={handleSaveSubmit} noValidate className="space-y-3.5 p-4">
                <div>
                  <label
                    htmlFor="popup-tab-title"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Page Title
                  </label>
                  <input
                    id="popup-tab-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter bookmark title"
                    className="ds-input h-10 w-full px-3 text-sm"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="popup-tab-url"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    URL
                  </label>
                  <input
                    id="popup-tab-url"
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="ds-input h-10 w-full px-3 font-mono text-xs"
                    required
                  />
                </div>

                <div>
                  <span
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Collection
                  </span>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="Collection selector"
                  >
                    <button
                      type="button"
                      aria-pressed={selectedCollectionId === null}
                      onClick={() => setSelectedCollectionId(null)}
                      className="ds-filter-tab inline-flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap sm:h-7 sm:min-h-0"
                    >
                      {selectedCollectionId === null && (
                        <Check className="h-3 w-3" aria-hidden="true" />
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
                          className="ds-filter-tab inline-flex min-h-11 items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap sm:h-7 sm:min-h-0"
                        >
                          {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                          <span>{parentName ? `${parentName} / ${col.name}` : col.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="popup-tab-tags"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Tags (comma-separated)
                  </label>
                  <input
                    id="popup-tab-tags"
                    type="text"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="design, docs, reference"
                    className="ds-input h-10 w-full px-3 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="ds-btn-primary inline-flex min-h-11 w-full items-center justify-center gap-2 text-xs font-semibold disabled:opacity-60 sm:h-9 sm:min-h-0"
                >
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busyAction === 'save' ? 'Saving...' : 'Save Bookmark'}</span>
                </button>
              </form>

              {/* Sync Footer Strip */}
              <div
                className="space-y-3 border-t p-4"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span style={{ color: 'var(--text-secondary)' }}>Last synced</span>
                  <span
                    className="font-mono font-medium tabular-nums"
                    data-testid="last-synced-time"
                  >
                    {formatSyncTime(snapshot.syncState.last_synced_at)}
                  </span>
                </div>

                {(feedback || snapshot.syncState.last_error) && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed"
                    style={{
                      backgroundColor:
                        feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error)
                          ? 'var(--status-error-bg)'
                          : 'var(--status-success-bg)',
                      borderColor:
                        feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error)
                          ? 'var(--status-error-border)'
                          : 'var(--status-success-border)',
                      color:
                        feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error)
                          ? 'var(--status-error-fg)'
                          : 'var(--status-success-fg)',
                    }}
                  >
                    {feedback?.kind === 'error' || (!feedback && snapshot.syncState.last_error) ? (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{feedback?.text || snapshot.syncState.last_error}</span>
                  </div>
                )}

                {needsSetup && !feedback && !snapshot.syncState.last_error && (
                  <div
                    className="rounded-lg border px-3 py-2.5 text-xs leading-relaxed"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {!snapshot.bakedEnv.isConfigured
                      ? 'Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets, then sign in via Options.'
                      : 'Open Options and sign in with your Supabase email and password to start syncing.'}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleSyncClick}
                    disabled={busyAction !== null}
                    className="ds-btn-secondary inline-flex min-h-11 w-full items-center justify-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap disabled:opacity-60 sm:h-9 sm:min-h-0"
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
                    className="ds-btn-ghost inline-flex min-h-11 w-full items-center justify-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap disabled:opacity-60 sm:h-9 sm:min-h-0"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{busyAction === 'import' ? 'Importing...' : 'Import Chrome'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Side: Live Chrome Bookmarks Tree + Persisted Storage Inspector */}
        <div className="min-w-0 space-y-6">
          {/* Chrome Bookmarks Bar Tree */}
          <section
            aria-label="Chrome Bookmarks Bar"
            className="ds-panel overflow-hidden rounded-2xl"
          >
            <div
              className="flex flex-wrap items-baseline justify-between gap-3 border-b px-5 py-4"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-sm font-semibold tracking-tight">Chrome Bookmarks Bar</h2>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Managed folder &ldquo;{snapshot.config.rootFolderName}&rdquo; mirrors Supabase
                  collections and link items.
                </p>
              </div>
              <div
                className="flex items-center gap-2 font-mono text-xs tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>{mappedCollectionEntries.length} folders</span>
                <span aria-hidden="true">·</span>
                <span>{mappedItemEntries.length} links</span>
              </div>
            </div>

            <div className="p-3">
              <ul className="space-y-0.5" data-testid="chrome-bookmarks-tree">
                <BookmarkTreeNode
                  node={snapshot.chromeTree}
                  managedRootId={snapshot.syncState.root_folder_id}
                />
              </ul>
            </div>
          </section>

          {/* Persisted chrome.storage.local State */}
          <section
            aria-label="Persisted chrome.storage.local State"
            className="ds-panel overflow-hidden rounded-2xl"
          >
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-sm font-semibold tracking-tight">
                  Persisted chrome.storage.local State
                </h2>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Retained across Manifest V3 service worker suspension and periodic sync alarms.
                </p>
              </div>
              <div
                className="inline-flex items-center gap-1.5 font-mono text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                {snapshot.syncState.sync_lock.active ? (
                  <>
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lock active</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lock idle</span>
                  </>
                )}
              </div>
            </div>

            {/* Key-Value Strip Separated by Hairlines (Zero Nested Cards) */}
            <div
              className="grid grid-cols-1 divide-y border-b sm:grid-cols-3 sm:divide-x sm:divide-y-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  last_synced_at
                </div>
                <div className="mt-1 truncate font-mono text-xs font-medium tabular-nums">
                  {snapshot.syncState.last_synced_at || 'null'}
                </div>
              </div>

              <div className="px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  root_folder_id
                </div>
                <div className="mt-1 font-mono text-xs font-medium tabular-nums">
                  {snapshot.syncState.root_folder_id || 'Uncreated'}
                </div>
              </div>

              <div className="px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  chrome.alarms interval
                </div>
                <div className="mt-1 font-mono text-xs font-medium tabular-nums">
                  {snapshot.alarmPeriodMinutes} min
                </div>
              </div>
            </div>

            {/* sync_map Table */}
            <div className="overflow-x-auto px-5 py-3">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <th className="py-2.5 pr-4 font-medium">Entity</th>
                    <th className="py-2.5 pr-4 font-medium">Supabase ID</th>
                    <th className="py-2.5 text-right font-medium">Chrome Node ID</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y font-mono tabular-nums"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {mappedCollectionEntries.length === 0 && mappedItemEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-6 text-center font-sans text-xs"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        No entries mapped yet. Open Options to sign in, then click Sync Now to
                        mirror Supabase bookmarks.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {mappedCollectionEntries.map(([colId, folderId]) => (
                        <tr
                          key={`col-${colId}`}
                          className="transition-colors hover:bg-[var(--bg-surface-subtle)]"
                        >
                          <td className="py-2.5 pr-4 font-sans" style={{ color: 'var(--text-secondary)' }}>
                            collection_id
                          </td>
                          <td className="py-2.5 pr-4">{colId}</td>
                          <td className="py-2.5 text-right" style={{ color: 'var(--accent-text)' }}>
                            folder #{folderId}
                          </td>
                        </tr>
                      ))}
                      {mappedItemEntries.map(([itemId, bookmarkId]) => (
                        <tr
                          key={`item-${itemId}`}
                          className="transition-colors hover:bg-[var(--bg-surface-subtle)]"
                        >
                          <td className="py-2.5 pr-4 font-sans" style={{ color: 'var(--text-secondary)' }}>
                            item_id
                          </td>
                          <td className="py-2.5 pr-4">{itemId}</td>
                          <td className="py-2.5 text-right" style={{ color: 'var(--text-secondary)' }}>
                            bookmark #{bookmarkId}
                          </td>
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
