/**
 * SSRF defences: URL validation and IP-range blocking.
 *
 * KNOWN LIMITATION (DNS rebinding TOCTOU): we resolve the hostname and check
 * every answer, but Deno's `fetch` cannot be pinned to the IPs we checked, so
 * it resolves again when connecting. An attacker controlling a DNS server with
 * a very low TTL could return a public IP to our check and a private IP to
 * fetch. Edge Functions run in an isolated network without access to the
 * project's private network, which limits impact; there is no full fix
 * without IP pinning.
 */

export class UrlRejectedError extends Error {}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa'];

/** [network as uint32, prefix length] */
const V4_BLOCKS: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4], // includes 255.255.255.255
];

function v4ToInt(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  let n = 0;
  for (let i = 1; i <= 4; i++) {
    const o = Number(m[i]);
    if (o > 255) return null;
    n = n * 256 + o;
  }
  return n;
}

export function isBlockedIpv4(ip: string): boolean {
  const n = v4ToInt(ip);
  if (n === null) return true; // unparseable: fail closed
  for (const [net, bits] of V4_BLOCKS) {
    const base = v4ToInt(net)!;
    const size = 2 ** (32 - bits);
    if (n >= base && n < base + size) return true;
  }
  return false;
}

/** Parses an IPv6 literal into 8 16-bit groups, or null if malformed. */
export function parseIpv6(raw: string): number[] | null {
  let ip = raw.toLowerCase().replace(/^\[|\]$/g, '');
  const zone = ip.indexOf('%');
  if (zone !== -1) ip = ip.slice(0, zone);

  // Embedded dotted IPv4 tail (e.g. ::ffff:1.2.3.4) -> two hex groups.
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (tail) {
    const n = v4ToInt(tail[2]);
    if (n === null) return null;
    ip = `${tail[1]}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }

  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const parse = (s: string): number[] | null => {
    if (s === '') return [];
    const out: number[] = [];
    for (const g of s.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const head = parse(halves[0]);
  if (!head) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const rest = parse(halves[1]);
  if (!rest) return null;
  const fill = 8 - head.length - rest.length;
  if (fill < 1) return null;
  return [...head, ...new Array<number>(fill).fill(0), ...rest];
}

function groupsToV4(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

export function isBlockedIpv6(ip: string): boolean {
  const g = parseIpv6(ip);
  if (!g) return true; // fail closed

  const allZero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);

  if (allZero(0, 7) && (g[7] === 0 || g[7] === 1)) return true; // :: and ::1
  // IPv4-mapped ::ffff:0:0/96 and deprecated IPv4-compatible ::/96
  if (allZero(0, 5) && g[5] === 0xffff) return isBlockedIpv4(groupsToV4(g[6], g[7]));
  if (allZero(0, 6)) return isBlockedIpv4(groupsToV4(g[6], g[7]));
  // NAT64 64:ff9b::/96
  if (g[0] === 0x64 && g[1] === 0xff9b && allZero(2, 6)) return isBlockedIpv4(groupsToV4(g[6], g[7]));
  // 6to4 2002::/16 embeds the v4 address in bits 16..48
  if (g[0] === 0x2002) return isBlockedIpv4(groupsToV4(g[1], g[2]));

  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // 2001:db8::/32
  return false;
}

/** True when `ip` is a literal IPv4/IPv6 address that must not be fetched. */
export function isBlockedIp(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, '');
  if (cleaned.includes(':')) return isBlockedIpv6(cleaned);
  return isBlockedIpv4(cleaned);
}

function looksLikeIpv4Ish(host: string): boolean {
  // After URL normalisation real IPv4 hosts are dotted-quad. Anything made only
  // of digits/dots/hex-ish pieces that is not a dotted quad is suspicious.
  return /^[0-9.]+$/.test(host) || /^0x[0-9a-f]*$/i.test(host);
}

/**
 * Validates syntax and scheme/port/host of a URL. Does not touch the network.
 * Numeric hosts (decimal/octal/hex) are normalised to dotted-quad by the WHATWG
 * URL parser, so they reach the IP checks in canonical form.
 */
export function validatePublicUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) throw new UrlRejectedError('Invalid URL.');

  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    throw new UrlRejectedError('Invalid URL.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new UrlRejectedError('Only http and https URLs are supported.');
  }
  if (u.username || u.password) throw new UrlRejectedError('Credentials in URLs are not allowed.');

  const effectivePort = u.port || (u.protocol === 'https:' ? '443' : '80');
  if (effectivePort !== '80' && effectivePort !== '443') {
    throw new UrlRejectedError('Only ports 80 and 443 are allowed.');
  }

  const host = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host) throw new UrlRejectedError('Invalid URL.');
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    BLOCKED_SUFFIXES.some((s) => host.endsWith(s))
  ) {
    throw new UrlRejectedError('Host is not allowed.');
  }

  if (host.includes(':')) {
    if (isBlockedIpv6(host)) throw new UrlRejectedError('Host is not allowed.');
  } else if (v4ToInt(host) !== null) {
    if (isBlockedIpv4(host)) throw new UrlRejectedError('Host is not allowed.');
  } else if (looksLikeIpv4Ish(host)) {
    // Not a canonical dotted quad yet numeric-looking: refuse.
    throw new UrlRejectedError('Host is not allowed.');
  }
  return u;
}

export type DnsResolver = (hostname: string, type: 'A' | 'AAAA') => Promise<string[]>;

export const denoResolver: DnsResolver = (hostname, type) => Deno.resolveDns(hostname, type);

/** Resolves A+AAAA and rejects if there are no answers or ANY answer is blocked. */
export async function assertPublicHost(
  hostname: string,
  resolve: DnsResolver = denoResolver,
): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (host.includes(':') || v4ToInt(host) !== null) {
    if (isBlockedIp(host)) throw new UrlRejectedError('Host is not allowed.');
    return;
  }
  const answers: string[] = [];
  for (const type of ['A', 'AAAA'] as const) {
    try {
      answers.push(...await resolve(host, type));
    } catch (e) {
      // NotFound / no data for this record type is fine; other errors fail closed below
      // only if we end up with no answers at all.
      if (!(e instanceof Error) || !/not ?found|no (data|records)|NXDOMAIN/i.test(e.name + e.message)) {
        throw new UrlRejectedError('Could not resolve host.');
      }
    }
  }
  if (answers.length === 0) throw new UrlRejectedError('Could not resolve host.');
  if (answers.some((ip) => isBlockedIp(ip))) throw new UrlRejectedError('Host is not allowed.');
}
