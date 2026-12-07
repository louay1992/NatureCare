const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
const redirects = [...toml.matchAll(/\[\[redirects\]\]\n((?:[a-z]+ = .+\n?)+)/g)].map(([, body]) =>
  Object.fromEntries([...body.matchAll(/^([a-z]+) = (.+)$/gm)].map(([, k, v]) => [k, v.replace(/^"|"$/g, '')])));

test('web.nature-care.net opens only the marketer web: its files pass through, every other path is the marketer page', () => {
  const host = redirects.filter((r) => r.from.startsWith('https://web.nature-care.net/'));
  assert.deepEqual(host.map((r) => [r.from, r.to, r.status, r.force]), [
    ['https://web.nature-care.net/marketer/*', '/marketer/:splat', '200', 'true'],
    ['https://web.nature-care.net/*', '/marketer/index.html', '200', 'true'],
  ]);
  // Host rules come first, so the console, owner and captain pages are never served on the marketer domain.
  const first = redirects.findIndex((r) => !r.from.startsWith('https://web.nature-care.net/'));
  assert.ok(redirects.findIndex((r) => r.from === 'https://web.nature-care.net/*') < first);
});

test('the production build installs and exports the marketer web after the site build', () => {
  const command = toml.match(/^command = '(.+)'$/m)[1];
  assert.match(command, /^npm run build && npm ci --prefix apps\/marketer --no-audit --no-fund && node scripts\/build-marketer-web\.cjs/);
});

test('the marketer page is Arabic, right to left, safe-area aware and installable, with references under /marketer only', () => {
  const { finishPage, manifest } = require('../scripts/build-marketer-web.cjs');
  const template = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /></head><body><script src="/marketer/_expo/static/js/web/index-1.js" defer></script></body></html>';
  const page = finishPage(template, 'abc');
  assert.match(page, /<html lang="ar" dir="rtl">/);
  assert.match(page, /viewport-fit=cover/);
  assert.match(page, /<link rel="manifest" href="\/marketer\/manifest\.webmanifest">/);
  assert.match(page, /<link rel="apple-touch-icon" href="\/marketer\/icons\/apple-touch-icon\.png">/);
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.lang, 'ar');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('/marketer/icons/'));
    assert.ok(fs.existsSync(path.join(root, 'apps/marketer/web', path.basename(icon.src))), icon.src);
  }
  assert.throws(() => finishPage('<html lang="en"><head></head></html>', 'abc'), /template changed/);
});
