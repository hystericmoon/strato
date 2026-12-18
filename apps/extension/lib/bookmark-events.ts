/**
 * Chrome -> Supabase: push edits made under the Strato root folder.
 *
 * Echo-loop guard: events caused by our own sync writes are recognised, not
 * suppressed by a flag. Every mirrored node has a snapshot of what we last wrote
 * (title/url/parent). An event is only pushed when the live node differs from
 * that snapshot, and all handlers run on the same serialised chain as sync, so by
 * the time an echo event is handled the sync has already recorded its snapshot.
 */
import { Mirror } from './mirror';
import { getNode, runExclusive, type SyncContext } from './sync-engine';
import type { NodeSnap } from './storage';
import type { BookmarkNode } from './types';
import { errorMessage, validateHttpUrl } from './util';

type Ctx = SyncContext;

async function isUnderRoot(ctx: Ctx, rootId: string, parentId: string | undefined): Promise<boolean> {
  let current = parentId;
  for (let depth = 0; current && depth < 64; depth++) {
    if (current === rootId) return true;
    current = (await getNode(ctx.bookmarks, current))?.parentId;
  }
  return false;
}

/** Supabase collection id for a Chrome parent folder (null = root/unsorted). */
function remoteParentOf(mirror: Mirror, rootId: string, parentChromeId: string | undefined): string | null {
  if (!parentChromeId || parentChromeId === rootId) return null;
  const snap = mirror.get(parentChromeId);
  return snap?.kind === 'collection' ? snap.id : null;
}

async function withMirror(ctx: Ctx, owner: string, fn: (mirror: Mirror, rootId: string) => Promise<void>): Promise<void> {
  await runExclusive(ctx, owner, async () => {
    try {
      if (!(await ctx.api.isSignedIn())) return;
      const state = await ctx.storage.getSyncState();
      if (!state.root_folder_id) return;
      const mirror = new Mirror(state.nodes);
      try {
        await fn(mirror, state.root_folder_id);
      } finally {
        // Persist whatever was mapped, even if a later step failed.
        await ctx.storage.setSyncState({ nodes: mirror.toRecord() });
      }
    } catch (err) {
      await ctx.storage.setSyncState({ last_error: `Could not push bookmark change: ${errorMessage(err)}` });
    }
  });
}

async function pushNode(ctx: Ctx, mirror: Mirror, rootId: string, node: BookmarkNode): Promise<void> {
  if (mirror.get(node.id)) return;
  const parentId = node.parentId ?? rootId;
  const remoteParent = remoteParentOf(mirror, rootId, parentId);
  if (!node.url) {
    const title = (node.title || 'Untitled folder').slice(0, 120);
    const col = await ctx.api.createCollection({ name: title, parent_id: remoteParent });
    mirror.set(node.id, { kind: 'collection', id: col.id, title: node.title, parentId, remoteParent });
    for (const child of node.children ?? []) await pushNode(ctx, mirror, rootId, child);
    return;
  }
  const url = validateHttpUrl(node.url);
  if (!url) return;
  const item = await ctx.api.createItem({
    type: 'link',
    title: (node.title || url).slice(0, 500),
    url,
    collection_id: remoteParent,
    tags: [],
    source: 'extension',
  });
  mirror.set(node.id, { kind: 'item', id: item.id, title: node.title, url, parentId, remoteParent });
}

async function pushSubtree(ctx: Ctx, mirror: Mirror, rootId: string, id: string): Promise<void> {
  const [tree] = await ctx.bookmarks.getSubTree(id).catch(() => [] as BookmarkNode[]);
  if (tree) await pushNode(ctx, mirror, rootId, tree);
}

async function softDeleteSnap(ctx: Ctx, mirror: Mirror, chromeId: string, snap: NodeSnap): Promise<void> {
  if (snap.kind === 'item') await ctx.api.softDeleteItem(snap.id);
  else await ctx.api.softDeleteCollection(snap.id);
  mirror.delete(chromeId);
}

/**
 * Mapped chrome ids in a removed/moved subtree, descendants before ancestors so items are
 * deleted before their collection. Uses the node tree when Chrome supplies it and falls back
 * to the snapshots' parent links.
 */
function collectMapped(mirror: Mirror, node: BookmarkNode): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string, children: BookmarkNode[] | undefined) => {
    if (seen.has(id)) return;
    seen.add(id);
    const known = new Map((children ?? []).map((c) => [c.id, c]));
    for (const [chromeId, snap] of mirror.entries()) {
      if (snap.parentId === id && !known.has(chromeId)) known.set(chromeId, { id: chromeId } as BookmarkNode);
    }
    for (const child of known.values()) visit(child.id, child.children);
    if (mirror.get(id)) out.push(id);
  };
  visit(node.id, node.children);
  return out;
}

export function onBookmarkCreated(ctx: Ctx, id: string): Promise<void> {
  return withMirror(ctx, 'bookmark-created', async (mirror, rootId) => {
    if (mirror.get(id)) return; // our own write
    const node = await getNode(ctx.bookmarks, id);
    if (!node || !(await isUnderRoot(ctx, rootId, node.parentId))) return;
    await pushSubtree(ctx, mirror, rootId, id);
  });
}

export function onBookmarkChanged(ctx: Ctx, id: string): Promise<void> {
  return withMirror(ctx, 'bookmark-changed', async (mirror) => {
    const snap = mirror.get(id);
    if (!snap) return;
    const node = await getNode(ctx.bookmarks, id);
    if (!node) return;
    if (node.title === snap.title && (node.url ?? undefined) === snap.url) return; // echo
    if (snap.kind === 'collection') {
      if (!node.title.trim()) return;
      await ctx.api.updateCollection(snap.id, { name: node.title.slice(0, 120) });
      mirror.set(id, { ...snap, title: node.title });
    } else {
      const url = validateHttpUrl(node.url);
      if (!url) return;
      await ctx.api.updateItem(snap.id, { title: (node.title || url).slice(0, 500), url });
      mirror.set(id, { ...snap, title: node.title, url });
    }
  });
}

export function onBookmarkMoved(ctx: Ctx, id: string): Promise<void> {
  return withMirror(ctx, 'bookmark-moved', async (mirror, rootId) => {
    const node = await getNode(ctx.bookmarks, id);
    if (!node) return;
    const underRoot = await isUnderRoot(ctx, rootId, node.parentId);
    const snap = mirror.get(id);

    if (!snap) {
      if (underRoot) await pushSubtree(ctx, mirror, rootId, id); // dragged in from elsewhere
      return;
    }
    if (snap.parentId === node.parentId) return; // echo (or reorder within the same folder)

    if (!underRoot) {
      // Dragged out of the Strato folder: stop mirroring it, like a delete.
      const [tree] = await ctx.bookmarks.getSubTree(id).catch(() => [] as BookmarkNode[]);
      for (const chromeId of tree ? collectMapped(mirror, tree) : [id]) {
        const s = mirror.get(chromeId);
        if (s) await softDeleteSnap(ctx, mirror, chromeId, s);
      }
      return;
    }
    const remoteParent = remoteParentOf(mirror, rootId, node.parentId);
    if (snap.kind === 'item') await ctx.api.updateItem(snap.id, { collection_id: remoteParent });
    else await ctx.api.updateCollection(snap.id, { parent_id: remoteParent });
    mirror.set(id, { ...snap, parentId: node.parentId ?? rootId, remoteParent });
  });
}

export function onBookmarkRemoved(ctx: Ctx, id: string, removed: BookmarkNode | undefined): Promise<void> {
  return withMirror(ctx, 'bookmark-removed', async (mirror) => {
    const ids = removed ? collectMapped(mirror, removed) : mirror.get(id) ? [id] : [];
    for (const chromeId of ids) {
      const snap = mirror.get(chromeId);
      if (snap) await softDeleteSnap(ctx, mirror, chromeId, snap);
    }
  });
}
