import type { Item } from '../types/models';

const UTM_PREFIX = 'utm_';

/**
 * Normalizes a bookmark URL:
 * - trims whitespace
 * - adds https:// if protocol is omitted
 * - strips all utm_* query parameters (case-insensitive)
 * - sorts remaining query parameters for canonical duplicate matching
 * - removes redundant trailing slash on root path
 */
export function normalizeUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return '';
  }

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return trimmed;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return trimmed;
  }

  const keptParams: [string, string][] = [];
  parsed.searchParams.forEach((value, key) => {
    if (!key.toLowerCase().startsWith(UTM_PREFIX)) {
      keptParams.push([key, value]);
    }
  });

  keptParams.sort(([aKey, aVal], [bKey, bVal]) => {
    if (aKey !== bKey) return aKey.localeCompare(bKey);
    return aVal.localeCompare(bVal);
  });

  parsed.search = '';
  for (const [key, value] of keptParams) {
    parsed.searchParams.append(key, value);
  }

  parsed.hostname = parsed.hostname.toLowerCase();

  let formatted = parsed.toString();
  if (parsed.pathname === '/' && !parsed.search && !parsed.hash && formatted.endsWith('/')) {
    formatted = formatted.slice(0, -1);
  }
  return formatted;
}

/**
 * Returns true if the input can be parsed as a valid http(s) URL.
 */
export function isValidHttpUrl(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return parsed.hostname.includes('.') || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

/**
 * Checks if a URL is safe to place in href or img src attributes.
 * Blocks javascript:, vbscript:, and non-image data: URIs.
 */
export function isSafeDisplayUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return true;
  }
  if (trimmed.startsWith('blob:')) {
    return true;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,/i.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Finds an active (non-deleted) bookmark whose normalized URL matches.
 */
export function findDuplicateItem(
  items: Item[],
  candidateUrl: string,
  excludeItemId?: string
): Item | null {
  const normalizedCandidate = normalizeUrl(candidateUrl);
  if (!normalizedCandidate) return null;

  for (const item of items) {
    if (item.deleted_at) continue;
    if (excludeItemId && item.id === excludeItemId) continue;
    if (!item.url) continue;
    if (normalizeUrl(item.url) === normalizedCandidate) {
      return item;
    }
  }
  return null;
}

/**
 * Extracts a clean display domain from a URL (e.g., "stripe.com").
 */
export function getDomain(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/**
 * Sanitizes an uploaded file name so storage object keys stay clean and safe.
 */
export function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || 'upload.webp';
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+/, '')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'upload.webp';
}

/**
 * Builds the exact Supabase Storage media object path required:
 * `${userId}/${timestamp}-${sanitizedFilename}`
 */
export function buildMediaStoragePath(
  userId: string,
  filename: string,
  timestamp: number = Date.now()
): string {
  return `${userId}/${timestamp}-${sanitizeFilename(filename)}`;
}
