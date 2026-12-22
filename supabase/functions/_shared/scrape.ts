import type { ColorFamily } from './colors.ts';
import { imageColors } from './image-colors.ts';
import { extractMetadata, type PageMetadata } from './metadata.ts';
import { assertPublicHost, type DnsResolver, denoResolver, UrlRejectedError, validatePublicUrl } from './ssrf.ts';

export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_REDIRECTS = 3;
export const TOTAL_TIMEOUT_MS = 6500; // the page
export const COLOR_TIMEOUT_MS = 2500; // fetching the preview image...
export const OVERALL_TIMEOUT_MS = 8000; // ...within what the page left of this
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const PAGE_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1';
// No webp, which we can't decode.
const IMAGE_ACCEPT = 'image/jpeg,image/png;q=0.9,*/*;q=0.1';

export interface ScrapeResponse extends PageMetadata {
  /** Empty: analysed, nothing usable. Null: no image, or a failure worth retrying. */
  colors: ColorFamily[] | null;
}

/** An error carrying the HTTP status and a safe, client-facing message. */
export class ScrapeError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface ScrapeDeps {
  fetch: typeof fetch;
  resolve: DnsResolver;
  timeoutMs: number;
  colorTimeoutMs: number;
  overallTimeoutMs: number;
}

const defaultDeps: ScrapeDeps = {
  fetch: (...a) => fetch(...a),
  resolve: denoResolver,
  timeoutMs: TOTAL_TIMEOUT_MS,
  colorTimeoutMs: COLOR_TIMEOUT_MS,
  overallTimeoutMs: OVERALL_TIMEOUT_MS,
};

/** Reads at most maxBytes, then cancels the stream. Body beyond the cap is discarded. */
async function readBytes(res: Response, maxBytes: number, signal?: AbortSignal): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const stop = () => void reader.cancel().catch(() => {});
  signal?.addEventListener('abort', stop);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const room = maxBytes - total;
      const part = value.byteLength > room ? value.subarray(0, room) : value;
      chunks.push(part);
      total += part.byteLength;
    }
  } finally {
    signal?.removeEventListener('abort', stop);
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

export async function readLimited(res: Response, maxBytes: number): Promise<string> {
  return new TextDecoder('utf-8', { fatal: false }).decode(await readBytes(res, maxBytes));
}

/**
 * GET with the SSRF checks applied to the URL and to every redirect hop. Used for
 * everything we fetch. Returns the first non-redirect response, whatever its status.
 */
async function fetchPublic(
  rawUrl: string,
  accept: string,
  deps: ScrapeDeps,
  signal: AbortSignal,
): Promise<{ res: Response; url: URL }> {
  let current = validatePublicUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(current.hostname, deps.resolve);
    signal.throwIfAborted(); // DNS lookups can't be aborted

    const res = await deps.fetch(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StratoBookmarkBot/1.0)', Accept: accept },
    });
    if (res.status < 300 || res.status >= 400) return { res, url: current };

    await res.body?.cancel().catch(() => {});
    const location = res.headers.get('location');
    if (!location) throw new ScrapeError(502, 'Could not fetch the page.');
    if (hop === MAX_REDIRECTS) break;
    current = validatePublicUrl(new URL(location, current).toString()); // re-validate every hop
  }
  throw new ScrapeError(502, 'Too many redirects.');
}

/**
 * Colour families of the image that `open` responds with, or null if it could not be
 * fetched in time. Never throws, so it can't affect the metadata.
 */
async function colorsOf(
  open: (signal: AbortSignal) => Promise<Response>,
  startedAt: number,
  deps: ScrapeDeps,
): Promise<ColorFamily[] | null> {
  const ms = Math.floor(Math.min(deps.colorTimeoutMs, deps.overallTimeoutMs - (performance.now() - startedAt)));
  if (ms <= 0) return null;
  const signal = AbortSignal.timeout(ms);
  const download = async () => {
    const res = await open(signal);
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    return await readBytes(res, MAX_IMAGE_BYTES + 1, signal);
  };
  try {
    // Raced because not everything in there listens to the signal (DNS, for one).
    const expired = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    const bytes = await Promise.race([download(), expired]);
    if (!bytes) return null;
    return bytes.length > MAX_IMAGE_BYTES ? [] : await imageColors(bytes);
  } catch {
    return null;
  }
}

function isTimeout(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
}

export async function scrapeUrl(rawUrl: string, overrides: Partial<ScrapeDeps> = {}): Promise<ScrapeResponse> {
  const deps = { ...defaultDeps, ...overrides };
  const startedAt = performance.now();
  const signal = AbortSignal.timeout(deps.timeoutMs); // one deadline for all hops and the body read

  let page: PageMetadata;
  try {
    const { res, url } = await fetchPublic(rawUrl, PAGE_ACCEPT, deps, signal);

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new ScrapeError(502, 'The page could not be fetched.');
    }

    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    if (type.startsWith('image/')) {
      // Direct image link: the image itself is the preview.
      const last = url.pathname.split('/').pop() || '';
      let name = last;
      try { name = decodeURIComponent(last); } catch { /* keep raw */ }
      name = name || url.hostname;
      const colors = await colorsOf(() => Promise.resolve(res), startedAt, deps);
      await res.body?.cancel().catch(() => {}); // unread if the time was already up
      return { url: url.toString(), title: name.slice(0, 500), description: '', image_url: url.toString(), colors };
    }
    if (!type.includes('text/html') && !type.includes('application/xhtml+xml')) {
      await res.body?.cancel().catch(() => {});
      throw new ScrapeError(415, 'URL does not point to an HTML page.');
    }

    // Bodies over the cap are truncated rather than rejected: metadata lives in <head>.
    const html = await readLimited(res, MAX_BODY_BYTES);
    page = extractMetadata(html, url.toString());
  } catch (e) {
    if (e instanceof ScrapeError) throw e;
    if (e instanceof UrlRejectedError) throw new ScrapeError(400, e.message);
    if (isTimeout(e) || signal.aborted) throw new ScrapeError(504, 'Fetching the page timed out.');
    throw new ScrapeError(502, 'The page could not be fetched.'); // never echo raw error text
  }

  const image = page.image_url;
  const colors = image
    ? await colorsOf(async (s) => (await fetchPublic(image, IMAGE_ACCEPT, deps, s)).res, startedAt, deps)
    : null;
  return { ...page, colors };
}
