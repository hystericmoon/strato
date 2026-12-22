import { assertEquals } from 'jsr:@std/assert@1.0.8';
import jpeg from 'npm:jpeg-js@0.4.4';
import { imageColors, imageHeader } from './image-colors.ts';
import { MAX_IMAGE_BYTES, scrapeUrl } from './scrape.ts';

// Fixtures are built here, so there are no binaries in the repo.

const BLUE = [29, 78, 216];
const RED = [239, 68, 68];

const bytes = (...parts: ArrayLike<number>[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const be32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
// CRCs are zero: the decoder does not check them.
const chunk = (type: string, data: ArrayLike<number> = []) =>
  bytes(be32(data.length), new TextEncoder().encode(type), data, [0, 0, 0, 0]);
const deflate = async (data: Uint8Array) =>
  new Uint8Array(
    await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer(),
  );

interface PngSpec {
  width: number;
  height: number;
  depth?: number;
  type: number; // 0 grey, 2 RGB, 3 palette, 4 grey+alpha, 6 RGBA
  row: number[]; // one scanline without its filter byte, repeated
  interlace?: number;
  extra?: Uint8Array[];
  raw?: Uint8Array; // overrides the scanlines
}

async function png({ width, height, depth = 8, type, row, interlace = 0, extra = [], raw }: PngSpec) {
  const lines = raw ?? bytes(...Array.from({ length: height }, () => [0, ...row]));
  return bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk('IHDR', [...be32(width), ...be32(height), depth, type, 0, 0, interlace]),
    ...extra,
    chunk('IDAT', await deflate(lines)),
    chunk('IEND'),
  );
}

const repeat = (pixel: number[], n: number) => Array.from({ length: n }, () => pixel).flat();
const rgbPng = (rgb = BLUE) => png({ width: 8, height: 8, type: 2, row: repeat(rgb, 8) });

function jpegOf(rgb: number[], size = 16): Uint8Array {
  const data = new Uint8Array(repeat([...rgb, 255], size * size));
  return new Uint8Array(jpeg.encode({ data, width: size, height: size }, 95).data);
}

/** A JPEG whose frame header claims to be another size. */
function resized(width: number, height: number): Uint8Array {
  const b = jpegOf(BLUE);
  const sof = b.findIndex((v, i) => v === 0xff && b[i + 1] === 0xc0);
  b.set([height >> 8, height & 255, width >> 8, width & 255], sof + 5);
  return b;
}

Deno.test('JPEG and PNG give the expected families', async () => {
  assertEquals(await imageColors(jpegOf(BLUE)), ['blue']);
  assertEquals(await imageColors(jpegOf(RED)), ['red']);
  assertEquals(await imageColors(await rgbPng()), ['blue']);
});

Deno.test('every PNG colour type and depth is converted to RGBA', async () => {
  const size = { width: 8, height: 4 };
  const colorsOf = async (spec: Omit<PngSpec, 'width' | 'height'>) => imageColors(await png({ ...size, ...spec }));
  const palette = chunk('PLTE', [...RED, ...BLUE]);
  const wide = (rgb: number[]) => rgb.flatMap((v) => [v, 0]);

  assertEquals(await colorsOf({ type: 0, row: repeat([10], 8) }), ['black']);
  assertEquals(await colorsOf({ type: 0, depth: 1, row: [0xff] }), ['white']);
  assertEquals(await colorsOf({ type: 0, depth: 16, row: repeat([255, 255], 8) }), ['white']);
  assertEquals(await colorsOf({ type: 4, row: repeat([255, 255], 8) }), ['white']);
  assertEquals(await colorsOf({ type: 4, row: repeat([255, 0], 8) }), []);
  assertEquals(await colorsOf({ type: 2, depth: 16, row: repeat(wide(RED), 8) }), ['red']);
  assertEquals(await colorsOf({ type: 6, depth: 16, row: repeat(wide([...RED, 255]), 8) }), ['red']);
  assertEquals(await colorsOf({ type: 6, row: repeat([...RED, 0], 8) }), []);
  assertEquals(await colorsOf({ type: 3, row: repeat([1], 8), extra: [palette] }), ['blue']);
  assertEquals(await colorsOf({ type: 3, depth: 1, row: [0xff], extra: [palette] }), ['blue']);
  assertEquals(await colorsOf({ type: 3, depth: 4, row: repeat([0x00], 4), extra: [palette] }), ['red']);
  // tRNS: palette alpha, and the one transparent RGB colour.
  assertEquals(await colorsOf({ type: 3, row: repeat([1], 8), extra: [palette, chunk('tRNS', [255, 0])] }), []);
  const key = chunk('tRNS', RED.flatMap((v) => [0, v]));
  assertEquals(await colorsOf({ type: 2, row: repeat(RED, 8), extra: [key] }), []);
});

Deno.test('interlaced PNG', async () => {
  // Adam7 passes of an 8x8 image as [width, height].
  const passes = [[1, 1], [1, 1], [2, 1], [2, 2], [4, 2], [4, 4], [8, 4]];
  const raw = bytes(...passes.flatMap(([w, h]) => Array.from({ length: h }, () => [0, ...repeat(RED, w)])));
  assertEquals(await imageColors(await png({ width: 8, height: 8, type: 2, row: [], interlace: 1, raw })), ['red']);
});

Deno.test('unsupported formats have no colours', async () => {
  for (const head of ['RIFF\0\0\0\0WEBPVP8 ', 'GIF89a', '\0\0\0 ftypavif', '<svg xmlns="x"/>', '<html></html>', '']) {
    assertEquals(await imageColors(new TextEncoder().encode(head.padEnd(64))), [], head);
  }
});

Deno.test('huge or zero declared dimensions are refused before decoding', async () => {
  const bomb = await png({ width: 50_000, height: 50_000, type: 2, row: [], raw: new Uint8Array(10) });
  assertEquals(imageHeader(bomb), { format: 'png', width: 50_000, height: 50_000 });
  assertEquals(await imageColors(bomb), []);
  assertEquals(await imageColors(await png({ width: 0, height: 8, type: 2, row: [] })), []);
  assertEquals(imageHeader(resized(65_535, 65_535)), { format: 'jpeg', width: 65_535, height: 65_535 });
  assertEquals(await imageColors(resized(65_535, 65_535)), []);
  assertEquals(await imageColors(resized(3301, 1000)), []);
  assertEquals(await imageColors(resized(0, 16)), []);
});

Deno.test('PNG data larger than the header promises is refused', async () => {
  const raw = new Uint8Array(20 * 1024 * 1024); // inflates far beyond 8x8
  assertEquals(await imageColors(await png({ width: 8, height: 8, type: 2, row: [], raw })), []);
});

Deno.test('a second IHDR cannot change the size that was checked', async () => {
  const second = chunk('IHDR', [...be32(30_000), ...be32(30_000), 8, 2, 0, 0, 0]);
  const b = await png({ width: 8, height: 8, type: 2, row: repeat(BLUE, 8), extra: [second] });
  assertEquals(await imageColors(b), []);
});

Deno.test('compressed metadata chunks are never inflated', async () => {
  const profile = chunk('iCCP', bytes([65, 0, 0], await deflate(new Uint8Array(1024))));
  const broken = chunk('iCCP', [65, 0, 0, 1, 2, 3]); // would make the decoder throw
  const b = await png({ width: 8, height: 8, type: 2, row: repeat(BLUE, 8), extra: [profile, broken] });
  assertEquals(await imageColors(b), ['blue']);
});

Deno.test('truncated and garbage data', async () => {
  for (const whole of [jpegOf(BLUE, 64), await rgbPng()]) {
    for (const length of [2, 10, 40, whole.length >> 1, whole.length - 2]) {
      assertEquals(await imageColors(whole.subarray(0, length)), [], `${whole[1]} cut at ${length}`);
    }
  }
  const garbage = Uint8Array.from({ length: 2000 }, (_, i) => (i * 131 + 7) % 251);
  assertEquals(await imageColors(bytes([0xff, 0xd8], garbage, [0xff, 0xd9])), []);
  assertEquals(await imageColors(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], garbage)), []);
});

Deno.test('a JPEG with too many scans is refused', async () => {
  const b = jpegOf(BLUE);
  const scans = bytes(...Array.from({ length: 40 }, () => [0xff, 0xda]));
  assertEquals(await imageColors(bytes(b.subarray(0, -2), scans, [0xff, 0xd9])), []);
});

// --- scrapeUrl ---

const PAGE = 'https://a.com/';
const IMG = 'https://cdn.com/i';
const publicDns = () => Promise.resolve(['93.184.216.34']);
const page = (image = IMG) => () =>
  new Response(`<title>T</title><meta property="og:image" content="${image}">`, {
    headers: { 'content-type': 'text/html' },
  });
const image = (body: Uint8Array | ReadableStream<Uint8Array>, type = 'image/jpeg') => () =>
  new Response(body as BodyInit, { headers: { 'content-type': type } });
const redirect = (location: string) => () => new Response(null, { status: 302, headers: { location } });

function mockFetch(routes: Record<string, () => Response>, seen: [string, RequestInit][] = []): typeof fetch {
  return ((u: string, init: RequestInit) => {
    seen.push([u, init]);
    return Promise.resolve(routes[u]?.() ?? new Response('nf', { status: 404 }));
  }) as unknown as typeof fetch;
}

const scrape = (routes: Record<string, () => Response>, seen?: [string, RequestInit][]) =>
  scrapeUrl(PAGE, { resolve: publicDns, fetch: mockFetch(routes, seen) });

const metadata = (imageUrl: string | null) => ({ url: PAGE, title: 'T', description: '', image_url: imageUrl });

Deno.test('page image colours, fetched without asking for webp', async () => {
  for (const body of [jpegOf(BLUE), await rgbPng()]) {
    const seen: [string, RequestInit][] = [];
    const r = await scrape({ [PAGE]: page(), [IMG]: image(body, 'application/octet-stream') }, seen);
    assertEquals(r, { ...metadata(IMG), colors: ['blue'] });
    const headers = seen[1][1].headers as Record<string, string>;
    assertEquals(headers.Accept, 'image/jpeg,image/png;q=0.9,*/*;q=0.1');
    assertEquals(seen[1][1].redirect, 'manual');
  }
});

Deno.test('image redirects are followed, up to 3', async () => {
  const hops = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`${IMG}${i || ''}`, redirect(`${IMG}${i + 1}`)]));
  const ok = await scrape({ [PAGE]: page(), ...hops(3), [`${IMG}3`]: image(jpegOf(RED)) });
  assertEquals(ok.colors, ['red']);
  const seen: [string, RequestInit][] = [];
  const tooMany = await scrape({ [PAGE]: page(), ...hops(4), [`${IMG}4`]: image(jpegOf(RED)) }, seen);
  assertEquals(tooMany, { ...metadata(IMG), colors: null });
  assertEquals(seen.length, 5);
});

Deno.test('private image URLs and redirects are never fetched, metadata intact', async () => {
  const bad = [
    'http://127.0.0.1/i', 'http://169.254.169.254/latest', 'http://[::ffff:7f00:1]/', 'http://2130706433/',
    'http://localhost/i', 'http://cdn.com:8080/i', 'http://user:pw@cdn.com/i', 'https://internal.example/i',
  ];
  const resolve = (h: string) => Promise.resolve(h === 'internal.example' ? ['10.0.0.5'] : ['93.184.216.34']);
  for (const target of bad) {
    for (const direct of [true, false]) {
      const seen: [string, RequestInit][] = [];
      const imageUrl = direct ? new URL(target).toString() : IMG;
      const routes = { [PAGE]: page(direct ? target : IMG), [IMG]: redirect(target) };
      const r = await scrapeUrl(PAGE, { resolve, fetch: mockFetch(routes, seen) });
      assertEquals(r, { ...metadata(imageUrl), colors: null }, target);
      assertEquals(seen.map(([u]) => u), direct ? [PAGE] : [PAGE, IMG], target);
    }
  }
});

Deno.test('failed image fetches are null, so clients retry', async () => {
  const failures: (() => Response)[] = [
    () => new Response('x', { status: 500 }),
    () => new Response(null, { status: 302 }),
    redirect('file:///etc/passwd'),
    image(new ReadableStream({ start: (c) => c.error(new Error('reset')) })),
    () => {
      throw new Error('ECONNREFUSED');
    },
  ];
  for (const failure of failures) {
    assertEquals(await scrape({ [PAGE]: page(), [IMG]: failure }), { ...metadata(IMG), colors: null });
  }
});

Deno.test('unusable images are [], so clients do not retry', async () => {
  const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '.padEnd(64));
  for (const body of [webp, resized(9000, 9000), jpegOf(BLUE).subarray(0, 50), new Uint8Array(0)]) {
    assertEquals((await scrape({ [PAGE]: page(), [IMG]: image(body) })).colors, []);
  }
});

Deno.test('an image over 3 MB is [] and not read to the end', async () => {
  let pulled = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull: (c) => c.enqueue(pulled++ === 0 ? jpegOf(BLUE) : new Uint8Array(1024 * 1024)),
  });
  assertEquals((await scrape({ [PAGE]: page(), [IMG]: image(endless) })).colors, []);
  assertEquals(pulled <= 6, true, `pulled ${pulled}`);
  // A valid JPEG with enough after it to pass the cap.
  const padded = bytes(jpegOf(BLUE), new Uint8Array(MAX_IMAGE_BYTES));
  assertEquals((await scrape({ [PAGE]: page(), [IMG]: image(padded) })).colors, []);
});

Deno.test('image timeouts are null: slow response, slow body, slow DNS, no time left', async () => {
  const never = new Promise<never>(() => {});
  let cancelled = false;
  const stalled = () =>
    image(new ReadableStream({ cancel: () => void (cancelled = true) }))();
  const slow: Parameters<typeof scrapeUrl>[1][] = [
    {
      resolve: publicDns,
      fetch: ((u: string) => u === PAGE ? Promise.resolve(page()()) : never) as unknown as typeof fetch,
    },
    { resolve: publicDns, fetch: mockFetch({ [PAGE]: page(), [IMG]: stalled }) },
    {
      resolve: (h) => h === 'cdn.com' ? never : publicDns(),
      fetch: mockFetch({ [PAGE]: page() }),
    },
  ];
  for (const deps of slow) {
    assertEquals(await scrapeUrl(PAGE, { ...deps, colorTimeoutMs: 30 }), { ...metadata(IMG), colors: null });
  }
  assertEquals(cancelled, true);

  const seen: [string, RequestInit][] = [];
  const r = await scrapeUrl(PAGE, {
    resolve: publicDns,
    fetch: mockFetch({ [PAGE]: page(), [IMG]: image(jpegOf(BLUE)) }, seen),
    overallTimeoutMs: 0,
  });
  assertEquals(r, { ...metadata(IMG), colors: null });
  assertEquals(seen.length, 1);
});

Deno.test('direct image URL is analysed from the one response', async () => {
  const seen: [string, RequestInit][] = [];
  const r = await scrape({ [PAGE]: image(await rgbPng(RED), 'image/png') }, seen);
  assertEquals(r, { url: PAGE, title: 'a.com', description: '', image_url: PAGE, colors: ['red'] });
  assertEquals(seen.length, 1);
});

Deno.test('page without an image has null colours', async () => {
  const seen: [string, RequestInit][] = [];
  const r = await scrape({
    [PAGE]: () => new Response('<title>T</title>', { headers: { 'content-type': 'text/html' } }),
  }, seen);
  assertEquals(r, { ...metadata(null), colors: null });
  assertEquals(seen.length, 1);
});
