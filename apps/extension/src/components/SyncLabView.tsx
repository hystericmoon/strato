import { useState, type FormEvent, type MouseEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  ImagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { RuntimeSnapshot } from '../lib/simulatorRuntime';

const SAMPLE_IMAGES = [
  {
    id: 'img-arch',
    title: 'Concrete Reading Room Reference',
    filename: 'concrete-reading-room.jpg',
    pageUrl: 'https://archjournal.example/modern-libraries',
    src: '/src/assets/images/sample_architecture_ref_1796043952673.jpg',
    alt: 'Minimalist modern architectural library interior with warm concrete curves and daylight windows',
  },
  {
    id: 'img-swatch',
    title: 'Tonal Indigo & Stone Palette Specimen',
    filename: 'tonal-swatch-specimen.jpg',
    pageUrl: 'https://designspec.example/m3-palettes',
    src: '/src/assets/images/sample_design_specimen_1796043953687.jpg',
    alt: 'Overhead flatlay of indigo, sage, and stone color swatch cards beside an aluminum ruler',
  },
];

interface SyncLabViewProps {
  snapshot: RuntimeSnapshot;
  onSaveContextImage: (args: {
    sourceUrl: string;
    filename: string;
    pageUrl: string;
    title: string;
  }) => Promise<{ ok: boolean; path?: string; dimensions?: string; error?: string }>;
  onAddRemoteCollection: (name: string, parentId: string | null) => Promise<void>;
  onAddRemoteLink: (
    title: string,
    url: string,
    collectionId: string | null,
    tags: string[]
  ) => Promise<void>;
  onToggleDeleteItem: (itemId: string) => Promise<void>;
  onToggleDeleteCollection: (collectionId: string) => Promise<void>;
  onSyncNow: () => Promise<{ ok: boolean; summary?: any; error?: string }>;
}

export function SyncLabView({
  snapshot,
  onSaveContextImage,
  onAddRemoteCollection,
  onAddRemoteLink,
  onToggleDeleteItem,
  onToggleDeleteCollection,
  onSyncNow,
}: SyncLabViewProps) {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    sample: (typeof SAMPLE_IMAGES)[number];
  } | null>(null);
  const [imgStatus, setImgStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [compressingId, setCompressingId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [newColName, setNewColName] = useState('');
  const [newColParent, setNewColParent] = useState<string>('');
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkCol, setNewLinkCol] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [syncing, setSyncing] = useState(false);

  const activeCollections = snapshot.collections.filter((c) => !c.deleted_at);
  const linkItems = snapshot.items.filter((i) => i.type === 'link');
  const imageItems = snapshot.items.filter((i) => i.type === 'image');

  async function triggerImageSave(sample: (typeof SAMPLE_IMAGES)[number]) {
    setContextMenu(null);
    setCompressingId(sample.id);
    setImgStatus(null);
    const res = await onSaveContextImage({
      sourceUrl: sample.src,
      filename: sample.filename,
      pageUrl: sample.pageUrl,
      title: sample.title,
    });
    setCompressingId(null);
    if (res.ok) {
      setImgStatus({
        kind: 'success',
        text: `Compressed (${res.dimensions}) and uploaded to media/${res.path}`,
      });
    } else {
      setImgStatus({ kind: 'error', text: res.error || 'Could not upload image.' });
    }
  }

  function handleContextMenu(
    event: MouseEvent<HTMLDivElement>,
    sample: (typeof SAMPLE_IMAGES)[number]
  ) {
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY, sample });
  }

  async function handleCreateCollection(event: FormEvent) {
    event.preventDefault();
    if (!newColName.trim()) return;
    await onAddRemoteCollection(newColName.trim(), newColParent || null);
    setNewColName('');
    setNewColParent('');
    setSyncStatus({
      kind: 'success',
      text: 'Added remote collection in Supabase. Click "Run Incremental Sync" to mirror to Chrome.',
    });
  }

  async function handleCreateLink(event: FormEvent) {
    event.preventDefault();
    if (!newLinkTitle.trim() || !newLinkUrl.trim()) return;
    await onAddRemoteLink(
      newLinkTitle.trim(),
      newLinkUrl.trim(),
      newLinkCol || null,
      ['remote']
    );
    setNewLinkTitle('');
    setNewLinkUrl('');
    setSyncStatus({
      kind: 'success',
      text: 'Added remote link item in Supabase. Click "Run Incremental Sync" to create Chrome bookmark.',
    });
  }

  async function handleRunSync() {
    setSyncing(true);
    setSyncStatus(null);
    const res = await onSyncNow();
    setSyncing(false);
    if (res.ok && res.summary) {
      const s = res.summary;
      setSyncStatus({
        kind: 'success',
        text: `Incremental sync complete: +${s.foldersCreated} folders, -${s.foldersRemoved} folders, +${s.bookmarksCreated} bookmarks, -${s.bookmarksRemoved} bookmarks.`,
      });
    } else {
      setSyncStatus({ kind: 'error', text: res.error || 'Sync failed.' });
    }
  }

  return (
    <div
      className="mx-auto max-w-6xl space-y-8 px-6 py-8"
      onClick={() => contextMenu && setContextMenu(null)}
    >
      {/* Floating Context Menu when right-clicking a sample image */}
      {contextMenu && (
        <div
          role="menu"
          className="fixed z-50 w-56 rounded-2xl border p-1.5 shadow-lg"
          style={{
            top: contextMenu.y,
            left: contextMenu.x,
            backgroundColor: 'var(--md-sys-color-surface-container-high)',
            borderColor: 'var(--md-sys-color-outline-variant)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => triggerImageSave(contextMenu.sample)}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors hover:opacity-85"
            style={{
              backgroundColor: 'var(--md-sys-color-secondary-container)',
              color: 'var(--md-sys-color-on-secondary-container)',
            }}
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>Save image to Hub</span>
          </button>
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Context Menu &amp; Incremental Sync Lab</h1>
        <p
          className="mt-1 text-sm"
          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
        >
          Exercise right-click image compression uploads to the <code className="font-mono text-xs">media</code> bucket and remote Supabase mutations with{' '}
          <code className="font-mono text-xs">deleted_at</code> cleanup.
        </p>
      </div>

      {/* Section 1: Context Menu Image Upload (<= 1600px JPEG/WebP) */}
      <section
        aria-label="Context Menu Image Save Simulator"
        className="m3-surface-low rounded-[28px] border p-6"
        style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
      >
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Right-Click Context Menu: Save image to Hub</h2>
            <p
              className="text-xs"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              Right-click an image (or use the action button) to compress to max 1600px WebP/JPEG,
              upload to <code className="font-mono">media/${'{user_id}'}/${'{timestamp}'}-filename</code>, and insert a{' '}
              <code className="font-mono">type = &apos;image&apos;</code> row.
            </p>
          </div>
          <span
            className="font-mono text-xs tabular-nums"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            {imageItems.length} uploaded media items
          </span>
        </div>

        {imgStatus && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2 rounded-2xl px-4 py-3 text-xs"
            style={{
              backgroundColor:
                imgStatus.kind === 'error'
                  ? 'var(--md-sys-color-error-container)'
                  : 'var(--md-sys-color-success-container)',
              color:
                imgStatus.kind === 'error'
                  ? 'var(--md-sys-color-on-error-container)'
                  : 'var(--md-sys-color-on-success-container)',
            }}
          >
            {imgStatus.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="font-mono">{imgStatus.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {SAMPLE_IMAGES.map((sample) => (
            <div
              key={sample.id}
              onContextMenu={(e) => handleContextMenu(e, sample)}
              className="overflow-hidden rounded-2xl border"
              style={{
                backgroundColor: 'var(--md-sys-color-surface)',
                borderColor: 'var(--md-sys-color-outline-variant)',
              }}
            >
              <div className="aspect-[16/10] w-full overflow-hidden">
                {brokenImages[sample.id] ? (
                  <div
                    className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center"
                    style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
                  >
                    <ImagePlus className="h-6 w-6" aria-hidden="true" />
                    <span className="text-sm font-medium">{sample.title}</span>
                  </div>
                ) : (
                  <img
                    src={sample.src}
                    alt={sample.alt}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenImages((prev) => ({ ...prev, [sample.id]: true }))}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{sample.title}</div>
                  <div
                    className="truncate font-mono text-xs"
                    style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                  >
                    {sample.filename}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerImageSave(sample)}
                  disabled={compressingId !== null}
                  className="m3-btn-tonal inline-flex h-9 shrink-0 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {compressingId === sample.id ? 'Compressing...' : 'Save image to Hub'}
                  </span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Uploaded Media Log */}
        {snapshot.mediaUploads.length > 0 && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    borderColor: 'var(--md-sys-color-outline-variant)',
                    color: 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <th className="py-2 pr-4 font-semibold">Storage Path (media bucket)</th>
                  <th className="py-2 pr-4 font-semibold">Dimensions</th>
                  <th className="py-2 pr-4 font-semibold">Format</th>
                  <th className="py-2 text-right font-semibold">Size</th>
                </tr>
              </thead>
              <tbody
                className="divide-y font-mono tabular-nums"
                style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
              >
                {snapshot.mediaUploads.map((upload) => (
                  <tr key={upload.path}>
                    <td className="py-2 pr-4">{upload.path}</td>
                    <td className="py-2 pr-4">
                      {upload.originalWidth}×{upload.originalHeight} → {upload.width}×{upload.height}
                    </td>
                    <td className="py-2 pr-4">{upload.contentType}</td>
                    <td className="py-2 text-right">{(upload.bytes / 1024).toFixed(1)} KB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Remote Supabase Table Simulator & Soft-Delete */}
      <section
        aria-label="Remote Supabase Tables"
        className="m3-surface-low rounded-[28px] border p-6"
        style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold">Remote Supabase Tables &amp; Incremental Sync</h2>
            <p
              className="text-xs"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              Mutate remote <code className="font-mono">collections</code> or{' '}
              <code className="font-mono">items</code> (including soft-delete{' '}
              <code className="font-mono">deleted_at</code>), then run incremental sync.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunSync}
            disabled={syncing}
            className="m3-btn-filled inline-flex h-10 items-center gap-2 px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Syncing...' : 'Run Incremental Sync'}</span>
          </button>
        </div>

        {syncStatus && (
          <div
            role="status"
            className="mb-5 flex items-start gap-2 rounded-2xl px-4 py-3 text-xs"
            style={{
              backgroundColor:
                syncStatus.kind === 'error'
                  ? 'var(--md-sys-color-error-container)'
                  : 'var(--md-sys-color-success-container)',
              color:
                syncStatus.kind === 'error'
                  ? 'var(--md-sys-color-on-error-container)'
                  : 'var(--md-sys-color-on-success-container)',
            }}
          >
            {syncStatus.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{syncStatus.text}</span>
          </div>
        )}

        {/* Quick Remote Add Forms */}
        <div className="mb-6 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <form
            onSubmit={handleCreateCollection}
            className="flex flex-col justify-between gap-3 rounded-2xl p-4"
            style={{
              backgroundColor: 'var(--md-sys-color-surface)',
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="remote-col-name"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  New Remote Collection
                </label>
                <input
                  id="remote-col-name"
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="e.g. Architecture"
                  className="m3-pill-input h-9 w-full px-3.5 text-xs"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="remote-col-parent"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Parent Folder
                </label>
                <select
                  id="remote-col-parent"
                  value={newColParent}
                  onChange={(e) => setNewColParent(e.target.value)}
                  className="m3-pill-input h-9 w-full px-3 text-xs"
                >
                  <option value="">Root ({snapshot.config.rootFolderName})</option>
                  {activeCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <button
                type="submit"
                className="m3-btn-tonal inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold whitespace-nowrap"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Folder</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={handleCreateLink}
            className="flex flex-col justify-between gap-3 rounded-2xl p-4"
            style={{
              backgroundColor: 'var(--md-sys-color-surface)',
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="remote-link-title"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  New Remote Link
                </label>
                <input
                  id="remote-link-title"
                  type="text"
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder="Title"
                  className="m3-pill-input h-9 w-full px-3.5 text-xs"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="remote-link-url"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  URL
                </label>
                <input
                  id="remote-link-url"
                  type="url"
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="m3-pill-input h-9 w-full px-3.5 font-mono text-xs"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="remote-link-col"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Collection
                </label>
                <select
                  id="remote-link-col"
                  value={newLinkCol}
                  onChange={(e) => setNewLinkCol(e.target.value)}
                  className="m3-pill-input h-9 w-full px-3 text-xs"
                >
                  <option value="">Unsorted</option>
                  {activeCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <button
                type="submit"
                className="m3-btn-tonal inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Link</span>
              </button>
            </div>
          </form>
        </div>

        {/* Tables: Collections & Link Items */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold">
              Supabase collections ({snapshot.collections.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--md-sys-color-outline-variant)',
                      color: 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    <th className="py-2 pr-3 font-semibold">Name</th>
                    <th className="py-2 pr-3 font-semibold">State</th>
                    <th className="py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y"
                  style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
                >
                  {snapshot.collections.map((col) => (
                    <tr key={col.id} className={col.deleted_at ? 'opacity-60' : ''}>
                      <td className="py-2 pr-3 font-medium">
                        {col.name}
                        {col.parent_id ? (
                          <span
                            className="ml-1.5 font-mono text-[11px]"
                            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                          >
                            / child
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {col.deleted_at ? 'deleted_at set' : 'active'}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onToggleDeleteCollection(col.id)}
                          aria-label={
                            col.deleted_at
                              ? `Restore collection ${col.name}`
                              : `Soft delete collection ${col.name}`
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                          style={{
                            color: col.deleted_at
                              ? 'var(--md-sys-color-primary)'
                              : 'var(--md-sys-color-error)',
                          }}
                        >
                          {col.deleted_at ? (
                            <>
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Restore</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Soft Delete</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold">
              Supabase link items ({linkItems.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--md-sys-color-outline-variant)',
                      color: 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    <th className="py-2 pr-3 font-semibold">Bookmark</th>
                    <th className="py-2 pr-3 font-semibold">State</th>
                    <th className="py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y"
                  style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
                >
                  {linkItems.map((item) => (
                    <tr key={item.id} className={item.deleted_at ? 'opacity-60' : ''}>
                      <td className="max-w-[200px] truncate py-2 pr-3 font-medium">
                        {item.title}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {item.deleted_at ? 'deleted_at set' : 'active'}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onToggleDeleteItem(item.id)}
                          aria-label={
                            item.deleted_at
                              ? `Restore item ${item.title}`
                              : `Soft delete item ${item.title}`
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                          style={{
                            color: item.deleted_at
                              ? 'var(--md-sys-color-primary)'
                              : 'var(--md-sys-color-error)',
                          }}
                        >
                          {item.deleted_at ? (
                            <>
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Restore</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Soft Delete</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
