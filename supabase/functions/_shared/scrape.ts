import { extractMetadata, type PageMetadata } from './metadata.ts';
import { assertPublicHost, type DnsResolver, denoResolver, UrlRejectedError, validatePublicUrl } from './ssrf.ts';

export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_REDIRECTS = 3;
export const TOTAL_TIMEOUT_MS = 6500;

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
}

const defaultDeps: ScrapeDeps = { fetch: (...a) => fetch(...a), resolve: denoResolver, timeoutMs: TOTAL_TIMEOUT_MS };

/** Reads at most maxBytes, then cancels the stream. Body beyond the cap is discarded. */
export async function readLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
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
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(out);
}

function isTimeout(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
}

export async function scrapeUrl(rawUrl: string, overrides: Partial<ScrapeDeps> = {}): Promise<PageMetadata> {
  const deps = { ...defaultDeps, ...overrides };
  const signal = AbortSignal.timeout(deps.timeoutMs); // one deadline for all hops and the body read

  try {
    let current = validatePublicUrl(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublicHost(current.hostname, deps.resolve);

      const res = await deps.fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; StratoBookmarkBot/1.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const location = res.headers.get('location');
        if (!location) throw new ScrapeError(502, 'Could not fetch the page.');
        if (hop === MAX_REDIRECTS) throw new ScrapeError(502, 'Too many redirects.');
        current = validatePublicUrl(new URL(location, current).toString()); // re-validate every hop
        continue;
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new ScrapeError(502, 'The page could not be fetched.');
      }

      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (type.startsWith('image/')) {
        // Direct image link: the image itself is the preview. Don't download it.
        await res.body?.cancel().catch(() => {});
        const last = current.pathname.split('/').pop() || '';
        let name = last;
        try { name = decodeURIComponent(last); } catch { /* keep raw */ }
        name = name || current.hostname;
        return { url: current.toString(), title: name.slice(0, 500), description: '', image_url: current.toString() };
      }
      if (!type.includes('text/html') && !type.includes('application/xhtml+xml')) {
        await res.body?.cancel().catch(() => {});
        throw new ScrapeError(415, 'URL does not point to an HTML page.');
      }

      // Bodies over the cap are truncated rather than rejected: metadata lives in <head>.
      const html = await readLimited(res, MAX_BODY_BYTES);
      return extractMetadata(html, current.toString());
    }
    throw new ScrapeError(502, 'Too many redirects.');
  } catch (e) {
    if (e instanceof ScrapeError) throw e;
    if (e instanceof UrlRejectedError) throw new ScrapeError(400, e.message);
    if (isTimeout(e) || signal.aborted) throw new ScrapeError(504, 'Fetching the page timed out.');
    throw new ScrapeError(502, 'The page could not be fetched.'); // never echo raw error text
  }
}
