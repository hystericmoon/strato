import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterItems } from './collections.ts';
import { COLOR_FAMILIES } from './colors.ts';
import { SWATCHES, availableFacets, itemPatterns, itemPlatform, parseSearch, type FindCriteria } from './find.ts';
import type { Item } from './models.ts';

let n = 0;
const item = (over: Partial<Item>): Item => ({
  id: `i${++n}`, user_id: 'u', collection_id: null, type: 'link', url: 'https://example.com', title: '',
  description: null, image_url: null, media_path: null, note: null, patterns: null, platform: null, colors: null,
  tags: [], is_favorite: false, source: 'web', created_at: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`,
  updated_at: '2026-01-01T00:00:00Z', deleted_at: null, rev: n, ...over,
});
const find = (items: Item[], searchQuery: string, criteria?: Partial<FindCriteria>) =>
  filterItems(items, [], {
    quickFilter: 'all', collectionId: null, selectedTags: [], searchQuery,
    find: { patterns: [], platform: null, colors: [], ...criteria },
  }).map((i) => i.title);

const library = [
  item({ title: 'One question per screen', note: 'calm, progress dots feel light', patterns: ['onboarding'], platform: 'mobile', colors: ['teal'] }),
  item({ title: 'Stripe pricing', url: 'https://stripe.com/pricing', colors: ['violet'] }),
  item({ title: 'Linear login', tags: ['css', 'dark ui'], description: 'Settings, tables, onboarding and more' }),
];

test('a vague description finds the reference, best match first', () => {
  assert.deepEqual(find(library, 'calm onboarding with a progress indicator'), ['One question per screen']);
  const both = [...library, item({ title: 'Onboarding checklist' })];
  assert.equal(find(both, 'calm onboarding progress')[0], 'One question per screen');
});

test('unrelated words find nothing, and an empty query keeps newest first', () => {
  assert.deepEqual(find(library, 'brutalist poster'), []);
  assert.deepEqual(find(library, ' '), ['Linear login', 'Stripe pricing', 'One question per screen']);
});

test('search handles word endings, accents, part of a domain, colours and #tags', () => {
  assert.deepEqual(find([item({ title: 'Card layouts' })], 'layout'), ['Card layouts']);
  assert.deepEqual(find([item({ title: 'Café menu' })], 'cafe'), ['Café menu']);
  assert.deepEqual(find([item({ title: 'x', url: 'https://archdaily.example' })], 'daily'), ['x']);
  assert.deepEqual(find(library, 'teal onboarding'), ['One question per screen']);
  assert.deepEqual(find(library, '#css'), ['Linear login']);
  assert.deepEqual(find(library, '#print'), []);
  assert.deepEqual(parseSearch('that one with #css'), { terms: ['that', 'one', 'with'], tags: ['css'] });
});

test('patterns are guessed from the user-facing words only, and marked as guesses', () => {
  assert.deepEqual(itemPatterns(library[1]), { value: ['pricing'], guessed: true });
  assert.deepEqual(itemPatterns(library[2]), { value: ['sign-in'], guessed: true });
  assert.deepEqual(itemPatterns(library[0]), { value: ['onboarding'], guessed: false });
  // "platform" contains "form"; "stable" contains "table".
  assert.deepEqual(itemPatterns(item({ title: 'A stable platform' })).value, []);
});

test('an emptied answer beats the guess', () => {
  assert.deepEqual(itemPatterns(item({ title: 'Pricing', patterns: [] })), { value: [], guessed: false });
});

test('platform set to none is not guessed again', () => {
  const it = item({ title: 'Mobile onboarding', platform: 'none' });
  assert.deepEqual(itemPlatform(it), { value: null, guessed: false });
});

test('platform guess', () => {
  assert.equal(itemPlatform(item({ title: 'iOS settings' })).value, 'mobile');
  assert.equal(itemPlatform(item({ title: 'Mobile and desktop' })).value, null);
  assert.equal(itemPlatform(item({ type: 'image', source: 'android' })).value, 'mobile');
  assert.equal(itemPlatform(item({ type: 'note', source: 'android' })).value, null);
});

test('filters: any within a group, all groups together', () => {
  assert.deepEqual(find(library, '', { patterns: ['pricing', 'onboarding'] }), ['Stripe pricing', 'One question per screen']);
  assert.deepEqual(find(library, '', { patterns: ['pricing', 'onboarding'], colors: ['teal'] }), ['One question per screen']);
  assert.deepEqual(find(library, '', { platform: 'web' }), []);
});

test('availableFacets lists only what occurs, in vocabulary order', () => {
  const facets = availableFacets([
    item({ title: 'Pricing page', platform: 'web', colors: ['blue', 'red'] }),
    item({ patterns: ['onboarding'], platform: 'mobile', colors: ['red'] }),
  ]);
  assert.deepEqual(facets, { patterns: ['onboarding', 'pricing'], platforms: ['mobile', 'web'], colors: ['red', 'blue'] });
  assert.deepEqual(availableFacets([]), { patterns: [], platforms: [], colors: [] });
});

test('every colour family has a swatch', () => {
  assert.deepEqual(Object.keys(SWATCHES), [...COLOR_FAMILIES]);
});
