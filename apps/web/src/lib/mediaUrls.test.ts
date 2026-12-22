import test from 'node:test';
import assert from 'node:assert/strict';
import { SignedUrlCache } from './mediaUrls.ts';

function setup() {
  let clock = 1_000_000;
  const calls: string[][] = [];
  const cache = new SignedUrlCache(
    async (paths) => {
      calls.push(paths);
      return new Map(paths.map((p) => [p, `https://signed/${p}?t=${clock}`]));
    },
    3600,
    300_000,
    () => clock
  );
  return { cache, calls, advance: (ms: number) => (clock += ms) };
}

test('signs all missing paths in a single batch and dedupes', async () => {
  const { cache, calls } = setup();
  assert.equal(await cache.ensure(['a', 'b', 'a']), true);
  assert.deepEqual(calls, [['a', 'b']]);
  assert.ok(cache.get('a')?.startsWith('https://signed/a'));
});

test('does not re-sign fresh entries', async () => {
  const { cache, calls } = setup();
  await cache.ensure(['a']);
  assert.equal(await cache.ensure(['a']), false);
  assert.equal(calls.length, 1);
});

test('refreshes entries before they expire', async () => {
  const { cache, calls, advance } = setup();
  await cache.ensure(['a']);
  advance(3600_000 - 299_000); // inside the 5 min refresh margin
  assert.equal(cache.get('a'), undefined);
  assert.equal(await cache.ensure(['a']), true);
  assert.equal(calls.length, 2);
});
