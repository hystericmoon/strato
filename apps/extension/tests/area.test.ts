import { describe, expect, it, vi } from 'vitest';
import { cropRegion, parseSelection } from '@/lib/area';
import { createDraftStore, DRAFT_TTL_MS, draftMatches, isDraftExpired, type Draft } from '@/lib/draft';
import { webAppUrl } from '@/lib/env';
import { createMessageListener, dispatchMessage } from '@/lib/handlers';
import { lookupUrls, savedSentence } from '@/lib/saved';
import { setup } from './helpers';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const BASE = `chrome-extension://${ID}/`;
const URL_ = 'https://a.test/page';
const IMAGE = 'data:image/webp;base64,AAAA';

const selection = (rect: object, over: object = {}) => ({ rect, dpr: 2, viewport: { width: 800, height: 600 }, ...over });

describe('selection geometry', () => {
  it('clamps to the viewport', () => {
    expect(parseSelection(selection({ x: -10, y: 500, width: 100, height: 400 }))?.rect).toEqual({ x: 0, y: 500, width: 90, height: 100 });
  });
  it('rejects anything that is not finite, positive numbers', () => {
    const good = { x: 0, y: 0, width: 10, height: 10 };
    for (const bad of [
      null,
      undefined,
      'busy',
      {},
      selection({ ...good, x: '0' }),
      selection({ ...good, width: Number.NaN }),
      selection({ ...good, height: Infinity }),
      selection({ ...good, width: 0 }),
      selection({ ...good, x: 900 }),
      selection(good, { dpr: 0 }),
      selection(good, { viewport: { width: 0, height: 600 } }),
    ]) {
      expect(parseSelection(bad)).toBeNull();
    }
  });
  it('scales by the screenshot width, not by dpr', () => {
    const s = parseSelection(selection({ x: 100, y: 50, width: 200, height: 100 }))!;
    expect(cropRegion(s, 1200, 900)).toEqual({ x: 150, y: 75, width: 300, height: 150 });
    expect(cropRegion(parseSelection(selection({ x: 0, y: 0, width: 800, height: 600 }))!, 1600, 1199)).toEqual({ x: 0, y: 0, width: 1600, height: 1199 });
  });
});

const draft = (over: Partial<Draft> = {}): Draft => ({
  tabId: 1, url: URL_, title: 'T', note: '', collection_id: '', tags: '', status: 'ready', mode: 'area', savedAt: Date.now(), image: IMAGE, ...over,
});

describe('draft', () => {
  it('expires after ten minutes and only matches its own URL', () => {
    const d = draft({ savedAt: 1000 });
    expect(isDraftExpired(d, 1000 + DRAFT_TTL_MS - 1)).toBe(false);
    expect(isDraftExpired(d, 1000 + DRAFT_TTL_MS)).toBe(true);
    expect(isDraftExpired(d, 999)).toBe(true);
    expect(draftMatches(d, URL_, 2000)).toBe(true);
    expect(draftMatches(d, `${URL_}?x`, 2000)).toBe(false);
    expect(draftMatches(d, undefined, 2000)).toBe(false);
    expect(draftMatches(null, URL_, 2000)).toBe(false);
  });
});

describe('already saved', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  const at = (source: string | null, created_at = '2026-12-12T12:00:00Z') => savedSentence({ source, created_at }, now, 'en-GB');
  it('names where it came from', () => {
    expect(at('android')).toBe('You saved this page from your phone on 12 December.');
    expect(at('web')).toBe('You saved this page from the web app on 12 December.');
    expect(at('extension')).toBe('You saved this page from this extension on 12 December.');
    expect(at(null)).toBe('You saved this page on 12 December.');
  });
  it('adds the year when it is not this one', () => {
    expect(at(null, '2025-03-01T12:00:00Z')).toBe('You saved this page on 1 March 2025.');
  });
  it('looks up the tab URL and its normalised form', () => {
    expect(lookupUrls('https://a.test/?utm_source=x')).toEqual(['https://a.test/?utm_source=x', 'https://a.test']);
    expect(lookupUrls(URL_)).toEqual([URL_]);
  });
  it('accepts only http(s) web app URLs', () => {
    expect(webAppUrl('https://strato.example/')).toBe('https://strato.example');
    expect(webAppUrl('javascript:alert(1)')).toBeNull();
    expect(webAppUrl('')).toBeNull();
  });
});

function build() {
  const { ctx, api, bm } = setup();
  const auth = Object.assign(api, { signIn: vi.fn(), signOut: vi.fn(), getSession: vi.fn(async () => null), refresh: vi.fn() });
  const drafts = createDraftStore();
  const startAreaCapture = vi.fn(async () => ({ ok: true }));
  const deps = { storage: ctx.storage, configured: true, getContext: () => ({ ...ctx, api: auth }), drafts, startAreaCapture };
  return { ctx, api, bm, drafts, deps, startAreaCapture };
}

describe('save sheet handlers', () => {
  const payload = { url: URL_, title: ' Title ', note: '  why  ', collection_id: 'c1', tags: 'a, b' };

  it('saves a page note, trimmed, and empty as null', async () => {
    const { api, deps } = build();
    await dispatchMessage({ type: 'SAVE_CURRENT_TAB', payload }, deps);
    await dispatchMessage({ type: 'SAVE_CURRENT_TAB', payload: { ...payload, note: '   ' } }, deps);
    expect(api.callsTo('createItem').map((c) => (c.args[0] as { note: string | null }).note)).toEqual(['why', null]);
  });

  it('saves an area as an image without a bookmark and remembers the collection', async () => {
    const { ctx, api, bm, drafts, deps } = build();
    await drafts.set(draft());
    const before = bm.nodes.size;
    await dispatchMessage({ type: 'SAVE_AREA', payload }, deps);
    const [path, size, contentType] = api.callsTo('uploadMedia')[0].args as [string, number, string];
    expect(path).toMatch(/^user-1\/\d+-page\.webp$/);
    expect([size, contentType]).toEqual([3, 'image/webp']);
    expect(api.callsTo('createItem')[0].args[0]).toEqual({
      type: 'image', title: 'Title', url: URL_, media_path: path, note: 'why', collection_id: 'c1', tags: ['a', 'b'], source: 'extension',
    });
    expect(bm.nodes.size).toBe(before);
    expect(await drafts.get()).toBeNull();
    const state = await ctx.storage.getSyncState();
    expect([state.last_collection_id, state.recent_collection_ids]).toEqual(['c1', ['c1']]);
  });

  it('keeps the draft when the insert fails and does not upload twice', async () => {
    const { api, drafts, deps } = build();
    await drafts.set(draft());
    vi.spyOn(api, 'createItem').mockRejectedValueOnce(new Error('offline'));
    await expect(dispatchMessage({ type: 'SAVE_AREA', payload }, deps)).rejects.toThrow('offline');
    expect((await drafts.get())?.uploaded?.path).toBeTruthy();
    await dispatchMessage({ type: 'SAVE_AREA', payload }, deps);
    expect(api.callsTo('uploadMedia')).toHaveLength(1);
    expect(await drafts.get()).toBeNull();
  });

  it('refuses a draft for another page or an expired one', async () => {
    const { api, drafts, deps } = build();
    for (const d of [draft({ url: 'https://other.test/' }), draft({ savedAt: Date.now() - DRAFT_TTL_MS }), draft({ image: undefined })]) {
      await drafts.set(d);
      await expect(dispatchMessage({ type: 'SAVE_AREA', payload }, deps)).rejects.toThrow('no longer available');
    }
    expect(api.callsTo('uploadMedia')).toHaveLength(0);
  });

  it('returns the newest live item for the URL', async () => {
    const { api, deps } = build();
    api.addItem({ url: URL_, source: 'web', created_at: '2026-01-01T00:00:00Z' });
    const newest = api.addItem({ url: URL_, source: 'android', created_at: '2026-02-01T00:00:00Z' });
    api.addItem({ url: URL_, created_at: '2026-03-01T00:00:00Z', deleted_at: 'x' });
    expect(await dispatchMessage({ type: 'FIND_SAVED', url: URL_ }, deps)).toEqual({
      ok: true,
      item: { id: newest.id, source: 'android', created_at: newest.created_at },
    });
  });

  it('clears the draft on sign-out', async () => {
    const { drafts, deps } = build();
    await drafts.set(draft());
    await dispatchMessage({ type: 'SIGN_OUT' }, deps);
    expect(await drafts.get()).toBeNull();
  });

  it('does not start a capture or save an area for a content script or web page', () => {
    const { api, deps, startAreaCapture } = build();
    const listener = createMessageListener(deps, { runtimeId: ID, baseUrl: BASE });
    for (const message of [{ type: 'START_AREA_CAPTURE', tabId: 1 }, { type: 'SAVE_AREA', payload: {} }, { type: 'FIND_SAVED', url: URL_ }]) {
      const respond = vi.fn();
      expect(listener(message, { id: ID, url: URL_, origin: 'https://a.test' }, respond)).toBe(false);
      expect(respond).toHaveBeenCalledWith({ ok: false, error: 'Untrusted sender.' });
    }
    expect(startAreaCapture).not.toHaveBeenCalled();
    expect(api.calls).toEqual([]);
  });
});
