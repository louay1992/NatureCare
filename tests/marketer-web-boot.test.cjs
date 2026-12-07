const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// apps/marketer/web/boot.js runs before the marketer web's bundle: it keeps the browser's install offer (Chromium fires
// beforeinstallprompt once, often before the app has started) so «تثبيت» can open it from her tap, notes an install,
// and registers the service worker for the whole origin once the page has loaded.
const source = fs.readFileSync(path.join(__dirname, '../apps/marketer/web/boot.js'), 'utf8');

function boot({ pathname = '/', serviceWorker = true, storage = true } = {}) {
  const listeners = {};
  const registered = [];
  const stored = new Map();
  const window = {
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    location: { pathname },
  };
  const navigator = serviceWorker ? { serviceWorker: { register: (url, options) => { registered.push([url, options]); return Promise.resolve({ scope: '/' }); } } } : {};
  const localStorage = storage ? { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)) }
    : { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  window.navigator = navigator;
  window.localStorage = localStorage;
  vm.runInNewContext(source, { window, navigator, localStorage, location: window.location, JSON, Date });
  const fire = (type, event = {}) => (listeners[type] || []).forEach((fn) => fn(event));
  return { window, fire, registered, stored, state: () => window.__naturecareInstall };
}

test('the install offer is kept for her tap, and whoever listens hears it', () => {
  const b = boot();
  let heard = 0;
  b.state().listeners.push(() => { heard += 1; });
  let prevented = false;
  const offer = { preventDefault: () => { prevented = true; }, prompt: () => {} };
  b.fire('beforeinstallprompt', offer);
  assert.equal(prevented, true, 'the browser does not show its own bar');
  assert.equal(b.state().prompt, offer);
  assert.equal(heard, 1);
});

test('an install is remembered, so the invitation never comes back', () => {
  const b = boot();
  b.fire('beforeinstallprompt', { preventDefault() {} });
  b.fire('appinstalled');
  assert.equal(b.state().installed, true);
  assert.equal(b.state().prompt, null, 'the offer is spent');
  assert.equal(JSON.parse(b.stored.get('naturecare-install-invite')).installed, true);
  // A browser that refuses storage still installs; only the note is lost.
  const blocked = boot({ storage: false });
  assert.doesNotThrow(() => blocked.fire('appinstalled'));
  assert.equal(blocked.state().installed, true);
});

test('the worker is registered for the whole origin after load, only where the app is the site root', async () => {
  const b = boot();
  assert.deepEqual(b.registered, [], 'not before the page has loaded');
  b.fire('load');
  await Promise.resolve();
  assert.deepEqual(JSON.parse(JSON.stringify(b.registered)), [['/marketer/sw.js', { scope: '/', updateViaCache: 'none' }]]);
  assert.ok(b.state().registration);
  // A deploy preview serves the same build under /marketer/: a worker there would take over the console's pages.
  const preview = boot({ pathname: '/marketer/' });
  preview.fire('load');
  assert.deepEqual(preview.registered, []);
  // An old browser without service workers still boots.
  const old = boot({ serviceWorker: false });
  assert.doesNotThrow(() => old.fire('load'));
});
