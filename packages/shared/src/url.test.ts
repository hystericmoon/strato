import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findDuplicateItem,
  getDomain,
  isSafeDisplayUrl,
  isValidHttpUrl,
  normalizeUrl,
} from './url.ts';
import type { Item } from './models.ts';

test('normalizeUrl strips utm_* parameters while preserving non-utm params', () => {
  const input =
    'https://Example.COM/articles/m3?utm_source=twitter&id=42&UTM_MEDIUM=social&ref=home&utm_campaign=launch';
  assert.equal(normalizeUrl(input), 'https://example.com/articles/m3?id=42&ref=home');
});

test('normalizeUrl adds https:// when missing and trims root trailing slash', () => {
  assert.equal(normalizeUrl('m3.material.io/'), 'https://m3.material.io');
  assert.equal(normalizeUrl('  supabase.com/docs?utm_term=db  '), 'https://supabase.com/docs');
});

test('findDuplicateItem matches across utm-tagged variants and ignores deleted items', () => {
  const items: Item[] = [
    {
      id: '1',
      user_id: 'u1',
      collection_id: null,
      type: 'link',
      url: 'https://m3.material.io/styles/color/roles',
      title: 'M3 Color Roles',
      description: null,
      image_url: null,
      media_path: null,
      note: null,
      patterns: null,
      platform: null,
      colors: null,
      source: 'web',
      rev: 1,
      tags: ['m3'],
      is_favorite: false,
      deleted_at: null,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
    {
      id: '2',
      user_id: 'u1',
      collection_id: null,
      type: 'link',
      url: 'https://deleted.example.com',
      title: 'Deleted',
      description: null,
      image_url: null,
      media_path: null,
      note: null,
      patterns: null,
      platform: null,
      colors: null,
      source: 'web',
      rev: 1,
      tags: [],
      is_favorite: false,
      deleted_at: '2026-11-02T00:00:00Z',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-02T00:00:00Z',
    },
  ];

  const dup = findDuplicateItem(
    items,
    'https://m3.material.io/styles/color/roles?utm_source=newsletter&utm_campaign=fall'
  );
  assert.equal(dup?.id, '1');
  assert.equal(findDuplicateItem(items, 'https://deleted.example.com'), null);
});

test('isSafeDisplayUrl blocks javascript and non-image data URIs', () => {
  assert.equal(isSafeDisplayUrl('https://example.com/a'), true);
  assert.equal(isSafeDisplayUrl('/src/assets/images/test.jpg'), false);
  assert.equal(isSafeDisplayUrl('blob:https://example.com/abc'), true);
  assert.equal(isSafeDisplayUrl('data:image/webp;base64,AAAA'), true);
  assert.equal(isSafeDisplayUrl('javascript:alert(1)'), false);
  assert.equal(isSafeDisplayUrl('data:text/html;base64,PHNjcmlwdD4='), false);
});

test('isValidHttpUrl and getDomain behave deterministically', () => {
  assert.equal(isValidHttpUrl('https://stripe.com/docs'), true);
  assert.equal(isValidHttpUrl('not a url'), false);
  assert.equal(getDomain('https://www.are.na/explore'), 'are.na');
});
