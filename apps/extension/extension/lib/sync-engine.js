/**
 * Core MV3 Sync Engine between Supabase (`collections`, `items`) and Chrome Bookmarks.
 * Dependency-injected so it runs identically in background.js and unit tests.
 */

export const BOOKMARKS_BAR_ID = '1';

export function validateHttpUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function sortCollectionsTopologically(collections) {
  const byId = new Map();
  for (const col of collections) {
    byId.set(col.id, col);
  }

  const visited = new Set();
  const visiting = new Set();
  const sorted = [];

  function visit(col) {
    if (!col || visited.has(col.id)) return;
    if (visiting.has(col.id)) return; // Break any malformed parent cycle safely
    visiting.add(col.id);
    if (col.parent_id && byId.has(col.parent_id)) {
      visit(byId.get(col.parent_id));
    }
    visiting.delete(col.id);
    visited.add(col.id);
    sorted.push(col);
  }

  for (const col of collections) {
    visit(col);
  }
  return sorted;
}

export function parseTagsInput(raw) {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((t) => String(t).trim()).filter(Boolean)));
  }
  return Array.from(
    new Set(
      String(raw || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
}

async function bookmarkNodeExists(bookmarksApi, id) {
  if (!id) return null;
  try {
    const nodes = await bookmarksApi.get(id);
    return nodes?.[0] || null;
  } catch {
    return null;
  }
}

export async function ensureManagedRootFolder({ bookmarksApi, storage, rootFolderName = 'Strato Sphere' }) {
  const state = await storage.getSyncState();
  const desiredTitle = (rootFolderName || 'Strato Sphere').trim() || 'Strato Sphere';

  if (state.root_folder_id) {
    const existing = await bookmarkNodeExists(bookmarksApi, state.root_folder_id);
    if (existing && !existing.url) {
      if (existing.title !== desiredTitle) {
        await bookmarksApi.update(existing.id, { title: desiredTitle });
      }
      return existing.id;
    }
  }

  const barChildren = await bookmarksApi.getChildren(BOOKMARKS_BAR_ID);
  const matching = barChildren.find((child) => !child.url && child.title === desiredTitle);
  if (matching) {
    await storage.setSyncState({ root_folder_id: matching.id });
    return matching.id;
  }

  const created = await bookmarksApi.create({
    parentId: BOOKMARKS_BAR_ID,
    title: desiredTitle,
  });
  await storage.setSyncState({ root_folder_id: created.id });
  return created.id;
}

export async function runIncrementalSync({
  storage,
  bookmarksApi,
  supabaseApi,
  now = () => new Date(),
  owner = 'sync-engine',
}) {
  const locked = await storage.acquireSyncLock(owner, now().getTime());
  if (!locked) {
    return {
      ok: false,
      skipped: true,
      reason: 'Sync already in progress.',
    };
  }

  try {
    const config = await storage.getConfig();
    const state = await storage.getSyncState();
    const syncMap = {
      items: { ...state.sync_map.items },
      collections: { ...state.sync_map.collections },
    };

    const rootFolderId = await ensureManagedRootFolder({
      bookmarksApi,
      storage,
      rootFolderName: config.rootFolderName,
    });

    const sinceIso = state.last_synced_at;
    const [allCollections, changedItems] = await Promise.all([
      // Fetch full collection hierarchy so parent_id references always resolve cleanly
      supabaseApi.fetchCollections(null),
      supabaseApi.fetchLinkItems(sinceIso),
    ]);

    const sortedCollections = sortCollectionsTopologically(allCollections || []);
    const activeCollections = [];
    let foldersCreated = 0;
    let foldersUpdated = 0;
    let foldersRemoved = 0;
    let bookmarksCreated = 0;
    let bookmarksUpdated = 0;
    let bookmarksRemoved = 0;
    let maxUpdatedAt = sinceIso || '';

    const trackTimestamp = (ts) => {
      if (ts && (!maxUpdatedAt || ts > maxUpdatedAt)) {
        maxUpdatedAt = ts;
      }
    };

    for (const col of sortedCollections) {
      trackTimestamp(col.updated_at || col.created_at);

      if (col.deleted_at) {
        const mappedFolderId = syncMap.collections[col.id];
        if (mappedFolderId) {
          const existing = await bookmarkNodeExists(bookmarksApi, mappedFolderId);
          if (existing) {
            await bookmarksApi.removeTree(mappedFolderId);
            foldersRemoved += 1;
          }
          delete syncMap.collections[col.id];
        }
        continue;
      }

      activeCollections.push({
        id: col.id,
        name: col.name,
        parent_id: col.parent_id || null,
      });

      const targetParentId =
        col.parent_id && syncMap.collections[col.parent_id]
          ? syncMap.collections[col.parent_id]
          : rootFolderId;

      const mappedFolderId = syncMap.collections[col.id];
      const existingFolder = await bookmarkNodeExists(bookmarksApi, mappedFolderId);

      if (existingFolder && !existingFolder.url) {
        let changed = false;
        if (existingFolder.title !== col.name) {
          await bookmarksApi.update(existingFolder.id, { title: col.name });
          changed = true;
        }
        if (existingFolder.parentId !== targetParentId) {
          await bookmarksApi.move(existingFolder.id, { parentId: targetParentId });
          changed = true;
        }
        if (changed) foldersUpdated += 1;
      } else {
        const created = await bookmarksApi.create({
          parentId: targetParentId,
          title: col.name,
        });
        syncMap.collections[col.id] = created.id;
        foldersCreated += 1;
      }
    }

    for (const item of changedItems || []) {
      if (item.type !== 'link') continue;
      trackTimestamp(item.updated_at || item.created_at);

      const mappedBookmarkId = syncMap.items[item.id];

      if (item.deleted_at) {
        if (mappedBookmarkId) {
          const existing = await bookmarkNodeExists(bookmarksApi, mappedBookmarkId);
          if (existing) {
            await bookmarksApi.remove(mappedBookmarkId);
            bookmarksRemoved += 1;
          }
          delete syncMap.items[item.id];
        }
        continue;
      }

      const safeUrl = validateHttpUrl(item.url);
      if (!safeUrl) continue;

      const targetParentId =
        item.collection_id && syncMap.collections[item.collection_id]
          ? syncMap.collections[item.collection_id]
          : rootFolderId;

      const title = item.title || safeUrl || 'Untitled Bookmark';
      const existingBookmark = await bookmarkNodeExists(bookmarksApi, mappedBookmarkId);

      if (existingBookmark && existingBookmark.url !== undefined) {
        let changed = false;
        if (existingBookmark.title !== title || existingBookmark.url !== safeUrl) {
          await bookmarksApi.update(existingBookmark.id, { title, url: safeUrl });
          changed = true;
        }
        if (existingBookmark.parentId !== targetParentId) {
          await bookmarksApi.move(existingBookmark.id, { parentId: targetParentId });
          changed = true;
        }
        if (changed) bookmarksUpdated += 1;
      } else {
        const created = await bookmarksApi.create({
          parentId: targetParentId,
          title,
          url: safeUrl,
        });
        syncMap.items[item.id] = created.id;
        bookmarksCreated += 1;
      }
    }

    const syncedAt = maxUpdatedAt && maxUpdatedAt > now().toISOString() ? maxUpdatedAt : now().toISOString();
    const summary = {
      foldersCreated,
      foldersUpdated,
      foldersRemoved,
      bookmarksCreated,
      bookmarksUpdated,
      bookmarksRemoved,
      syncedAt,
    };

    await storage.setSyncState({
      last_synced_at: syncedAt,
      root_folder_id: rootFolderId,
      sync_map: syncMap,
      collections_cache: activeCollections,
      last_error: null,
      last_summary: summary,
    });

    return { ok: true, summary };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await storage.setSyncState({ last_error: message });
    return { ok: false, error: message };
  } finally {
    await storage.releaseSyncLock(owner);
  }
}

export async function saveCurrentTab({
  storage,
  bookmarksApi,
  supabaseApi,
  payload,
  now = () => new Date(),
  owner = 'save-tab',
}) {
  const title = String(payload?.title || '').trim();
  const url = validateHttpUrl(payload?.url);
  const collectionId = payload?.collection_id || null;
  const tags = parseTagsInput(payload?.tags);

  if (!url) {
    throw new Error('Enter a valid http:// or https:// bookmark URL.');
  }

  const locked = await storage.acquireSyncLock(owner, now().getTime());
  if (!locked) {
    throw new Error('Sync is currently running. Please wait a moment and try again.');
  }

  try {
    const config = await storage.getConfig();
    const state = await storage.getSyncState();
    const rootFolderId = await ensureManagedRootFolder({
      bookmarksApi,
      storage,
      rootFolderName: config.rootFolderName,
    });

    const createdItem = await supabaseApi.createItem({
      type: 'link',
      title: title || url,
      url,
      collection_id: collectionId,
      tags,
    });

    const targetParentId =
      collectionId && state.sync_map.collections[collectionId]
        ? state.sync_map.collections[collectionId]
        : rootFolderId;

    const chromeBookmark = await bookmarksApi.create({
      parentId: targetParentId,
      title: createdItem.title || title || url,
      url: createdItem.url || url,
    });

    const nextMap = {
      items: {
        ...state.sync_map.items,
        [createdItem.id]: chromeBookmark.id,
      },
      collections: { ...state.sync_map.collections },
    };

    await storage.setSyncState({
      sync_map: nextMap,
      last_error: null,
    });

    return {
      ok: true,
      item: createdItem,
      chromeBookmarkId: chromeBookmark.id,
    };
  } finally {
    await storage.releaseSyncLock(owner);
  }
}

export async function importChromeBookmarks({
  storage,
  bookmarksApi,
  supabaseApi,
  now = () => new Date(),
  owner = 'import-chrome',
}) {
  const locked = await storage.acquireSyncLock(owner, now().getTime());
  if (!locked) {
    return { ok: false, error: 'Sync is already running.' };
  }

  try {
    const config = await storage.getConfig();
    const state = await storage.getSyncState();
    const rootFolderId = await ensureManagedRootFolder({
      bookmarksApi,
      storage,
      rootFolderName: config.rootFolderName,
    });

    const syncMap = {
      items: { ...state.sync_map.items },
      collections: { ...state.sync_map.collections },
    };
    const reverseBookmarks = new Set(Object.values(syncMap.items));
    const reverseFolders = new Map(
      Object.entries(syncMap.collections).map(([colId, folderId]) => [folderId, colId])
    );

    let importedCollections = 0;
    let importedBookmarks = 0;

    async function walkFolder(chromeFolderId, parentCollectionId) {
      const children = await bookmarksApi.getChildren(chromeFolderId);
      for (const node of children) {
        if (node.id === rootFolderId) {
          continue; // Never re-import the managed Strato Sphere folder
        }

        if (!node.url) {
          let collectionId = reverseFolders.get(node.id);
          if (!collectionId) {
            const createdCol = await supabaseApi.createCollection({
              name: node.title || 'Untitled Folder',
              parent_id: parentCollectionId,
            });
            collectionId = createdCol.id;
            syncMap.collections[collectionId] = node.id;
            reverseFolders.set(node.id, collectionId);
            importedCollections += 1;
          }
          await walkFolder(node.id, collectionId);
        } else if (!reverseBookmarks.has(node.id)) {
          const safeUrl = validateHttpUrl(node.url);
          if (!safeUrl) continue;
          const createdItem = await supabaseApi.createItem({
            type: 'link',
            title: node.title || safeUrl,
            url: safeUrl,
            collection_id: parentCollectionId,
            tags: ['imported'],
          });
          syncMap.items[createdItem.id] = node.id;
          reverseBookmarks.add(node.id);
          importedBookmarks += 1;
        }
      }
    }

    await walkFolder(BOOKMARKS_BAR_ID, null);

    await storage.setSyncState({
      sync_map: syncMap,
      last_error: null,
    });

    return {
      ok: true,
      importedCollections,
      importedBookmarks,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await storage.setSyncState({ last_error: message });
    return { ok: false, error: message };
  } finally {
    await storage.releaseSyncLock(owner);
  }
}
