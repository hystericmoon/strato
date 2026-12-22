import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCollectionTree,
  computeQuickCounts,
  computeTagStats,
  filterItems,
  parseTagsInput,
} from './collections.ts';
import type { Collection, Item } from './models.ts';

const collections: Collection[] = [
  {
    id: 'c-arch',
    user_id: 'u1',
    parent_id: null,
    name: 'Architecture',
    icon: 'building',
    color: '#1a5c8a',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    deleted_at: null,
    rev: 1,
  },
  {
    id: 'c-nordic',
    user_id: 'u1',
    parent_id: 'c-arch',
    name: 'Nordic Minimal',
    icon: 'mountain',
    color: '#2d6a4f',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    deleted_at: null,
    rev: 1,
  },
  {
    id: 'c-design',
    user_id: 'u1',
    parent_id: null,
    name: 'Design Systems',
    icon: 'layers',
    color: '#68587a',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    deleted_at: null,
    rev: 1,
  },
];

const items: Item[] = [
  {
    id: 'i1',
    user_id: 'u1',
    collection_id: 'c-nordic',
    type: 'image',
    url: null,
    title: 'Fjord Timber Cabin',
    description: 'Charred larch cantilevered studio.',
    image_url: null,
    media_path: 'u1/1-cabin.webp',
    note: null,
    patterns: null,
    platform: null,
    colors: null,
    tags: ['architecture', 'nordic'],
    is_favorite: true,
    deleted_at: null,
    created_at: '2026-11-10T10:00:00Z',
    updated_at: '2026-11-10T10:00:00Z',
    source: 'web',
    rev: 1,
  },
  {
    id: 'i2',
    user_id: 'u1',
    collection_id: 'c-arch',
    type: 'link',
    url: 'https://archdaily.example/brutalist',
    title: 'Board-Formed Concrete Study',
    description: 'Courtyard light and shadow monograph.',
    image_url: null,
    media_path: null,
    note: null,
    patterns: null,
    platform: null,
    colors: null,
    tags: ['architecture', 'concrete'],
    is_favorite: false,
    deleted_at: null,
    created_at: '2026-11-12T10:00:00Z',
    updated_at: '2026-11-12T10:00:00Z',
    source: 'web',
    rev: 1,
  },
  {
    id: 'i3',
    user_id: 'u1',
    collection_id: null,
    type: 'note',
    url: null,
    title: 'Material 3 Tonal Elevation Notes',
    description: 'Use surfaceContainerLow for cards and surfaceContainerHigh for search.',
    image_url: null,
    media_path: null,
    note: null,
    patterns: null,
    platform: null,
    colors: null,
    tags: ['m3', 'tokens'],
    is_favorite: true,
    deleted_at: null,
    created_at: '2026-11-15T10:00:00Z',
    updated_at: '2026-11-15T10:00:00Z',
    source: 'web',
    rev: 1,
  },
];

test('buildCollectionTree nests children and rolls up item counts', () => {
  const tree = buildCollectionTree(collections, items);
  assert.equal(tree.length, 2);
  const arch = tree.find((c) => c.id === 'c-arch');
  assert.ok(arch);
  assert.equal(arch.directCount, 1);
  assert.equal(arch.totalCount, 2);
  assert.equal(arch.children.length, 1);
  assert.equal(arch.children[0].id, 'c-nordic');
  assert.equal(arch.children[0].depth, 1);
});

test('computeQuickCounts and computeTagStats reflect active items', () => {
  assert.deepEqual(computeQuickCounts(items), { all: 3, favorites: 2, unsorted: 1 });
  const stats = computeTagStats(items);
  assert.equal(stats[0].tag, 'architecture');
  assert.equal(stats[0].count, 2);
});

test('filterItems filters by parent collection including descendants, tags, and search', () => {
  const archItems = filterItems(items, collections, {
    quickFilter: null,
    collectionId: 'c-arch',
    selectedTags: [],
    searchQuery: '',
  });
  assert.deepEqual(
    archItems.map((i) => i.id),
    ['i2', 'i1']
  );

  const searchByUrl = filterItems(items, collections, {
    quickFilter: 'all',
    collectionId: null,
    selectedTags: [],
    searchQuery: 'archdaily.example',
  });
  assert.deepEqual(
    searchByUrl.map((i) => i.id),
    ['i2']
  );

  const byTag = filterItems(items, collections, {
    quickFilter: 'all',
    collectionId: null,
    selectedTags: ['nordic'],
    searchQuery: '',
  });
  assert.deepEqual(
    byTag.map((i) => i.id),
    ['i1']
  );
});

test('buildCollectionTree ignores soft-deleted collections', () => {
  const withDeleted: Collection[] = [
    ...collections,
    { ...collections[0], id: 'c-gone', name: 'Gone', deleted_at: '2026-11-20T00:00:00Z' },
  ];
  const tree = buildCollectionTree(withDeleted, items);
  assert.equal(tree.some((c) => c.id === 'c-gone'), false);
});

test('parseTagsInput normalizes and deduplicates comma-separated tags', () => {
  assert.deepEqual(parseTagsInput(' #Design, M3 , design,  Editorial '), [
    'design',
    'm3',
    'editorial',
  ]);
});

test('filterItems search matches the note', () => {
  const noted = items.map((item) =>
    item.id === 'i1' ? { ...item, note: 'Reuse this joinery detail' } : item
  );
  const found = filterItems(noted, collections, {
    quickFilter: 'all',
    collectionId: null,
    selectedTags: [],
    searchQuery: 'JOINERY',
  });
  assert.deepEqual(found.map((item) => item.id), ['i1']);
});
