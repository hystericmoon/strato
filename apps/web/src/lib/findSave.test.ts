import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_FIND_CRITERIA, filterItems, type FindCriteria, type Item,
} from '@strato/shared';
import { findDraftChanges, findPatch, initialFindDraft, showsSuggestion } from './findSave.ts';
import { withGuesses } from './findIndex.ts';

const item = (over: Partial<Item> = {}) =>
  ({
    id: 'a', type: 'link', title: 'Mobile onboarding flow', note: null, tags: [], url: null,
    patterns: null, platform: null, colors: null, source: 'web', ...over,
  }) as Item;

test('saving keeps a suggestion that is showing', () => {
  const it = item();
  const draft = initialFindDraft(it);
  assert.deepEqual(draft, { patterns: ['onboarding'], platform: 'mobile' });
  assert.deepEqual(findDraftChanges(it, draft), { patterns: false, platform: false });
  assert.deepEqual(showsSuggestion(it, draft), { patterns: true, platform: true });
  assert.deepEqual(findPatch(it, draft), { patterns: ['onboarding'], platform: 'mobile' });
});

test('an empty guess is left alone', () => {
  const it = item({ title: 'Untitled' });
  assert.deepEqual(findPatch(it, initialFindDraft(it)), {});
});

test('an emptied group saves an empty answer', () => {
  const it = item();
  assert.deepEqual(findPatch(it, { patterns: [], platform: null }), { patterns: [], platform: null });
});

test('stored values are written only when changed', () => {
  const it = item({ patterns: ['form', 'table'], platform: 'web' });
  const draft = initialFindDraft(it);
  assert.deepEqual(showsSuggestion(it, draft), { patterns: false, platform: false });
  assert.deepEqual(findPatch(it, draft), {});
  assert.deepEqual(findPatch(it, { ...draft, platform: null }), { platform: null });
  assert.deepEqual(findPatch(it, { ...draft, patterns: ['table'] }), { patterns: ['table'] });
});

test('remembering guesses changes no filter result and does not touch the item', () => {
  const guessed = item();
  const copy = withGuesses(guessed);
  assert.equal(withGuesses(guessed), copy);
  assert.equal(guessed.patterns, null);
  assert.deepEqual(copy.patterns, ['onboarding']);
  assert.equal(withGuesses(item({ title: 'Nothing' })).platform, 'none');
});

test('filtering the copies gives the same results in the same order', () => {
  const items = [
    item({ id: '1', created_at: '2026-01-01' }),
    item({ id: '2', title: 'Web app settings', created_at: '2026-01-02' }),
    item({ id: '3', title: 'Plain', type: 'note', created_at: '2026-01-03' }),
    item({ id: '4', title: 'Shot', type: 'image', source: 'android', colors: ['teal'], created_at: '2026-01-04' }),
    item({ id: '5', title: 'Phone or desktop', created_at: '2026-01-05' }),
  ];
  const finds: FindCriteria[] = [
    NO_FIND_CRITERIA,
    { patterns: ['settings'], platform: null, colors: [] },
    { patterns: [], platform: 'mobile', colors: [] },
    { patterns: [], platform: 'web', colors: [] },
  ];
  for (const find of finds) {
    for (const searchQuery of ['', 'mobile', 'web', 'onboarding settings teal', 'none']) {
      const run = (list: Item[]) =>
        filterItems(list, [], { quickFilter: 'all', collectionId: null, selectedTags: [], searchQuery, find }).map((i) => i.id);
      assert.deepEqual(run(items.map(withGuesses)), run(items), `${JSON.stringify(find)} ${searchQuery}`);
    }
  }
});
