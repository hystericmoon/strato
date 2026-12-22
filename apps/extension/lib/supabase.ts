import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MEDIA_BUCKET, SIGNED_URL_TTL_SECONDS, type Database } from '@strato/shared';
import { browser } from 'wxt/browser';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env';
import type { LibraryApi } from './library';
import { STORAGE_KEYS } from './storage';
import type { SessionSummary, StratoApi } from './types';

export type StratoClient = SupabaseClient<Database>;

/** supabase-js auth storage backed by chrome.storage.local, so the session survives service-worker restarts. */
export const chromeAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const res = await browser.storage.local.get(`${STORAGE_KEYS.AUTH}:${key}`);
    return (res[`${STORAGE_KEYS.AUTH}:${key}`] as string | undefined) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    await browser.storage.local.set({ [`${STORAGE_KEYS.AUTH}:${key}`]: value });
  },
  async removeItem(key: string): Promise<void> {
    await browser.storage.local.remove(`${STORAGE_KEYS.AUTH}:${key}`);
  },
};

export function createStratoClient(url = SUPABASE_URL, anonKey = SUPABASE_ANON_KEY): StratoClient {
  if (!url || !anonKey) {
    throw new Error('Supabase is not configured. Set WXT_SUPABASE_URL and WXT_SUPABASE_ANON_KEY and rebuild.');
  }
  return createClient<Database>(url, anonKey, {
    auth: {
      storage: chromeAuthStorage,
      storageKey: 'strato',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  if (res.data === null) throw new Error('Empty response from Supabase.');
  return res.data;
}

function check(res: { error: { message: string } | null }): void {
  if (res.error) throw new Error(res.error.message);
}

export interface SupabaseApi extends StratoApi, LibraryApi {
  signIn(email: string, password: string): Promise<SessionSummary>;
  signOut(): Promise<void>;
  getSession(): Promise<SessionSummary | null>;
  refresh(): Promise<SessionSummary>;
}

export function createStratoApi(client: StratoClient): SupabaseApi {
  const summarize = (s: { user: { id: string; email?: string }; expires_at?: number }): SessionSummary => ({
    userId: s.user.id,
    email: s.user.email ?? '',
    expiresAt: s.expires_at ?? null,
  });
  const deletedNow = () => ({ deleted_at: new Date().toISOString() });

  const api: SupabaseApi = {
    async getSession() {
      const { data, error } = await client.auth.getSession();
      if (error) throw new Error(error.message);
      return data.session ? summarize(data.session) : null;
    },
    async isSignedIn() {
      return (await api.getSession()) !== null;
    },
    async getUserId() {
      const session = await api.getSession();
      if (!session) throw new Error('Not signed in. Sign in from the Strato options page.');
      return session.userId;
    },
    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
      return summarize(data.session);
    },
    async signOut() {
      await client.auth.signOut({ scope: 'local' });
    },
    async refresh() {
      const { data, error } = await client.auth.refreshSession();
      if (error || !data.session) throw new Error(error?.message ?? 'Could not refresh the session.');
      return summarize(data.session);
    },
    async fetchCollectionsSince(cursor, limit) {
      return unwrap(await client.from('collections').select('*').gt('rev', cursor).order('rev', { ascending: true }).limit(limit));
    },
    async fetchLinkItemsSince(cursor, limit) {
      return unwrap(
        await client.from('items').select('*').eq('type', 'link').gt('rev', cursor).order('rev', { ascending: true }).limit(limit),
      );
    },
    async createItem(input) {
      return unwrap(await client.from('items').insert(input).select().single());
    },
    async updateItem(id, patch) {
      check(await client.from('items').update(patch).eq('id', id));
    },
    async softDeleteItem(id) {
      check(await client.from('items').update(deletedNow()).eq('id', id));
    },
    async createCollection(input) {
      return unwrap(await client.from('collections').insert(input).select().single());
    },
    async updateCollection(id, patch) {
      check(await client.from('collections').update(patch).eq('id', id));
    },
    async softDeleteCollection(id) {
      check(await client.from('collections').update(deletedNow()).eq('id', id));
    },
    async findItemByUrls(urls) {
      const res = await client
        .from('items')
        .select('*')
        .in('url', urls)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1);
      return unwrap(res)[0] ?? null;
    },
    async uploadMedia(path, blob, contentType) {
      check(await client.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType, upsert: false }));
    },
    async fetchItemsPage(afterRev, limit) {
      return unwrap(
        await client.from('items').select('*').is('deleted_at', null).gt('rev', afterRev).order('rev', { ascending: true }).limit(limit),
      );
    },
    async fetchCollectionsPage(afterRev, limit) {
      return unwrap(
        await client.from('collections').select('*').is('deleted_at', null).gt('rev', afterRev).order('rev', { ascending: true }).limit(limit),
      );
    },
    async signMediaUrls(paths) {
      const rows = unwrap(await client.storage.from(MEDIA_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS));
      return Object.fromEntries(rows.flatMap((row) => (row.path && row.signedUrl ? [[row.path, row.signedUrl]] : [])));
    },
  };
  return api;
}
