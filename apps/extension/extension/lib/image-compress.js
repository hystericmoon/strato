/**
 * MV3 Service-Worker safe image compression via createImageBitmap + OffscreenCanvas.
 * Caps longest edge to maxDimension (1600px) and encodes to WebP or JPEG.
 */

export const MAX_IMAGE_DIMENSION = 1600;

export function computeScaledDimensions(width, height, maxDimension = MAX_IMAGE_DIMENSION) {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1, scaled: false };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width, height, scaled: false };
  }
  const ratio = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    scaled: true,
  };
}

export async function compressImageBlob(sourceBlob, { maxDimension = MAX_IMAGE_DIMENSION, quality = 0.85 } = {}) {
  const bitmap = await createImageBitmap(sourceBlob);
  try {
    const { width, height } = computeScaledDimensions(bitmap.width, bitmap.height, maxDimension);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);

    try {
      const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality });
      if (webpBlob && webpBlob.type === 'image/webp') {
        return {
          blob: webpBlob,
          contentType: 'image/webp',
          extension: 'webp',
          width,
          height,
          originalWidth: bitmap.width,
          originalHeight: bitmap.height,
        };
      }
    } catch {
      // Fallback to JPEG when WebP encoding is unavailable
    }

    const jpegBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    return {
      blob: jpegBlob,
      contentType: 'image/jpeg',
      extension: 'jpg',
      width,
      height,
      originalWidth: bitmap.width,
      originalHeight: bitmap.height,
    };
  } finally {
    bitmap.close();
  }
}
