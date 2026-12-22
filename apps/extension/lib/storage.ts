import { browser } from 'wxt/browser';

export const STORAGE_KEYS = {
  CONFIG: 'strato_config',
  STATE: 'strato_state',
  LOCK: 'strato_lock',
  AUTH: 'strato_auth',
  /** Touched after a save, so an open Find panel reloads. */
  LIBRARY_CHANGED: 'strato_library_changed',
} as const;

export const LOCK_TTL_MS = 120_000;
export const DEFAULT_ROOT_FOLDER = 'Strato';

export type Theme = 'system' | 'light' | 'dark';

export interface Config {
  syncIntervalMinutes: number;
  rootFolderName: string;
  theme: Theme;
}

export const DEFAULT_CONFIG: Config = {
  syncIntervalMinutes: 10,
  rootFolderName: DEFAULT_ROOT_FOLDER,
  theme: 'system',
};

/** What we last wrote to / read from Chrome for one mirrored node. Used to recognise our own echoes. */
export interface NodeSnap {
  kind: 'item' | 'collection';
  /** Supabase row id. */
  id: string;
  title: string;
  url?: string;
  /** Chrome parent folder id. */
  parentId: string;
  /** Supabase collection id this node belongs to (null = root / Inbox). */
  remoteParent: string | null;
}

export interface CachedCollection {
  id: string;
  name: string;
  parent_id: string | null;
}

export interface SyncSummary {
  foldersCreated: number;
  foldersUpdated: number;
  foldersRemoved: number;
  bookmarksCreated: number;
  bookmarksUpdated: number;
  bookmarksRemoved: number;
  syncedAt: string;
}

export interface SyncState {
  user_id: string | null;
  /** Highest `rev` pulled so far, per table. */
  cursors: { collections: number; items: number };
  last_synced_at: string | null;
  root_folder_id: string | null;
  /** chrome bookmark id -> snapshot. This is the sync map. */
  nodes: Record<string, NodeSnap>;
  collections_cache: CachedCollection[];
  /** Collections most recently saved to, newest first. In sync state so sign-out clears it. */
  recent_collection_ids: string[];
  /** Target of the last save; null = Inbox. */
  last_collection_id: string | null;
  last_error: string | null;
  last_summary: SyncSummary | null;
}

export const DEFAULT_SYNC_STATE: SyncState = {
  user_id: null,
  cursors: { collections: 0, items: 0 },
  last_synced_at: null,
  root_folder_id: null,
  nodes: {},
  collections_cache: [],
  recent_collection_ids: [],
  last_collection_id: null,
  last_error: null,
  last_summary: null,
};

interface Lock {
  token: string;
  owner: string;
  boot: string;
  acquired_at: number;
}

type Area = Pick<typeof browser.storage.local, 'get' | 'set' | 'remove'>;

export function createStorage(area: Area = browser.storage.local, bootId: string = crypto.randomUUID()) {
  async function read<T>(key: string): Promise<T | undefined> {
    const res = await area.get(key);
    return res[key] as T | undefined;
  }

  async function getConfig(): Promise<Config> {
    const saved = (await read<Partial<Config>>(STORAGE_KEYS.CONFIG)) ?? {};
    return {
      ...DEFAULT_CONFIG,
      ...saved,
      syncIntervalMinutes: Math.max(1, Math.floor(Number(saved.syncIntervalMinutes) || DEFAULT_CONFIG.syncIntervalMinutes)),
      rootFolderName: (saved.rootFolderName ?? '').trim() || DEFAULT_ROOT_FOLDER,
    };
  }

  async function setConfig(partial: Partial<Config>): Promise<Config> {
    const next = { ...(await getConfig()), ...partial };
    await area.set({ [STORAGE_KEYS.CONFIG]: next });
    return getConfig();
  }

  async function getSyncState(): Promise<SyncState> {
    const saved = (await read<Partial<SyncState>>(STORAGE_KEYS.STATE)) ?? {};
    return {
      ...DEFAULT_SYNC_STATE,
      ...saved,
      cursors: { ...DEFAULT_SYNC_STATE.cursors, ...(saved.cursors ?? {}) },
      nodes: { ...(saved.nodes ?? {}) },
      collections_cache: Array.isArray(saved.collections_cache) ? saved.collections_cache : [],
      recent_collection_ids: Array.isArray(saved.recent_collection_ids) ? saved.recent_collection_ids : [],
    };
  }

  async function setSyncState(patch: Partial<SyncState>): Promise<SyncState> {
    const next = { ...(await getSyncState()), ...patch };
    await area.set({ [STORAGE_KEYS.STATE]: next });
    return next;
  }

  async function resetSyncState(): Promise<void> {
    await area.set({ [STORAGE_KEYS.STATE]: { ...DEFAULT_SYNC_STATE } });
  }

  async function markLibraryChanged(): Promise<void> {
    await area.set({ [STORAGE_KEYS.LIBRARY_CHANGED]: crypto.randomUUID() });
  }

  /**
   * Cross-context lock with TTL. Not truly atomic (storage has no CAS), so after
   * writing we read back and only win if our token is the one that stuck.
   * A lock left by a previous service-worker boot is stale by definition.
   */
  async function acquireLock(owner: string, now = Date.now()): Promise<string | null> {
    const current = await read<Lock>(STORAGE_KEYS.LOCK);
    if (current && current.boot === bootId && now - current.acquired_at < LOCK_TTL_MS) return null;
    const token = crypto.randomUUID();
    await area.set({ [STORAGE_KEYS.LOCK]: { token, owner, boot: bootId, acquired_at: now } satisfies Lock });
    const after = await read<Lock>(STORAGE_KEYS.LOCK);
    return after?.token === token ? token : null;
  }

  async function releaseLock(token: string): Promise<void> {
    const current = await read<Lock>(STORAGE_KEYS.LOCK);
    if (current?.token === token) await area.remove(STORAGE_KEYS.LOCK);
  }

  return { getConfig, setConfig, getSyncState, setSyncState, resetSyncState, markLibraryChanged, acquireLock, releaseLock };
}

export type Storage = ReturnType<typeof createStorage>;
