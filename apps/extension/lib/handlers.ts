import { createDraftStore, type DraftStore } from './draft';
import { loadLibrary, signMedia, type LibraryApi } from './library';
import { isTrustedSender, type LibraryResponse, type Message, type StateResponse } from './messages';
import { saveArea } from './save-area';
import { lookupUrls } from './saved';
import type { Storage } from './storage';
import { importChromeBookmarks, runIncrementalSync, saveCurrentTab, type SyncContext } from './sync-engine';
import type { SessionSummary } from './types';
import { errorMessage, validateHttpUrl } from './util';

export interface AuthApi {
  signIn(email: string, password: string): Promise<SessionSummary>;
  signOut(): Promise<void>;
  getSession(): Promise<SessionSummary | null>;
  refresh(): Promise<SessionSummary>;
}

export interface HandlerDeps {
  /** Lazily built: throws when Supabase is not configured. */
  getContext(): SyncContext & { api: SyncContext['api'] & AuthApi & LibraryApi };
  storage: Storage;
  configured: boolean;
  drafts?: DraftStore;
  startAreaCapture?(tabId: unknown): Promise<unknown>;
}

export async function dispatchMessage(message: Message, deps: HandlerDeps): Promise<unknown> {
  const { storage } = deps;
  if (message.type === 'GET_STATE') {
    const [config, state] = await Promise.all([storage.getConfig(), storage.getSyncState()]);
    let session: SessionSummary | null = null;
    if (deps.configured) {
      try {
        session = await deps.getContext().api.getSession();
      } catch {
        session = null;
      }
    }
    const response: StateResponse = {
      ok: true,
      config,
      session,
      configured: deps.configured,
      syncState: {
        last_synced_at: state.last_synced_at,
        last_error: state.last_error,
        last_summary: state.last_summary,
        collections_cache: state.collections_cache,
        recent_collection_ids: state.recent_collection_ids,
        last_collection_id: state.last_collection_id,
      },
    };
    return response;
  }

  const drafts = () => deps.drafts ?? createDraftStore();
  if (message.type === 'START_AREA_CAPTURE') {
    return deps.startAreaCapture ? deps.startAreaCapture(message.tabId) : { ok: false, error: 'Area capture is unavailable.' };
  }

  const ctx = deps.getContext();
  switch (message.type) {
    case 'SYNC_NOW':
      return runIncrementalSync(ctx, 'popup-sync');
    case 'IMPORT_CHROME_BOOKMARKS':
      return importChromeBookmarks(ctx);
    case 'SAVE_CURRENT_TAB': {
      const saved = await saveCurrentTab(ctx, message.payload);
      await storage.markLibraryChanged();
      return saved;
    }
    case 'SAVE_AREA': {
      const saved = await saveArea(ctx, drafts(), message.payload ?? {});
      await storage.markLibraryChanged();
      return saved;
    }
    case 'LOAD_LIBRARY': {
      // Throws when a refresh fails offline, which must not read as signed out.
      const session = await ctx.api.getSession();
      if (!session) return { ok: false, reason: 'signed-out' };
      const library = await loadLibrary(ctx.api);
      if ((await ctx.api.getSession())?.userId !== session.userId) {
        return { ok: false, error: 'The account changed while loading.' };
      }
      const response: LibraryResponse = { ok: true, userId: session.userId, ...library };
      return response;
    }
    case 'SIGN_MEDIA':
      return { ok: true, urls: await signMedia(ctx.api, message.paths) };
    case 'FIND_SAVED': {
      const url = validateHttpUrl(message.url);
      const found = url ? await ctx.api.findItemByUrls(lookupUrls(String(message.url))) : null;
      return { ok: true, item: found && { id: found.id, source: found.source, created_at: found.created_at } };
    }
    case 'SIGN_IN': {
      const session = await ctx.api.signIn(String(message.email ?? '').trim(), String(message.password ?? ''));
      return { ok: true, session };
    }
    case 'SIGN_OUT':
      await ctx.api.signOut();
      await storage.resetSyncState();
      await drafts().clear();
      return { ok: true };
    case 'REFRESH_SESSION':
      return { ok: true, session: await ctx.api.refresh() };
    default:
      return { ok: false, error: `Unknown message type: ${(message as { type?: string })?.type}` };
  }
}

/** Build the `runtime.onMessage` listener. Rejects anything that is not one of our own extension pages. */
export function createMessageListener(deps: HandlerDeps, opts: { runtimeId?: string; baseUrl?: string } = {}) {
  return (message: unknown, sender: Parameters<typeof isTrustedSender>[0], sendResponse: (r: unknown) => void): boolean => {
    if (!isTrustedSender(sender, opts.runtimeId, opts.baseUrl)) {
      sendResponse({ ok: false, error: 'Untrusted sender.' });
      return false;
    }
    dispatchMessage(message as Message, deps)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: errorMessage(err) }));
    return true;
  };
}
