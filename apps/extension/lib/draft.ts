/** The save sheet's unfinished work, kept in storage.session while the popup is closed for area selection. */
import { browser } from 'wxt/browser';

export const DRAFT_KEY = 'strato_draft';
export const DRAFT_TTL_MS = 10 * 60 * 1000;

export interface Draft {
  tabId: number;
  /** The only page this draft may be restored on or saved against. */
  url: string;
  title: string;
  note: string;
  /** '' = Inbox. */
  collection_id: string;
  tags: string;
  /** selecting: overlay is up. cancelled: restore the typed values once. ready: a crop is attached. */
  status: 'selecting' | 'ready' | 'cancelled';
  mode: 'page' | 'area';
  savedAt: number;
  /** The crop as a data: URL. */
  image?: string;
  /** Set once the crop is in storage, so a retry after a failed insert does not upload again. */
  uploaded?: { path: string; userId: string };
  error?: string;
}

export function isDraftExpired(draft: Pick<Draft, 'savedAt'>, now = Date.now()): boolean {
  const age = now - draft.savedAt;
  return !(age >= 0 && age < DRAFT_TTL_MS);
}

export function draftMatches(draft: Draft | null, url: string | undefined, now = Date.now()): draft is Draft {
  return Boolean(draft && url && draft.url === url && !isDraftExpired(draft, now));
}

type Area = Pick<typeof browser.storage.session, 'get' | 'set' | 'remove'>;

export function createDraftStore(area: Area = browser.storage.session) {
  return {
    async get(): Promise<Draft | null> {
      return ((await area.get(DRAFT_KEY))[DRAFT_KEY] as Draft | undefined) ?? null;
    },
    async set(draft: Draft): Promise<void> {
      await area.set({ [DRAFT_KEY]: draft });
    },
    async clear(): Promise<void> {
      await area.remove(DRAFT_KEY);
    },
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
