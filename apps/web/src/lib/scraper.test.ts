import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractHtmlMetadata,
  isBlockedIpAddress,
  validatePublicUrl,
} from './scraper';

test('validatePublicUrl blocks loopback, private, metadata, and non-http schemes', () => {
  const blocked = [
    'http://localhost:3000/admin',
    'http://127.0.0.1/secret',
    'http://169.254.169.254/latest/meta-data/',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://10.0.0.5/internal',
    'http://172.16.0.10/',
    'http://192.168.1.1/',
    'http://[::1]/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://user:pass@example.com/',
  ];

  for (const url of blocked) {
    assert.throws(() => validatePublicUrl(url), `Expected ${url} to be blocked`);
  }

  const allowed = validatePublicUrl('https://m3.material.io/components');
  assert.equal(allowed.hostname, 'm3.material.io');
});

test('isBlockedIpAddress catches IPv4 private and IPv6 mapped private ranges', () => {
  assert.equal(isBlockedIpAddress('127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('169.254.169.254'), true);
  assert.equal(isBlockedIpAddress('::ffff:192.168.1.20'), true);
  assert.equal(isBlockedIpAddress('fc00::1'), true);
  assert.equal(isBlockedIpAddress('93.184.216.34'), false);
});

test('extractHtmlMetadata parses og tags, title, description, and resolves relative og:image', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Fallback &amp; Title</title>
        <meta name="description" content="Standard meta description." />
        <meta property="og:title" content="Material Design 3 &mdash; System" />
        <meta property="og:description" content="Tonal surfaces &amp; adaptive color roles." />
        <meta property="og:image" content="/assets/hero-og.png" />
      </head>
      <body></body>
    </html>
  `;

  const meta = extractHtmlMetadata(html, 'https://m3.material.io/styles/color');
  assert.equal(meta.title, 'Material Design 3 — System');
  assert.equal(meta.description, 'Tonal surfaces & adaptive color roles.');
  assert.equal(meta.cover_image_url, 'https://m3.material.io/assets/hero-og.png');
});
