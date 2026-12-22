import { fakeBrowser } from 'wxt/testing/fake-browser';
import { describe, expect, it, vi } from 'vitest';
import { dispatchMessage, type HandlerDeps } from '@/lib/handlers';
import { SIGN_BATCH_SIZE } from '@/lib/library';
import type { LibraryResponse, SignMediaResponse } from '@/lib/messages';
import { STORAGE_KEYS } from '@/lib/storage';
import { setup } from './helpers';

function build() {
  const { ctx, api } = setup();
  const session = { userId: 'user-1', email: 'a@b.test', expiresAt: null };
  const auth = Object.assign(api, { signIn: vi.fn(), signOut: vi.fn(), getSession: vi.fn(async (): Promise<typeof session | null> => session), refresh: vi.fn() });
  const deps: HandlerDeps = { storage: ctx.storage, configured: true, getContext: () => ({ ...ctx, api: auth }) };
  return { ctx, api: auth, deps };
}
const changed = async () => (await fakeBrowser.storage.local.get(STORAGE_KEYS.LIBRARY_CHANGED))[STORAGE_KEYS.LIBRARY_CHANGED];

describe('LOAD_LIBRARY', () => {
  it('pages through every type of item and the collections, leaving out deleted rows', async () => {
    const { api, deps } = build();
    api.addCollection({ name: 'Kept' });
    api.addCollection({ name: 'Gone', deleted_at: 'now' });
    for (let i = 0; i < 1201; i++) api.addItem({ url: `https://x.test/${i}`, type: (['link', 'image', 'note'] as const)[i % 3] });
    api.addItem({ url: 'https://x.test/gone', deleted_at: 'now' });

    const res = (await dispatchMessage({ type: 'LOAD_LIBRARY' }, deps)) as LibraryResponse;
    expect(res.ok).toBe(true);
    expect(res.userId).toBe('user-1');
    expect(res.items).toHaveLength(1201);
    expect(new Set(res.items.map((i) => i.type))).toEqual(new Set(['link', 'image', 'note']));
    expect(res.items.some((i) => i.deleted_at)).toBe(false);
    expect(res.collections.map((c) => c.name)).toEqual(['Kept']);
    expect(api.callsTo('fetchItemsPage').map((c) => c.args[1])).toEqual([500, 500, 500]);
  });

  it('does not touch the bookmark sync state', async () => {
    const { ctx, api, deps } = build();
    api.addItem({ url: 'https://x.test/' });
    await ctx.storage.setSyncState({ cursors: { items: 3, collections: 2 } });
    const before = await ctx.storage.getSyncState();
    await dispatchMessage({ type: 'LOAD_LIBRARY' }, deps);
    expect(await ctx.storage.getSyncState()).toEqual(before);
    expect(api.callsTo('fetchLinkItemsSince')).toHaveLength(0);
  });

  it('says signed out, and reads nothing', async () => {
    const { api, deps } = build();
    api.getSession.mockResolvedValue(null);
    expect(await dispatchMessage({ type: 'LOAD_LIBRARY' }, deps)).toEqual({ ok: false, reason: 'signed-out' });
    expect(api.callsTo('fetchItemsPage')).toHaveLength(0);
  });

  it('drops a library read while the account changed', async () => {
    const { api, deps } = build();
    api.getSession.mockResolvedValueOnce({ userId: 'user-1', email: '', expiresAt: null }).mockResolvedValue(null);
    expect(await dispatchMessage({ type: 'LOAD_LIBRARY' }, deps)).toMatchObject({ ok: false });
  });
});

describe('SIGN_MEDIA', () => {
  it('signs distinct paths in batches', async () => {
    const { api, deps } = build();
    const paths = Array.from({ length: SIGN_BATCH_SIZE + 5 }, (_, i) => `u/${i}.webp`);
    const res = (await dispatchMessage({ type: 'SIGN_MEDIA', paths: [...paths, paths[0], '', 3 as never] }, deps)) as SignMediaResponse;
    expect(api.callsTo('signMediaUrls').map((c) => (c.args[0] as string[]).length)).toEqual([SIGN_BATCH_SIZE, 5]);
    expect(Object.keys(res.urls)).toHaveLength(SIGN_BATCH_SIZE + 5);
    expect(res.urls['u/0.webp']).toBe('https://signed.test/u/0.webp');
  });
});

describe('library changed signal', () => {
  it('is set by a successful save, not by a failed one', async () => {
    const { api, deps } = build();
    const save = () => dispatchMessage({ type: 'SAVE_CURRENT_TAB', payload: { url: 'https://a.test/' } }, deps);
    vi.spyOn(api, 'createItem').mockRejectedValueOnce(new Error('offline'));
    await expect(save()).rejects.toThrow('offline');
    expect(await changed()).toBeUndefined();
    await save();
    expect(await changed()).toBeTruthy();
  });
});
