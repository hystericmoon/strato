import { describe, expect, it, vi } from 'vitest';
import { createMessageListener, dispatchMessage } from '@/lib/handlers';
import { isTrustedSender } from '@/lib/messages';
import { setup } from './helpers';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const BASE = `chrome-extension://${ID}/`;

describe('isTrustedSender', () => {
  it('accepts our own extension pages', () => {
    expect(isTrustedSender({ id: ID, url: `${BASE}popup.html` }, ID, BASE)).toBe(true);
    expect(isTrustedSender({ id: ID, url: `${BASE}options.html`, origin: `chrome-extension://${ID}` }, ID, BASE)).toBe(true);
  });
  it('rejects other extensions, web pages and content scripts', () => {
    expect(isTrustedSender({ id: 'someone-else', url: `${BASE}popup.html` }, ID, BASE)).toBe(false);
    expect(isTrustedSender({ id: ID, url: 'https://evil.test/' }, ID, BASE)).toBe(false);
    expect(isTrustedSender({ id: ID, url: 'https://evil.test/', origin: 'https://evil.test' }, ID, BASE)).toBe(false);
    expect(isTrustedSender({ url: `${BASE}popup.html` }, ID, BASE)).toBe(false);
    expect(isTrustedSender({ id: ID }, ID, BASE)).toBe(false);
    expect(isTrustedSender({ id: ID, url: `chrome-extension://${ID}evil/x.html` }, ID, BASE)).toBe(false);
  });
});

describe('message listener', () => {
  function build() {
    const { ctx, api } = setup();
    const getContext = vi.fn(() => ({ ...ctx, api: Object.assign(api, { signIn: vi.fn(), signOut: vi.fn(), getSession: vi.fn(async () => null), refresh: vi.fn() }) }));
    const listener = createMessageListener({ storage: ctx.storage, configured: true, getContext }, { runtimeId: ID, baseUrl: BASE });
    return { listener, getContext, api };
  }

  it('does not run anything for an untrusted sender', () => {
    const { listener, getContext } = build();
    const respond = vi.fn();
    expect(listener({ type: 'SYNC_NOW' }, { id: ID, url: 'https://evil.test/' }, respond)).toBe(false);
    expect(respond).toHaveBeenCalledWith({ ok: false, error: 'Untrusted sender.' });
    expect(getContext).not.toHaveBeenCalled();
  });

  it('serves a trusted sender asynchronously', async () => {
    const { listener } = build();
    const result = await new Promise<{ ok: boolean; config?: unknown }>((resolve) => {
      expect(listener({ type: 'GET_STATE' }, { id: ID, url: `${BASE}popup.html` }, resolve as never)).toBe(true);
    });
    expect(result.ok).toBe(true);
    expect(result.config).toBeTruthy();
  });

  it('remembers the collection of a successful save only, and forgets it on sign-out', async () => {
    const { ctx, api } = setup();
    const auth = Object.assign(api, { signIn: vi.fn(), signOut: vi.fn(), getSession: vi.fn(async () => null), refresh: vi.fn() });
    const deps = { storage: ctx.storage, configured: true, getContext: () => ({ ...ctx, api: auth }) };
    const save = (collection_id: string | null) =>
      dispatchMessage({ type: 'SAVE_CURRENT_TAB', payload: { url: 'https://a.test/', collection_id } }, deps);
    const remembered = async () => {
      const s = await ctx.storage.getSyncState();
      return [s.last_collection_id, s.recent_collection_ids];
    };

    await save('a');
    await save('b');
    vi.spyOn(api, 'createItem').mockRejectedValueOnce(new Error('offline'));
    await expect(save('c')).rejects.toThrow('offline');
    expect(await remembered()).toEqual(['b', ['b', 'a']]);
    await save(null);
    expect(await remembered()).toEqual([null, ['b', 'a']]);

    await dispatchMessage({ type: 'SIGN_OUT' }, deps);
    expect(await remembered()).toEqual([null, []]);
  });

  it('turns thrown errors into failures', async () => {
    const { listener, getContext } = build();
    getContext.mockImplementation(() => {
      throw new Error('Supabase is not configured.');
    });
    const result = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      listener({ type: 'SYNC_NOW' }, { id: ID, url: `${BASE}popup.html` }, resolve as never);
    });
    expect(result).toEqual({ ok: false, error: 'Supabase is not configured.' });
  });
});
