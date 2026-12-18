import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScaledDimensions, fallbackFormat, formatBytes, hasTransparency } from './imageCompress.ts';

test('computeScaledDimensions keeps small images and scales large ones by aspect ratio', () => {
  assert.deepEqual(computeScaledDimensions(800, 600), { width: 800, height: 600 });
  assert.deepEqual(computeScaledDimensions(3200, 1600), { width: 1600, height: 800 });
  assert.deepEqual(computeScaledDimensions(0, 10), { width: 1, height: 1 });
});

test('hasTransparency detects any non-opaque pixel', () => {
  assert.equal(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255])), false);
  assert.equal(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254])), true);
});

test('fallbackFormat never turns transparent images into JPEG', () => {
  assert.equal(fallbackFormat(true), 'image/png');
  assert.equal(fallbackFormat(false), 'image/jpeg');
});

test('formatBytes formats B, KB and MB', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.00 MB');
});
