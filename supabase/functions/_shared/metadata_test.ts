import { assertEquals } from 'jsr:@std/assert@1.0.8';
import { decodeHtmlEntities, extractMetadata } from './metadata.ts';

Deno.test('parses og tags, resolves relative og:image', () => {
  const html = `<!doctype html><html><head>
    <title>Fallback &amp; Title</title>
    <meta name="description" content="Standard meta description." />
    <meta property="og:title" content="Material Design 3 &mdash; System" />
    <meta property="og:description" content="Tonal surfaces &amp; adaptive color roles." />
    <meta property="og:image" content="/assets/hero-og.png" />
  </head><body></body></html>`;
  const m = extractMetadata(html, 'https://m3.material.io/styles/color');
  assertEquals(m.title, 'Material Design 3 \u2014 System');
  assertEquals(m.description, 'Tonal surfaces & adaptive color roles.');
  assertEquals(m.image_url, 'https://m3.material.io/assets/hero-og.png');
  assertEquals(m.url, 'https://m3.material.io/styles/color');
});

Deno.test('title fallback chain', () => {
  assertEquals(extractMetadata('<meta name="twitter:title" content="TW"><title>T</title>', 'https://a.com/').title, 'TW');
  assertEquals(extractMetadata('<title>  Hello \n  World </title>', 'https://a.com/').title, 'Hello World');
  assertEquals(extractMetadata('<p>nothing</p>', 'https://www.a.com/x').title, 'a.com');
});

Deno.test('description fallback and caps', () => {
  assertEquals(extractMetadata('<meta name="description" content="d">', 'https://a.com/').description, 'd');
  const m = extractMetadata(`<title>${'x'.repeat(900)}</title><meta name="description" content="${'y'.repeat(3000)}">`, 'https://a.com/');
  assertEquals(m.title.length, 500);
  assertEquals(m.description.length, 2000);
});

Deno.test('image: twitter fallback, unsafe schemes and junk -> null, single-quoted attrs', () => {
  assertEquals(extractMetadata(`<meta name='twitter:image' content='img/a.png'>`, 'https://a.com/dir/page').image_url, 'https://a.com/dir/img/a.png');
  assertEquals(extractMetadata('<meta property="og:image" content="javascript:alert(1)">', 'https://a.com/').image_url, null);
  assertEquals(extractMetadata('<meta property="og:image" content="data:image/png;base64,AAAA">', 'https://a.com/').image_url, null);
  assertEquals(extractMetadata('<meta property="og:image" content="//cdn.a.com/x.png">', 'https://a.com/').image_url, 'https://cdn.a.com/x.png');
  assertEquals(extractMetadata('<p/>', 'https://a.com/').image_url, null);
});

Deno.test('entity decoding is single pass', () => {
  assertEquals(decodeHtmlEntities('&amp;lt;b&amp;gt;'), '&lt;b&gt;');
  assertEquals(decodeHtmlEntities('&#39;a&#x27;&nbsp;&bogus; &#0;'), "'a' &bogus;");
});
