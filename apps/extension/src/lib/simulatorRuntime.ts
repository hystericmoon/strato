/**
 * Interactive Chrome MV3 Runtime Engine for the Web Workbench.
 * Executes the real MV3 sync engine & storage adapters in-browser with:
 * - localStorage-backed chrome.storage.local simulation
 * - Full hierarchical chrome.bookmarks tree simulation
 * - Deterministic Sandbox Supabase backend (plus real Live Supabase REST option)
 * - Browser Canvas <= 1600px JPEG/WebP image compression for "Save image to Hub"
 */

import { createChromeStorageAdapter, STORAGE_KEYS } from '../../extension/lib/storage.js';
import {
  buildMediaStoragePath,
  createSupabaseClient,
  signInWithPassword,
} from '../../extension/lib/supabase.js';
import { computeScaledDimensions } from '../../extension/lib/image-compress.js';
import {
  runIncrementalSync,
  saveCurrentTab,
  importChromeBookmarks,
} from '../../extension/lib/sync-engine.js';
import { getBakedSupabaseEnv, type BakedSupabaseEnv } from './bakedEnv';

export interface ExtensionConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  syncIntervalMinutes: number;
  rootFolderName: string;
  theme: 'light' | 'dark' | 'system';
  connectionMode: 'sandbox' | 'live';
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
  meta?: {
    originalWidth?: number;
    originalHeight?: number;
    compressedWidth?: number;
    compressedHeight?: number;
    mimeType?: string;
    bytes?: number;
  };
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
  bucket: 'media';
  contentType: string;
  bytes: number;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  previewDataUrl: string;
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

export interface SimulatedTab {
  id: string;
  title: string;
  url: string;
}

export const SAMPLE_TABS: SimulatedTab[] = [
  {
    id: 'tab-1',
    title: 'Material Design 3 — Color System & Tonal Surfaces',
    url: 'https://m3.material.io/styles/color/system/overview',
  },
  {
    id: 'tab-2',
    title: 'Chrome Extensions — Manifest V3 Service Workers',
    url: 'https://developer.chrome.com/docs/extensions/develop/concepts/service-workers',
  },
  {
    id: 'tab-3',
    title: 'Supabase Row Level Security & Storage Policies',
    url: 'https://supabase.com/docs/guides/database/postgres/row-level-security',
  },
];

const PERSIST_KEY = 'hub_sync_workbench_state_v1';
const DEMO_USER_ID = 'u-9f4e2a1b-7c3d-4e8a-9b10';

interface PersistedWorkbenchData {
  storageMap: Record<string, unknown>;
  bookmarksById: Record<string, ChromeBookmarkNode>;
  nextBookmarkSeq: number;
  collections: SupabaseCollection[];
  items: SupabaseItem[];
  mediaUploads: MediaUploadRecord[];
}

function createInitialData(): PersistedWorkbenchData {
  const baseTime = '2026-11-29T18:30:00.000Z';
  const session: SupabaseSession = {
    access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.hub_sync_demo_jwt',
    refresh_token: 'rt_hub_sync_94f8c2a1e7b0',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user: {
      id: DEMO_USER_ID,
      email: 'alex.chen@studio.dev',
    },
  };

  const bakedEnv = getBakedSupabaseEnv();
  const config: ExtensionConfig = {
    supabaseUrl: bakedEnv.supabaseUrl || 'https://demo-hubsync.supabase.co',
    supabaseAnonKey: bakedEnv.supabaseAnonKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo_anon_key_rls',
    syncIntervalMinutes: 10,
    rootFolderName: 'Hub Sync',
    theme: 'light',
    connectionMode: bakedEnv.isConfigured ? 'live' : 'sandbox',
  };

  const collections: SupabaseCollection[] = [
    {
      id: 'col-design',
      user_id: DEMO_USER_ID,
      name: 'Design Systems',
      parent_id: null,
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
    {
      id: 'col-eng',
      user_id: DEMO_USER_ID,
      name: 'Engineering',
      parent_id: null,
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
    {
      id: 'col-eng-web',
      user_id: DEMO_USER_ID,
      name: 'Chrome Extensions',
      parent_id: 'col-eng',
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
    {
      id: 'col-reading',
      user_id: DEMO_USER_ID,
      name: 'Reading List',
      parent_id: null,
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
  ];

  const items: SupabaseItem[] = [
    {
      id: 'item-m3-tokens',
      user_id: DEMO_USER_ID,
      type: 'link',
      title: 'Material 3 Design Tokens Guide',
      url: 'https://m3.material.io/foundations/design-tokens/overview',
      collection_id: 'col-design',
      tags: ['m3', 'tokens'],
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
    {
      id: 'item-mv3-alarms',
      user_id: DEMO_USER_ID,
      type: 'link',
      title: 'chrome.alarms API Reference',
      url: 'https://developer.chrome.com/docs/extensions/reference/api/alarms',
      collection_id: 'col-eng-web',
      tags: ['chrome', 'mv3'],
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
    {
      id: 'item-pg-rls',
      user_id: DEMO_USER_ID,
      type: 'link',
      title: 'PostgreSQL Row Security Policies',
      url: 'https://www.postgresql.org/docs/current/ddl-rowsecurity.html',
      collection_id: 'col-eng',
      tags: ['postgres', 'rls'],
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
    {
      id: 'item-type-scale',
      user_id: DEMO_USER_ID,
      type: 'link',
      title: 'Practical Typography & Grid Math',
      url: 'https://practicaltypography.com/',
      collection_id: 'col-reading',
      tags: ['typography'],
      created_at: baseTime,
      updated_at: baseTime,
      deleted_at: null,
    },
  ];

  // Simulated Chrome Bookmarks Bar with two existing personal bookmarks (ready for Import Chrome Bookmarks)
  const bookmarksById: Record<string, ChromeBookmarkNode> = {
    '0': { id: '0', title: 'Root' },
    '1': { id: '1', parentId: '0', title: 'Bookmarks Bar' },
    '10': { id: '10', parentId: '1', title: 'Personal Docs' },
    '11': {
      id: '11',
      parentId: '10',
      title: 'MDN Web Docs — OffscreenCanvas',
      url: 'https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas',
    },
    '12': {
      id: '12',
      parentId: '1',
      title: 'TypeScript Handbook',
      url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    },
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
    collections_cache: collections.map((c) => ({
      id: c.id,
      name: c.name,
      parent_id: c.parent_id,
    })),
  };

  return {
    storageMap: {
      [STORAGE_KEYS.CONFIG]: config,
      [STORAGE_KEYS.SESSION]: session,
      [STORAGE_KEYS.SYNC_STATE]: syncState,
    },
    bookmarksById,
    nextBookmarkSeq: 100,
    collections,
    items,
    mediaUploads: [],
  };
}

export function createInMemoryChromeStorageArea(backingMap: Record<string, unknown>, onChange?: () => void) {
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

export class ExtensionSimulatorRuntime {
  private data: PersistedWorkbenchData;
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

  private loadPersisted(): PersistedWorkbenchData {
    try {
      const raw = window.localStorage.getItem(PERSIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedWorkbenchData;
        if (parsed && parsed.storageMap && parsed.bookmarksById && Array.isArray(parsed.collections)) {
          return parsed;
        }
      }
    } catch {
      // Ignore corrupt storage and start clean
    }
    return createInitialData();
  }

  private persistAndNotify() {
    try {
      window.localStorage.setItem(PERSIST_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors in sandbox
    }
    this.listeners.forEach((fn) => fn());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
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
      supabaseUrl: bakedEnv.isConfigured ? bakedEnv.supabaseUrl : typedConfig.supabaseUrl,
      supabaseAnonKey: bakedEnv.isConfigured ? bakedEnv.supabaseAnonKey : typedConfig.supabaseAnonKey,
      connectionMode: typedConfig.connectionMode || (bakedEnv.isConfigured ? 'live' : 'sandbox'),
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

  private getSupabaseApi(config: ExtensionConfig) {
    const bakedEnv = getBakedSupabaseEnv();
    if (config.connectionMode === 'live') {
      if (!bakedEnv.isConfigured) {
        throw new Error(
          'Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Project Settings (Secrets) to use Live Supabase mode.'
        );
      }
      return createSupabaseClient({
        ...this.storageAdapter,
        getConfig: async () => ({
          ...(await this.storageAdapter.getConfig()),
          supabaseUrl: bakedEnv.supabaseUrl,
          supabaseAnonKey: bakedEnv.supabaseAnonKey,
        }),
      });
    }

    // Sandbox Supabase REST client mirroring the exact REST contract & RLS behavior
    const storageAdapter = this.storageAdapter;
    const data = this.data;

    const requireAuth = async () => {
      const session = (await storageAdapter.getSession()) as SupabaseSession | null;
      if (!session?.access_token) {
        throw new Error('Sign in with your Supabase account in Options to run RLS sync.');
      }
      const nowSec = Math.floor(Date.now() / 1000);
      if (session.expires_at - nowSec <= 60) {
        const refreshed: SupabaseSession = {
          ...session,
          access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.refreshed_${Date.now()}`,
          expires_at: nowSec + 3600,
        };
        await storageAdapter.setSession(refreshed);
        return refreshed;
      }
      return session;
    };

    return {
      getValidSession: async (forceRefresh = false) => {
        const current = await requireAuth();
        if (forceRefresh) {
          const refreshed: SupabaseSession = {
            ...current,
            access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.refreshed_${Date.now()}`,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
          };
          await storageAdapter.setSession(refreshed);
          return { config, session: refreshed };
        }
        return { config, session: current };
      },
      fetchCollections: async (sinceIso: string | null = null) => {
        await requireAuth();
        return data.collections.filter((c) => !sinceIso || c.updated_at > sinceIso);
      },
      fetchLinkItems: async (sinceIso: string | null = null) => {
        await requireAuth();
        return data.items.filter(
          (item) => item.type === 'link' && (!sinceIso || item.updated_at > sinceIso)
        );
      },
      createCollection: async ({ name, parent_id = null }: { name: string; parent_id?: string | null }) => {
        const session = await requireAuth();
        const nowIso = new Date().toISOString();
        const col: SupabaseCollection = {
          id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          user_id: session.user.id,
          name,
          parent_id,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
        };
        data.collections.push(col);
        this.persistAndNotify();
        return col;
      },
      createItem: async (payload: Partial<SupabaseItem>) => {
        const session = await requireAuth();
        const nowIso = new Date().toISOString();
        const item: SupabaseItem = {
          id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          user_id: session.user.id,
          type: (payload.type as 'link' | 'image') || 'link',
          title: payload.title || payload.url || 'Untitled',
          url: payload.url || '',
          collection_id: payload.collection_id ?? null,
          tags: Array.isArray(payload.tags) ? payload.tags : [],
          media_path: payload.media_path ?? null,
          media_url: payload.media_url ?? null,
          meta: payload.meta,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
        };
        data.items.unshift(item);
        this.persistAndNotify();
        return item;
      },
      uploadMedia: async ({
        blob,
        filename,
        contentType,
      }: {
        blob: Blob;
        filename: string;
        contentType: string;
      }) => {
        const session = await requireAuth();
        const storagePath = buildMediaStoragePath(session.user.id, filename);
        const baseUrl = (config.supabaseUrl || 'https://demo-hubsync.supabase.co').replace(/\/+$/, '');
        return {
          path: storagePath,
          publicUrl: `${baseUrl}/storage/v1/object/public/media/${storagePath}`,
          bytes: blob.size,
          contentType,
        };
      },
    };
  }

  async updateConfig(partial: Partial<ExtensionConfig>) {
    return this.storageAdapter.setConfig(partial);
  }

  async signIn(email: string, password: string) {
    const config = (await this.storageAdapter.getConfig()) as ExtensionConfig;
    const bakedEnv = getBakedSupabaseEnv();
    if (!email.trim() || !password.trim()) {
      throw new Error('Email and password are required.');
    }

    if (config.connectionMode === 'live') {
      if (!bakedEnv.isConfigured) {
        throw new Error(
          'Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Project Settings (Secrets) before signing in to Live Supabase.'
        );
      }
      const session = await signInWithPassword({
        supabaseUrl: bakedEnv.supabaseUrl,
        supabaseAnonKey: bakedEnv.supabaseAnonKey,
        email: email.trim(),
        password,
      });
      await this.storageAdapter.setSession(session);
      return session as SupabaseSession;
    }

    const session: SupabaseSession = {
      access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sandbox_${Date.now()}`,
      refresh_token: `rt_sandbox_${Math.random().toString(36).slice(2, 12)}`,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: 'bearer',
      user: {
        id: DEMO_USER_ID,
        email: email.trim(),
      },
    };
    await this.storageAdapter.setSession(session);
    return session;
  }

  async signOut() {
    await this.storageAdapter.setSession(null);
  }

  async refreshJwt() {
    const config = (await this.storageAdapter.getConfig()) as ExtensionConfig;
    const supabaseApi = this.getSupabaseApi(config);
    const { session } = await supabaseApi.getValidSession(true);
    return session as SupabaseSession;
  }

  async syncNow() {
    const config = (await this.storageAdapter.getConfig()) as ExtensionConfig;
    const supabaseApi = this.getSupabaseApi(config);
    return runIncrementalSync({
      storage: this.storageAdapter,
      bookmarksApi: this.bookmarksApi,
      supabaseApi,
      owner: 'manual-popup',
    });
  }

  async saveTab(payload: {
    title: string;
    url: string;
    collection_id: string | null;
    tags: string;
  }) {
    const config = (await this.storageAdapter.getConfig()) as ExtensionConfig;
    const supabaseApi = this.getSupabaseApi(config);
    return saveCurrentTab({
      storage: this.storageAdapter,
      bookmarksApi: this.bookmarksApi,
      supabaseApi,
      payload,
      owner: 'popup-save',
    });
  }

  async importChromeBookmarks() {
    const config = (await this.storageAdapter.getConfig()) as ExtensionConfig;
    const supabaseApi = this.getSupabaseApi(config);
    return importChromeBookmarks({
      storage: this.storageAdapter,
      bookmarksApi: this.bookmarksApi,
      supabaseApi,
      owner: 'manual-import',
    });
  }

  async addRemoteCollection(name: string, parentId: string | null) {
    const session = (await this.storageAdapter.getSession()) as SupabaseSession | null;
    const nowIso = new Date(Date.now() + 1000).toISOString();
    const col: SupabaseCollection = {
      id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      user_id: session?.user?.id || DEMO_USER_ID,
      name: name.trim(),
      parent_id: parentId,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    this.data.collections.push(col);
    this.persistAndNotify();
    return col;
  }

  async addRemoteLinkItem(title: string, url: string, collectionId: string | null, tags: string[]) {
    const session = (await this.storageAdapter.getSession()) as SupabaseSession | null;
    const nowIso = new Date(Date.now() + 1000).toISOString();
    const item: SupabaseItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      user_id: session?.user?.id || DEMO_USER_ID,
      type: 'link',
      title: title.trim(),
      url: url.trim(),
      collection_id: collectionId,
      tags,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    this.data.items.unshift(item);
    this.persistAndNotify();
    return item;
  }

  async toggleSoftDeleteItem(itemId: string) {
    const item = this.data.items.find((i) => i.id === itemId);
    if (!item) return;
    const nowIso = new Date(Date.now() + 1000).toISOString();
    item.deleted_at = item.deleted_at ? null : nowIso;
    item.updated_at = nowIso;
    this.persistAndNotify();
  }

  async toggleSoftDeleteCollection(collectionId: string) {
    const col = this.data.collections.find((c) => c.id === collectionId);
    if (!col) return;
    const nowIso = new Date(Date.now() + 1000).toISOString();
    col.deleted_at = col.deleted_at ? null : nowIso;
    col.updated_at = nowIso;
    this.persistAndNotify();
  }

  /**
   * Simulates right-click contextMenus "Save image to Hub":
   * Loads image -> Canvas compresses to max 1600px JPEG/WebP -> uploads to media bucket
   * under ${user_id}/${Date.now()}-${filename} -> inserts type='image' row in items.
   */
  async saveImageViaContextMenu({
    sourceUrl,
    filename,
    pageUrl,
    title,
  }: {
    sourceUrl: string;
    filename: string;
    pageUrl: string;
    title: string;
  }) {
    const config = (await this.storageAdapter.getConfig()) as ExtensionConfig;
    const supabaseApi = this.getSupabaseApi(config);

    // Load and compress via browser HTMLCanvasElement (mirrors OffscreenCanvas in MV3 worker)
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image for compression.'));
      el.src = sourceUrl;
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
    const baseName = filename.replace(/\.[^.]+$/, '') || 'capture';
    const finalName = `${baseName}.${ext}`;

    const uploaded = await supabaseApi.uploadMedia({
      blob,
      filename: finalName,
      contentType: blob.type || 'image/jpeg',
    });

    const previewDataUrl = canvas.toDataURL(isWebp ? 'image/webp' : 'image/jpeg', 0.72);

    const uploadRecord: MediaUploadRecord = {
      path: uploaded.path,
      bucket: 'media',
      contentType: blob.type || 'image/jpeg',
      bytes: blob.size,
      width,
      height,
      originalWidth,
      originalHeight,
      previewDataUrl,
      uploadedAt: new Date().toISOString(),
    };
    this.data.mediaUploads.unshift(uploadRecord);

    const item = await supabaseApi.createItem({
      type: 'image',
      title,
      url: pageUrl,
      collection_id: null,
      tags: ['context-menu', 'media'],
      media_path: uploaded.path,
      media_url: uploaded.publicUrl,
      meta: {
        originalWidth,
        originalHeight,
        compressedWidth: width,
        compressedHeight: height,
        mimeType: uploadRecord.contentType,
        bytes: blob.size,
      },
    });

    this.persistAndNotify();
    return { item, uploadRecord };
  }

  resetDemo() {
    this.data = createInitialData();
    this.storageAdapter = createChromeStorageAdapter(
      createInMemoryChromeStorageArea(this.data.storageMap, () => this.persistAndNotify())
    );
    this.bookmarksApi = createInMemoryBookmarksApi(
      this.data.bookmarksById,
      () => String(this.data.nextBookmarkSeq++),
      () => this.persistAndNotify()
    );
    this.persistAndNotify();
  }
}

export const simulatorRuntime = new ExtensionSimulatorRuntime();
