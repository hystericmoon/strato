import { SYNC_PAGE_SIZE } from '@strato/shared';
import { describe, expect, it } from 'vitest';
import { onBookmarkChanged, onBookmarkCreated, onBookmarkMoved, onBookmarkRemoved } from '@/lib/bookmark-events';
import { runIncrementalSync } from '@/lib/sync-engine';
import { setup } from './helpers';

describe('pull cursor', () => {
  it('advances to max rev, pages by SYNC_PAGE_SIZE and resumes from the cursor', async () => {
    const { ctx, api } = setup();
    const total = SYNC_PAGE_SIZE + 5;
    for (let i = 0; i < total; i++) api.addCollection({ name: `c${i}` });
    api.addItem({ url: 'https://a.test/', title: 'A' });
    api.addItem({ url: 'https://b.test/', title: 'B', deleted_at: 'x' }); // tombstone before it was ever mirrored

    const res = await runIncrementalSync(ctx);
    expect(res.ok).toBe(true);
    const state = await ctx.storage.getSyncState();
    expect(state.cursors).toEqual({ collections: total, items: total + 2 });
    expect(api.callsTo('fetchCollectionsSince').map((c) => c.args[0])).toEqual([0, SYNC_PAGE_SIZE]);
    expect(res.summary?.foldersCreated).toBe(total);
    expect(res.summary?.bookmarksCreated).toBe(1);

    api.calls.length = 0;
    await runIncrementalSync(ctx);
    expect(api.callsTo('fetchCollectionsSince')[0].args[0]).toBe(total);
    expect((await ctx.storage.getSyncState()).cursors.items).toBe(total + 2);
  });

  it('only pulls rows changed since the cursor and applies updates and moves', async () => {
    const { ctx, api, bm } = setup();
    const col = api.addCollection({ name: 'Design' });
    const other = api.addCollection({ name: 'Other' });
    const item = api.addItem({ url: 'https://a.test/', title: 'A', collection_id: col.id });
    await runIncrementalSync(ctx);
    const root = (await ctx.storage.getSyncState()).root_folder_id!;
    expect(bm.childrenTitles(root)).toEqual(['Design', 'Other']);

    api.touch(item, { title: 'A2', collection_id: other.id });
    const res = await runIncrementalSync(ctx);
    expect(res.summary?.bookmarksUpdated).toBe(1);
    const state = await ctx.storage.getSyncState();
    const [chromeId] = Object.entries(state.nodes).find(([, s]) => s.id === item.id)!;
    expect(bm.nodes.get(chromeId)).toMatchObject({ title: 'A2', parentId: Object.entries(state.nodes).find(([, s]) => s.id === other.id)![0] });
  });

  it('re-parents a child collection that arrived before its (later renamed) parent', async () => {
    const { ctx, api, bm } = setup();
    const parent = api.addCollection({ name: 'Parent' });
    api.addCollection({ name: 'Child', parent_id: parent.id });
    api.touch(parent, { name: 'Parent2' });
    await runIncrementalSync(ctx);
    const state = await ctx.storage.getSyncState();
    const parentChrome = Object.entries(state.nodes).find(([, s]) => s.title === 'Parent2')![0];
    expect(bm.childrenTitles(parentChrome)).toEqual(['Child']);
  });
});

describe('tombstones', () => {
  it('removes mirrored bookmarks and folders and their sync_map entries', async () => {
    const { ctx, api, bm } = setup();
    const col = api.addCollection({ name: 'Folder' });
    const inFolder = api.addItem({ url: 'https://a.test/', title: 'A', collection_id: col.id });
    const loose = api.addItem({ url: 'https://b.test/', title: 'B' });
    await runIncrementalSync(ctx);
    const root = (await ctx.storage.getSyncState()).root_folder_id!;
    expect(Object.keys((await ctx.storage.getSyncState()).nodes)).toHaveLength(3);

    api.touch(loose, { deleted_at: 'x' });
    api.touch(inFolder, { deleted_at: 'x' });
    api.touch(col, { deleted_at: 'x' });
    const res = await runIncrementalSync(ctx);
    expect(res.summary).toMatchObject({ bookmarksRemoved: 2, foldersRemoved: 1 });
    expect(bm.childrenTitles(root)).toEqual([]);
    expect((await ctx.storage.getSyncState()).nodes).toEqual({});
  });

  it('keeps items the server released to Unsorted when their collection is deleted', async () => {
    const { ctx, api, bm } = setup();
    const col = api.addCollection({ name: 'Folder' });
    const item = api.addItem({ url: 'https://a.test/', title: 'A', collection_id: col.id });
    await runIncrementalSync(ctx);
    const root = (await ctx.storage.getSyncState()).root_folder_id!;

    api.touch(col, { deleted_at: 'x' });
    api.touch(item, { collection_id: null }); // server trigger
    await runIncrementalSync(ctx);
    expect(bm.childrenTitles(root)).toEqual(['A']);
    const nodes = Object.values((await ctx.storage.getSyncState()).nodes);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ id: item.id, remoteParent: null });
  });
});

describe('echo-loop guard', () => {
  it('does not push events caused by the sync itself', async () => {
    const { ctx, api, bm } = setup();
    const col = api.addCollection({ name: 'Folder' });
    api.addItem({ url: 'https://a.test/', title: 'A', collection_id: col.id });
    api.addItem({ url: 'https://b.test/', title: 'B' });
    await runIncrementalSync(ctx);
    api.calls.length = 0;

    // Chrome delivers the events for every node the sync created/updated.
    for (const id of bm.nodes.keys()) {
      await onBookmarkCreated(ctx, id);
      await onBookmarkChanged(ctx, id);
      await onBookmarkMoved(ctx, id);
    }
    const mutations = api.calls.filter((c) => /^(create|update|softDelete)/.test(c.fn));
    expect(mutations).toEqual([]);
  });

  it('events queued behind a running sync see the finished sync map', async () => {
    const { ctx, api, bm } = setup();
    api.addItem({ url: 'https://a.test/', title: 'A' });
    const sync = runIncrementalSync(ctx);
    // Event for a node that the in-flight sync will create (id 101 is the root, 102 the bookmark).
    const early = onBookmarkCreated(ctx, '102');
    await Promise.all([sync, early]);
    expect(api.callsTo('createItem')).toHaveLength(0);
    expect(bm.nodes.get('102')?.title).toBe('A');
  });

  it('pushes genuine Chrome-side changes once', async () => {
    const { ctx, api, bm } = setup();
    const col = api.addCollection({ name: 'Folder' });
    const item = api.addItem({ url: 'https://a.test/', title: 'A', collection_id: col.id });
    await runIncrementalSync(ctx);
    const state = await ctx.storage.getSyncState();
    const root = state.root_folder_id!;
    const chromeOf = (id: string) => Object.entries(state.nodes).find(([, s]) => s.id === id)![0];

    // created
    const created = await bm.create({ parentId: chromeOf(col.id), title: 'New', url: 'https://new.test/' });
    await onBookmarkCreated(ctx, created.id);
    expect(api.callsTo('createItem')[0].args[0]).toMatchObject({ type: 'link', url: 'https://new.test/', collection_id: col.id, source: 'extension' });
    await onBookmarkCreated(ctx, created.id); // duplicate event
    expect(api.callsTo('createItem')).toHaveLength(1);

    // created outside the root: ignored
    const outside = await bm.create({ parentId: '2', title: 'Out', url: 'https://out.test/' });
    await onBookmarkCreated(ctx, outside.id);
    expect(api.callsTo('createItem')).toHaveLength(1);

    // renamed + url changed
    await bm.update(chromeOf(item.id), { title: 'A!', url: 'https://a2.test/' });
    await onBookmarkChanged(ctx, chromeOf(item.id));
    expect(api.callsTo('updateItem')[0].args).toEqual([item.id, { title: 'A!', url: 'https://a2.test/' }]);
    await onBookmarkChanged(ctx, chromeOf(item.id));
    expect(api.callsTo('updateItem')).toHaveLength(1);

    // moved to the root (Unsorted)
    await bm.move(chromeOf(item.id), { parentId: root });
    await onBookmarkMoved(ctx, chromeOf(item.id));
    expect(api.callsTo('updateItem')[1].args).toEqual([item.id, { collection_id: null }]);

    // folder created and renamed
    const folder = await bm.create({ parentId: root, title: 'Fresh' });
    await onBookmarkCreated(ctx, folder.id);
    expect(api.callsTo('createCollection')[0].args[0]).toMatchObject({ name: 'Fresh', parent_id: null });
    await bm.update(folder.id, { title: 'Fresh2' });
    await onBookmarkChanged(ctx, folder.id);
    const freshId = api.collections.find((c) => c.name === 'Fresh2')!.id;
    expect(api.callsTo('updateCollection')[0].args).toEqual([freshId, { name: 'Fresh2' }]);

    // removing a folder soft-deletes its items first, then the collection
    const inner = await bm.create({ parentId: folder.id, title: 'Inner', url: 'https://inner.test/' });
    await onBookmarkCreated(ctx, inner.id);
    const removed = bm.removeTreeSync(folder.id);
    await onBookmarkRemoved(ctx, folder.id, removed);
    expect(api.calls.filter((c) => c.fn.startsWith('softDelete')).map((c) => c.fn)).toEqual(['softDeleteItem', 'softDeleteCollection']);
    expect(Object.values((await ctx.storage.getSyncState()).nodes).some((s) => s.id === freshId)).toBe(false);
  });

  it('a pull-driven removal is not pushed back as a delete', async () => {
    const { ctx, api, bm } = setup();
    const item = api.addItem({ url: 'https://a.test/', title: 'A' });
    await runIncrementalSync(ctx);
    const chromeId = Object.keys((await ctx.storage.getSyncState()).nodes)[0];
    api.touch(item, { deleted_at: 'x' });
    await runIncrementalSync(ctx);
    api.calls.length = 0;
    await onBookmarkRemoved(ctx, chromeId, { id: chromeId, title: 'A' } as never);
    expect(api.calls).toEqual([]);
    expect(bm.nodes.has(chromeId)).toBe(false);
  });
});

describe('locking', () => {
  it('skips when another live lock exists but recovers locks from a dead service worker', async () => {
    const { ctx, api } = setup();
    api.addItem({ url: 'https://a.test/', title: 'A' });
    const token = await ctx.storage.acquireLock('other');
    expect(token).toBeTruthy();
    expect(await ctx.storage.acquireLock('second')).toBeNull();
    // new boot id = previous service worker is gone, its lock is stale
    const { createStorage } = await import('@/lib/storage');
    const { fakeBrowser } = await import('wxt/testing/fake-browser');
    const reborn = createStorage(fakeBrowser.storage.local, 'another-boot');
    expect(await reborn.acquireLock('after-restart')).toBeTruthy();
  });
});
