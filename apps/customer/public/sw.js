// The customer store's service worker (phase 4.3b), served at /sw.js with scope "/" and Cache-Control: no-cache
// (scripts/finish-web.cjs). It does one thing: her order notifications (web push, src/push.web.ts).
//
// - push: shows the notification the server sent ({title:'NatureCare', body:'تحديث على طلبك', tag, url:'/orders/<id>'},
//   supabase/functions/customer-push). The lock-screen line says nothing of the order; a message that cannot be read
//   still shows the same neutral line, because a browser revokes a subscription whose pushes show nothing.
// - notificationclick: focuses a window of the store already open and takes it to the order, or opens one there.
// - No fetch handler and no cache: the store loads from the network exactly as without a worker.
"use strict";

const PUSH_ICON = "/icons/icon-192.png";
const PUSH_BADGE = "/icons/badge-96.png";
const FALLBACK = { title: "NatureCare", body: "تحديث على طلبك", tag: "naturecare-order", url: "/orders" };
const OPEN = "naturecare:open";

self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });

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
