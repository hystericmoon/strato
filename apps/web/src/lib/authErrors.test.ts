import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resetRequestError, savePasswordError } from './authErrors.ts';

const RAW = 'raw server text';
const error = (fields: object) => ({ name: 'AuthApiError', message: RAW, ...fields });

test('words the failures of sending a reset email', () => {
  const limit = 'Too many reset emails right now. Try again in an hour.';
  assert.equal(resetRequestError(error({ status: 429 })), limit);
  assert.equal(resetRequestError(error({ status: 400, code: 'over_email_send_rate_limit' })), limit);
  const offline = "Couldn't reach Strato. Check your connection and try again.";
  assert.equal(resetRequestError(error({ name: 'AuthRetryableFetchError', status: 0 })), offline);
  assert.equal(resetRequestError(new TypeError('Failed to fetch')), offline);
  const other = "Couldn't send the email. Try again later.";
  assert.equal(resetRequestError(error({ name: 'AuthRetryableFetchError', status: 503 })), other);
  assert.equal(resetRequestError(error({ status: 500 })), other);
  assert.equal(resetRequestError(null), other);
});

test('puts password problems on the field', () => {
  assert.deepEqual(savePasswordError(error({ status: 422, code: 'same_password' })), {
    kind: 'field',
    message: "That's already your password. Choose a different one, or keep it.",
  });
  const weak = (reasons: string[], message = RAW) =>
    savePasswordError({ name: 'AuthWeakPasswordError', code: 'weak_password', status: 422, reasons, message });
  assert.deepEqual(weak(['length'], 'Password should be at least 8 characters.'), {
    kind: 'field',
    message: 'Use at least 8 characters.',
  });
  assert.match((weak(['characters', 'pwned']) as { message: string }).message, /symbols.*data leak/);
  assert.match((weak([]) as { message: string }).message, /longer/);
});

test('treats a gone session as an expired link', () => {
  for (const gone of [
    { name: 'AuthSessionMissingError', status: 400 },
    error({ status: 401 }),
    error({ status: 403, code: 'bad_jwt' }),
    error({ status: 403, code: 'session_expired' }),
  ]) {
    assert.deepEqual(savePasswordError(gone), { kind: 'expired' });
  }
});

test('never repeats server text', () => {
  for (const failure of [error({ status: 500 }), error({ status: 429 }), new TypeError(RAW)]) {
    const result = savePasswordError(failure);
    assert.equal(result.kind, 'form');
    assert.doesNotMatch(JSON.stringify(result), /raw server/);
  }
});

test('asking again within a minute says to wait a minute, not an hour', () => {
  const error = {
    status: 429,
    code: 'over_email_send_rate_limit',
    message: 'For security purposes, you can only request this after 42 seconds.',
  };
  assert.equal(resetRequestError(error), 'Wait a minute, then send it again.');
});
