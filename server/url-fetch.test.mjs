import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPublicText, isPublicIp, parsePublicHttpUrl, resolvePublicUrl } from './url-fetch.mjs';

test('rejects loopback, private, link-local, and metadata addresses', () => {
  for (const address of [
    '127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254',
    '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1',
  ]) {
    assert.equal(isPublicIp(address), false, address);
    assert.throws(() => parsePublicHttpUrl(`http://${address.includes(':') ? `[${address}]` : address}/`));
  }
});

test('WHATWG-normalized IPv4-mapped IPv6 cannot bypass address checks', () => {
  assert.throws(() => parsePublicHttpUrl('http://[::ffff:7f00:1]/'), /private or non-public/);
  assert.throws(() => parsePublicHttpUrl('http://[::ffff:a00:1]/'), /private or non-public/);
});

test('rejects hostnames that resolve to any non-public address', async () => {
  const lookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '127.0.0.1', family: 4 },
  ];
  await assert.rejects(resolvePublicUrl('https://example.com/', lookup), /private or non-public/);
});

test('revalidates redirects before issuing the next request', async () => {
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  let requests = 0;
  const request = async () => {
    requests++;
    return { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' }, text: '' };
  };
  await assert.rejects(fetchPublicText('https://example.com/', { lookup, request }), /private or non-public/);
  assert.equal(requests, 1);
});

test('returns bounded public content after validation', async () => {
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  const request = async () => ({ status: 200, headers: {}, text: '<title>Example</title>' });
  const result = await fetchPublicText('https://example.com/path', { lookup, request });
  assert.equal(result.url, 'https://example.com/path');
  assert.match(result.text, /Example/);
});
