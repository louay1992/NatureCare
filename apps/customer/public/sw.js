// The customer store's service worker (phase 4.3b), served at /sw.js with scope "/" and Cache-Control: no-cache
// (scripts/finish-web.cjs). Two things: her order notifications (web push, src/push.web.ts), and the store's own page
// without a network.
//
// - push: shows the notification the server sent ({title:'NatureCare', body:'تحديث على طلبك', tag, url:'/orders/<id>'},
//   supabase/functions/customer-push). The lock-screen line says nothing of the order; a message that cannot be read
//   still shows the same neutral line, because a browser revokes a subscription whose pushes show nothing.
// - notificationclick: focuses a window of the store already open and takes it to the order, or opens one there.
// - fetch: only this site's page and its files. A page is asked of the network first, so a new version arrives by itself
//   at the next opening and never under her hand; without a network the last page is given, under one name whatever the
//   address was. Files with their hash in the name never change and come from the device. Prices, orders, messages and
//   pictures live on other addresses and are never touched here: what the store shows without a network is its own
//   dated copy (src/shelf.web.ts), said as such.
"use strict";

const PUSH_ICON = "/icons/icon-192.png";
const PUSH_BADGE = "/icons/badge-96.png";
const FALLBACK = { title: "NatureCare", body: "تحديث على طلبك", tag: "naturecare-order", url: "/orders" };
const OPEN = "naturecare:open";

self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });

const SHELL = "naturecare-shell-1", PAGE = "/index.html", MOST_FILES = 60;
const lasting = (path) => path.startsWith("/_expo/static/") || path.startsWith("/assets/");
async function trim(cache) {
  const files = (await cache.keys()).filter((request) => lasting(new URL(request.url).pathname));
  await Promise.all(files.slice(0, Math.max(0, files.length - MOST_FILES)).map((request) => cache.delete(request)));
}
async function shellPage(event) {
  const cache = await caches.open(SHELL);
  try {
    const answer = await fetch(event.request);
    if (answer.ok && !answer.redirected && (answer.headers.get("content-type") || "").includes("text/html")) event.waitUntil(cache.put(PAGE, answer.clone()));
    return answer;
  } catch (problem) {
    const kept = await cache.match(PAGE);
    if (kept) return kept;
    throw problem;
  }
}
async function shellFile(event) {
  const cache = await caches.open(SHELL), kept = await cache.match(event.request, { ignoreVary: true });
  if (kept) return kept;
  const answer = await fetch(event.request);
  // An address that no longer exists is answered with the page itself (_redirects): never kept as a file.
  if (answer.ok && !(answer.headers.get("content-type") || "").includes("text/html")) event.waitUntil(cache.put(event.request, answer.clone()).then(() => trim(cache)));
  return answer;
}
// The page that brought the worker loaded its files before it: they are asked for once more (from the browser's own copy).
self.addEventListener("message", (event) => {
  const files = event.data && event.data.type === "naturecare:keep" && Array.isArray(event.data.files) ? event.data.files.slice(0, MOST_FILES) : null;
  if (!files) return;
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const page = await fetch("/", { cache: "no-cache" }).catch(() => null);
    if (page && page.ok) await cache.put(PAGE, page);
    await Promise.all(files.filter((path) => typeof path === "string" && lasting(path)).map(async (path) => {
      if (await cache.match(path)) return;
      const answer = await fetch(path).catch(() => null);
      if (answer && answer.ok && !(answer.headers.get("content-type") || "").includes("text/html")) await cache.put(path, answer);
    }));
  })());
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/showcase/")) return;
  if (request.mode === "navigate") event.respondWith(shellPage(event));
  else if (lasting(url.pathname)) event.respondWith(shellFile(event));
});

/** A path of this store only (the server's /orders/<id>), else «طلباتي». */
function pushLink(value) {
  return typeof value === "string" && value.charAt(0) === "/" && value.charAt(1) !== "/" && value.indexOf("\\") < 0 && value.length <= 300
    ? value : FALLBACK.url;
}
const text = (value, fallback, max) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback);

function pushMessage(event) {
  try {
    const value = event.data ? event.data.json() : null;
    return value && typeof value === "object" ? value : {};
  } catch (problem) {
    return {};
  }
}

self.addEventListener("push", (event) => {
  const message = pushMessage(event);
  const tag = text(message.tag, FALLBACK.tag, 120);
  event.waitUntil(self.registration.showNotification(text(message.title, FALLBACK.title, 80), {
    body: text(message.body, FALLBACK.body, 200),
    tag,
    renotify: true,
    icon: PUSH_ICON,
    badge: PUSH_BADGE,
    lang: "ar",
    dir: "rtl",
    data: { url: pushLink(message.url) },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = pushLink(event.notification.data && event.notification.data.url);
  event.waitUntil((async () => {
    const target = new URL(link, self.location.origin).href;
    const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .filter((client) => new URL(client.url).origin === self.location.origin);
    const open = windows.find((client) => client.focused) || windows[0];
    if (!open) { await self.clients.openWindow(target); return; }
    const focused = await open.focus().catch(() => open);
    if (focused.url === target) return;
    // A window this worker does not control yet cannot be navigated from here: the store takes itself there.
    const moved = "navigate" in focused ? await focused.navigate(target).catch(() => null) : null;
    if (!moved) focused.postMessage({ type: OPEN, url: link });
  })());
});

// Chromium and Firefox renew a subscription here; the store saves the new one the next time it reads its state
// (src/push.web.ts status). Safari never fires it.
self.addEventListener("pushsubscriptionchange", (event) => {
  const options = event.oldSubscription && event.oldSubscription.options;
  if (!options || !options.applicationServerKey) return;
  event.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: options.applicationServerKey })
    .catch(() => undefined));
});
