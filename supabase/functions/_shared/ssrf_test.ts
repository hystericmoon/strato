import { assert, assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1.0.8';
import { assertPublicHost, isBlockedIp, UrlRejectedError, validatePublicUrl } from './ssrf.ts';

Deno.test('blocked IPv4 ranges', () => {
  const blocked = [
    '0.0.0.0', '0.1.2.3', '10.0.0.1', '10.255.255.255', '100.64.0.1', '100.127.255.255',
    '127.0.0.1', '127.255.0.9', '169.254.169.254', '172.16.0.1', '172.31.255.255',
    '192.0.0.1', '192.0.2.5', '192.168.1.1', '198.18.0.1', '198.19.255.255',
    '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.255.255.255', '240.0.0.1',
    '255.255.255.255',
  ];
  for (const ip of blocked) assert(isBlockedIp(ip), ip);
});

Deno.test('allowed public IPv4', () => {
  for (const ip of ['8.8.8.8', '93.184.216.34', '100.63.255.255', '100.128.0.1', '172.15.0.1', '172.32.0.1', '198.17.0.1', '198.20.0.1', '1.1.1.1']) {
    assert(!isBlockedIp(ip), ip);
  }
});

Deno.test('blocked IPv6 ranges and embedded IPv4 bypasses', () => {
  const blocked = [
    '::', '::1', '0:0:0:0:0:0:0:1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'febf::1', 'ff02::1',
    '2001:db8::1', '2001:0db8:abcd::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::ffff:10.0.0.1', '::ffff:0a00:0001',
    '0:0:0:0:0:ffff:c0a8:101', '[::ffff:7f00:1]',
    '64:ff9b::7f00:1', '64:ff9b::10.0.0.1', '64:ff9b::a9fe:a9fe',
    '2002:7f00:1::1', '2002:a9fe:a9fe::', '2002:c0a8:101::1',
    'not-an-ip:::', '1:2:3:4:5:6:7:8:9',
  ];
  for (const ip of blocked) assert(isBlockedIp(ip), ip);
});

Deno.test('allowed public IPv6', () => {
  for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8', '::ffff:808:808', '64:ff9b::808:808', '2002:808:808::1']) {
    assert(!isBlockedIp(ip), ip);
  }
});

Deno.test('validatePublicUrl rejects bad URLs', () => {
  const bad = [
    'http://localhost/', 'http://foo.localhost/', 'http://127.0.0.1/', 'http://2130706433/',
    'http://0x7f000001/', 'http://0177.0.0.1/', 'http://127.1/', 'http://0/', 'http://[::1]/',
    'http://[::ffff:7f00:1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:a9fe:a9fe]/',
    'http://[64:ff9b::7f00:1]/', 'http://[2002:7f00:1::]/', 'http://169.254.169.254/latest',
    'http://metadata.google.internal/', 'http://printer.local/', 'file:///etc/passwd',
    'javascript:alert(1)', 'ftp://example.com/', 'https://user:pw@example.com/', '', 'not a url',
    'http://example.com:8080/', 'https://example.com:22/', 'http://example.com:443/x'.replace('443', '81'),
    'http://10.0.0.1/', 'http://3232235777/',
  ];
  for (const u of bad) assertThrows(() => validatePublicUrl(u), UrlRejectedError, undefined, u);
});

Deno.test('validatePublicUrl accepts public http/https on 80/443', () => {
  for (const u of ['https://example.com/', 'http://example.com/a?b=1', 'https://example.com:443/', 'http://example.com:80/', 'https://[2606:4700:4700::1111]/', 'http://93.184.216.34/']) {
    validatePublicUrl(u);
  }
});

Deno.test('assertPublicHost rejects if ANY DNS answer is private', async () => {
  const mixed = (_h: string, t: 'A' | 'AAAA') => Promise.resolve(t === 'A' ? ['93.184.216.34'] : ['::ffff:7f00:1']);
  await assertRejects(() => assertPublicHost('evil.example', mixed), UrlRejectedError);
  const priv = () => Promise.resolve(['10.0.0.1']);
  await assertRejects(() => assertPublicHost('evil.example', priv), UrlRejectedError);
  const none = () => Promise.reject(new Error('NotFound'));
  await assertRejects(() => assertPublicHost('nx.example', none), UrlRejectedError);
  const ok = (_h: string, t: 'A' | 'AAAA') => t === 'A' ? Promise.resolve(['93.184.216.34']) : Promise.reject(new Error('no records'));
  await assertPublicHost('good.example', ok);
  assertEquals(true, true);
});
