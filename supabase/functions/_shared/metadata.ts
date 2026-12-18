export interface PageMetadata {
  url: string;
  title: string;
  description: string;
  image_url: string | null;
}

const MAX_TITLE = 500;
const MAX_DESCRIPTION = 2000;

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018',
  rdquo: '\u201d', ldquo: '\u201c', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
};

function fromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return '';
  }
  return String.fromCodePoint(code);
}

/** Decodes entities in a single pass (so `&amp;lt;` becomes `&lt;`, not `<`) and collapses whitespace. */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, hex, dec, name) => {
      if (hex) return fromCodePoint(parseInt(hex, 16));
      if (dec) return fromCodePoint(parseInt(dec, 10));
      return NAMED[String(name).toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

function resolveImage(raw: string, baseUrl: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw, baseUrl);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function extractMetadata(html: string, baseUrl: string): PageMetadata {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const titleTag = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

  const meta: Record<string, string> = {};
  const re = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const attrs = parseAttributes(m[0]);
    const key = (attrs.property || attrs.name || '').toLowerCase();
    const content = attrs.content ? decodeHtmlEntities(attrs.content) : '';
    if (key && content && !(key in meta)) meta[key] = content;
  }

  let host = baseUrl;
  try {
    host = new URL(baseUrl).hostname.replace(/^www\./i, '');
  } catch { /* keep raw */ }

  const title = meta['og:title'] || meta['twitter:title'] || titleTag || host;
  const description = meta['og:description'] || meta['twitter:description'] || meta['description'] || '';
  const image = meta['og:image'] || meta['og:image:secure_url'] || meta['twitter:image'] ||
    meta['twitter:image:src'] || '';

  return {
    url: baseUrl,
    title: title.slice(0, MAX_TITLE),
    description: description.slice(0, MAX_DESCRIPTION),
    image_url: resolveImage(image, baseUrl),
  };
}
