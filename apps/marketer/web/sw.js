// NatureCare marketer web: the service worker of https://web.nature-care.net (served as /marketer/sw.js with the header
// Service-Worker-Allowed: /, registered by /marketer/boot.js with scope "/").
// - Opens offline: the page (every path of the domain is the same page) comes from the network first, and from the copy
//   kept here when the network is gone or too slow; with no copy yet, a designed Arabic offline page.
// - Starts fast: the bundle, its chunks, the fonts and the icons have hashed names, so they are served from here once
//   kept and never asked for again.
// - Never keeps the server's answers: requests to other origins (the NatureCare server, product images) are not touched.
// - Updates on her word: a new worker waits until the page asks it to take over («تحديث الآن», updates/Updates.tsx),
//   so an open screen never changes under her.
// - Shows her order notifications (web push, src/live/web/webPush.ts) and opens the screen of the one she taps.
// The build (scripts/build-marketer-web.cjs) fills in VERSION and PRECACHE.
/* eslint-disable no-restricted-globals */
const VERSION = "__NATURECARE_VERSION__";
const PRECACHE = __NATURECARE_PRECACHE__;
const CACHE_PREFIX = "naturecare-marketer-";
const CACHE = CACHE_PREFIX + VERSION;
const SHELL = "/marketer/index.html";
const OFFLINE = "/marketer/offline.html";
// Past this, a navigation answers with the last fully installed page.
const NAVIGATION_WAIT = 3500;
// Files whose names change with their content (the bundle, its chunks, the fonts, the boot script): kept under this version.
const HASHED = /^\/marketer\/(?:_expo\/static\/|assets\/|boot\.[0-9a-f]{8,}\.js$)/;
// Small files kept with the page: the icons and the offline page.
const KEPT = /^\/marketer\/(?:icons\/|offline\.html$)/;
const ENTRY_SCRIPTS = PRECACHE.filter((url) => /\/(?:boot\.[0-9a-f]+|index-[0-9a-f]+)\.js$/.test(url));

// Marks the reload of «تحديث الآن» (src/live/web/pwa.ts applyUpdate; boot.js takes it out of the address bar).
const UPDATE_MARK = "nc-update";

// A hashed file never changes under its name and the page has usually just downloaded it, so it is read through the
// HTTP cache (no second download of the bundle); the page, the offline page and the icons change under the same name.
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: HASHED.test(url) ? "default" : "reload" })));
      // Another deployment may have landed between downloading the worker and its page.
      const page = await (await cache.match(SHELL)).text();
      if (!ENTRY_SCRIPTS.length || ENTRY_SCRIPTS.some((url) => !page.includes('src="' + url + '"'))) throw new Error("Mixed marketer release");
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const older = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE);
    // Keep the previous public bundle for open tabs still running that build.
    let previous;
    for (const name of older.slice().reverse()) {
      if (await (await caches.open(name)).match(SHELL)) { previous = name; break; }
    }
    await Promise.all(older.filter((name) => name !== previous).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "naturecare:activate-update") self.skipWaiting();
});

/** The live page or the complete shell from the worker's own installation. */
async function navigation(event) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request);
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
  if (HASHED.test(new URL(event.request.url).pathname)) {
    const names = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE).reverse();
    for (const name of names) {
      const retained = await (await caches.open(name)).match(event.request, { ignoreSearch: true });
      if (retained) return retained;
    }
  }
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

// ─── Notifications (web push) ───────────────────────────────────────────────────────────────────────────────────────
// send-push sends {title, body, tag, app_scope, binding_id, url, icon} (supabase/functions/_shared/
// marketer-web-push.ts). The app leaves this browser's binding for the signed-in account in Cache Storage
// (src/live/web/webPush.ts); a message for it shows its text, and every other message (one still queued for an account
// that signed out on this browser) shows a neutral line: iOS revokes a subscription whose pushes show nothing, and the
// lock screen never shows another account's order.
const PUSH_BINDING_CACHE = "naturecare-push";
const PUSH_BINDING_URL = "/marketer/push-binding";
const PUSH_ICON = "/marketer/icons/icon-192.png";
const PUSH_TAP = "naturecare:push-tap";
const PUSH_RECEIVED = "naturecare:push-received";

async function pushBinding() {
  try {
    const kept = await (await caches.open(PUSH_BINDING_CACHE)).match(PUSH_BINDING_URL);
    const value = kept ? await kept.json() : null;
    if (!value || typeof value.binding !== "string" || !value.binding) return null;
    return { binding: value.binding, scope: value.scope ?? "marketer" };
  } catch (problem) {
    return null;
  }
}

/** A path of this origin only (the app's own link), else the notification centre. */
function pushLink(value) {
  return typeof value === "string" && value.charAt(0) === "/" && value.charAt(1) !== "/" && value.indexOf("\\") < 0 ? value : "/?notification=1";
}

function pushMessage(event) {
  try {
    const value = event.data ? event.data.json() : null;
    return value && typeof value === "object" ? value : {};
  } catch (problem) {
    return {};
  }
}

async function appWindows() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return windows.filter((client) => new URL(client.url).origin === self.location.origin);
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const message = pushMessage(event);
    const binding = await pushBinding();
    const ours = binding && (message.app_scope === "marketer" || message.app_scope === "supervisor")
      && message.app_scope === binding.scope && message.binding_id === binding.binding
      && typeof message.title === "string" && typeof message.body === "string";
    if (!ours) {
      await self.registration.showNotification("NatureCare", {
        body: "لديكِ تحديث جديد. افتحي التطبيق لمتابعته.", icon: PUSH_ICON, tag: "naturecare-update", lang: "ar", dir: "rtl", data: { url: "/" },
      });
      return;
    }
    const data = { app_scope: message.app_scope, binding_id: message.binding_id, url: pushLink(message.url) };
    const tag = typeof message.tag === "string" && message.tag ? message.tag : undefined;
    await self.registration.showNotification(message.title, {
      body: message.body, icon: PUSH_ICON, tag, renotify: !!tag, lang: "ar", dir: "rtl", data,
    });
    // An open app refreshes its lists, as on the phone (src/live/web/webPush.ts listen).
    for (const client of await appWindows()) client.postMessage({ type: PUSH_RECEIVED, data });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const link = pushLink(data.url);
  event.waitUntil((async () => {
    const windows = await appWindows();
    const open = windows.find((client) => client.focused) || windows[0];
    if (open) {
      // The open app opens the screen itself, after checking the binding (src/live/web/webPush.ts listen).
      await open.focus().catch(() => undefined);
      if (data.binding_id) open.postMessage({ type: PUSH_TAP, data });
      return;
    }
    // Closed: the app opens on the link, with the message's binding for the same check (src/live/push.ts listenWebLink).
    const target = new URL(link, self.location.origin);
    if (data.binding_id) {
      target.searchParams.set("binding_id", data.binding_id);
      target.searchParams.set("app_scope", data.app_scope);
    }
    await self.clients.openWindow(target.pathname + target.search);
  })());
});

// Chromium and Firefox renew a subscription here; the app saves the new one the next time it opens or returns to the
// front (src/live/web/webPush.ts status). Safari never fires it: the app checks the subscription itself.
self.addEventListener("pushsubscriptionchange", (event) => {
  const options = event.oldSubscription && event.oldSubscription.options;
  if (!options || !options.applicationServerKey) return;
  event.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: options.applicationServerKey })
    .catch(() => undefined));
});
