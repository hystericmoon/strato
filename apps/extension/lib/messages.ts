import type { Collection, Item } from '@strato/shared';
import { browser } from 'wxt/browser';
import type { Config, SyncState } from './storage';
import type { SessionSummary } from './types';
import type { SavePayload } from './sync-engine';
import type { SaveAreaPayload } from './save-area';

export type Message =
  | { type: 'GET_STATE' }
  | { type: 'SYNC_NOW' }
  | { type: 'IMPORT_CHROME_BOOKMARKS' }
  | { type: 'SAVE_CURRENT_TAB'; payload: SavePayload }
  | { type: 'SAVE_AREA'; payload: SaveAreaPayload }
  | { type: 'START_AREA_CAPTURE'; tabId: number }
  | { type: 'FIND_SAVED'; url: string }
  | { type: 'SIGN_IN'; email: string; password: string }
  | { type: 'SIGN_OUT' }
  | { type: 'REFRESH_SESSION' }
  | { type: 'LOAD_LIBRARY' }
  | { type: 'SIGN_MEDIA'; paths: string[] };

export interface LibraryResponse {
  ok: true;
  userId: string;
  items: Item[];
  collections: Collection[];
}

export interface SignMediaResponse {
  ok: true;
  urls: Record<string, string>;
}

export interface StateResponse {
  ok: true;
  config: Config;
  session: SessionSummary | null;
  configured: boolean;
  syncState: Pick<SyncState, 'last_synced_at' | 'last_error' | 'last_summary' | 'collections_cache' | 'recent_collection_ids' | 'last_collection_id'>;
}

export type Failure = { ok: false; error?: string; reason?: string; skipped?: boolean };

/** Typed wrapper used by popup, options and the side panel. */
export async function send<T = { ok: true }>(message: Message): Promise<T | Failure> {
  try {
    return (await browser.runtime.sendMessage(message)) as T | Failure;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Only our own extension pages may drive the service worker. Content scripts of
 * this extension run in web pages (sender.url is the page), other extensions
 * carry a different sender.id, and web pages cannot message us at all unless
 * `externally_connectable` is declared (it is not).
 */
export function isTrustedSender(
  sender: { id?: string; url?: string; origin?: string },
  runtimeId: string = browser.runtime.id,
  baseUrl: string = browser.runtime.getURL('/'),
): boolean {
  if (!sender || sender.id !== runtimeId) return false;
  const origin = baseUrl.replace(/\/+$/, '');
  if (sender.origin) return sender.origin === origin;
  return typeof sender.url === 'string' && sender.url.startsWith(baseUrl);
}
