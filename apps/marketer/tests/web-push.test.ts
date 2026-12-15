import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { applicationServerKey, deniedSteps, permissionState, pushPlace, sameServerKey, webLinkDestination, webPushSupport, type SupportProbe } from "../src/live/web/pushSupport.ts";
import { installPlatform } from "../src/live/web/install.ts";

// Web push of the marketer web: what each browser can do (pushSupport.ts) and the subscription's whole life
// (webPush.ts), in a fake browser with the real modules.

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const INSTAGRAM = IPHONE + " Instagram 380.0.0.0";
const probe = (ua: string, patch: Partial<SupportProbe> = {}): SupportProbe => ({
  platform: installPlatform(ua, 0), standalone: false, serviceWorker: true, pushManager: true, notification: true, secure: true, workerless: false, ...patch,
});

test("an iPhone tab is guided to the home-screen app; the home-screen app, Android and desktop browsers are ready", () => {
  assert.deepEqual(webPushSupport(probe(IPHONE, { pushManager: false, notification: false })), { kind: "install", device: "iphone" });
  assert.deepEqual(webPushSupport(probe(IPHONE, { standalone: true })), { kind: "ready" });
  assert.deepEqual(webPushSupport(probe(IPHONE, { standalone: true, pushManager: false })), { kind: "update", device: "iphone" }, "a home-screen app on iOS before 16.4");
  assert.deepEqual(webPushSupport(probe(ANDROID)), { kind: "ready" }, "Chrome on Android, in a tab");
  assert.deepEqual(webPushSupport(probe(ANDROID, { standalone: true })), { kind: "ready" });
  assert.deepEqual(webPushSupport(probe(INSTAGRAM)), { kind: "inapp", app: "Instagram", os: "ios" });
  assert.deepEqual(webPushSupport(probe(ANDROID, { pushManager: false })), { kind: "unsupported" });
  assert.deepEqual(webPushSupport(probe(ANDROID, { workerless: true })), { kind: "unsupported" }, "a deploy preview has no worker for the origin");
  assert.deepEqual(webPushSupport(probe(ANDROID, { secure: false })), { kind: "unsupported" });
});

test("the browser's permission in the app's words, and each browser's way back after a refusal", () => {
  assert.equal(permissionState("default"), "undetermined");
  assert.equal(permissionState("granted"), "granted");
  assert.equal(permissionState("denied"), "denied");
  assert.equal(permissionState(undefined), "unavailable");
  assert.match(deniedSteps(installPlatform(IPHONE), true).join(" "), /الإعدادات.*الإشعارات.*NatureCare/);
  assert.match(deniedSteps(installPlatform(ANDROID), false).join(" "), /بجانب العنوان.*الأذونات/);
  assert.match(deniedSteps(installPlatform(ANDROID), true).join(" "), /معلومات التطبيق/, "the installed app is a system app on Android");
  for (const steps of [deniedSteps(installPlatform(IPHONE), true), deniedSteps(installPlatform(ANDROID), false)])
    assert.doesNotMatch(steps.join(" "), /إعدادات الهاتف ثم/);
});

test("a tab speaks of the browser; the home-screen app and the installed app speak of the device", () => {
  assert.deepEqual(pushPlace(installPlatform(ANDROID), false), { here: "هذا المتصفح", asker: "المتصفح" });
  assert.deepEqual(pushPlace(installPlatform(IPHONE), false), { here: "هذا المتصفح", asker: "المتصفح" });
  assert.deepEqual(pushPlace(installPlatform(IPHONE), true), { here: "هذا iPhone", asker: "iPhone" }, "iOS asks itself, not Safari");
  assert.deepEqual(pushPlace(installPlatform(ANDROID), true), { here: "هذا الجهاز", asker: "الجهاز" }, "the installed app has no browser in view");
});

test("a notification's web link becomes the app's own destination; nothing else does", () => {
  assert.equal(webLinkDestination("/?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b&notification=1"), "/marketer?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b&notification=1");
  assert.equal(webLinkDestination("//evil.test/?order=1"), null);
  assert.equal(webLinkDestination("https://evil.test/?order=1"), null);
  assert.equal(webLinkDestination(7), null);
});

test("the server key becomes subscription bytes, and a subscription made with another key is told apart", () => {
  const key = applicationServerKey("BAEC_w-A");
  assert.deepEqual([...key], [4, 1, 2, 255, 15, 128]);
  assert.equal(sameServerKey(key.buffer, applicationServerKey("BAEC_w-A")), true);
  assert.equal(sameServerKey(applicationServerKey("BAEC_w-B").buffer, key), false);
  assert.equal(sameServerKey(null, key), true, "a browser that does not say keeps its subscription");
});

// ─── The subscription's life (webPush.ts) ────────────────────────────────────────────────────────────────────────
const plain = (value: unknown) => JSON.parse(JSON.stringify(value ?? null));
type WebPush = typeof import("../src/live/web/webPush.ts").webPush;
function load<T>(file: string, mocks: Record<string, unknown>, globals: Record<string, unknown>): T {
  const code = ts.transpileModule(readFileSync(new URL("../src/live/" + file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require: (name: string) => {
    if (!(name in mocks)) throw Error("Unexpected dependency: " + name);
    return mocks[name];
  }, URL, URLSearchParams, setTimeout, clearTimeout, atob, Promise, Error, JSON, Response, ...globals });
  return exports as T;
}

function browser({ permission = "default", answer = "granted", standalone = false, ua = ANDROID, pwa = true, pathname = "/" } = {}) {
  const log: string[] = [];
  const state = { permission, scope: "marketer", accountOverride: "", owner: "marketer-a" as string | null, endpoint: 0, subscription: null as null | { endpoint: string }, saved: new Map<string, unknown>(),
    rpcs: [] as { name: string; args: Record<string, unknown> }[], online: true, cache: new Map<string, string>(), binding: 0 };
  const subscription = (endpoint: string) => ({
    endpoint, options: { applicationServerKey: applicationServerKey("BAEC_w-A").buffer },
    toJSON: () => ({ endpoint, keys: { p256dh: "p-" + endpoint, auth: "a-" + endpoint } }),
    unsubscribe: async () => { log.push("unsubscribe " + endpoint); state.subscription = null; return true; },
  });
  const registration = {
    active: {},
    pushManager: {
      getSubscription: async () => state.subscription,
      subscribe: async (options: { userVisibleOnly: boolean }) => {
        log.push("subscribe " + options.userVisibleOnly);
        const made = subscription("https://fcm.googleapis.com/fcm/send/e" + (++state.endpoint));
        state.subscription = made;
        return made;
      },
    },
    getNotifications: async () => [{ close: () => log.push("close notification") }],
  };
  const Notification = {
    get permission() { return state.permission; },
    requestPermission: () => {
      log.push("ask");
      // "pending": the browser never answers (Firefox's dismissed doorhanger, Chrome's quiet chip).
      if (answer === "pending") return new Promise<string>(() => {});
      state.permission = answer;
      return Promise.resolve(answer);
    },
  };
  const navigator = {
    userAgent: ua, maxTouchPoints: 0,
    serviceWorker: { getRegistration: async () => registration, register: async () => registration, ready: Promise.resolve(registration),
      addEventListener: () => {}, removeEventListener: () => {} },
  };
  const window = { PushManager: {}, Notification, isSecureContext: true, location: { pathname } };
  const client = {
    auth: { getSession: async () => ({ data: { session: state.owner ? { user: { id: state.owner } } : null } }) },
    rpc: async (name: string, args: Record<string, unknown>) => {
      log.push("rpc " + name);
      if (!state.online) throw Error("Network request failed");
      state.rpcs.push({ name, args });
      return name === "save_sales_web_push_subscription" ? { data: { binding_id: "binding-" + (++state.binding), app_scope: state.scope, account_id: state.accountOverride || state.owner }, error: null } : { data: null, error: null };
    },
  };
  const vault = {
    get: async (key: string) => state.saved.get(key) ?? null,
    set: async (key: string, value: unknown) => { state.saved.set(key, value); },
    remove: async (key: string) => { state.saved.delete(key); },
  };
  const caches = { open: async () => ({
    put: async (url: string, response: Response) => { state.cache.set(url, await response.text()); },
    delete: async (url: string) => state.cache.delete(url),
  }) };
  const fetch = async (url: string) => { log.push("fetch " + url.replace(/^.*functions/, "functions")); return new Response(JSON.stringify({ key: "BAEC_w-A" })); };
  const pushSupport = load<object>("web/pushSupport.ts", {}, {});
  const install = load<object>("web/install.ts", {}, {});
  const { webPush } = load<{ webPush: WebPush }>("web/webPush.ts", {
    "react-native": { Platform: { OS: "web" } }, "../api": { client, server: { url: "https://isolated.test", key: "public-key" } }, "../vault": { vault },
    "../storefront/notificationDestination": load<object>("storefront/notificationDestination.ts", {}, {}),
    "./install": install, "./pwa": { pwaEnabled: pwa, standalone: () => standalone }, "./pushSupport": pushSupport,
  }, { window, navigator, Notification, caches, fetch,
    // The browser's question waits up to a minute: here that minute passes at once.
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms >= 30000 ? 0 : ms) });
  return { webPush, state, log, subscription };
}

test("enable asks the browser first, before anything is awaited, then subscribes and saves for her account", async () => {
  const { webPush, state, log } = browser();
  const done = webPush.enable();
  assert.deepEqual(log, ["ask"], "the question is asked inside her tap");
  await done;
  assert.deepEqual(log, ["ask", "fetch functions/v1/send-push", "subscribe true", "rpc save_sales_web_push_subscription"]);
  assert.deepEqual(plain(state.rpcs[0].args), { p_endpoint: "https://fcm.googleapis.com/fcm/send/e1", p_p256dh: "p-https://fcm.googleapis.com/fcm/send/e1", p_auth: "a-https://fcm.googleapis.com/fcm/send/e1" });
  assert.deepEqual(plain(state.saved.get("web-push")), { endpoint: "https://fcm.googleapis.com/fcm/send/e1", owner: "marketer-a", binding: "binding-1", scope: "marketer" });
  assert.equal(state.cache.get("/marketer/push-binding"), JSON.stringify({ binding: "binding-1", scope: "marketer" }), "the worker can tell her messages apart");
  assert.deepEqual(plain(await webPush.status()), { configured: true, bound: true, permission: "granted", web: "ready" });
});

test("a refusal and an iPhone tab are told apart, and nothing is subscribed", async () => {
  const refused = browser({ answer: "denied" });
  await assert.rejects(refused.webPush.enable(), /رفض المتصفح/);
  assert.deepEqual(refused.log, ["ask"]);
  assert.deepEqual(plain(await refused.webPush.status()), { configured: true, bound: false, permission: "denied", web: "ready" });
  const tab = browser({ ua: IPHONE });
  await assert.rejects(tab.webPush.enable(), /الشاشة الرئيسية/);
  assert.deepEqual(tab.log, [], "Safari is never asked from a tab");
  assert.deepEqual(plain(await tab.webPush.status()), { configured: false, bound: false, permission: "undetermined", web: "install" });
});

test("a build without web push (the raw web export, a deploy preview under /marketer/) is plain, like a build without Firebase", async () => {
  // No worker for the origin is this build's lack, not the browser's: the bell stays plain and the centre names no browser
  // problem (bellMode, NotificationCenter), on any device, an iPhone tab included.
  for (const build of [{ pwa: false }, { pathname: "/marketer/" }, { pwa: false, ua: IPHONE }]) {
    const { webPush, log } = browser(build);
    assert.deepEqual(plain(await webPush.status()), { configured: false, bound: false, permission: "unavailable" }, JSON.stringify(build));
    assert.deepEqual(log, [], "nothing is asked or subscribed");
  }
});

test("a subscription the browser dropped is made again quietly on the next look, and the old one removed", async () => {
  const { webPush, state, log } = browser();
  await webPush.enable();
  state.subscription = null; // iOS dropped it (the home-screen app was removed and added again); Safari never says so.
  log.length = 0;
  const status = await webPush.status();
  assert.equal(status.bound, true);
  assert.deepEqual(log.filter((l) => l !== "fetch functions/v1/send-push"), ["subscribe true", "rpc save_sales_web_push_subscription", "rpc remove_sales_web_push_subscription"]);
  assert.equal(state.rpcs.at(-1)?.args.p_endpoint, "https://fcm.googleapis.com/fcm/send/e1");
  assert.equal((state.saved.get("web-push") as { endpoint: string }).endpoint, "https://fcm.googleapis.com/fcm/send/e2");
  assert.ok(!log.includes("ask"), "never asks again");
});

test("another account on this browser is not bound until she turns them on herself", async () => {
  const { webPush, state } = browser();
  await webPush.enable();
  state.owner = "marketer-b";
  assert.equal((await webPush.status()).bound, false);
  assert.equal(await webPush.accepted({ app_scope: "marketer", binding_id: "binding-1", url: "/?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b" }), null);
  assert.equal(await webPush.ownsBinding("binding-1"), false);
});

test("a tap opens its destination only for this browser's binding of the signed-in account", async () => {
  const { webPush } = browser();
  await webPush.enable();
  const order = { app_scope: "marketer", binding_id: "binding-1", url: "/?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b&notification=1" };
  assert.equal(JSON.stringify(await webPush.accepted(order)), JSON.stringify({ kind: "order", id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b" }));
  assert.equal(await webPush.accepted({ ...order, binding_id: "binding-0" }), null);
  assert.equal(await webPush.accepted({ ...order, app_scope: "captain" }), null);
  assert.equal(await webPush.accepted({ ...order, url: "https://evil.test/?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b" }), null);
});

test("sign-out unsubscribes in the browser first, even offline, and retries the server before the next enable", async () => {
  const { webPush, state, log } = browser();
  await webPush.enable();
  state.online = false;
  log.length = 0;
  await webPush.disable();
  assert.deepEqual(log, ["unsubscribe https://fcm.googleapis.com/fcm/send/e1", "close notification", "rpc remove_sales_web_push_subscription"]);
  assert.equal(state.saved.get("web-push"), undefined);
  assert.equal(state.cache.has("/marketer/push-binding"), false, "the worker no longer shows any message's text");
  assert.deepEqual(plain(state.saved.get("web-push-removal")), { endpoint: "https://fcm.googleapis.com/fcm/send/e1", binding: "binding-1" });
  state.online = true;
  log.length = 0;
  await webPush.enable();
  assert.deepEqual(log.slice(0, 2), ["rpc remove_sales_web_push_subscription", "fetch functions/v1/send-push"], "the permission is hers: no question, the old removal first");
  assert.equal(state.rpcs.find((r) => r.name === "remove_sales_web_push_subscription")?.args.p_endpoint, "https://fcm.googleapis.com/fcm/send/e1");
  assert.equal(state.saved.get("web-push-removal"), undefined);
});

test("a subscription the worker already renewed is saved, and the old one removed on the server", async () => {
  const { webPush, state, log, subscription } = browser();
  await webPush.enable();
  // pushsubscriptionchange in sw.js (Chromium, Firefox) made the new one before the app looked.
  state.subscription = subscription("https://fcm.googleapis.com/fcm/send/renewed");
  log.length = 0;
  const status = await webPush.status();
  assert.equal(status.bound, true);
  assert.deepEqual(log.filter((l) => l !== "fetch functions/v1/send-push"), ["rpc save_sales_web_push_subscription", "rpc remove_sales_web_push_subscription"], "kept, saved, the old row removed");
  assert.equal(state.rpcs.at(-1)?.args.p_endpoint, "https://fcm.googleapis.com/fcm/send/e1");
  assert.equal((state.saved.get("web-push") as { endpoint: string }).endpoint, "https://fcm.googleapis.com/fcm/send/renewed");
  assert.equal(state.cache.get("/marketer/push-binding"), JSON.stringify({ binding: "binding-2", scope: "marketer" }));
});

test("an account left without «تسجيل الخروج» (a revoked session, another account) is forgotten by the worker and the browser", async () => {
  const { webPush, state, log } = browser();
  await webPush.enable();
  state.owner = null; // the server ended the session: the refresh failed.
  log.length = 0;
  await webPush.forget();
  assert.equal(state.cache.has("/marketer/push-binding"), false, "a message still queued for her is shown without its text");
  assert.ok(log.includes("unsubscribe https://fcm.googleapis.com/fcm/send/e1"), "nothing more arrives for the earlier account");
  assert.ok(log.includes("close notification"), "her messages leave the lock screen");
  assert.equal(state.saved.get("web-push"), undefined);
  assert.equal(await webPush.accepted({ app_scope: "marketer", binding_id: "binding-1", url: "/?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b" }), null);
  // Nothing saved and nothing subscribed: only the worker's binding goes.
  const quiet = browser();
  await quiet.webPush.forget();
  assert.deepEqual(quiet.log.filter((l) => l.startsWith("rpc") || l.startsWith("ask") || l.startsWith("subscribe")), [], "no question, no subscription, no server");
});

test("enable says when the browser has answered, and a question the browser leaves open ends as not allowed", async () => {
  const answered: string[] = [];
  const { webPush, log } = browser();
  await webPush.enable(() => answered.push(log.join(",")));
  assert.deepEqual(answered, ["ask"], "told once, right after the answer and before the subscription");
  const open = browser({ answer: "pending" });
  const told: number[] = [];
  await assert.rejects(open.webPush.enable(() => told.push(1)), /لم يُمنح/);
  assert.deepEqual(told, []);
  assert.deepEqual(open.log, ["ask"]);
});

test("the verified supervisor role follows the subscription through renewal and removal", async () => {
  const { webPush, state } = browser();
  state.owner = "supervisor-a";
  state.scope = "supervisor";
  await webPush.enable();
  assert.equal((await webPush.status()).bound, true);
  assert.deepEqual(JSON.parse(state.cache.get("/marketer/push-binding")!), { binding: "binding-1", scope: "supervisor" });
  const msg = { app_scope: "supervisor", binding_id: "binding-1", url: "/?notification=1" };
  assert.deepEqual(plain(await webPush.accepted(msg)), { kind: "activity" });
  assert.equal(await webPush.accepted({ ...msg, app_scope: "marketer" }), null);
  assert.equal(await webPush.ownsBinding("binding-1", "marketer"), false);
  state.subscription = null;
  assert.equal((await webPush.status()).bound, true);
  assert.equal(await webPush.accepted(msg), null);
  assert.equal(await webPush.ownsBinding("binding-2", "supervisor"), true);
  assert.equal(state.rpcs.at(-1)?.args.p_binding, "binding-1");
  await webPush.disable();
  assert.equal(state.rpcs.at(-1)?.args.p_binding, "binding-2");
  assert.equal(state.cache.has("/marketer/push-binding"), false);
});

test("old marketer bindings remain marketer only and a mismatched account cannot replace them", async () => {
  const { webPush, state } = browser();
  state.saved.set("web-push", { owner: state.owner, endpoint: "legacy", binding: "previous" });
  assert.equal(await webPush.ownsBinding("previous", "marketer"), true);
  assert.equal(await webPush.ownsBinding("previous", "supervisor"), false);
  state.accountOverride = "another-account";
  await assert.rejects(webPush.enable(), /تغيّر الحساب/);
  assert.equal(await webPush.ownsBinding("previous", "marketer"), true);
  assert.equal(state.cache.size, 0);
});
