import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  ImagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { RuntimeSnapshot } from '../lib/hubRuntime';

interface SyncLabViewProps {
  snapshot: RuntimeSnapshot;
  onUploadImageFile: (
    file: File,
    title?: string
  ) => Promise<{ ok: boolean; path?: string; dimensions?: string; error?: string }>;
  onAddRemoteCollection: (
    name: string,
    parentId: string | null
  ) => Promise<{ ok: boolean; error?: string }>;
  onAddRemoteLink: (
    title: string,
    url: string,
    collectionId: string | null,
    tags: string[]
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleDeleteItem: (itemId: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleDeleteCollection: (collectionId: string) => Promise<{ ok: boolean; error?: string }>;
  onSyncNow: () => Promise<{ ok: boolean; summary?: any; error?: string }>;
}

export function SyncLabView({
  snapshot,
  onUploadImageFile,
  onAddRemoteCollection,
  onAddRemoteLink,
  onToggleDeleteItem,
  onToggleDeleteCollection,
  onSyncNow,
}: SyncLabViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [imageTitle, setImageTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imgStatus, setImgStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [uploading, setUploading] = useState(false);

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

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    setSelectedFile(file);
    if (file && !imageTitle) {
      setImageTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    setImgStatus(null);
  }

  async function handleImageUploadSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedFile) {
      setImgStatus({ kind: 'error', text: 'Select an image file to compress and upload.' });
      return;
    }

    if (!selectedFile.type.startsWith('image/')) {
      setImgStatus({ kind: 'error', text: 'Select a valid image file (PNG, JPG, WebP, or GIF).' });
      return;
    }

    setUploading(true);
    setImgStatus(null);
    const res = await onUploadImageFile(selectedFile, imageTitle);
    setUploading(false);

    if (res.ok) {
      setSelectedFile(null);
      setImageTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setImgStatus({
        kind: 'success',
        text: `Compressed (${res.dimensions}) and uploaded to media/${res.path}`,
      });
    } else {
      setImgStatus({ kind: 'error', text: res.error || 'Could not upload image.' });
    }
  }

  async function handleCreateCollection(event: FormEvent) {
    event.preventDefault();
    if (!newColName.trim()) {
      setSyncStatus({ kind: 'error', text: 'Enter a collection name first.' });
      return;
    }
    setSyncStatus(null);
    const res = await onAddRemoteCollection(newColName.trim(), newColParent || null);
    if (res.ok) {
      setNewColName('');
      setNewColParent('');
      setSyncStatus({
        kind: 'success',
        text: 'Created collection in Supabase. Run Incremental Sync to mirror it into Chrome Bookmarks.',
      });
    } else {
      setSyncStatus({ kind: 'error', text: res.error || 'Could not create collection.' });
    }
  }

  async function handleCreateLink(event: FormEvent) {
    event.preventDefault();
    if (!newLinkTitle.trim() || !newLinkUrl.trim()) {
      setSyncStatus({ kind: 'error', text: 'Enter both a link title and URL.' });
      return;
    }
    try {
      const parsed = new URL(newLinkUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setSyncStatus({ kind: 'error', text: 'Enter a valid URL starting with https:// or http://.' });
        return;
      }
    } catch {
      setSyncStatus({ kind: 'error', text: 'Enter a valid URL starting with https:// or http://.' });
      return;
    }

    setSyncStatus(null);
    const res = await onAddRemoteLink(
      newLinkTitle.trim(),
      newLinkUrl.trim(),
      newLinkCol || null,
      []
    );
    if (res.ok) {
      setNewLinkTitle('');
      setNewLinkUrl('');
      setSyncStatus({
        kind: 'success',
        text: 'Created link item in Supabase. Run Incremental Sync to add it to Chrome Bookmarks.',
      });
    } else {
      setSyncStatus({ kind: 'error', text: res.error || 'Could not create link.' });
    }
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

  async function handleToggleCol(id: string) {
    const res = await onToggleDeleteCollection(id);
    if (!res.ok) {
      setSyncStatus({ kind: 'error', text: res.error || 'Failed to update collection.' });
    }
  }

  async function handleToggleItem(id: string) {
    const res = await onToggleDeleteItem(id);
    if (!res.ok) {
      setSyncStatus({ kind: 'error', text: res.error || 'Failed to update item.' });
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <div className="max-w-2xl">
        <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
          Media Upload and Supabase Sync
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Compress images to 1600px WebP or JPEG for your Supabase{' '}
          <code className="font-mono text-xs">media</code> bucket and manage live{' '}
          <code className="font-mono text-xs">collections</code> and{' '}
          <code className="font-mono text-xs">items</code> records.
        </p>
      </div>

      {/* Section 1: Real Image Compression & Upload */}
      <section aria-label="Media Bucket Image Uploader" className="ds-panel overflow-hidden rounded-2xl">
        <div
          className="flex flex-wrap items-baseline justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight">
              Upload Image to Supabase Media Bucket
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Scales images to 1600px max edge, uploads to{' '}
              <code className="font-mono">media/${'{user_id}'}/${'{timestamp}'}-filename</code>, and
              inserts a <code className="font-mono">type = &apos;image&apos;</code> item row.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {imageItems.length} media items
          </span>
        </div>

        <div className="p-5">
          {imgStatus && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor:
                  imgStatus.kind === 'error' ? 'var(--status-error-bg)' : 'var(--status-success-bg)',
                borderColor:
                  imgStatus.kind === 'error'
                    ? 'var(--status-error-border)'
                    : 'var(--status-success-border)',
                color:
                  imgStatus.kind === 'error' ? 'var(--status-error-fg)' : 'var(--status-success-fg)',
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

          <form
            onSubmit={handleImageUploadSubmit}
            noValidate
            className="grid grid-cols-1 items-end gap-4 md:grid-cols-[1fr_1fr_auto]"
          >
            <div>
              <label
                htmlFor="media-file-input"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Image File (PNG, JPG, WebP)
              </label>
              <input
                ref={fileInputRef}
                id="media-file-input"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="ds-input block h-10 w-full px-3 py-2 text-xs file:mr-3 file:border-0 file:bg-transparent file:text-xs file:font-semibold"
              />
            </div>

            <div>
              <label
                htmlFor="media-title-input"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Item Title (optional)
              </label>
              <input
                id="media-title-input"
                type="text"
                value={imageTitle}
                onChange={(e) => setImageTitle(e.target.value)}
                placeholder="Reference caption"
                className="ds-input h-10 w-full px-3 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="ds-btn-primary inline-flex min-h-11 items-center justify-center gap-2 px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60 sm:h-10 sm:min-h-0"
            >
              {uploading ? (
                <>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Compressing...</span>
                </>
              ) : (
                <>
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Compress and Upload</span>
                </>
              )}
            </button>
          </form>

          {selectedFile && (
            <div
              className="mt-3 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>Selected: {selectedFile.name}</span>
              <span aria-hidden="true">·</span>
              <span>{(selectedFile.size / 1024).toFixed(1)} KB</span>
              <span aria-hidden="true">·</span>
              <span>{selectedFile.type || 'image'}</span>
            </div>
          )}
        </div>

        {snapshot.mediaUploads.length > 0 && (
          <div
            className="overflow-x-auto border-t px-5 py-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <th className="py-2.5 pr-4 font-medium">Storage Path (media bucket)</th>
                  <th className="py-2.5 pr-4 font-medium">Dimensions</th>
                  <th className="py-2.5 pr-4 font-medium">Format</th>
                  <th className="py-2.5 text-right font-medium">Size</th>
                </tr>
              </thead>
              <tbody
                className="divide-y font-mono tabular-nums"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {snapshot.mediaUploads.map((upload) => (
                  <tr
                    key={upload.path}
                    className="transition-colors hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <td className="py-2.5 pr-4">{upload.path}</td>
                    <td className="py-2.5 pr-4">
                      {upload.originalWidth}x{upload.originalHeight} to {upload.width}x
                      {upload.height}
                    </td>
                    <td className="py-2.5 pr-4">{upload.contentType}</td>
                    <td className="py-2.5 text-right">{(upload.bytes / 1024).toFixed(1)} KB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Live Supabase Tables & Incremental Sync */}
      <section aria-label="Supabase Collections and Items" className="ds-panel overflow-hidden rounded-2xl">
        <div
          className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight">
              Supabase Tables and Incremental Sync
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Create or soft-delete rows in <code className="font-mono">collections</code> and{' '}
              <code className="font-mono">items</code>, then run incremental sync.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunSync}
            disabled={syncing}
            className="ds-btn-primary inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60 sm:h-9 sm:min-h-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Syncing...' : 'Run Incremental Sync'}</span>
          </button>
        </div>

        {syncStatus && (
          <div className="px-5 pt-4">
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor:
                  syncStatus.kind === 'error'
                    ? 'var(--status-error-bg)'
                    : 'var(--status-success-bg)',
                borderColor:
                  syncStatus.kind === 'error'
                    ? 'var(--status-error-border)'
                    : 'var(--status-success-border)',
                color:
                  syncStatus.kind === 'error'
                    ? 'var(--status-error-fg)'
                    : 'var(--status-success-fg)',
              }}
            >
              {syncStatus.kind === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{syncStatus.text}</span>
            </div>
          </div>
        )}

        {/* Quick Add Forms Separated by Hairlines */}
        <div
          className="grid grid-cols-1 divide-y border-b lg:grid-cols-2 lg:divide-x lg:divide-y-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-subtle)',
          }}
        >
          <form
            onSubmit={handleCreateCollection}
            noValidate
            className="flex flex-col justify-between gap-3.5 p-5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="remote-col-name"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  New Collection
                </label>
                <input
                  id="remote-col-name"
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Collection name"
                  className="ds-input h-10 w-full px-3 text-xs sm:h-9"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="remote-col-parent"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Parent Folder
                </label>
                <select
                  id="remote-col-parent"
                  value={newColParent}
                  onChange={(e) => setNewColParent(e.target.value)}
                  className="ds-input h-10 w-full px-3 text-xs sm:h-9"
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
                className="ds-btn-secondary inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-medium whitespace-nowrap sm:h-8 sm:min-h-0"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Collection</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={handleCreateLink}
            noValidate
            className="flex flex-col justify-between gap-3.5 p-5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="remote-link-title"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  New Link
                </label>
                <input
                  id="remote-link-title"
                  type="text"
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder="Title"
                  className="ds-input h-10 w-full px-3 text-xs sm:h-9"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="remote-link-url"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  URL
                </label>
                <input
                  id="remote-link-url"
                  type="url"
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="ds-input h-10 w-full px-3 font-mono text-xs sm:h-9"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="remote-link-col"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Collection
                </label>
                <select
                  id="remote-link-col"
                  value={newLinkCol}
                  onChange={(e) => setNewLinkCol(e.target.value)}
                  className="ds-input h-10 w-full px-3 text-xs sm:h-9"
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
                className="ds-btn-secondary inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-medium whitespace-nowrap sm:h-8 sm:min-h-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Link</span>
              </button>
            </div>
          </form>
        </div>

        {/* Tables: Collections & Link Items */}
        <div className="grid grid-cols-1 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="p-5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold">Supabase collections</h3>
              <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {snapshot.collections.length} rows
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <th className="py-2 pr-3 font-medium">Name</th>
                    <th className="py-2 pr-3 font-medium">State</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {snapshot.collections.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-6 text-center"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        No collections loaded yet. Sign in via Options and run Sync Now.
                      </td>
                    </tr>
                  ) : (
                    snapshot.collections.map((col) => (
                      <tr
                        key={col.id}
                        className={`transition-colors hover:bg-[var(--bg-surface-subtle)] ${
                          col.deleted_at ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-medium">
                          {col.name}
                          {col.parent_id ? (
                            <span
                              className="ml-1.5 font-mono text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              / child
                            </span>
                          ) : null}
                        </td>
                        <td
                          className="py-2.5 pr-3 font-mono text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {col.deleted_at ? 'deleted_at set' : 'active'}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleCol(col.id)}
                            aria-label={
                              col.deleted_at
                                ? `Restore collection ${col.name}`
                                : `Soft delete collection ${col.name}`
                            }
                            className="inline-flex min-h-11 items-center gap-1 text-xs font-medium hover:underline sm:min-h-0"
                            style={{
                              color: col.deleted_at
                                ? 'var(--accent-text)'
                                : 'var(--status-error-fg)',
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold">Supabase link items</h3>
              <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {linkItems.length} rows
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <th className="py-2 pr-3 font-medium">Bookmark</th>
                    <th className="py-2 pr-3 font-medium">State</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {linkItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-6 text-center"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        No synced link items yet. Save a bookmark or run Sync Now after signing in.
                      </td>
                    </tr>
                  ) : (
                    linkItems.map((item) => (
                      <tr
                        key={item.id}
                        className={`transition-colors hover:bg-[var(--bg-surface-subtle)] ${
                          item.deleted_at ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="max-w-[200px] truncate py-2.5 pr-3 font-medium">
                          {item.title}
                        </td>
                        <td
                          className="py-2.5 pr-3 font-mono text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {item.deleted_at ? 'deleted_at set' : 'active'}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleItem(item.id)}
                            aria-label={
                              item.deleted_at
                                ? `Restore item ${item.title}`
                                : `Soft delete item ${item.title}`
                            }
                            className="inline-flex min-h-11 items-center gap-1 text-xs font-medium hover:underline sm:min-h-0"
                            style={{
                              color: item.deleted_at
                                ? 'var(--accent-text)'
                                : 'var(--status-error-fg)',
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
