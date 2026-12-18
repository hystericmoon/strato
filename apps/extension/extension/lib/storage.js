/**
 * Persistent chrome.storage.local adapter for MV3 ephemeral service workers.
 * Stores config, Supabase auth session, sync_map, last_synced_at, and lock flags.
 */

import { BAKED_SUPABASE_URL, BAKED_SUPABASE_ANON_KEY } from './env.js';

export const STORAGE_KEYS = {
  CONFIG: 'strato_sphere_config',
  SESSION: 'strato_sphere_session',
  SYNC_STATE: 'strato_sphere_state',
};

export const LOCK_TTL_MS = 120_000;

export const DEFAULT_CONFIG = {
  supabaseUrl: BAKED_SUPABASE_URL,
  supabaseAnonKey: BAKED_SUPABASE_ANON_KEY,
  syncIntervalMinutes: 10,
  rootFolderName: 'Strato Sphere',
  theme: 'system',
};

export const DEFAULT_SYNC_STATE = {
  last_synced_at: null,
  root_folder_id: null,
  sync_map: {
    items: {},       // supabase item_id -> chromeBookmarkId
    collections: {}, // supabase collection_id -> chromeFolderId
  },
  sync_lock: {
    active: false,
    acquired_at: 0,
    owner: null,
  },
  last_error: null,
  last_summary: null,
  collections_cache: [],
};

export function createChromeStorageAdapter(storageArea = chrome.storage.local) {
  async function getConfig() {
    const res = await storageArea.get(STORAGE_KEYS.CONFIG);
    const saved = res[STORAGE_KEYS.CONFIG] || {};
    return {
      ...DEFAULT_CONFIG,
      ...saved,
      supabaseUrl: BAKED_SUPABASE_URL || saved.supabaseUrl || '',
      supabaseAnonKey: BAKED_SUPABASE_ANON_KEY || saved.supabaseAnonKey || '',
    };
  }

  async function setConfig(partial) {
    const current = await getConfig();
    const next = {
      ...current,
      ...partial,
      syncIntervalMinutes: Math.max(
        1,
        Number.parseInt(partial.syncIntervalMinutes ?? current.syncIntervalMinutes, 10) || 10
      ),
      rootFolderName: (partial.rootFolderName ?? current.rootFolderName ?? 'Strato Sphere').trim() || 'Strato Sphere',
    };
    await storageArea.set({ [STORAGE_KEYS.CONFIG]: next });
    return next;
  }

  async function getSession() {
    const res = await storageArea.get(STORAGE_KEYS.SESSION);
    return res[STORAGE_KEYS.SESSION] || null;
  }

  async function setSession(session) {
    if (!session) {
      await storageArea.remove(STORAGE_KEYS.SESSION);
      return null;
    }
    await storageArea.set({ [STORAGE_KEYS.SESSION]: session });
    return session;
  }

  async function getSyncState() {
    const res = await storageArea.get(STORAGE_KEYS.SYNC_STATE);
    const saved = res[STORAGE_KEYS.SYNC_STATE] || {};
    return {
      ...DEFAULT_SYNC_STATE,
      ...saved,
      sync_map: {
        items: { ...(saved.sync_map?.items || {}) },
        collections: { ...(saved.sync_map?.collections || {}) },
      },
      sync_lock: {
        ...DEFAULT_SYNC_STATE.sync_lock,
        ...(saved.sync_lock || {}),
      },
      collections_cache: Array.isArray(saved.collections_cache) ? saved.collections_cache : [],
    };
  }

  async function setSyncState(updater) {
    const current = await getSyncState();
    const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
    await storageArea.set({ [STORAGE_KEYS.SYNC_STATE]: next });
    return next;
  }

  async function acquireSyncLock(owner, nowMs = Date.now()) {
    const state = await getSyncState();
    const lock = state.sync_lock;
    if (lock?.active && nowMs - (lock.acquired_at || 0) < LOCK_TTL_MS) {
      return false;
    }
    await setSyncState({
      sync_lock: { active: true, acquired_at: nowMs, owner },
    });
    return true;
  }

  async function releaseSyncLock(owner) {
    const state = await getSyncState();
    if (!state.sync_lock?.active) return;
    if (owner && state.sync_lock.owner && state.sync_lock.owner !== owner) return;
    await setSyncState({
      sync_lock: { active: false, acquired_at: 0, owner: null },
    });
  }

  async function isSyncLocked(nowMs = Date.now()) {
    const state = await getSyncState();
    const lock = state.sync_lock;
    return Boolean(lock?.active && nowMs - (lock.acquired_at || 0) < LOCK_TTL_MS);
  }

  return {
    getConfig,
    setConfig,
    getSession,
    setSession,
    getSyncState,
    setSyncState,
    acquireSyncLock,
    releaseSyncLock,
    isSyncLocked,
  };
}
