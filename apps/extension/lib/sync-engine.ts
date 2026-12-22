/**
 * Two-way sync between Supabase (`collections`, link `items`) and a managed
 * Chrome bookmarks folder. Dependencies are injected so the same code runs in
 * the service worker and in unit tests.
 *
 * Pull: rev cursor contract from @strato/shared (`rev > cursor`, order by rev,
 * pages of SYNC_PAGE_SIZE, persist max rev). Push: see bookmark-events.ts.
 */
import { ITEM_NOTE_MAX_LENGTH, SYNC_PAGE_SIZE, type Collection, type Item } from '@strato/shared';
import { Mirror } from './mirror';
import { serialize } from './mutex';
import { addRecentCollection } from './popup-state';
import type { CachedCollection, Storage, SyncState, SyncSummary } from './storage';
import type { BookmarkNode, BookmarksApi, StratoApi } from './types';
import { errorMessage, parseTagsInput, validateHttpUrl } from './util';

export const BOOKMARKS_BAR_ID = '1';

export interface SyncContext {
  storage: Storage;
  bookmarks: BookmarksApi;
  api: StratoApi;
  now?: () => Date;
}

export type ExclusiveResult<T> = { skipped: false; value: T } | { skipped: true };

/** In-memory chain + storage lock with TTL. */
export function runExclusive<T>(ctx: SyncContext, owner: string, fn: () => Promise<T>): Promise<ExclusiveResult<T>> {
  return serialize(async () => {
    const token = await ctx.storage.acquireLock(owner, (ctx.now?.() ?? new Date()).getTime());
    if (!token) return { skipped: true } as const;
    try {
      return { skipped: false, value: await fn() } as const;
    } finally {
      await ctx.storage.releaseLock(token);
    }
  });
}

export async function getNode(bookmarks: BookmarksApi, id: string | undefined | null): Promise<BookmarkNode | null> {
  if (!id) return null;
  try {
    return (await bookmarks.get(id))?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function ensureRootFolder(ctx: SyncContext): Promise<string> {
  const config = await ctx.storage.getConfig();
  const state = await ctx.storage.getSyncState();
  const title = config.rootFolderName;

  const existing = await getNode(ctx.bookmarks, state.root_folder_id);
  if (existing && !existing.url) {
    if (existing.title !== title) await ctx.bookmarks.update(existing.id, { title });
    return existing.id;
  }
  const bar = await ctx.bookmarks.getChildren(BOOKMARKS_BAR_ID);
  const match = bar.find((child) => !child.url && child.title === title);
  const id = match?.id ?? (await ctx.bookmarks.create({ parentId: BOOKMARKS_BAR_ID, title })).id;
  await ctx.storage.setSyncState({ root_folder_id: id });
  return id;
}

/** Parents before children. Anything whose parent is outside the list keeps its position. */
export function sortCollectionsTopologically<T extends { id: string; parent_id: string | null }>(collections: T[]): T[] {
  const byId = new Map(collections.map((c) => [c.id, c]));
  const done = new Set<string>();
  const visiting = new Set<string>();
  const out: T[] = [];
  const visit = (col: T) => {
    if (done.has(col.id) || visiting.has(col.id)) return;
    visiting.add(col.id);
    const parent = col.parent_id ? byId.get(col.parent_id) : undefined;
    if (parent) visit(parent);
    visiting.delete(col.id);
    done.add(col.id);
    out.push(col);
  };
  collections.forEach(visit);
  return out;
}

const emptyCounters = () => ({
  foldersCreated: 0,
  foldersUpdated: 0,
  foldersRemoved: 0,
  bookmarksCreated: 0,
  bookmarksUpdated: 0,
  bookmarksRemoved: 0,
});
type Counters = ReturnType<typeof emptyCounters>;

/** Wipe the mirror when a different account signs in; the folder holds the previous user's data. */
async function ensureAccount(ctx: SyncContext, state: SyncState): Promise<SyncState> {
  const userId = await ctx.api.getUserId();
  if (state.user_id === userId) return state;
  if (state.root_folder_id && state.user_id) {
    if (await getNode(ctx.bookmarks, state.root_folder_id)) await ctx.bookmarks.removeTree(state.root_folder_id);
  }
  await ctx.storage.resetSyncState();
  return ctx.storage.setSyncState({ user_id: userId });
}

async function safeMove(ctx: SyncContext, chromeId: string, parentId: string): Promise<boolean> {
  try {
    await ctx.bookmarks.move(chromeId, { parentId });
    return true;
  } catch {
    return false;
  }
}

async function applyCollection(
  ctx: SyncContext,
  mirror: Mirror,
  rootId: string,
  cache: Map<string, CachedCollection>,
  col: Collection,
  counters: Counters,
): Promise<void> {
  const folderId = mirror.chromeIdOf('collection', col.id);

  if (col.deleted_at) {
    cache.delete(col.id);
    if (!folderId) return;
    if (await getNode(ctx.bookmarks, folderId)) {
      // The server releases a deleted collection's items and sub-collections to the
      // top level, so keep them: move children to root, then drop the empty folder.
      for (const child of await ctx.bookmarks.getChildren(folderId)) {
        if (await safeMove(ctx, child.id, rootId)) {
          const snap = mirror.get(child.id);
          if (snap) mirror.set(child.id, { ...snap, parentId: rootId, remoteParent: null });
        }
      }
      await ctx.bookmarks.remove(folderId);
      counters.foldersRemoved += 1;
    }
    mirror.delete(folderId);
    return;
  }

  cache.set(col.id, { id: col.id, name: col.name, parent_id: col.parent_id });
  const parentChrome = col.parent_id ? mirror.chromeIdOf('collection', col.parent_id) : undefined;
  const targetParent = parentChrome ?? rootId;
  const existing = await getNode(ctx.bookmarks, folderId);

  if (existing && !existing.url) {
    let changed = false;
    if (existing.title !== col.name) {
      await ctx.bookmarks.update(existing.id, { title: col.name });
      changed = true;
    }
    if (existing.parentId !== targetParent) {
      await ctx.bookmarks.move(existing.id, { parentId: targetParent });
      changed = true;
    }
    if (changed) counters.foldersUpdated += 1;
    mirror.set(existing.id, { kind: 'collection', id: col.id, title: col.name, parentId: targetParent, remoteParent: col.parent_id });
  } else {
    const created = await ctx.bookmarks.create({ parentId: targetParent, title: col.name });
    mirror.set(created.id, { kind: 'collection', id: col.id, title: col.name, parentId: targetParent, remoteParent: col.parent_id });
    counters.foldersCreated += 1;
  }
}

async function applyItem(ctx: SyncContext, mirror: Mirror, rootId: string, item: Item, counters: Counters): Promise<void> {
  const bookmarkId = mirror.chromeIdOf('item', item.id);

  if (item.deleted_at) {
    if (!bookmarkId) return;
    if (await getNode(ctx.bookmarks, bookmarkId)) {
      await ctx.bookmarks.remove(bookmarkId);
      counters.bookmarksRemoved += 1;
    }
    mirror.delete(bookmarkId);
    return;
  }

  const url = validateHttpUrl(item.url);
  if (!url) return;
  const title = item.title || url;
  const folder = item.collection_id ? mirror.chromeIdOf('collection', item.collection_id) : undefined;
  const targetParent = folder ?? rootId;
  const existing = await getNode(ctx.bookmarks, bookmarkId);

  if (existing && existing.url !== undefined) {
    let changed = false;
    if (existing.title !== title || existing.url !== url) {
      await ctx.bookmarks.update(existing.id, { title, url });
      changed = true;
    }
    if (existing.parentId !== targetParent) {
      await ctx.bookmarks.move(existing.id, { parentId: targetParent });
      changed = true;
    }
    if (changed) counters.bookmarksUpdated += 1;
    mirror.set(existing.id, { kind: 'item', id: item.id, title, url, parentId: targetParent, remoteParent: item.collection_id });
  } else {
    const created = await ctx.bookmarks.create({ parentId: targetParent, title, url });
    mirror.set(created.id, { kind: 'item', id: item.id, title, url, parentId: targetParent, remoteParent: item.collection_id });
    counters.bookmarksCreated += 1;
  }
}

/** Parents/collections that arrived after their children: move nodes to where the server says they belong. */
async function fixupParents(ctx: SyncContext, mirror: Mirror, rootId: string): Promise<void> {
  for (const [chromeId, snap] of mirror.entries()) {
    const desired = snap.remoteParent ? mirror.chromeIdOf('collection', snap.remoteParent) : rootId;
    if (!desired || desired === snap.parentId) continue;
    if (await safeMove(ctx, chromeId, desired)) mirror.set(chromeId, { ...snap, parentId: desired });
  }
}

export interface SyncResult {
  ok: boolean;
  skipped?: boolean;
  summary?: SyncSummary;
  error?: string;
  reason?: string;
}

export async function runIncrementalSync(ctx: SyncContext, owner = 'sync'): Promise<SyncResult> {
  const result = await runExclusive(ctx, owner, async (): Promise<SyncResult> => {
    try {
      if (!(await ctx.api.isSignedIn())) throw new Error('Not signed in. Sign in from the options page.');
      let state = await ensureAccount(ctx, await ctx.storage.getSyncState());
      const rootId = await ensureRootFolder(ctx);
      const mirror = new Mirror(state.nodes);
      const cache = new Map(state.collections_cache.map((c) => [c.id, c]));
      const counters = emptyCounters();
      const cursors = { ...state.cursors };

      const persist = async () => {
        state = await ctx.storage.setSyncState({
          root_folder_id: rootId,
          cursors: { ...cursors },
          nodes: mirror.toRecord(),
          collections_cache: [...cache.values()],
        });
      };

      for (;;) {
        const page = await ctx.api.fetchCollectionsSince(cursors.collections, SYNC_PAGE_SIZE);
        for (const col of sortCollectionsTopologically(page)) await applyCollection(ctx, mirror, rootId, cache, col, counters);
        if (page.length) cursors.collections = Math.max(cursors.collections, ...page.map((c) => c.rev));
        await persist();
        if (page.length < SYNC_PAGE_SIZE) break;
      }

      for (;;) {
        const page = await ctx.api.fetchLinkItemsSince(cursors.items, SYNC_PAGE_SIZE);
        for (const item of page) await applyItem(ctx, mirror, rootId, item, counters);
        if (page.length) cursors.items = Math.max(cursors.items, ...page.map((i) => i.rev));
        await persist();
        if (page.length < SYNC_PAGE_SIZE) break;
      }

      await fixupParents(ctx, mirror, rootId);

      const summary: SyncSummary = { ...counters, syncedAt: (ctx.now?.() ?? new Date()).toISOString() };
      await persist();
      await ctx.storage.setSyncState({ last_synced_at: summary.syncedAt, last_error: null, last_summary: summary });
      return { ok: true, summary };
    } catch (err) {
      const message = errorMessage(err);
      await ctx.storage.setSyncState({ last_error: message });
      return { ok: false, error: message };
    }
  });
  return result.skipped ? { ok: false, skipped: true, reason: 'Sync already in progress.' } : result.value;
}

export interface SavePayload {
  title?: string;
  url?: string;
  note?: string;
  collection_id?: string | null;
  tags?: string | string[];
}

export async function saveCurrentTab(ctx: SyncContext, payload: SavePayload, owner = 'save-tab') {
  const url = validateHttpUrl(payload.url);
  if (!url) throw new Error('Enter a valid http:// or https:// URL.');
  const title = String(payload.title ?? '').trim();
  const note = String(payload.note ?? '').trim().slice(0, ITEM_NOTE_MAX_LENGTH) || null;
  const collectionId = payload.collection_id || null;

  const result = await runExclusive(ctx, owner, async () => {
    const rootId = await ensureRootFolder(ctx);
    const item = await ctx.api.createItem({
      type: 'link',
      title: (title || url).slice(0, 500),
      url,
      note,
      collection_id: collectionId,
      tags: parseTagsInput(payload.tags),
      source: 'extension',
    });
    const state = await ctx.storage.getSyncState();
    const mirror = new Mirror(state.nodes);
    const parentId = (collectionId && mirror.chromeIdOf('collection', collectionId)) || rootId;
    const bookmark = await ctx.bookmarks.create({ parentId, title: item.title || url, url: item.url || url });
    mirror.set(bookmark.id, {
      kind: 'item',
      id: item.id,
      title: item.title || url,
      url: item.url || url,
      parentId,
      remoteParent: collectionId,
    });
    await ctx.storage.setSyncState({
      nodes: mirror.toRecord(),
      last_error: null,
      last_collection_id: collectionId,
      recent_collection_ids: addRecentCollection(state.recent_collection_ids, collectionId),
    });
    return item;
  });
  if (result.skipped) throw new Error('Another sync operation is running. Try again in a moment.');
  return { ok: true as const, item: result.value };
}

/** Upload Chrome bookmarks that live outside the Strato folder as collections/items (tag `imported`). */
export async function importChromeBookmarks(ctx: SyncContext, owner = 'import') {
  const result = await runExclusive(ctx, owner, async () => {
    try {
      if (!(await ctx.api.isSignedIn())) throw new Error('Not signed in. Sign in from the options page.');
      await ensureAccount(ctx, await ctx.storage.getSyncState());
      const rootId = await ensureRootFolder(ctx);
      const state = await ctx.storage.getSyncState();
      const mirror = new Mirror(state.nodes);
      let importedCollections = 0;
      let importedBookmarks = 0;

      const walk = async (chromeFolderId: string, collectionId: string | null) => {
        for (const node of await ctx.bookmarks.getChildren(chromeFolderId)) {
          if (node.id === rootId) continue;
          if (!node.url) {
            let id = mirror.get(node.id)?.kind === 'collection' ? mirror.get(node.id)!.id : undefined;
            if (!id) {
              const title = (node.title || 'Untitled folder').slice(0, 120);
              const col = await ctx.api.createCollection({ name: title, parent_id: collectionId });
              id = col.id;
              mirror.set(node.id, { kind: 'collection', id, title: node.title, parentId: chromeFolderId, remoteParent: collectionId });
              importedCollections += 1;
            }
            await walk(node.id, id);
          } else if (!mirror.get(node.id)) {
            const url = validateHttpUrl(node.url);
            if (!url) continue;
            const item = await ctx.api.createItem({
              type: 'link',
              title: (node.title || url).slice(0, 500),
              url,
              collection_id: collectionId,
              tags: ['imported'],
              source: 'extension',
            });
            mirror.set(node.id, { kind: 'item', id: item.id, title: node.title, url, parentId: chromeFolderId, remoteParent: collectionId });
            importedBookmarks += 1;
          }
        }
      };
      await walk(BOOKMARKS_BAR_ID, null);
      await ctx.storage.setSyncState({ nodes: mirror.toRecord(), last_error: null });
      return { ok: true as const, importedCollections, importedBookmarks };
    } catch (err) {
      const message = errorMessage(err);
      await ctx.storage.setSyncState({ last_error: message });
      return { ok: false as const, error: message };
    }
  });
  return result.skipped ? { ok: false as const, error: 'Sync already in progress.' } : result.value;
}
