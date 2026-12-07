// NatureCare marketer web: the service worker of https://web.nature-care.net (served as /marketer/sw.js with the header
// Service-Worker-Allowed: /, registered by /marketer/boot.js with scope "/").
// - Opens offline: the page (every path of the domain is the same page) comes from the network first, and from the copy
//   kept here when the network is gone or too slow; with no copy yet, a designed Arabic offline page.
// - Starts fast: the bundle, its chunks, the fonts and the icons have hashed names, so they are served from here once
//   kept and never asked for again.
// - Never keeps the server's answers: requests to other origins (the NatureCare server, product images) are not touched.
// - Updates on her word: a new worker waits until the page asks it to take over («تحديث الآن», updates/Updates.tsx),
//   so an open screen never changes under her.
// The build (scripts/build-marketer-web.cjs) fills in VERSION and PRECACHE.
/* eslint-disable no-restricted-globals */
const VERSION = "__NATURECARE_VERSION__";
const PRECACHE = __NATURECARE_PRECACHE__;
const CACHE = "naturecare-marketer-" + VERSION;
const SHELL = "/marketer/index.html";
const OFFLINE = "/marketer/offline.html";
// Past this, a navigation answers with the kept page (and the network still refreshes the copy for the next launch).
const NAVIGATION_WAIT = 3500;
// Files whose names change with their content (the bundle, its chunks, the fonts, the boot script): kept under this version.
const HASHED = /^\/marketer\/(?:_expo\/static\/|assets\/|boot\.[0-9a-f]{8,}\.js$)/;
// Small files kept with the page: the icons and the offline page.
const KEPT = /^\/marketer\/(?:icons\/|offline\.html$)/;

// Marks the reload of «تحديث الآن» (src/live/web/pwa.ts applyUpdate; boot.js takes it out of the address bar).
const UPDATE_MARK = "nc-update";

// A hashed file never changes under its name and the page has usually just downloaded it, so it is read through the
// HTTP cache (no second download of the bundle); the page, the offline page and the icons change under the same name.
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: HASHED.test(url) ? "default" : "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names
    .filter((name) => name.startsWith("naturecare-marketer-") && name !== CACHE)
    .map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "naturecare:activate-update") self.skipWaiting();
});

/** The page from the network (kept for the next launch), or the kept page when offline, failing or too slow. */
async function navigation(event) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request).then(async (response) => {
    if (response.ok && (response.headers.get("content-type") || "").includes("text/html")) await cache.put(SHELL, response.clone());
    return response;
  });
  // The copy is refreshed even when the kept page answers first.
  event.waitUntil(network.catch(() => undefined));
  const kept = async () => (await cache.match(SHELL)) || (await cache.match(OFFLINE));
  // «تحديث الآن»: the kept page may be the build she is leaving, so the network answers however long it takes (the
  // kept page only when it fails).
  if (new URL(event.request.url).searchParams.has(UPDATE_MARK)) {
    const answer = await network.catch(() => null);
    return answer && answer.ok ? answer : (await kept()) || answer || Response.error();
  }
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, NAVIGATION_WAIT, "slow"); });
  const first = await Promise.race([network.catch(() => "failed"), slow]);
  clearTimeout(timer);
  if (first !== "slow" && first !== "failed" && first.ok) return first;
  const page = first === "slow" ? await cache.match(SHELL) : await kept();
  if (page) return page;
  if (first === "slow") return network.catch(async () => (await kept()) || Response.error());
  // A server error with nothing kept is still the server's answer.
  return first === "failed" ? Response.error() : first;
}

/** A hashed or kept file: from here once kept, otherwise from the network (and kept). */
async function keptFile(event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(event.request, { ignoreSearch: true });
  if (hit) return hit;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") { event.respondWith(navigation(event)); return; }
  if (HASHED.test(url.pathname) || KEPT.test(url.pathname)) event.respondWith(keptFile(event));
});
