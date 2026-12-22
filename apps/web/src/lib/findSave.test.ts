import test from 'node:test';
import assert from 'node:assert/strict';
import type { Item } from '@strato/shared';
import { findDraftChanges, findPatch, initialFindDraft, showsSuggestion } from './findSave.ts';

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
  assert.deepEqual(findPatch(it, { patterns: [], platform: null }), { patterns: [], platform: 'none' });
  // Once saved, the guess does not come back.
  assert.deepEqual(initialFindDraft(item({ patterns: [], platform: 'none' })), { patterns: [], platform: null });
});

test('stored values are written only when changed', () => {
  const it = item({ patterns: ['form', 'table'], platform: 'web' });
  const draft = initialFindDraft(it);
  assert.deepEqual(showsSuggestion(it, draft), { patterns: false, platform: false });
  assert.deepEqual(findPatch(it, draft), {});
  assert.deepEqual(findPatch(it, { ...draft, platform: null }), { platform: 'none' });
  assert.deepEqual(findPatch(it, { ...draft, patterns: ['table'] }), { patterns: ['table'] });
});
