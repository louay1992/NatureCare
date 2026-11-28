const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');

test('download aliases advance with the release feed while pinned APKs retain their version and hash', async t => {
  const { default: handle } = await import('../netlify/edge-functions/android-downloads.js');
  const { origin } = await import('../scripts/android-downloads.mjs');
  const releases = new Map();
  let latest;
  function publish(versionName, versionCode, standalone = false) {
    const roles = standalone ? ['captain'] : ['admin', 'captain'];
    const tag = `${standalone ? 'captain' : 'android'}-v${versionName}`;
    const apps = Object.fromEntries(roles.map(role => {
      const bytes = Buffer.from(`${role} APK ${versionName}`);
      const label = role === 'admin' ? 'Admin' : 'Captain';
      const url = `https://github.com/louay1992/NatureCare/releases/download/${tag}/Delivery-${label}-${versionName}.apk`;
      releases.set(url, bytes);
      return [role, {
        packageName: `net.naturecare.delivery.${role}`, versionName, versionCode, minSdk: 23, size: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'), url, notes: 'Test release',
      }];
    }));
    latest = { schema: 1, sourceCommit: 'a'.repeat(40), apps };
  }
  const redirects = new Map();
  t.mock.method(globalThis, 'fetch', async url => {
    const address = String(url);
    if (address.startsWith('https://raw.githubusercontent.com/')) return Response.json(latest);
    if (releases.has(address)) {
      const target = `https://release-assets.githubusercontent.com/${encodeURIComponent(address)}`;
      redirects.set(target, releases.get(address));
      return new Response(null, { status: 302, headers: { Location: target } });
    }
    const bytes = redirects.get(address);
    return bytes ? new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } }) : new Response(null, { status: 404 });
  });
  const get = path => handle(new Request(new URL(path, origin)));
  publish('1.0', 1);
  const prior = await (await get('/downloads/latest.json')).json();
  assert.equal(await (await get('/downloads/delivery-admin.apk')).text(), 'admin APK 1.0');

  publish('1.4.2', 9);
  const current = await (await get('/downloads/latest.json')).json();
  for (const role of ['admin', 'captain']) {
    assert.equal(new URL(current.apps[role].url).origin, origin);
    assert.equal(await (await get(`/downloads/delivery-${role}.apk`)).text(), `${role} APK 1.4.2`);
    assert.equal(await (await get(current.apps[role].url)).text(), `${role} APK 1.4.2`);
    assert.equal(await (await get(prior.apps[role].url)).text(), `${role} APK 1.0`);
  }
  const differentRole = current.apps.admin.url.replace('delivery-admin.apk', 'delivery-captain.apk');
  assert.equal(await get(differentRole), undefined, 'must not return bytes whose digest fails');
  latest.apps.captain.versionCode--;
  assert.equal(await get('/downloads/latest.json'), undefined, 'an incomplete pair must use the verified snapshot');

  publish('2.1.0', 20100, true);
  const standalone = await (await get('/downloads/latest.json')).json();
  assert.deepEqual(Object.keys(standalone.apps), ['captain']);
  assert.equal(await (await get(standalone.apps.captain.url)).text(), 'captain APK 2.1.0');
  latest = standalone;
  assert.equal(await (await get('/downloads/delivery-captain.apk')).text(), 'captain APK 2.1.0');
  assert.equal(await get('/downloads/delivery-admin.apk'), undefined);
  const snapshot = new Response('verified static file', {
    headers: { 'Content-Type': 'application/vnd.android.package-archive' },
  });
  const before = fetch.mock.callCount();
  const served = await handle(new Request(standalone.apps.captain.url), { next: async () => snapshot });
  assert.strictEqual(served, snapshot);
  assert.equal(fetch.mock.callCount(), before, 'serving a verified static APK does not require GitHub');
});
