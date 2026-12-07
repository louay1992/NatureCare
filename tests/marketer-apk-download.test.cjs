// One stable Android link for marketer invitations: /downloads/naturecare-marketer.apk follows the newest published
// marketer release (the same release the in-app updater accepts).
const assert = require('node:assert/strict');
const { test } = require('node:test');

const repo = 'https://github.com/louay1992/NatureCare/releases/download/';
const release = (tag, extra = {}) => {
  const filename = `NatureCare-Marketer-${tag.replace(/^marketer-v/, '')}.apk`;
  return { tag_name: tag, draft: false, prerelease: false, ...extra,
    assets: [{ name: filename, state: 'uploaded', size: 1024, digest: 'sha256:' + 'b'.repeat(64), browser_download_url: `${repo}${tag}/${filename}` }] };
};

test('the marketer APK alias redirects to the highest published marketer version, whatever the feed order', async t => {
  const { default: handle } = await import('../netlify/edge-functions/android-downloads.js');
  t.mock.method(globalThis, 'fetch', async () => Response.json([release('marketer-v1.3.2'), release('marketer-v1.9.0', { draft: true }), release('marketer-v1.4.0')]));
  const response = await handle(new Request('https://dashboard.nature-care.net/downloads/naturecare-marketer.apk'));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), `${repo}marketer-v1.4.0/NatureCare-Marketer-1.4.0.apk`);
});

test('the marketer APK alias answers only GET and HEAD', async t => {
  const { default: handle } = await import('../netlify/edge-functions/android-downloads.js');
  t.mock.method(globalThis, 'fetch', async () => Response.json([release('marketer-v1.4.0')]));
  const response = await handle(new Request('https://dashboard.nature-care.net/downloads/naturecare-marketer.apk', { method: 'POST' }));
  assert.equal(response.status, 405);
});
