import { NO_FIND_CRITERIA, type Item } from '@strato/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  REFRESH_AFTER_MS,
  activeFilters,
  countText,
  createLibraryStore,
  imageSource,
  itemFacts,
  itemHref,
  libraryHref,
  mergeItems,
  originalHref,
  relaxHint,
  sessionUserId,
  toggleFilter,
  withTimeout,
} from '@/lib/find-panel';
import type { Failure, LibraryResponse } from '@/lib/messages';
import { FakeApi } from './helpers';

const rows = new FakeApi();
const item = ({ url, ...over }: Partial<Item> = {}) => rows.addItem({ url: url ?? 'https://a.test/x', ...over });
const library = (userId: string, items: Item[] = []): LibraryResponse => ({ ok: true, userId, items, collections: [] });

/** A store whose replies are released by hand. */
function build() {
  let clock = 1_000_000;
  const pending: ((reply: LibraryResponse | Failure) => void)[] = [];
  const load = vi.fn(() => new Promise<LibraryResponse | Failure>((resolve) => pending.push(resolve)));
  const store = createLibraryStore({ load, onChange: () => {}, now: () => clock });
  const reply = async (value: LibraryResponse | Failure) => {
    pending.shift()!(value);
    await new Promise((r) => setTimeout(r));
  };
  return { store, load, reply, pass: (ms: number) => (clock += ms) };
}

describe('library store', () => {
  it('loads, then keeps the old results and says so when a refresh fails', async () => {
    const { store, reply } = build();
    void store.start('a');
    expect(store.state.status).toBe('loading');
    await reply(library('a', [item()]));
    expect(store.state).toMatchObject({ status: 'ready', userId: 'a' });

    void store.refresh();
    expect(store.state.items).toHaveLength(1);
    await reply({ ok: false, error: 'offline' });
    expect(store.state).toMatchObject({ status: 'ready', refreshFailed: true });
    expect(store.state.items).toHaveLength(1);
  });

  it('shows an error when the first load fails, and loads again on retry', async () => {
    const { store, reply } = build();
    void store.start('a');
    await reply({ ok: false, error: 'no worker' });
    expect(store.state).toMatchObject({ status: 'error', error: 'no worker' });
    void store.refresh();
    expect(store.state.status).toBe('loading');
    await reply(library('a'));
    expect(store.state.status).toBe('ready');
  });

  it('clears at once on sign-out and ignores the reply already on its way', async () => {
    const { store, reply } = build();
    void store.start('a');
    await reply(library('a', [item()]));
    void store.refresh();
    void store.setUser(null);
    expect(store.state).toMatchObject({ status: 'signed-out', items: [], userId: null });
    await reply(library('a', [item()]));
    expect(store.state).toMatchObject({ status: 'signed-out', items: [] });
  });

  it('never shows one account the other, and ignores a token refresh', async () => {
    const { store, load, reply } = build();
    void store.start('a');
    await reply(library('a', [item()]));
    await store.setUser('a');
    expect(load).toHaveBeenCalledTimes(1);
    void store.setUser('b');
    expect(store.state).toMatchObject({ status: 'loading', items: [] });
    await reply(library('b'));
    expect(store.state.userId).toBe('b');
  });

  it('believes the background when it says signed out', async () => {
    const { store, reply } = build();
    void store.start('a');
    await reply({ ok: false, reason: 'signed-out' });
    expect(store.state.status).toBe('signed-out');
  });

  it('refreshes on becoming visible only after a minute, or after an unseen save', async () => {
    const { store, load, reply, pass } = build();
    void store.start('a');
    await reply(library('a'));
    pass(REFRESH_AFTER_MS);
    await store.becameVisible();
    expect(load).toHaveBeenCalledTimes(1);
    pass(1);
    void store.becameVisible();
    expect(load).toHaveBeenCalledTimes(2);
    await reply(library('a'));

    await store.libraryChanged(false);
    expect(load).toHaveBeenCalledTimes(2);
    void store.becameVisible();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('loads once more when something changes during a load', async () => {
    const { store, load, reply } = build();
    void store.start('a');
    void store.libraryChanged(true);
    void store.libraryChanged(true);
    await reply(library('a'));
    expect(load).toHaveBeenCalledTimes(2);
    await reply(library('a', [item()]));
    expect(load).toHaveBeenCalledTimes(2);
    expect(store.state.items).toHaveLength(1);
  });
});

describe('panel helpers', () => {
  it('keeps unchanged item objects across a refresh', () => {
    const a = item();
    const b = item();
    const [first, second] = mergeItems([a, b], [{ ...a }, { ...b, rev: b.rev + 100 }]);
    expect(first).toBe(a);
    expect(second).not.toBe(b);
  });

  it('gives up on a message that never answers', async () => {
    expect(await withTimeout(new Promise(() => {}), 5)).toMatchObject({ ok: false });
    expect(await withTimeout(Promise.resolve(undefined), 5)).toMatchObject({ ok: false });
  });

  it('reads the user from a stored session', () => {
    expect(sessionUserId(JSON.stringify({ user: { id: 'u1' } }))).toBe('u1');
    expect(sessionUserId(undefined)).toBeNull();
    expect(sessionUserId('not json')).toBeNull();
  });

  it('words the count and the no-results advice like the web', () => {
    expect(countText(16, 16, false)).toBe('16 references');
    expect(countText(4, 16, true)).toBe('4 matches in 16 references');
    expect(countText(1, 1, true)).toBe('1 match in 1 reference');
    expect(relaxHint({ patterns: ['form'], platform: null, colors: ['red'] }, true)).toBe(
      'Try removing the colour or pattern filter, or describing it in other words.',
    );
    expect(relaxHint(NO_FIND_CRITERIA, true)).toBe('Try describing it in other words.');
  });

  it('toggles filters and names the active ones', () => {
    let find = toggleFilter(NO_FIND_CRITERIA, 'pattern:onboarding');
    find = toggleFilter(find, 'platform:web');
    find = toggleFilter(find, 'platform:mobile');
    find = toggleFilter(find, 'color:teal');
    expect(activeFilters(find).map((f) => f.label)).toEqual(['Onboarding', 'Mobile', 'Teal']);
    for (const key of ['pattern:onboarding', 'platform:mobile', 'color:teal']) find = toggleFilter(find, key);
    expect(find).toEqual(NO_FIND_CRITERIA);
  });

  it('links to the web library with the same search, and to one item', () => {
    const state = { find: { ...NO_FIND_CRITERIA, patterns: ['form' as const, 'table' as const] }, q: 'calm dots' };
    expect(libraryHref('https://x.test', state)).toBe('https://x.test/?pattern=form,table&q=calm+dots');
    expect(libraryHref('https://x.test/app', { find: NO_FIND_CRITERIA, q: '' })).toBe('https://x.test/app/');
    expect(itemHref('https://x.test', 'a b')).toBe('https://x.test/?item=a%20b');
  });

  it('only opens web addresses and only shows safe images', () => {
    expect(originalHref('https://a.test/x')).toBe('https://a.test/x');
    for (const url of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'file:///etc/passwd', null]) expect(originalHref(url)).toBeNull();
    expect(imageSource(item({ image_url: 'javascript:alert(1)' }))).toBeNull();
    expect(imageSource(item({ media_path: 'u/a.webp', image_url: 'https://a.test/i.png' }))).toEqual({ path: 'u/a.webp' });
    expect(imageSource(item({ type: 'note' }))).toBeNull();
  });

  it('states only the patterns and platform someone set', () => {
    const guessed = item({ title: 'Mobile onboarding' });
    expect(itemFacts(guessed, []).map(([label]) => label)).toEqual(['Collection']);
    const set = item({ patterns: ['onboarding'], platform: 'mobile', tags: ['a', 'b'] });
    expect(itemFacts(set, [])).toEqual([
      ['Collection', 'Inbox'],
      ['Tags', 'a, b'],
      ['Pattern', 'Onboarding'],
      ['Platform', 'Mobile'],
    ]);
  });
});
