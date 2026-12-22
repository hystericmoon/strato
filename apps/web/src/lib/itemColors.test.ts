import test from 'node:test';
import assert from 'node:assert/strict';
import type { ColorFamily, Item, ScrapeResult } from '@strato/shared';
import {
  BACKFILL_LIMIT,
  SCRAPE_PAUSE_MS,
  cleanColors,
  createBackfillSession,
  runBackfill,
  type BackfillDeps,
} from './itemColors.ts';

const link = (n: number, over: Partial<Item> = {}) =>
  ({
    id: `l${n}`, colors: null, media_path: null, image_url: `https://img.test/${n}.png`, deleted_at: null,
    created_at: new Date(Date.UTC(2026, 0, n + 1)).toISOString(), ...over,
  }) as Item;
const stored = (n: number) => link(n, { id: `s${n}`, media_path: `u/${n}.png`, image_url: null });

const result = (colors?: ColorFamily[] | null) =>
  ({ url: '', title: '', description: '', image_url: null, ...(colors === undefined ? {} : { colors }) }) as ScrapeResult;

function setup(items: Item[], over: Partial<BackfillDeps> = {}) {
  let clock = 10_000;
  const log: string[] = [];
  const deps: BackfillDeps = {
    items: () => items,
    whenReady: async () => {},
    sleep: async (ms) => {
      log.push(`sleep ${ms}`);
      clock += ms;
    },
    now: () => clock,
    analyseStored: async (path) => {
      log.push(`image ${path}`);
      return ['blue'];
    },
    scrape: async (url) => {
      log.push(`scrape ${url}`);
      return result(['teal']);
    },
    save: async (id, colors) => {
      log.push(`save ${id} ${colors.join()}`);
      items.find((i) => i.id === id)!.colors = colors;
    },
    ...over,
  };
  const session = createBackfillSession();
  return { log, session, deps, run: (signal = new AbortController().signal) => runBackfill(deps, session, signal) };
}
const of = (log: string[], kind: string) => log.filter((l) => l.startsWith(kind));

test('newest first, one at a time, pausing between scrape calls only', async () => {
  const t = setup([link(1), stored(2), link(3), link(4, { colors: [] }), link(5, { image_url: null }), link(6, { deleted_at: 'x' })]);
  await t.run();
  assert.deepEqual(t.log, [
    'scrape https://img.test/3.png', 'save l3 teal',
    'image u/2.png', 'save s2 blue',
    `sleep ${SCRAPE_PAUSE_MS}`,
    'scrape https://img.test/1.png', 'save l1 teal',
  ]);
});

test('stops at the session limit, also across runs', async () => {
  const t = setup(Array.from({ length: 30 }, (_, n) => stored(n)));
  await t.run();
  await t.run();
  assert.equal(of(t.log, 'image').length, BACKFILL_LIMIT);
});

test('null or missing colors are not written and not retried', async () => {
  const answers = [result(['red']), result(null), result()];
  const t = setup([link(1), link(2), link(3)], { scrape: async () => answers.shift()! });
  await t.run();
  await t.run();
  assert.deepEqual(of(t.log, 'save'), ['save l3 red']);
  assert.equal(t.session.attempted.size, 3);
});

test('an old scrape function ends link backfill but not stored images', async () => {
  let calls = 0;
  const t = setup([link(3), link(2), stored(1)], {
    scrape: async () => {
      calls += 1;
      return result();
    },
  });
  await t.run();
  assert.equal(calls, 1);
  assert.deepEqual(of(t.log, 'save'), ['save s1 blue']);
});

test('429 and auth errors stop everything; other errors move on', async () => {
  for (const status of [401, 403, 429]) {
    const t = setup([link(2), stored(1)], {
      scrape: async () => {
        throw { status };
      },
    });
    await t.run();
    await t.run();
    assert.deepEqual(t.log, [], `status ${status}`);
    assert.equal(t.session.stopped, true);
  }
  const t = setup([link(2), stored(1)], {
    scrape: async () => {
      throw { status: 502 };
    },
  });
  await t.run();
  assert.deepEqual(of(t.log, 'save'), ['save s1 blue']);
});

test('aborting writes nothing and stops', async () => {
  const controller = new AbortController();
  const t = setup([stored(2), stored(1)], {
    analyseStored: async () => {
      controller.abort();
      return ['blue'];
    },
  });
  await t.run(controller.signal);
  assert.deepEqual(t.log, []);
  assert.equal(t.session.attempted.size, 1);
});

test('waits for a visible, online tab before each call', async () => {
  const controller = new AbortController();
  const t = setup([stored(1)], { whenReady: async () => controller.abort() });
  await t.run(controller.signal);
  assert.deepEqual(t.log, []);
});

test('cleanColors keeps only known families', () => {
  assert.deepEqual(cleanColors(['teal', 'beige', 'teal', 'red', 'blue', 'pink', 'white']), ['teal', 'red', 'blue', 'pink']);
  assert.deepEqual(cleanColors([]), []);
  assert.equal(cleanColors(null), null);
  assert.equal(cleanColors(undefined), null);
});
