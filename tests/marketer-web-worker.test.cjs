const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');

// The marketer web's service worker (apps/marketer/web/sw.js, filled in by scripts/build-marketer-web.cjs) run against a
// fake browser: caches, the network and the worker's events. Opening offline, a slow network, hashed files kept once,
// the server's answers never kept, and an update that waits for her word.
const ORIGIN = 'https://web.nature-care.net';
const PRECACHE = ['/marketer/index.html', '/marketer/offline.html', '/marketer/boot.0123456789ab.js', '/marketer/_expo/static/js/web/index-abc.js', '/marketer/assets/assets/fonts/Arabic-Regular.abc.ttf', '/marketer/icons/icon-192.png'];
const SHELL = `<html>${PRECACHE.filter((url) => url.endsWith('.js')).map((url) => `<script src="${url}"></script>`).join('')}</html>`;

function worker({ network } = {}) {
  const { workerSource } = require('../scripts/build-marketer-web.cjs');
  const addAllModes = [];
  const stores = new Map();
  const open = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    const key = (request) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;
    return {
      store,
      async match(request) { const hit = store.get(key(request)); return hit ? hit.clone() : undefined; },
      async put(request, response) { store.set(key(request), response); },
      async addAll(requests) {
        for (const request of requests) {
          // Hashed files never change under their name: the page has just downloaded them, so the worker reads them
          // from the HTTP cache instead of downloading the bundle a second time. The page and the offline page change
          // under the same name, so they skip it.
          const hashed = /\/_expo\/static\/|\/assets\/|\/boot\.[0-9a-f]+\.js$/.test(key(request));
          assert.equal(request.cache, hashed ? 'default' : 'reload', `${key(request)}: ${hashed ? 'from the HTTP cache' : 'past the HTTP cache'}`);
          addAllModes.push([key(request), request.cache]);
          store.set(key(request), await fetcher(request));
        }
      },
    };
  };
  const caches = { open: async (name) => open(name), keys: async () => [...stores.keys()], delete: async (name) => stores.delete(name) };
  const fetched = [];
  const fetcher = async (request) => {
    const url = typeof request === 'string' ? request : request.url;
    fetched.push(new URL(url, ORIGIN).pathname);
    if (network) return network(url);
    return new Response(url.endsWith('/marketer/index.html') ? SHELL : 'file ' + url, { status: 200, headers: { 'content-type': url.endsWith('.html') || !/\.[a-z]+$/.test(url) ? 'text/html' : 'text/javascript' } });
  };
  const listeners = {};
  const self = {
    location: new URL(ORIGIN + '/marketer/sw.js'),
    addEventListener: (type, listener) => { listeners[type] = listener; },
    clients: { claim: async () => { self.claimed = true; } },
    skipWaiting: () => { self.skipped = true; },
  };
  // The worker's own waits run a hundred times faster here.
  const fastTimeout = (fn, ms, ...args) => setTimeout(fn, ms / 100, ...args);
  // A worker's relative URLs resolve against its own origin, as in the browser.
  const WorkerRequest = class extends Request { constructor(input, init) { super(typeof input === 'string' ? new URL(input, ORIGIN) : input, init); } };
  vm.runInNewContext(workerSource(PRECACHE, 'v2'), { self, caches, fetch: fetcher, Request: WorkerRequest, Response, URL, setTimeout: fastTimeout, clearTimeout, Promise });
  const dispatch = async (type, data = {}) => {
    const waits = [];
    let responded;
    const event = { ...data, waitUntil: (p) => waits.push(p), respondWith: (p) => { responded = p; } };
    listeners[type](event);
    const response = responded ? await responded : undefined;
    await Promise.all(waits);
    return { response, responded: !!responded };
  };
  return { dispatch, stores, fetched, self, addAllModes, cache: () => stores.get('naturecare-marketer-v2') };
}

test('install keeps a full release and activation retains one previous complete release', async () => {
  const w = worker();
  const oldBundle = '/marketer/_expo/static/js/web/index-123.js';
  w.stores.set('naturecare-marketer-v0', new Map([['/marketer/index.html', new Response('older page')]]));
  w.stores.set('naturecare-marketer-v1', new Map([['/marketer/index.html', new Response('previous page')], [oldBundle, new Response('previous bundle')]]));
  w.stores.set('naturecare-marketer-incomplete', new Map());
  w.stores.set('someone-else', new Map());
  await w.dispatch('install');
  assert.deepEqual([...w.cache().keys()].sort(), [...PRECACHE].sort());
  assert.deepEqual(w.addAllModes.filter(([, mode]) => mode === 'reload').map(([url]) => url).sort(),
    ['/marketer/icons/icon-192.png', '/marketer/index.html', '/marketer/offline.html'], 'only the files that change under their name skip the HTTP cache');
  await w.dispatch('activate');
  assert.deepEqual([...w.stores.keys()].sort(), ['naturecare-marketer-v1', 'naturecare-marketer-v2', 'someone-else']);
  assert.equal(w.self.claimed, true);
  const before = w.fetched.length;
  const { response } = await w.dispatch('fetch', { request: new Request(ORIGIN + oldBundle) });
  assert.equal(await response.text(), 'previous bundle', 'a tab still running the previous build can load its chunks');
  assert.equal(w.fetched.length, before);
});

test('a deployment that changes during precaching leaves the last complete release available', async () => {
  const w = worker({ network: async () => new Response(SHELL.replace('index-abc.js', 'index-456.js')) });
  w.stores.set('naturecare-marketer-v1', new Map([['/marketer/index.html', new Response('previous page')]]));
  await assert.rejects(w.dispatch('install'), /Mixed marketer release/);
  assert.deepEqual([...w.stores.keys()], ['naturecare-marketer-v1']);
});

test('the server and other origins are never answered by the worker, nor anything but GET', async () => {
  const w = worker();
  await w.dispatch('install');
  for (const url of ['https://kppfaheorfkpifihjcpw.supabase.co/rest/v1/rpc/staff_my_profile', 'https://img.test/p.png'])
    assert.equal((await w.dispatch('fetch', { request: new Request(url) })).responded, false, url);
  assert.equal((await w.dispatch('fetch', { request: new Request(ORIGIN + '/marketer/build.json', { method: 'POST', body: '{}' }) })).responded, false);
  // The build stamp and the worker itself always come from the network (update checks).
  for (const path of ['/marketer/build.json', '/marketer/sw.js', '/marketer/manifest.webmanifest'])
    assert.equal((await w.dispatch('fetch', { request: new Request(ORIGIN + path) })).responded, false, path);
});

test('a hashed file is served from the worker once kept, without the network', async () => {
  const w = worker();
  await w.dispatch('install');
  const before = w.fetched.length;
  const { response } = await w.dispatch('fetch', { request: new Request(ORIGIN + '/marketer/_expo/static/js/web/index-abc.js') });
  assert.equal(await response.text(), 'file ' + ORIGIN + '/marketer/_expo/static/js/web/index-abc.js');
  assert.equal(w.fetched.length, before, 'no request reached the network');
  // A chunk not kept yet (loaded on first share) is fetched once and kept.
  await w.dispatch('fetch', { request: new Request(ORIGIN + '/marketer/_expo/static/js/web/html2canvas-pro-1.js') });
  assert.ok(w.cache().has('/marketer/_expo/static/js/web/html2canvas-pro-1.js'));
});

test('opening the app: live HTML never replaces the complete offline shell before the new worker installs', async () => {
  let online = true;
  const w = worker({ network: async (url) => {
    if (!online) throw new TypeError('Failed to fetch');
    const path = new URL(url).pathname;
    return new Response(path === '/marketer/index.html' ? SHELL : '<html>page ' + path + '</html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  } });
  const navigate = (path) => { const r = new Request(ORIGIN + path); Object.defineProperty(r, 'mode', { value: 'navigate' }); return w.dispatch('fetch', { request: r }); };
  await w.dispatch('install');
  assert.equal(await (await navigate('/orders')).response.text(), '<html>page /orders</html>');
  assert.equal(await (await w.cache().get('/marketer/index.html')).clone().text(), SHELL, 'the cached HTML still matches the cached bundle');
  online = false;
  assert.equal(await (await navigate('/')).response.text(), SHELL, 'offline: the kept page');
  w.cache().delete('/marketer/index.html');
  assert.match(await (await navigate('/')).response.text(), /page \/marketer\/offline\.html|offline/, 'nothing kept: the offline page');
});

test('a network too slow to answer opens the kept page instead of a blank screen', async () => {
  let release;
  const w = worker({ network: (url) => (url.includes('/marketer/') && !url.endsWith('/')
    ? Promise.resolve(new Response(SHELL, { headers: { 'content-type': 'text/html' } }))
    : new Promise((resolve) => { release = () => resolve(new Response('late', { headers: { 'content-type': 'text/html' } })); })) });
  await w.dispatch('install');
  const r = new Request(ORIGIN + '/'); Object.defineProperty(r, 'mode', { value: 'navigate' });
  const pending = w.dispatch('fetch', { request: r });
  setTimeout(() => release && release(), 200);
  assert.equal(await (await pending).response.text(), SHELL);
});

test('a new version waits until the page asks it to take over', async () => {
  const w = worker();
  await w.dispatch('message', { data: { type: 'something-else' } });
  assert.equal(w.self.skipped, undefined);
  await w.dispatch('message', { data: { type: 'naturecare:activate-update' } });
  assert.equal(w.self.skipped, true);
});

test('the reload of «تحديث الآن» waits for the network: the kept page would be the build she is leaving', async () => {
  let release;
  const w = worker({ network: (url) => (new URL(url).pathname.startsWith('/marketer/')
    ? Promise.resolve(new Response(SHELL, { headers: { 'content-type': 'text/html' } }))
    : new Promise((resolve) => { release = () => resolve(new Response('new build', { headers: { 'content-type': 'text/html' } })); })) });
  await w.dispatch('install');
  const r = new Request(ORIGIN + '/?nc-update=1'); Object.defineProperty(r, 'mode', { value: 'navigate' });
  const pending = w.dispatch('fetch', { request: r });
  // Far past the worker's wait for a navigation (35 ms here, 3.5 s in the browser).
  setTimeout(() => release && release(), 200);
  assert.equal(await (await pending).response.text(), 'new build');
  assert.equal(await (await w.cache().get('/marketer/index.html')).clone().text(), SHELL, 'the current worker keeps its own release');
});

test('the update reload still opens offline: the kept page when the network fails', async () => {
  let online = true;
  const w = worker({ network: async (url) => {
    if (!online) throw new TypeError('Failed to fetch');
    return new Response(SHELL, { headers: { 'content-type': 'text/html' } });
  } });
  await w.dispatch('install');
  online = false;
  const r = new Request(ORIGIN + '/?nc-update=1'); Object.defineProperty(r, 'mode', { value: 'navigate' });
  assert.equal(await (await w.dispatch('fetch', { request: r })).response.text(), SHELL);
});
