import test from 'node:test';
import assert from 'node:assert/strict';
import { parseItemParam, stripItemParam } from './deepLink.ts';

const ID = '3f2b8c1a-9d4e-4f6a-8b2c-1e5d7a9c0b34';

test('parseItemParam reads a uuid, in any letter case', () => {
  assert.deepEqual(parseItemParam(`?item=${ID}`), { kind: 'id', id: ID });
  assert.deepEqual(parseItemParam(`?a=1&item=${ID.toUpperCase()}`), { kind: 'id', id: ID });
});

test('parseItemParam tells a missing param from a malformed one', () => {
  assert.deepEqual(parseItemParam(''), { kind: 'none' });
  assert.deepEqual(parseItemParam('?q=item'), { kind: 'none' });
  for (const bad of ['?item=', '?item', '?item=abc', `?item=${ID}x`]) {
    assert.deepEqual(parseItemParam(bad), { kind: 'invalid' }, bad);
  }
});

test('stripItemParam removes only item', () => {
  assert.equal(stripItemParam(`https://x.example/?item=${ID}`), '/');
  assert.equal(stripItemParam(`https://x.example/app?a=1&item=${ID}#top`), '/app?a=1#top');
});
