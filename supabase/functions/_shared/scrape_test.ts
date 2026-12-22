import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.8';
import { MAX_BODY_BYTES, readLimited, ScrapeError, scrapeUrl } from './scrape.ts';

const publicDns = () => Promise.resolve(['93.184.216.34']);
const html = (body: string, type = 'text/html; charset=utf-8') =>
  new Response(body, { status: 200, headers: { 'content-type': type } });

function mockFetch(routes: Record<string, () => Response>, seen: string[] = []): typeof fetch {
  return ((input: string | URL | Request) => {
    const u = String(input);
    seen.push(u);
    const r = routes[u];
    return Promise.resolve(r ? r() : new Response('nf', { status: 404 }));
  }) as typeof fetch;
}

async function status(p: Promise<unknown>): Promise<number> {
  const e = await assertRejects(() => p, ScrapeError);
  return (e as ScrapeError).status;
}

Deno.test('happy path returns metadata with final URL', async () => {
  const r = await scrapeUrl('https://a.com/x', {
    resolve: publicDns,
    fetch: mockFetch({ 'https://a.com/x': () => html('<title>Hi</title>') }),
  });
  assertEquals(r, { url: 'https://a.com/x', title: 'Hi', description: '', image_url: null, colors: null });
});

Deno.test('follows redirects and reports final URL', async () => {
  const r = await scrapeUrl('http://a.com/', {
    resolve: publicDns,
    fetch: mockFetch({
      'http://a.com/': () => new Response(null, { status: 301, headers: { location: 'https://b.com/p' } }),
      'https://b.com/p': () => html('<title>B</title><meta property="og:image" content="/i.png">'),
    }),
  });
  assertEquals(r.url, 'https://b.com/p');
  assertEquals(r.image_url, 'https://b.com/i.png');
});

Deno.test('redirects to private/hex-mapped/decimal IPs are blocked and never fetched', async () => {
  for (const loc of [
    'http://127.0.0.1/', 'http://169.254.169.254/latest', 'http://[::ffff:7f00:1]/',
    'http://[::ffff:a9fe:a9fe]/', 'http://2130706433/', 'http://localhost/', 'http://a.com:8080/', 'file:///etc/passwd',
  ]) {
    const seen: string[] = [];
    const s = await status(scrapeUrl('https://a.com/', {
      resolve: publicDns,
      fetch: mockFetch({ 'https://a.com/': () => new Response(null, { status: 302, headers: { location: loc } }) }, seen),
    }));
    assertEquals(s, 400, loc);
    assertEquals(seen, ['https://a.com/'], loc);
  }
});

Deno.test('redirect to host whose DNS is private is blocked', async () => {
  const resolve = (h: string) => Promise.resolve(h === 'evil.com' ? ['10.0.0.5'] : ['93.184.216.34']);
  const seen: string[] = [];
  const s = await status(scrapeUrl('https://a.com/', {
    resolve,
    fetch: mockFetch({ 'https://a.com/': () => new Response(null, { status: 302, headers: { location: 'https://evil.com/' } }) }, seen),
  }));
  assertEquals(s, 400);
  assertEquals(seen.length, 1);
});

Deno.test('more than 3 redirects -> 502', async () => {
  let n = 0;
  const f = (() => Promise.resolve(new Response(null, { status: 302, headers: { location: `https://a.com/${++n}` } }))) as typeof fetch;
  assertEquals(await status(scrapeUrl('https://a.com/', { resolve: publicDns, fetch: f })), 502);
  assertEquals(n, 4);
});

Deno.test('non-HTML rejected with 415', async () => {
  for (const t of ['application/json', 'application/pdf', '']) {
    const s = await status(scrapeUrl('https://a.com/', {
      resolve: publicDns,
      fetch: mockFetch({ 'https://a.com/': () => new Response('x', { status: 200, headers: t ? { 'content-type': t } : {} }) }),
    }));
    assertEquals(s, 415, t);
  }
  const r = await scrapeUrl('https://a.com/', {
    resolve: publicDns,
    fetch: mockFetch({ 'https://a.com/': () => html('<title>X</title>', 'application/xhtml+xml') }),
  });
  assertEquals(r.title, 'X');
});

Deno.test('upstream errors are generic 502', async () => {
  const f = (() => Promise.reject(new Error('connect ECONNREFUSED 10.1.2.3:80 secret'))) as typeof fetch;
  const e = await assertRejects(() => scrapeUrl('https://a.com/', { resolve: publicDns, fetch: f }), ScrapeError);
  assertEquals((e as ScrapeError).status, 502);
  assertEquals((e as ScrapeError).message.includes('10.1.2.3'), false);
  assertEquals(await status(scrapeUrl('https://a.com/', {
    resolve: publicDns,
    fetch: mockFetch({ 'https://a.com/': () => new Response('x', { status: 500 }) }),
  })), 502);
});

Deno.test('timeout -> 504', async () => {
  const f = ((_u: string, init: RequestInit) =>
    new Promise((_res, rej) => {
      init.signal!.addEventListener('abort', () => rej(init.signal!.reason));
    })) as unknown as typeof fetch;
  assertEquals(await status(scrapeUrl('https://a.com/', { resolve: publicDns, fetch: f, timeoutMs: 30 })), 504);
});

Deno.test('body cap: stops reading after 512 KB and still parses head', async () => {
  let pulled = 0;
  const chunk = new TextEncoder().encode('x'.repeat(64 * 1024));
  const head = new TextEncoder().encode('<title>Big</title>');
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      pulled++;
      c.enqueue(pulled === 1 ? head : chunk);
    },
  });
  const r = await scrapeUrl('https://a.com/', {
    resolve: publicDns,
    fetch: mockFetch({ 'https://a.com/': () => new Response(stream, { headers: { 'content-type': 'text/html' } }) }),
  });
  assertEquals(r.title, 'Big');
  assertEquals(pulled <= 10, true, `pulled ${pulled}`);
});

Deno.test('readLimited caps output length', async () => {
  const text = await readLimited(new Response('a'.repeat(MAX_BODY_BYTES * 2)), MAX_BODY_BYTES);
  assertEquals(text.length, MAX_BODY_BYTES);
});

Deno.test('invalid URL -> 400', async () => {
  assertEquals(await status(scrapeUrl('http://2130706433/', { resolve: publicDns })), 400);
  assertEquals(await status(scrapeUrl('http://[::ffff:7f00:1]/', { resolve: publicDns })), 400);
});

Deno.test('direct image URL returns the image as preview', async () => {
  const r = await scrapeUrl('https://a.com/pics/my%20cat.png', {
    resolve: publicDns,
    fetch: mockFetch({ 'https://a.com/pics/my%20cat.png': () => new Response('x', { status: 200, headers: { 'content-type': 'image/png' } }) }),
  });
  assertEquals(r, { url: 'https://a.com/pics/my%20cat.png', title: 'my cat.png', description: '', image_url: 'https://a.com/pics/my%20cat.png', colors: [] });
});
