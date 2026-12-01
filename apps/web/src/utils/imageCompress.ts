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

/**
 * Compresses an uploaded or clipboard-pasted image client-side using HTML5 Canvas:
 * - Max dimension: 1600px (preserving aspect ratio)
 * - Encodes to WebP at 80% quality, falling back to JPEG at 80% if WebP isn't supported.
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

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  let mimeType = 'image/webp';
  let blob = await canvasToBlob(canvas, 'image/webp', QUALITY);

  if (!blob || blob.type !== 'image/webp') {
    mimeType = 'image/jpeg';
    blob = await canvasToBlob(canvas, 'image/jpeg', QUALITY);
  }

  if (!blob) {
    throw new Error('Image compression failed.');
  }

  const rawName = preferredName || (file instanceof File && file.name ? file.name : 'pasted-image');
  const stem = rawName.replace(/\.[^.]+$/, '') || 'image';
  const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
  const dataUrl = await blobToDataUrl(blob);

  return {
    blob,
    fileName: `${stem}.${ext}`,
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
