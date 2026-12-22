import { SYNC_PAGE_SIZE, type Collection, type Item } from '@strato/shared';

/** Read-only remote access for the Find panel. Separate from sync: no cursors, nothing stored. */
export interface LibraryApi {
  /** Non-deleted rows with `rev > afterRev`, ordered by rev. */
  fetchItemsPage(afterRev: number, limit: number): Promise<Item[]>;
  fetchCollectionsPage(afterRev: number, limit: number): Promise<Collection[]>;
  signMediaUrls(paths: string[]): Promise<Record<string, string>>;
}

export const SIGN_BATCH_SIZE = 100;

/** Pages by rev rather than offset, so a row edited between pages is never skipped. */
async function allRows<T extends { id: string; rev: number }>(page: (afterRev: number, limit: number) => Promise<T[]>) {
  const rows = new Map<string, T>();
  let after = 0;
  for (;;) {
    const batch = await page(after, SYNC_PAGE_SIZE);
    for (const row of batch) rows.set(row.id, row);
    if (batch.length < SYNC_PAGE_SIZE) return [...rows.values()];
    after = batch[batch.length - 1].rev;
  }
}

export async function loadLibrary(api: LibraryApi): Promise<{ items: Item[]; collections: Collection[] }> {
  const [items, collections] = await Promise.all([
    allRows((after, limit) => api.fetchItemsPage(after, limit)),
    allRows((after, limit) => api.fetchCollectionsPage(after, limit)),
  ]);
  return { items, collections };
}

export async function signMedia(api: LibraryApi, paths: unknown): Promise<Record<string, string>> {
  const wanted = [...new Set(Array.isArray(paths) ? paths.filter((p): p is string => typeof p === 'string' && p !== '') : [])];
  const urls: Record<string, string> = {};
  for (let i = 0; i < wanted.length; i += SIGN_BATCH_SIZE) {
    Object.assign(urls, await api.signMediaUrls(wanted.slice(i, i + SIGN_BATCH_SIZE)));
  }
  return urls;
}
