import test from 'node:test';
import assert from 'node:assert/strict';
import type { BoardEntry, BoardLane, Project, VerdictId } from '@strato/shared';
import { buildSlides } from './slides.ts';

const project = (over: Partial<Project> = {}) =>
  ({ id: 'p', name: 'Checkout redesign', question: 'How do we ask for less?', ...over }) as Project;

const entry = (id: string, over: Partial<BoardEntry['item']> = {}) =>
  ({ link: { id }, item: { id: `item-${id}`, title: `Title ${id}`, note: null, description: null, ...over } }) as BoardEntry;

const lane = (id: VerdictId, label: string, entries: BoardEntry[]): BoardLane => ({ id, label, hint: '', entries });

test('a cover, then every reference in lane order; empty lanes are skipped', () => {
  const slides = buildSlides(project(), [
    lane('steal', 'Steal this', [entry('b'), entry('a')]),
    lane('learn', 'Learn from', []),
    lane('avoid', 'Avoid', [entry('c')]),
  ]);
  assert.deepEqual(
    slides.map((s) => (s.kind === 'cover' ? s.title : `${s.verdict}: ${s.id}`)),
    ['Checkout redesign', 'Steal this: b', 'Steal this: a', 'Avoid: c'],
  );
});

test('an empty board is just the cover; a blank question is left out', () => {
  assert.deepEqual(buildSlides(project({ question: '  ' }), [lane('steal', 'Steal this', [])]), [
    { kind: 'cover', id: 'cover', title: 'Checkout redesign', question: null },
  ]);
});

test('the note wins over the description, and blank counts as missing', () => {
  const slides = buildSlides(project(), [
    lane('steal', 'Steal this', [
      entry('a', { note: 'Mine', description: 'Theirs' }),
      entry('b', { note: ' ', description: 'Theirs' }),
      entry('c'),
    ]),
  ]);
  assert.deepEqual(slides.slice(1).map((s) => (s.kind === 'reference' ? s.text : '')), ['Mine', 'Theirs', null]);
});
