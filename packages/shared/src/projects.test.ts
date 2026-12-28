import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item, ProjectItem } from './models.ts';
import { buildBoard, countByProject, positionAt } from './projects.ts';

const item = (id: string) => ({ id, title: id }) as Item;
const link = (item_id: string, verdict: string, position: number, extra: Partial<ProjectItem> = {}) =>
  ({ id: `l-${item_id}`, project_id: 'p', item_id, verdict, position, deleted_at: null, ...extra }) as ProjectItem;
const ids = (entries: { item: Item }[]) => entries.map((e) => e.item.id);

test('sorts references into lanes by position', () => {
  const links = [link('b', 'steal', 2), link('a', 'steal', 1), link('c', 'avoid', 1)];
  const [steal, learn, avoid] = buildBoard('p', links, [item('a'), item('b'), item('c')]);
  assert.deepEqual([ids(steal.entries), ids(learn.entries), ids(avoid.entries)], [['a', 'b'], [], ['c']]);
});

test('hides removed links, deleted items and other projects', () => {
  const links = [
    link('a', 'steal', 1, { deleted_at: '2026-01-01' }),
    link('gone', 'steal', 2),
    link('b', 'steal', 3, { project_id: 'other' }),
  ];
  const items = [item('a'), item('b')];
  assert.equal(buildBoard('p', links, items).flatMap((l) => l.entries).length, 0);
  assert.deepEqual([...countByProject(links, items)], [['other', 1]]);
});

test('positionAt lands at the start, between and at the end', () => {
  const lane = buildBoard('p', [link('a', 'steal', 1), link('b', 'steal', 2)], [item('a'), item('b')])[0].entries;
  assert.equal(positionAt([], 0), 1);
  assert.equal(positionAt(lane, 0), 0);
  assert.equal(positionAt(lane, 1), 1.5);
  assert.equal(positionAt(lane, 2), 3);
});
