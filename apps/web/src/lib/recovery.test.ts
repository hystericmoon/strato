import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RECOVERY_KEY,
  clearRecovery,
  parseStartUrl,
  readRecovery,
  saveRecovery,
  stripAuthParams,
  stripResetParam,
} from './recovery.ts';

const APP = 'https://strato.example';
const link = (tail: string) => parseStartUrl(`${APP}/${tail}`).link;

test('tells a reset link from other addresses', () => {
  assert.equal(link('#access_token=a&refresh_token=r&type=recovery'), 'recovery');
  assert.equal(link('#access_token=a&refresh_token=r&type=signup'), 'none');
  assert.equal(link('#type=recovery'), 'none');
  assert.equal(link('#main-content'), 'none');
  assert.equal(link('?item=x'), 'none');
});

test('sees a failed link in the hash or the query', () => {
  const error = 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid';
  assert.equal(link(`#${error}`), 'error');
  assert.equal(link(`?${error}`), 'error');
  assert.equal(link(`?${error}#${error}&sb=`), 'error');
});

test('reads and removes reset=1 without touching other parameters', () => {
  assert.equal(parseStartUrl(`${APP}/?reset=1`).resetRequested, true);
  assert.equal(parseStartUrl(`${APP}/?reset=0`).resetRequested, false);
  assert.equal(parseStartUrl(`${APP}/?item=x`).resetRequested, false);
  assert.equal(stripResetParam(`${APP}/?reset=1`), '/');
  assert.equal(stripResetParam(`${APP}/?item=x&reset=1#top`), '/?item=x#top');
});

test('removes tokens and link errors from the address', () => {
  assert.equal(stripAuthParams(`${APP}/#access_token=secret&type=recovery`), '/');
  assert.equal(stripAuthParams(`${APP}/?item=x&error=a&error_code=b&error_description=c&sb=#error=a`), '/?item=x');
});

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

test('keeps the unfinished reset for one user until cleared', () => {
  const store = memory();
  assert.equal(readRecovery(store), null);
  saveRecovery('user-1', store);
  assert.equal(store.data.get(RECOVERY_KEY), 'user-1');
  assert.equal(readRecovery(store), 'user-1');
  clearRecovery(store);
  assert.equal(readRecovery(store), null);
});

test('survives storage that is missing or throws', () => {
  const fail = () => {
    throw new Error('blocked');
  };
  for (const store of [null, { getItem: fail, setItem: fail, removeItem: fail }]) {
    saveRecovery('user-1', store);
    clearRecovery(store);
    assert.equal(readRecovery(store), null);
  }
});
