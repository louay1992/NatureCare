const assert = require('node:assert/strict');
const { test } = require('node:test');

const request = (body, headers) => new Request('https://edge.example.test', {
  method: 'POST', body, headers, duplex: 'half',
});

test('the bounded reader stops receiving data once a request exceeds its byte limit', async () => {
  const { readBoundedText } = await import('../supabase/functions/_shared/request-body.ts');
  let reads = 0;
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      reads++;
      if (reads <= 2) controller.enqueue(new Uint8Array(4));
      else controller.close();
    },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });

  assert.equal(await readBoundedText(request(stream), 7), null);
  assert.equal(reads, 2);
  assert.equal(cancelled, true);
  assert.equal(await readBoundedText(request('ok', { 'content-length': '8' }), 7), null);
});

test('form limits retain multibyte input and decode characters across chunk boundaries', async () => {
  const { readBoundedFormText, readBoundedText } = await import('../supabase/functions/_shared/request-body.ts');
  const value = 'مرحباً 🌿';
  const bytes = new TextEncoder().encode(value);
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  assert.equal(await readBoundedText(request(stream), bytes.length), value);
  assert.equal(await readBoundedFormText(request(value), value.length), value);
  assert.equal(await readBoundedFormText(request(value), value.length - 1), null);
});

test('rate limits prefer the platform address where forwarding headers differ', async () => {
  const { hashedClientKey } = await import('../supabase/functions/_shared/client-address.ts');
  const address = { 'cf-connecting-ip': '203.0.113.7' };
  const proxied = { ...address, 'x-forwarded-for': '198.51.100.1, 203.0.113.7', 'x-real-ip': '198.51.100.2' };
  const key = (headers) => hashedClientKey(request('', headers), 'test-key');
  assert.equal(await key(proxied), await key(address));
  assert.notEqual(await key(address), await key({ 'cf-connecting-ip': '203.0.113.8' }));
});
