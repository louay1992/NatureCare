// Web push on the customer store (phase 4.3b): what each browser can do, the VAPID key's conversion, when the consent
// card may show, the words that undo a refusal, whose subscription a browser holds, and the worker (public/sw.js) run with
// a fake service-worker scope.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {
  applicationServerKey, CONSENT_VERSION, deniedSteps, pushPhase, readAvailability, installSteps, iosDevice, permissionOf, platformOf, pushSupport, readRecord, sameServerKey,
  showConsent, storePath, subscriptionFate, validServerKey, type SupportProbe,
} from "../src/pushSupport.ts";

const UA = {
  iphone17: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  iphone164: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Mobile/15E148 Safari/604.1",
  iphone163: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1",
  iphone26: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  /** The home-screen app: no Version/ nor Safari/ in its user agent. */
  iphoneHome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneInstagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.33.111",
  ipadDesktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidWebView: "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
  androidFacebook: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/450.0.0.0;]",
  desktopChrome: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
};
const probe = (userAgent: string, over: Partial<SupportProbe> = {}): SupportProbe =>
  ({ userAgent, maxTouchPoints: 0, standalone: false, serviceWorker: true, pushManager: true, notification: true, secure: true, ...over });

test("iPhone and iPad: 16.4 and later from the home screen only; a tab needs the install; older or in-app cannot", () => {
  assert.equal(pushSupport(probe(UA.iphone17)), "needs-install", "Safari tab");
  assert.equal(pushSupport(probe(UA.iphone164)), "needs-install", "16.4 is the first that can");
  assert.equal(pushSupport(probe(UA.iphone17, { pushManager: false, notification: false })), "needs-install", "a tab has no PushManager: still install, not unsupported");
  assert.equal(pushSupport(probe(UA.iphoneChrome)), "needs-install", "Chrome on iOS 16.4+ adds to the home screen too");
  assert.equal(pushSupport(probe(UA.iphoneHome, { standalone: true })), "ready", "the home-screen app");
  assert.equal(pushSupport(probe(UA.iphone17, { standalone: true })), "ready");
  assert.equal(pushSupport(probe(UA.iphoneHome, { standalone: true, pushManager: false })), "unsupported", "web push switched off in Settings");
  assert.equal(pushSupport(probe(UA.iphone163)), "unsupported", "16.3 cannot, even installed");
  assert.equal(pushSupport(probe(UA.iphone163, { standalone: true })), "unsupported");
  assert.equal(pushSupport(probe(UA.iphoneInstagram)), "unsupported", "an in-app browser cannot add to the home screen");
  assert.equal(pushSupport(probe(UA.ipadDesktop, { maxTouchPoints: 5 })), "needs-install", "iPadOS says Macintosh, with touch");
  assert.equal(pushSupport(probe(UA.ipadDesktop, { maxTouchPoints: 5, standalone: true })), "ready");
  assert.deepEqual(iosDevice(UA.ipadDesktop, 5), { device: "ipad", version: 17.04, browser: "safari" });
  assert.deepEqual(iosDevice(UA.iphone163), { device: "iphone", version: 16.03, browser: "safari" });
  assert.equal(iosDevice(UA.iphoneHome)?.browser, "webview");
  assert.ok(iosDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 16_10 like Mac OS X) Version/16.10 Safari/604.1")!.version > iosDevice(UA.iphone164)!.version, "16.10 after 16.4");
  assert.equal(iosDevice(UA.android), null);
});

test("everywhere else: the APIs and a secure page decide; in-app browsers never", () => {
  assert.equal(pushSupport(probe(UA.android)), "ready");
  assert.equal(pushSupport(probe(UA.desktopChrome)), "ready");
  assert.equal(pushSupport(probe(UA.macSafari, { maxTouchPoints: 0 })), "ready", "a Mac with Safari 16+ in a tab");
  assert.equal(pushSupport(probe(UA.android, { secure: false })), "unsupported", "http");
  assert.equal(pushSupport(probe(UA.android, { serviceWorker: false })), "unsupported");
  assert.equal(pushSupport(probe(UA.desktopChrome, { notification: false })), "unsupported");
  assert.equal(pushSupport(probe(UA.androidWebView)), "unsupported");
  assert.equal(pushSupport(probe(UA.androidFacebook)), "unsupported");
});

test("the permission in four words, and where she undoes a refusal", () => {
  assert.deepEqual(["granted", "denied", "default", undefined, "prompt"].map(permissionOf), ["granted", "denied", "default", "unavailable", "unavailable"]);
  assert.equal(platformOf(UA.iphone17), "ios");
  assert.equal(platformOf(UA.ipadDesktop, 5), "ios");
  assert.equal(platformOf(UA.macSafari), "mac-safari");
  assert.equal(platformOf(UA.android), "android");
  assert.equal(platformOf(UA.desktopChrome), "desktop");
  assert.match(deniedSteps("ios", true).join(" "), /الإعدادات[\s\S]*الإشعارات[\s\S]*NatureCare/);
  assert.match(deniedSteps("android", false).join(" "), /الأذونات/);
  assert.match(deniedSteps("android", true).join(" "), /معلومات التطبيق/);
  assert.match(deniedSteps("mac-safari", false).join(" "), /Safari/);
  for (const platform of ["ios", "android", "mac-safari", "desktop"] as const) {
    const words = deniedSteps(platform, false).join(" ");
    assert.equal(deniedSteps(platform, false).length, 3);
    assert.doesNotMatch(words, /اختاري|افتحي|اضغطي|فعّلي|ارجعي/, `${platform}: the store speaks to its customer as a man`);
  }
});

test("adding the store to an iPhone's home screen: Share, «إضافة إلى الشاشة الرئيسية», then open it from its icon", () => {
  const keys = (ua: string, touch = 0) => installSteps(ua, touch).map((s) => s.key);
  assert.deepEqual(keys(UA.iphone17), ["share", "add", "open"]);
  assert.match(installSteps(UA.iphone17)[0].text, /أسفل الشاشة/, "Safari on iPhone keeps Share at the bottom");
  assert.deepEqual(keys(UA.iphone26), ["more", "share", "add", "open"], "iOS 26 Safari's compact bar hides Share behind •••");
  assert.match(installSteps(UA.iphoneChrome)[0].text, /أعلى الشاشة/, "Chrome on iOS has Share at the top");
  assert.match(installSteps(UA.ipadDesktop, 5)[0].text, /أعلى الشاشة/, "iPad Safari too");
  assert.match(installSteps(UA.iphone17).map((s) => s.text).join(" "), /إضافة إلى الشاشة الرئيسية[\s\S]*أيقونته/);
});

test("the VAPID key: base64url to the 65 bytes of a P-256 point, and whether a subscription used it", () => {
  // 65 bytes: 0x04 then 64 bytes 1..64, written base64url without padding (as send-push answers it).
  const raw = new Uint8Array([4, ...Array.from({ length: 64 }, (_, i) => i + 1)]);
  const b64url = Buffer.from(raw).toString("base64url");
  assert.ok(!b64url.includes("=") && /[-_]|^[A-Za-z0-9]+$/.test(b64url));
  const bytes = applicationServerKey(b64url);
  assert.deepEqual([...bytes], [...raw]);
  assert.ok(bytes.buffer instanceof ArrayBuffer);
  assert.ok(validServerKey(bytes));
  assert.deepEqual([...applicationServerKey(` ${b64url}\n`)], [...raw], "white space around it is not part of it");
  // The characters base64url changes: - for + and _ for /.
  assert.deepEqual([...applicationServerKey("-_8")], [0xfb, 0xff]);
  assert.ok(!validServerKey(new Uint8Array(64)), "too short");
  assert.ok(!validServerKey(new Uint8Array([2, ...new Uint8Array(64)])), "compressed or not a point");
  assert.ok(sameServerKey(raw.buffer, bytes));
  assert.ok(sameServerKey(null, bytes), "a subscription that does not say is kept");
  assert.ok(!sameServerKey(new Uint8Array([4, ...new Uint8Array(64)]).buffer, bytes), "made with another key: subscribe again");
});

test("the consent card: after her order, only where it can work, not when on, put off or refused", () => {
  const base = { support: "ready", available: true, subscribed: false, dismissed: false, permission: "default" } as const;
  assert.equal(showConsent(base), true);
  assert.equal(showConsent({ ...base, available: false }), false, "nothing is promised while the owner has notifications off");
  assert.equal(showConsent({ ...base, support: "needs-install", available: false }), false, "nor are the install steps shown for them");
  assert.equal(showConsent({ ...base, permission: "granted" }), true, "allowed before but not subscribed for her here");
  assert.equal(showConsent({ ...base, support: "needs-install", permission: "unavailable" }), true, "iPhone in a tab: the install steps instead");
  assert.equal(showConsent({ ...base, support: "unsupported" }), false, "hidden where it cannot work");
  assert.equal(showConsent({ ...base, subscribed: true }), false, "already on for her on this browser");
  assert.equal(showConsent({ ...base, dismissed: true }), false, "«ليس الآن» is kept on the device");
  assert.equal(showConsent({ ...base, support: "needs-install", dismissed: true }), false);
  assert.equal(showConsent({ ...base, permission: "denied" }), false, "refused by this browser: «طلباتي» says how to undo it");
  assert.equal(CONSENT_VERSION, "orders-v1");
});

test("the server's gate: only an answer that says available with a usable key is available", () => {
  const key = Buffer.from(new Uint8Array([4, ...Array.from({ length: 64 }, (_, i) => i)])).toString("base64url");
  assert.deepEqual(readAvailability({ available: true, subscribed: false, key }), { available: true, key, subscribed: false });
  assert.deepEqual(readAvailability({ available: true, subscribed: true, categories: { orders: true, chat: true }, key }), { available: true, key, subscribed: true });
  assert.deepEqual(readAvailability({ available: true, subscribed: true, categories: { orders: true }, key }), { available: true, key, subscribed: true, chatMuted: true }, "her yes names her orders only: chat waits for its own");
  const off = { available: false, key: null };
  assert.deepEqual(readAvailability({ available: true, subscribed: true, categories: { orders: true, chat: false }, key }), { available: true, key, subscribed: true, chatMuted: true }, "her chat off for this browser");
  assert.deepEqual(readAvailability({ available: false, subscribed: false }), { ...off, subscribed: false }, "off");
  assert.deepEqual(readAvailability({ available: false, subscribed: true, categories: {} }), { ...off, subscribed: true }, "off, still saved for her: paused");
  assert.deepEqual(readAvailability({ subscribed: true, categories: { orders: true } }), { ...off, subscribed: true }, "a server without the gate (20261224050000)");
  assert.deepEqual(readAvailability({ available: true, subscribed: false, key: null }), { ...off, subscribed: false }, "no key to subscribe with");
  assert.deepEqual(readAvailability({ available: true, subscribed: false, key: "short" }), { ...off, subscribed: false }, "not a P-256 key");
  assert.deepEqual(readAvailability({ available: true, subscribed: false, key: "%%%" }), { ...off, subscribed: false }, "not base64url");
  assert.deepEqual(readAvailability({ available: "true", key }), { ...off, subscribed: false });
  for (const nothing of [null, undefined, "x", 7]) assert.deepEqual(readAvailability(nothing), { ...off, subscribed: false });
});

test("what the screens show: nothing while off unless this browser is still saved (paused)", () => {
  const s = { support: "ready", available: true, subscribed: false, permission: "default" } as const;
  assert.equal(pushPhase(s), "off");
  assert.equal(pushPhase({ ...s, subscribed: true }), "on");
  assert.equal(pushPhase({ ...s, permission: "denied" }), "denied");
  assert.equal(pushPhase({ ...s, support: "needs-install" }), "install");
  assert.equal(pushPhase({ ...s, support: "unsupported" }), "hidden");
  assert.equal(pushPhase({ ...s, available: false }), "hidden");
  assert.equal(pushPhase({ ...s, available: false, permission: "denied" }), "hidden");
  assert.equal(pushPhase({ ...s, available: false, support: "needs-install" }), "hidden");
  assert.equal(pushPhase({ ...s, available: false, subscribed: true }), "paused");
});

test("whose subscription this browser holds, for whoever is signed in now", () => {
  const mine = { endpoint: "https://fcm.googleapis.com/fcm/send/a", user: "u1" };
  assert.equal(subscriptionFate(mine, mine.endpoint, "u1"), "keep");
  assert.equal(subscriptionFate(mine, "https://fcm.googleapis.com/fcm/send/b", "u1"), "renew", "the browser renewed it under her yes");
  assert.equal(subscriptionFate(mine, mine.endpoint, "u2"), "drop", "another customer signed in here: hers leaves the browser");
  assert.equal(subscriptionFate(mine, mine.endpoint, null), "drop", "nobody signed in");
  assert.equal(subscriptionFate(null, mine.endpoint, "u1"), "ask", "no record: the server says");
  assert.deepEqual(readRecord(JSON.stringify(mine)), mine);
  for (const raw of [null, "", "{", "null", JSON.stringify({ endpoint: "http://x", user: "u" }), JSON.stringify({ endpoint: "https://x" }), JSON.stringify({ endpoint: "https://x", user: "" })])
    assert.equal(readRecord(raw), null, String(raw));
});

test("a notification opens a path of the store only", () => {
  assert.equal(storePath("/orders/123"), "/orders/123");
  for (const bad of ["//evil.test/x", "https://evil.test", "orders/1", "/\\evil", null, 7, "/" + "a".repeat(400)]) assert.equal(storePath(bad), null, String(bad));
});

// ─── The worker, in a fake service-worker scope ──────────────────────────────────────────────────────────────────────
type Listener = (event: Record<string, unknown>) => void;
function worker(windows: { url: string; focused?: boolean; controlled?: boolean }[] = []) {
  const listeners: Record<string, Listener> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  // What the worker hands over is made in its own realm: compared as plain data.
  const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
  const opened: string[] = [], navigated: string[] = [], posted: unknown[] = [], focused: string[] = [];
  const clients = windows.map((w) => ({
    url: w.url, focused: !!w.focused, type: "window",
    focus: async function () { focused.push(this.url); return this; },
    navigate: async function (url: string) { if (w.controlled === false) throw new TypeError("not controlled"); navigated.push(url); return { ...this, url }; },
    postMessage: (message: unknown) => posted.push(plain(message)),
  }));
  const self = {
    location: { origin: "https://shop.example" },
    addEventListener: (type: string, fn: Listener) => { listeners[type] = fn; },
    skipWaiting: () => undefined,
    registration: { showNotification: async (title: string, options: Record<string, unknown>) => { shown.push({ title, options: plain(options) }); },
      pushManager: { subscribe: async () => ({}) } },
    clients: { claim: async () => undefined, matchAll: async () => clients, openWindow: async (url: string) => { opened.push(url); } },
  };
  vm.runInNewContext(readFileSync(path.join(import.meta.dirname, "../public/sw.js"), "utf8"), { self, URL, console });
  const fire = async (type: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners[type]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p; } });
    await work;
  };
  return { listeners, shown, opened, navigated, posted, focused, fire };
}
const pushOf = (value: unknown) => ({ data: { json: () => { if (value instanceof Error) throw value; return value; } } });

test("the worker shows the server's message: its title, line, tag and order link, the store's icon and badge, right to left", async () => {
  const w = worker();
  assert.deepEqual(Object.keys(w.listeners).sort(), ["activate", "fetch", "install", "message", "notificationclick", "push", "pushsubscriptionchange"], "what it keeps for a visit without a network: tests/install.test.ts");
  await w.fire("push", pushOf({ title: "NatureCare", body: "تحديث على طلبك", tag: "t-42", url: "/orders/42" }));
  assert.equal(w.shown[0].title, "NatureCare");
  assert.deepEqual(w.shown[0].options, { body: "تحديث على طلبك", tag: "t-42", renotify: true, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png",
    lang: "ar", dir: "rtl", data: { url: "/orders/42" } });
});

test("a message it cannot read still shows the neutral line, and a link elsewhere becomes «طلباتي»", async () => {
  const w = worker();
  await w.fire("push", {});
  await w.fire("push", pushOf(new SyntaxError("not json")));
  await w.fire("push", pushOf({ title: "  ", body: 7, url: "https://evil.test/x" }));
  await w.fire("push", pushOf({ url: "//evil.test" }));
  for (const one of w.shown) {
    assert.equal(one.title, "NatureCare");
    assert.equal(one.options.body, "تحديث على طلبك");
    assert.equal(one.options.tag, "naturecare-order");
    assert.deepEqual(one.options.data, { url: "/orders" });
  }
  assert.equal(w.shown.length, 4);
});

test("a tap focuses an open window of the store and takes it to the order, or opens one there", async () => {
  const close = () => undefined;
  const tap = (url: unknown) => ({ notification: { data: { url }, close } });
  const none = worker();
  await none.fire("notificationclick", tap("/orders/42"));
  assert.deepEqual(none.opened, ["https://shop.example/orders/42"]);

  const open = worker([{ url: "https://other.example/" }, { url: "https://shop.example/s/SARA25" }, { url: "https://shop.example/orders", focused: true }]);
  await open.fire("notificationclick", tap("/orders/42"));
  assert.deepEqual(open.focused, ["https://shop.example/orders"], "the focused window of the store, never another site's");
  assert.deepEqual(open.navigated, ["https://shop.example/orders/42"]);
  assert.deepEqual(open.opened, []);

  const there = worker([{ url: "https://shop.example/orders/42" }]);
  await there.fire("notificationclick", tap("/orders/42"));
  assert.deepEqual(there.navigated, [], "already on the order: only focused");

  const uncontrolled = worker([{ url: "https://shop.example/", controlled: false }]);
  await uncontrolled.fire("notificationclick", tap("/orders/42"));
  assert.deepEqual(uncontrolled.posted, [{ type: "naturecare:open", url: "/orders/42" }], "a window it cannot move moves itself (push.listen)");

  const evil = worker();
  await evil.fire("notificationclick", tap("https://evil.test/"));
  assert.deepEqual(evil.opened, ["https://shop.example/orders"]);
});
