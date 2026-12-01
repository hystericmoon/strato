import dns from 'node:dns/promises';
import net from 'node:net';

export interface ScrapedPageMetadata {
  url: string;
  title: string;
  description: string;
  cover_image_url: string | null;
}

const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 6500;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
]);

/**
 * Checks whether an IPv4 address belongs to private, loopback, link-local,
 * CGNAT, multicast, or unspecified address space.
 */
export function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

/**
 * Checks whether an IPv6 address is loopback, unspecified, link-local, unique-local,
 * or an IPv4-mapped private IPv4 address.
 */
export function isPrivateIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 unique local
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
    return true; // fe80::/10 link-local
  }
  if (ip.startsWith('ff')) return true; // multicast

  const mappedMatch = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedMatch) {
    return isPrivateIpv4(mappedMatch[1]);
  }
  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, '');
  const version = net.isIP(cleaned);
  if (version === 4) return isPrivateIpv4(cleaned);
  if (version === 6) return isPrivateIpv6(cleaned);
  return true;
}

/**
 * Validates that a hostname/URL is syntactically valid public HTTP(S) and
 * does not target localhost, internal hostnames, or private IP ranges.
 */
export function validatePublicUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Invalid URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Malformed URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Private or internal hosts are not allowed.');
  }

  if (net.isIP(host) !== 0 && isBlockedIpAddress(host)) {
    throw new Error('Private or loopback IP addresses are not allowed.');
  }

  return parsed;
}

async function assertPublicDnsResolution(hostname: string): Promise<void> {
  const cleaned = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(cleaned) !== 0) {
    if (isBlockedIpAddress(cleaned)) {
      throw new Error('Private or loopback IP addresses are not allowed.');
    }
    return;
  }

  const records = await dns.lookup(cleaned, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve host.');
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error('Host resolves to a restricted network address.');
    }
  }
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTagAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = val;
  }
  return attrs;
}

/**
 * Pure HTML metadata extractor: parses <title>, meta description, og:title,
 * og:description, og:image, and twitter:image, resolving relative image URLs.
 */
export function extractHtmlMetadata(html: string, baseUrl: string): ScrapedPageMetadata {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitleTag = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

  let ogTitle = '';
  let ogDescription = '';
  let metaDescription = '';
  let ogImage = '';
  let twitterImage = '';

  const metaTagRegex = /<meta\b[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaTagRegex.exec(html)) !== null) {
    const attrs = parseTagAttributes(metaMatch[0]);
    const prop = (attrs.property || attrs.name || '').toLowerCase();
    const content = attrs.content ? decodeHtmlEntities(attrs.content) : '';
    if (!content) continue;

    if (prop === 'og:title' && !ogTitle) ogTitle = content;
    else if (prop === 'og:description' && !ogDescription) ogDescription = content;
    else if (prop === 'description' && !metaDescription) metaDescription = content;
    else if ((prop === 'og:image' || prop === 'og:image:secure_url') && !ogImage) ogImage = content;
    else if ((prop === 'twitter:image' || prop === 'twitter:image:src') && !twitterImage) {
      twitterImage = content;
    }
  }

  let resolvedImage: string | null = null;
  const candidateImg = ogImage || twitterImage;
  if (candidateImg) {
    try {
      const parsedImg = new URL(candidateImg, baseUrl);
      if (parsedImg.protocol === 'http:' || parsedImg.protocol === 'https:') {
        resolvedImage = parsedImg.toString();
      }
    } catch {
      resolvedImage = null;
    }
  }

  let fallbackHost = baseUrl;
  try {
    fallbackHost = new URL(baseUrl).hostname.replace(/^www\./i, '');
  } catch {
    fallbackHost = baseUrl;
  }

  return {
    url: baseUrl,
    title: (ogTitle || rawTitleTag || fallbackHost).slice(0, 240),
    description: (ogDescription || metaDescription || '').slice(0, 600),
    cover_image_url: resolvedImage,
  };
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value);
      total += Math.min(value.byteLength, remaining);
    }
  } finally {
    reader.cancel().catch(() => {});
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

/**
 * Fetches a public web page safely (SSRF validation + DNS check + manual redirect checks + timeout)
 * and extracts title, description, and og:image.
 */
export async function scrapeUrlMetadata(rawUrl: string): Promise<ScrapedPageMetadata> {
  let currentUrl = validatePublicUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicDnsResolution(currentUrl.hostname);

    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PebbleBookmarkBot/1.0)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('Too many redirects while fetching URL.');
      }
      currentUrl = validatePublicUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw new Error(`Remote server returned HTTP ${response.status}.`);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml+xml')
    ) {
      return {
        url: currentUrl.toString(),
        title: currentUrl.hostname.replace(/^www\./i, ''),
        description: '',
        cover_image_url: contentType.startsWith('image/') ? currentUrl.toString() : null,
      };
    }

    const html = await readLimitedText(response, MAX_HTML_BYTES);
    return extractHtmlMetadata(html, currentUrl.toString());
  }

  throw new Error('Unable to scrape URL metadata.');
}
