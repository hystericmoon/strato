import { describe, expect, it } from 'vitest';
import { chooseOutputFormat, computeScaledDimensions, deriveFileName, hasTransparency, mediaPathFor } from '@/lib/image';

describe('output format', () => {
  it('uses WebP for opaque images', () => {
    expect(chooseOutputFormat({ hasAlpha: false, webpSupported: true })).toEqual({ contentType: 'image/webp', extension: 'webp' });
  });
  it('keeps PNG when the image has alpha, regardless of WebP support', () => {
    expect(chooseOutputFormat({ hasAlpha: true, webpSupported: true }).contentType).toBe('image/png');
    expect(chooseOutputFormat({ hasAlpha: true, webpSupported: false }).extension).toBe('png');
  });
  it('falls back to JPEG for opaque images when WebP cannot be encoded', () => {
    expect(chooseOutputFormat({ hasAlpha: false, webpSupported: false })).toEqual({ contentType: 'image/jpeg', extension: 'jpg' });
  });
  it('detects transparent pixels', () => {
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false);
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254]))).toBe(true);
  });
});

describe('sizing and paths', () => {
  it('caps the longest edge at 1600', () => {
    expect(computeScaledDimensions(3200, 1600)).toEqual({ width: 1600, height: 800, scaled: true });
    expect(computeScaledDimensions(800, 600).scaled).toBe(false);
  });
  it('derives a safe file name and a storage path under the user folder', () => {
    expect(deriveFileName('https://x.test/a/Cat%20Photo.JPG?s=1#h', 'webp')).toBe('cat-photo.webp');
    expect(deriveFileName('https://x.test/', 'png')).toBe('capture.png');
    expect(mediaPathFor('u-1', 'https://x.test/p/Cat.png', 'webp', 1700)).toBe('u-1/1700-cat.webp');
  });
});
