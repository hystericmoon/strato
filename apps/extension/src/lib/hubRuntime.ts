/**
 * Production Strato Sphere runtime connected directly to Supabase REST,
 * Auth (with automatic refresh_token rotation), and the media storage bucket.
 */

import { createChromeStorageAdapter, STORAGE_KEYS } from '../../extension/lib/storage.js';
import {
  createSupabaseClient,
  signInWithPassword,
} from '../../extension/lib/supabase.js';
import { computeScaledDimensions } from '../../extension/lib/image-compress.js';
import {
  runIncrementalSync,
  saveCurrentTab,
  importChromeBookmarks,
  validateHttpUrl,
} from '../../extension/lib/sync-engine.js';
import { getBakedSupabaseEnv, type BakedSupabaseEnv } from './bakedEnv';

export interface ExtensionConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  syncIntervalMinutes: number;
  rootFolderName: string;
  theme: 'light' | 'dark' | 'system';
}

export interface SupabaseSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  token_type: string;
  user: {
    id: string;
    email: string;
  };
}

export interface SupabaseCollection {
  id: string;
  user_id: string;
  name: string;
  parent_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SupabaseItem {
  id: string;
  user_id: string;
  type: 'link' | 'image';
  title: string;
  url: string;
  collection_id: string | null;
  tags: string[];
  media_path?: string | null;
  media_url?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ChromeBookmarkNode {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  children?: ChromeBookmarkNode[];
}

export interface SyncState {
  last_synced_at: string | null;
  root_folder_id: string | null;
  sync_map: {
    items: Record<string, string>;
    collections: Record<string, string>;
  };
  sync_lock: {
    active: boolean;
    acquired_at: number;
    owner: string | null;
  };
  last_error: string | null;
  last_summary: {
    foldersCreated: number;
    foldersUpdated: number;
    foldersRemoved: number;
    bookmarksCreated: number;
    bookmarksUpdated: number;
    bookmarksRemoved: number;
    syncedAt: string;
  } | null;
  collections_cache: Array<{ id: string; name: string; parent_id: string | null }>;
}

export interface MediaUploadRecord {
  path: string;
  publicUrl: string;
  bucket: 'media';
  contentType: string;
  bytes: number;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  uploadedAt: string;
}

export interface RuntimeSnapshot {
  config: ExtensionConfig;
  bakedEnv: BakedSupabaseEnv;
  session: SupabaseSession | null;
  syncState: SyncState;
  chromeTree: ChromeBookmarkNode;
  collections: SupabaseCollection[];
  items: SupabaseItem[];
  mediaUploads: MediaUploadRecord[];
  alarmPeriodMinutes: number;
}

const PERSIST_KEY = 'strato_sphere_prod_state_v1';

interface PersistedState {
  storageMap: Record<string, unknown>;
  bookmarksById: Record<string, ChromeBookmarkNode>;
  nextBookmarkSeq: number;
  collections: SupabaseCollection[];
  items: SupabaseItem[];
  mediaUploads: MediaUploadRecord[];
}

function createEmptyState(): PersistedState {
  const bakedEnv = getBakedSupabaseEnv();
  const config: ExtensionConfig = {
    supabaseUrl: bakedEnv.supabaseUrl,
    supabaseAnonKey: bakedEnv.supabaseAnonKey,
    syncIntervalMinutes: 10,
    rootFolderName: 'Strato Sphere',
    theme: 'light',
  };

  const syncState: SyncState = {
    last_synced_at: null,
    root_folder_id: null,
    sync_map: {
      items: {},
      collections: {},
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

  return {
    storageMap: {
      [STORAGE_KEYS.CONFIG]: config,
      [STORAGE_KEYS.SYNC_STATE]: syncState,
    },
    bookmarksById: {
      '0': { id: '0', title: 'Root' },
      '1': { id: '1', parentId: '0', title: 'Bookmarks Bar' },
    },
    nextBookmarkSeq: 100,
    collections: [],
    items: [],
    mediaUploads: [],
  };
}

export function createInMemoryChromeStorageArea(
  backingMap: Record<string, unknown>,
  onChange?: () => void
) {
  return {
    async get(key: string | string[]) {
      if (typeof key === 'string') {
        return key in backingMap ? { [key]: structuredClone(backingMap[key]) } : {};
      }
      const out: Record<string, unknown> = {};
      for (const k of key) {
        if (k in backingMap) out[k] = structuredClone(backingMap[k]);
      }
      return out;
    },
    async set(entries: Record<string, unknown>) {
      for (const [k, v] of Object.entries(entries)) {
        backingMap[k] = structuredClone(v);
      }
      onChange?.();
    },
    async remove(key: string | string[]) {
      const keys = Array.isArray(key) ? key : [key];
      for (const k of keys) {
        delete backingMap[k];
      }
      onChange?.();
    },
  };
}

export function createInMemoryBookmarksApi(
  bookmarksById: Record<string, ChromeBookmarkNode>,
  getNextId: () => string,
  onMutate?: () => void
) {
  function getChildrenSync(parentId: string): ChromeBookmarkNode[] {
    return Object.values(bookmarksById)
      .filter((n) => n.parentId === parentId)
      .map((n) => ({ ...n }));
  }

  function buildTree(nodeId: string): ChromeBookmarkNode {
    const node = bookmarksById[nodeId];
    if (!node) {
      return { id: nodeId, title: 'Unknown', children: [] };
    }
    if (node.url) {
      return { ...node };
    }
    const children = Object.values(bookmarksById)
      .filter((child) => child.parentId === nodeId)
      .map((child) => buildTree(child.id));
    return { ...node, children };
  }

  function removeTreeSync(id: string) {
    const children = Object.values(bookmarksById).filter((n) => n.parentId === id);
    for (const child of children) {
      removeTreeSync(child.id);
    }
    delete bookmarksById[id];
  }

  return {
    async get(id: string) {
      const node = bookmarksById[id];
      if (!node) throw new Error(`Bookmark ${id} not found`);
      return [{ ...node }];
    },
    async getChildren(id: string) {
      return getChildrenSync(id);
    },
    async create(details: { parentId?: string; title?: string; url?: string }) {
      const id = getNextId();
      const node: ChromeBookmarkNode = {
        id,
        parentId: details.parentId || '1',
        title: details.title || '',
        ...(details.url ? { url: details.url } : {}),
      };
      bookmarksById[id] = node;
      onMutate?.();
      return { ...node };
    },
    async update(id: string, changes: { title?: string; url?: string }) {
      const node = bookmarksById[id];
      if (!node) throw new Error(`Bookmark ${id} not found`);
      if (changes.title !== undefined) node.title = changes.title;
      if (changes.url !== undefined) node.url = changes.url;
      onMutate?.();
      return { ...node };
    },
    async move(id: string, destination: { parentId: string }) {
      const node = bookmarksById[id];
      if (!node) throw new Error(`Bookmark ${id} not found`);
      node.parentId = destination.parentId;
      onMutate?.();
      return { ...node };
    },
    async remove(id: string) {
      delete bookmarksById[id];
      onMutate?.();
    },
    async removeTree(id: string) {
      removeTreeSync(id);
      onMutate?.();
    },
    buildTree,
  };
}

export class HubRuntime {
  private data: PersistedState;
  private listeners = new Set<() => void>();
  private storageAdapter: ReturnType<typeof createChromeStorageAdapter>;
  private bookmarksApi: ReturnType<typeof createInMemoryBookmarksApi>;

  constructor() {
    this.data = this.loadPersisted();
    this.storageAdapter = createChromeStorageAdapter(
      createInMemoryChromeStorageArea(this.data.storageMap, () => this.persistAndNotify())
    );
    this.bookmarksApi = createInMemoryBookmarksApi(
      this.data.bookmarksById,
      () => String(this.data.nextBookmarkSeq++),
      () => this.persistAndNotify()
    );
  }

  private loadPersisted(): PersistedState {
    try {
      const raw = window.localStorage.getItem(PERSIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && parsed.storageMap && parsed.bookmarksById) {
          return parsed;
        }
      }
    } catch {
      // Ignore corrupt local storage and start fresh
    }
    return createEmptyState();
  }

  private persistAndNotify() {
    try {
      window.localStorage.setItem(PERSIST_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors
    }
    this.listeners.forEach((fn) => fn());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private requireBakedEnv(): BakedSupabaseEnv {
    const bakedEnv = getBakedSupabaseEnv();
    if (!bakedEnv.isConfigured) {
      throw new Error(
        'Configure SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Project Settings > Secrets first.'
      );
    }
    return bakedEnv;
  }

  private getLiveSupabaseClient() {
    const bakedEnv = this.requireBakedEnv();
    return createSupabaseClient({
      ...this.storageAdapter,
      getConfig: async () => ({
        ...(await this.storageAdapter.getConfig()),
        supabaseUrl: bakedEnv.supabaseUrl,
        supabaseAnonKey: bakedEnv.supabaseAnonKey,
      }),
    });
  }

  async getSnapshot(): Promise<RuntimeSnapshot> {
    const bakedEnv = getBakedSupabaseEnv();
    const [rawConfig, session, syncState] = await Promise.all([
      this.storageAdapter.getConfig(),
      this.storageAdapter.getSession(),
      this.storageAdapter.getSyncState(),
    ]);
    const typedConfig = rawConfig as ExtensionConfig;
    const effectiveConfig: ExtensionConfig = {
      ...typedConfig,
      supabaseUrl: bakedEnv.supabaseUrl,
      supabaseAnonKey: bakedEnv.supabaseAnonKey,
    };
    return {
      config: effectiveConfig,
      bakedEnv,
      session: session as SupabaseSession | null,
      syncState: syncState as SyncState,
      chromeTree: this.bookmarksApi.buildTree('1'),
      collections: structuredClone(this.data.collections),
      items: structuredClone(this.data.items),
      mediaUploads: structuredClone(this.data.mediaUploads),
      alarmPeriodMinutes: Math.max(1, Number(effectiveConfig.syncIntervalMinutes) || 10),
    };
  }

  async refreshRemoteTables() {
    const session = (await this.storageAdapter.getSession()) as SupabaseSession | null;
    const bakedEnv = getBakedSupabaseEnv();
    if (!bakedEnv.isConfigured || !session?.access_token) return;

    const client = this.getLiveSupabaseClient();
    const [collections, items] = await Promise.all([
      client.fetchCollections(null),
      client.fetchAllItems(),
    ]);
    this.data.collections = Array.isArray(collections) ? (collections as SupabaseCollection[]) : [];
    this.data.items = Array.isArray(items) ? (items as SupabaseItem[]) : [];
    await this.storageAdapter.setSyncState({
      collections_cache: this.data.collections
        .filter((c) => !c.deleted_at)
        .map((c) => ({ id: c.id, name: c.name, parent_id: c.parent_id })),
    });
    this.persistAndNotify();
  }

  async updateConfig(partial: Partial<ExtensionConfig>) {
    return this.storageAdapter.setConfig(partial);
  }

  async signIn(email: string, password: string) {
    const bakedEnv = this.requireBakedEnv();
    if (!email.trim() || !password.trim()) {
      throw new Error('Email and password are required.');
    }

    const session = await signInWithPassword({
      supabaseUrl: bakedEnv.supabaseUrl,
      supabaseAnonKey: bakedEnv.supabaseAnonKey,
      email: email.trim(),
      password,
    });
    await this.storageAdapter.setSession(session);
    await this.refreshRemoteTables().catch(() => {
      // Tables may not be queried yet if user hasn't created schema; surfaced on sync
    });
    return session as SupabaseSession;
  }

  async signOut() {
    await this.storageAdapter.setSession(null);
    this.data.collections = [];
    this.data.items = [];
    this.data.mediaUploads = [];
    await this.storageAdapter.setSyncState({
      collections_cache: [],
      last_error: null,
    });
    this.persistAndNotify();
  }

  async refreshJwt() {
    const client = this.getLiveSupabaseClient();
    const { session } = await client.getValidSession(true);
    return session as SupabaseSession;
  }

  async syncNow() {
    try {
      const client = this.getLiveSupabaseClient();
      const result = await runIncrementalSync({
        storage: this.storageAdapter,
        bookmarksApi: this.bookmarksApi,
        supabaseApi: client,
        owner: 'manual-popup',
      });
      if (result.ok) {
        await this.refreshRemoteTables().catch(() => {});
      }
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.storageAdapter.setSyncState({ last_error: message });
      return { ok: false, error: message };
    }
  }

  async saveTab(payload: {
    title: string;
    url: string;
    collection_id: string | null;
    tags: string;
  }) {
    const client = this.getLiveSupabaseClient();
    const res = await saveCurrentTab({
      storage: this.storageAdapter,
      bookmarksApi: this.bookmarksApi,
      supabaseApi: client,
      payload,
      owner: 'popup-save',
    });
    await this.refreshRemoteTables().catch(() => {});
    return res;
  }

  async importChromeBookmarks() {
    try {
      const client = this.getLiveSupabaseClient();
      const res = await importChromeBookmarks({
        storage: this.storageAdapter,
        bookmarksApi: this.bookmarksApi,
        supabaseApi: client,
        owner: 'manual-import',
      });
      if (res.ok) {
        await this.refreshRemoteTables().catch(() => {});
      }
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.storageAdapter.setSyncState({ last_error: message });
      return { ok: false, error: message };
    }
  }

  async addRemoteCollection(name: string, parentId: string | null) {
    const client = this.getLiveSupabaseClient();
    const created = await client.createCollection({
      name: name.trim(),
      parent_id: parentId,
    });
    await this.refreshRemoteTables();
    return created as SupabaseCollection;
  }

  async addRemoteLinkItem(
    title: string,
    url: string,
    collectionId: string | null,
    tags: string[]
  ) {
    const safeUrl = validateHttpUrl(url);
    if (!safeUrl) {
      throw new Error('Enter a valid URL starting with https:// or http://.');
    }
    const client = this.getLiveSupabaseClient();
    const created = await client.createItem({
      type: 'link',
      title: title.trim(),
      url: safeUrl,
      collection_id: collectionId,
      tags,
    });
    await this.refreshRemoteTables();
    return created as SupabaseItem;
  }

  async toggleSoftDeleteItem(itemId: string) {
    const client = this.getLiveSupabaseClient();
    const existing = this.data.items.find((i) => i.id === itemId);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    await client.updateItem(itemId, {
      deleted_at: existing.deleted_at ? null : nowIso,
      updated_at: nowIso,
    });
    await this.refreshRemoteTables();
  }

  async toggleSoftDeleteCollection(collectionId: string) {
    const client = this.getLiveSupabaseClient();
    const existing = this.data.collections.find((c) => c.id === collectionId);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    await client.updateCollection(collectionId, {
      deleted_at: existing.deleted_at ? null : nowIso,
      updated_at: nowIso,
    });
    await this.refreshRemoteTables();
  }

  /**
   * Compresses a user-selected image file to max 1600px JPEG/WebP via Canvas,
   * uploads it to the real Supabase `media` bucket under `${user_id}/${Date.now()}-${filename}`,
   * and inserts a `type = 'image'` row into Supabase `items`.
   */
  async uploadImageFileToHub(file: File, title?: string) {
    if (!file.type.startsWith('image/')) {
      throw new Error('Select an image file (PNG, JPG, WebP, or GIF).');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Image file must be 25 MB or smaller.');
    }
    const client = this.getLiveSupabaseClient();
    const objectUrl = URL.createObjectURL(file);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode selected image file.'));
        el.src = objectUrl;
      });

      const originalWidth = img.naturalWidth || 1600;
      const originalHeight = img.naturalHeight || 900;
      const { width, height } = computeScaledDimensions(originalWidth, originalHeight, 1600);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas 2D context unavailable.');
      }
      ctx.drawImage(img, 0, 0, width, height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error('Image compression failed.'));
          },
          'image/webp',
          0.85
        );
      });

      const isWebp = blob.type === 'image/webp';
      const ext = isWebp ? 'webp' : 'jpg';
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
      const finalName = `${baseName}.${ext}`;

      const uploaded = await client.uploadMedia({
        blob,
        filename: finalName,
        contentType: blob.type || 'image/jpeg',
      });

      const uploadRecord: MediaUploadRecord = {
        path: uploaded.path,
        publicUrl: uploaded.publicUrl,
        bucket: 'media',
        contentType: blob.type || 'image/jpeg',
        bytes: blob.size,
        width,
        height,
        originalWidth,
        originalHeight,
        uploadedAt: new Date().toISOString(),
      };
      this.data.mediaUploads.unshift(uploadRecord);

      const item = await client.createItem({
        type: 'image',
        title: (title || '').trim() || finalName,
        url: uploaded.publicUrl,
        collection_id: null,
        tags: ['media'],
        media_path: uploaded.path,
        media_url: uploaded.publicUrl,
      });

      await this.refreshRemoteTables().catch(() => {});
      this.persistAndNotify();
      return { item, uploadRecord };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export const hubRuntime = new HubRuntime();
