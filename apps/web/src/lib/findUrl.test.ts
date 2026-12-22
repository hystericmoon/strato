import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_FIND_CRITERIA } from '@strato/shared';
import { parseFindParams, withFindParams } from './findUrl.ts';
import { stripItemParam } from './deepLink.ts';

const none = { find: NO_FIND_CRITERIA, q: '' };

test('reads filters and the query', () => {
  assert.deepEqual(parseFindParams('?pattern=onboarding,form&platform=mobile&color=teal,blue&q=calm+dots'), {
    find: { patterns: ['onboarding', 'form'], platform: 'mobile', colors: ['teal', 'blue'] },
    q: 'calm dots',
  });
});

test('drops unknown and repeated values and keeps vocabulary order', () => {
  assert.deepEqual(parseFindParams('?pattern=form,nope,onboarding,form&platform=tv&color=mauve,,white,red'), {
    find: { patterns: ['onboarding', 'form'], platform: null, colors: ['red', 'white'] },
    q: '',
  });
  assert.deepEqual(parseFindParams(''), none);
  assert.equal(parseFindParams(`?q=${'x'.repeat(500)}`).q.length, 200);
});

test('writes nothing when nothing is active', () => {
  assert.equal(withFindParams('https://x.test/?pattern=form&color=red&q=a', none), '/');
  assert.equal(withFindParams('https://x.test/', { find: NO_FIND_CRITERIA, q: '   ' }), '/');
});

test('round-trips and keeps the item deep link', () => {
  const state = {
    find: { patterns: ['sign-in' as const, 'form' as const], platform: 'web' as const, colors: ['teal' as const] },
    q: 'a, b & #c',
  };
  const path = withFindParams('https://x.test/?item=abc#top', state);
  assert.match(path, /^\/\?item=abc&pattern=sign-in,form&platform=web&color=teal&q=/);
  assert.ok(path.endsWith('#top'));
  assert.deepEqual(parseFindParams(new URL(path, 'https://x.test').search), state);
  const stripped = stripItemParam(`https://x.test${path}`);
  assert.deepEqual(parseFindParams(new URL(stripped, 'https://x.test').search), state);
});
