export interface CompressedImageResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  dataUrl: string;
}

const MAX_DIMENSION = 1600;
const QUALITY = 0.8;

/**
 * Computes scaled dimensions preserving aspect ratio so neither edge exceeds maxDimension.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_DIMENSION
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image preview.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image preview.'));
    reader.readAsDataURL(blob);
  });
}

export type OutputFormat = 'image/webp' | 'image/png' | 'image/jpeg';

/** True if any pixel in RGBA data is not fully opaque. */
export function hasTransparency(rgba: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 255) return true;
  }
  return false;
}

/**
 * Picks the fallback format when the browser could not encode WebP.
 * Transparent images must stay lossless-with-alpha (PNG); JPEG would flatten them to black.
 */
export function fallbackFormat(hasAlpha: boolean): OutputFormat {
  return hasAlpha ? 'image/png' : 'image/jpeg';
}

const EXTENSIONS: Record<OutputFormat, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

/**
 * Compresses an uploaded or clipboard-pasted image client-side using HTML5 Canvas:
 * - Max dimension: 1600px (preserving aspect ratio)
 * - Prefers WebP at 80% quality (keeps alpha). If the browser cannot encode WebP,
 *   falls back to PNG when the image has transparency, otherwise JPEG.
 */
export async function compressImageClientSide(
  file: File | Blob,
  preferredName?: string
): Promise<CompressedImageResult> {
  const img = await loadImageElement(file);
  const { width, height } = computeScaledDimensions(img.naturalWidth, img.naturalHeight, MAX_DIMENSION);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  let mimeType: OutputFormat = 'image/webp';
  let blob = await canvasToBlob(canvas, mimeType, QUALITY);

  if (!blob || blob.type !== mimeType) {
    const alpha = hasTransparency(ctx.getImageData(0, 0, width, height).data);
    mimeType = fallbackFormat(alpha);
    blob = await canvasToBlob(canvas, mimeType, QUALITY);
  }

  if (!blob) {
    throw new Error('Image compression failed.');
  }

  const rawName = preferredName || (file instanceof File && file.name ? file.name : 'pasted-image');
  const stem = rawName.replace(/\.[^.]+$/, '') || 'image';
  const dataUrl = await blobToDataUrl(blob);

  return {
    blob,
    fileName: `${stem}.${EXTENSIONS[mimeType]}`,
    mimeType,
    width,
    height,
    originalBytes: file.size,
    compressedBytes: blob.size,
    dataUrl,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
