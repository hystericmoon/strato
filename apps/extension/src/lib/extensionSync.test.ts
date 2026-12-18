import test from 'node:test';
import assert from 'node:assert/strict';

import { createChromeStorageAdapter } from '../../extension/lib/storage.js';
import {
  buildMediaStoragePath,
  createSupabaseClient,
} from '../../extension/lib/supabase.js';
import { computeScaledDimensions } from '../../extension/lib/image-compress.js';
import {
  sortCollectionsTopologically,
  runIncrementalSync,
  saveCurrentTab,
  importChromeBookmarks,
  parseTagsInput,
  validateHttpUrl,
} from '../../extension/lib/sync-engine.js';
import {
  createInMemoryChromeStorageArea,
  createInMemoryBookmarksApi,
  type ChromeBookmarkNode,
} from './hubRuntime';
import { buildZipArchive } from './zipBuilder';
import { resolveBakedSupabaseEnv, renderBakedEnvModule } from './bakedEnv';

test('topological sort places parent collections before nested children', () => {
  const input = [
    { id: 'c3', name: 'Deep Child', parent_id: 'c2' },
    { id: 'c2', name: 'Sub Folder', parent_id: 'c1' },
    { id: 'c1', name: 'Root Folder', parent_id: null },
  ];
  const ordered = sortCollectionsTopologically(input);
  assert.deepEqual(
    ordered.map((c: { id: string }) => c.id),
    ['c1', 'c2', 'c3']
  );
});

test('media bucket storage path always follows ${user_id}/${timestamp}-${filename}', () => {
  const path = buildMediaStoragePath('user-42', 'Hero Shot (1).webp', 1730000000000);
  assert.equal(path, 'user-42/1730000000000-Hero_Shot__1_.webp');
});

test('image dimension scaling caps longest edge at 1600px preserving aspect ratio', () => {
  assert.deepEqual(computeScaledDimensions(3200, 1600, 1600), {
    width: 1600,
    height: 800,
    scaled: true,
  });
  assert.deepEqual(computeScaledDimensions(1200, 900, 1600), {
    width: 1200,
    height: 900,
    scaled: false,
  });
  assert.deepEqual(computeScaledDimensions(1800, 3600, 1600), {
    width: 800,
    height: 1600,
    scaled: true,
  });
});

test('incremental sync creates nested folders, updates bookmarks, removes deleted_at items, and enforces sync lock', async () => {
  const backingMap: Record<string, unknown> = {};
  const storage = createChromeStorageAdapter(createInMemoryChromeStorageArea(backingMap));
  await storage.setConfig({
    supabaseUrl: 'https://test.supabase.co',
    supabaseAnonKey: 'anon-key',
    rootFolderName: 'Strato Sphere',
    syncIntervalMinutes: 10,
  });

  let seq = 200;
  const bookmarksById: Record<string, ChromeBookmarkNode> = {
    '0': { id: '0', title: 'Root' },
    '1': { id: '1', parentId: '0', title: 'Bookmarks Bar' },
    '10': { id: '10', parentId: '1', title: 'Existing Personal' },
    '11': { id: '11', parentId: '10', title: 'MDN', url: 'https://developer.mozilla.org' },
  };
  const bookmarksApi = createInMemoryBookmarksApi(bookmarksById, () => String(seq++));

  const collections = [
    { id: 'col-child', name: 'MV3', parent_id: 'col-parent', updated_at: '2026-11-30T10:00:00.000Z', deleted_at: null },
    { id: 'col-parent', name: 'Engineering', parent_id: null, updated_at: '2026-11-30T10:00:00.000Z', deleted_at: null },
  ];
  const items: Array<Record<string, unknown>> = [
    {
      id: 'item-1',
      type: 'link',
      title: 'Service Workers',
      url: 'https://developer.chrome.com/sw',
      collection_id: 'col-child',
      updated_at: '2026-11-30T10:00:00.000Z',
      deleted_at: null,
    },
    {
      id: 'item-img',
      type: 'image',
      title: 'Ignored non-link item',
      url: 'https://example.com/pic.png',
      collection_id: 'col-child',
      updated_at: '2026-11-30T10:00:00.000Z',
      deleted_at: null,
    },
  ];

  const supabaseApi = {
    fetchCollections: async () => collections,
    fetchLinkItems: async (sinceIso: string | null) =>
      items.filter((i) => i.type === 'link' && (!sinceIso || String(i.updated_at) > sinceIso)),
    createCollection: async (payload: { name: string; parent_id: string | null }) => {
      const col = { id: `col-new-${collections.length + 1}`, ...payload, updated_at: new Date().toISOString(), deleted_at: null };
      collections.push(col);
      return col;
    },
    createItem: async (payload: Record<string, unknown>) => {
      const created = { id: `item-new-${items.length + 1}`, ...payload, updated_at: new Date().toISOString(), deleted_at: null };
      items.push(created);
      return created;
    },
  };

  // Run 1: Initial sync creates Strato Sphere -> Engineering -> MV3 -> Service Workers
  const res1 = await runIncrementalSync({
    storage,
    bookmarksApi,
    supabaseApi,
    now: () => new Date('2026-11-30T10:01:00.000Z'),
  });
  assert.equal(res1.ok, true);
  assert.ok(res1.summary);
  assert.equal(res1.summary.foldersCreated, 2);
  assert.equal(res1.summary.bookmarksCreated, 1);

  const state1 = await storage.getSyncState();
  assert.equal(state1.sync_lock.active, false);
  assert.ok(state1.sync_map.collections['col-parent']);
  assert.ok(state1.sync_map.collections['col-child']);
  assert.ok(state1.sync_map.items['item-1']);

  // Verify nested folder parent relationship in Chrome Bookmarks
  const childFolderId = state1.sync_map.collections['col-child'];
  const parentFolderId = state1.sync_map.collections['col-parent'];
  assert.equal(bookmarksById[childFolderId].parentId, parentFolderId);

  // Verify sync lock blocks overlapping concurrent runs
  await storage.acquireSyncLock('other-worker', Date.now());
  const lockedRes = await runIncrementalSync({ storage, bookmarksApi, supabaseApi });
  assert.equal(lockedRes.skipped, true);
  await storage.releaseSyncLock('other-worker');

  // Run 2: Soft-delete item-1 in Supabase -> Chrome bookmark is removed and sync_map pruned
  items[0].deleted_at = '2026-11-30T10:05:00.000Z';
  items[0].updated_at = '2026-11-30T10:05:00.000Z';
  const res2 = await runIncrementalSync({
    storage,
    bookmarksApi,
    supabaseApi,
    now: () => new Date('2026-11-30T10:06:00.000Z'),
  });
  assert.equal(res2.ok, true);
  assert.ok(res2.summary);
  assert.equal(res2.summary.bookmarksRemoved, 1);
  const state2 = await storage.getSyncState();
  assert.equal(state2.sync_map.items['item-1'], undefined);

  // Run 3: Save current tab directly
  const saved = await saveCurrentTab({
    storage,
    bookmarksApi,
    supabaseApi,
    payload: {
      title: 'Material 3',
      url: 'https://m3.material.io',
      collection_id: 'col-parent',
      tags: 'm3, design, m3',
    },
  });
  assert.equal(saved.ok, true);
  assert.deepEqual(parseTagsInput('m3, design, m3'), ['m3', 'design']);

  // Run 4: Import existing Chrome bookmarks (ignores managed Strato Sphere folder)
  const imported = await importChromeBookmarks({
    storage,
    bookmarksApi,
    supabaseApi,
  });
  assert.equal(imported.ok, true);
  assert.equal(imported.importedCollections, 1); // Existing Personal
  assert.equal(imported.importedBookmarks, 1);   // MDN
});

test('Supabase client automatically refreshes expired JWT via refresh_token before API requests', async () => {
  const backingMap: Record<string, unknown> = {};
  const storage = createChromeStorageAdapter(createInMemoryChromeStorageArea(backingMap));
  await storage.setConfig({
    supabaseUrl: 'https://demo.supabase.co',
    supabaseAnonKey: 'anon-123',
  });
  await storage.setSession({
    access_token: 'expired-token',
    refresh_token: 'valid-refresh-token',
    expires_at: Math.floor(Date.now() / 1000) - 10,
    user: { id: 'user-99', email: 'dev@example.com' },
  });

  const calls: Array<{ url: string; auth: string | null }> = [];
  const mockFetch = async (url: string, init?: RequestInit) => {
    const headers = (init?.headers || {}) as Record<string, string>;
    calls.push({ url, auth: headers.Authorization || null });
    if (url.includes('/auth/v1/token?grant_type=refresh_token')) {
      return new Response(
        JSON.stringify({
          access_token: 'fresh-jwt-token',
          refresh_token: 'rotated-refresh-token',
          expires_in: 3600,
          user: { id: 'user-99', email: 'dev@example.com' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const client = createSupabaseClient(storage, mockFetch as unknown as typeof fetch);
  const rows = await client.fetchCollections();
  assert.deepEqual(rows, []);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].url.includes('grant_type=refresh_token'));
  assert.equal(calls[1].auth, 'Bearer fresh-jwt-token');

  const updatedSession = await storage.getSession();
  assert.equal(updatedSession.access_token, 'fresh-jwt-token');
  assert.equal(updatedSession.refresh_token, 'rotated-refresh-token');
});

test('ZIP builder produces valid PKZIP archive headers and EOCD record', () => {
  const bytes = buildZipArchive([
    { path: 'manifest.json', data: '{"manifest_version":3}' },
    { path: 'icons/icon16.png', data: new Uint8Array([137, 80, 78, 71]) },
  ]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Local file header signature: PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // EOCD signature at end - 22: PK\x05\x06
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  // Entry count = 2
  assert.equal(view.getUint16(bytes.length - 12, true), 2);
});

test('baked Supabase env ignores placeholders and parses valid HTTPS project credentials', () => {
  const placeholder = resolveBakedSupabaseEnv('MY_SUPABASE_URL', 'MY_SUPABASE_ANON_KEY');
  assert.equal(placeholder.isConfigured, false);
  assert.equal(placeholder.supabaseUrl, '');
  assert.equal(placeholder.supabaseAnonKey, '');

  const valid = resolveBakedSupabaseEnv(
    'https://xyzabc.supabase.co/',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig1234'
  );
  assert.equal(valid.isConfigured, true);
  assert.equal(valid.supabaseUrl, 'https://xyzabc.supabase.co');
  assert.equal(valid.projectHost, 'xyzabc.supabase.co');
  assert.ok(valid.maskedAnonKey?.startsWith('eyJhbGci'));
  assert.ok(valid.maskedAnonKey?.endsWith('1234'));

  const moduleSource = renderBakedEnvModule(valid.supabaseUrl, valid.supabaseAnonKey);
  assert.ok(moduleSource.includes('export const BAKED_SUPABASE_URL = "https://xyzabc.supabase.co";'));
  assert.ok(moduleSource.includes('export const BAKED_SUPABASE_ANON_KEY = "eyJhbGci'));
});

test('URL validation allows http/https and rejects javascript:, data:, and malformed URLs', async () => {
  assert.equal(validateHttpUrl('https://m3.material.io/styles'), 'https://m3.material.io/styles');
  assert.equal(validateHttpUrl('http://localhost:3000'), 'http://localhost:3000/');
  assert.equal(validateHttpUrl('javascript:alert(1)'), null);
  assert.equal(validateHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(validateHttpUrl('file:///etc/passwd'), null);
  assert.equal(validateHttpUrl('not a url'), null);

  const backingMap: Record<string, unknown> = {};
  const storage = createChromeStorageAdapter(createInMemoryChromeStorageArea(backingMap));
  const bookmarksApi = createInMemoryBookmarksApi(
    { '0': { id: '0', title: 'Root' }, '1': { id: '1', parentId: '0', title: 'Bookmarks Bar' } },
    () => '999'
  );
  await assert.rejects(
    () =>
      saveCurrentTab({
        storage,
        bookmarksApi,
        supabaseApi: { createItem: async () => ({ id: 'never' }) },
        payload: { title: 'Bad Link', url: 'javascript:alert(1)', collection_id: null, tags: '' },
      }),
    /valid http:\/\/ or https:\/\//i
  );
});

