import { buildMediaPath, MEDIA_MAX_BYTES } from '@strato/shared';

export const MAX_IMAGE_DIMENSION = 1600;
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

export interface OutputFormat {
  contentType: 'image/webp' | 'image/png' | 'image/jpeg';
  extension: 'webp' | 'png' | 'jpg';
}

export function computeScaledDimensions(width: number, height: number, max = MAX_IMAGE_DIMENSION) {
  if (width <= 0 || height <= 0) return { width: 1, height: 1, scaled: false };
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height, scaled: false };
  const ratio = max / longest;
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)), scaled: true };
}

/** True when any pixel is not fully opaque. `rgba` is ImageData.data. */
export function hasTransparency(rgba: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return true;
  return false;
}

/** WebP by default, PNG when pixels carry alpha (WebP/JPEG fallback would flatten or bloat), JPEG if WebP can't be encoded. */
export function chooseOutputFormat(opts: { hasAlpha: boolean; webpSupported: boolean }): OutputFormat {
  if (opts.hasAlpha) return { contentType: 'image/png', extension: 'png' };
  if (opts.webpSupported) return { contentType: 'image/webp', extension: 'webp' };
  return { contentType: 'image/jpeg', extension: 'jpg' };
}

/** `https://x.test/a/Cat Photo.JPG?s=1` + `webp` -> `cat-photo.webp`. */
export function deriveFileName(srcUrl: string, extension: string): string {
  let tail = 'capture';
  try {
    const last = decodeURIComponent(new URL(srcUrl).pathname.split('/').pop() ?? '');
    tail = last.replace(/\.[^.]+$/, '') || tail;
  } catch {
    // keep default
  }
  const base = tail.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'capture';
  return `${base}.${extension}`;
}

export function mediaPathFor(userId: string, srcUrl: string, extension: string, now = Date.now()): string {
  return buildMediaPath(userId, deriveFileName(srcUrl, extension), now);
}

export interface CompressedImage extends OutputFormat {
  blob: Blob;
  width: number;
  height: number;
}

/** Service-worker safe: createImageBitmap + OffscreenCanvas. Caps the longest edge at 1600px. */
export async function compressImageBlob(source: Blob, maxDimension = MAX_IMAGE_DIMENSION, quality = 0.85): Promise<CompressedImage> {
  const bitmap = await createImageBitmap(source);
  try {
    const { width, height } = computeScaledDimensions(bitmap.width, bitmap.height, maxDimension);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    ctx.drawImage(bitmap, 0, 0, width, height);

    // JPEG sources cannot have alpha; skip the pixel scan.
    const mayHaveAlpha = source.type !== 'image/jpeg';
    const hasAlpha = mayHaveAlpha && hasTransparency(ctx.getImageData(0, 0, width, height).data);

    let format = chooseOutputFormat({ hasAlpha, webpSupported: true });
    let blob = await canvas.convertToBlob({ type: format.contentType, quality });
    if (blob.type !== format.contentType) {
      // Encoder silently fell back (usually to PNG): WebP unsupported.
      format = chooseOutputFormat({ hasAlpha, webpSupported: false });
      blob = await canvas.convertToBlob({ type: format.contentType, quality });
    }
    if (blob.size > MEDIA_MAX_BYTES) throw new Error('Image is larger than the 10 MB upload limit.');
    return { ...format, blob, width, height };
  } finally {
    bitmap.close();
  }
}
