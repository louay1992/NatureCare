import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// The service worker's notifications (apps/marketer/web/sw.js): what a push shows, and what a tap opens, in a fake
// worker with the real file.
const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

function worker({ scope = undefined as string | undefined, binding = "binding-1" as string | null, windows = [] as { url: string; focused?: boolean }[] } = {}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const posted: { client: number; message: unknown }[] = [];
  const opened: string[] = [];
  const focused: number[] = [];
  const clients = windows.map((w, i) => ({ ...w, postMessage: (message: unknown) => posted.push({ client: i, message }), focus: async () => { focused.push(i); } }));
  const self = {
    location: new URL("https://web.nature-care.net/marketer/sw.js"),
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    registration: { showNotification: async (title: string, options: Record<string, unknown>) => { shown.push({ title, options }); }, pushManager: {} },
    clients: { matchAll: async () => clients, openWindow: async (url: string) => { opened.push(url); }, claim: async () => {} },
    skipWaiting: () => {},
  };
  const caches = { open: async () => ({ match: async (url: string) => (url === "/marketer/push-binding" && binding ? new Response(JSON.stringify({ binding, scope })) : undefined) }) };
  const source = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8").replace("__NATURECARE_PRECACHE__", "[]");
  runInNewContext(source, { self, caches, URL, Response, fetch: async () => new Response(""), setTimeout, clearTimeout, Promise, JSON });
  const fire = async (type: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(type)?.({ ...event, waitUntil: (p: Promise<unknown>) => { work = p; } });
    await work;
  };
  const push = (data: unknown) => fire("push", { data: { json: () => data } });
  const tap = (data: unknown) => fire("notificationclick", { notification: { data, close: () => {} } });
  return { push, tap, shown, posted, opened, focused };
}
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const message = { title: "تحديث طلبك رقم 12", body: "تم التسليم", tag: "m" + ORDER, app_scope: "marketer", binding_id: "binding-1",
  url: "/?order=" + ORDER + "&notification=1", icon: "/marketer/icons/icon-192.png" };

test("a message for this browser's account shows its lock-screen text in Arabic, and an open app refreshes", async () => {
  const w = worker({ windows: [{ url: "https://web.nature-care.net/?s=orders" }] });
  await w.push(message);
  assert.deepEqual(plain(w.shown), [{ title: "تحديث طلبك رقم 12", options: { body: "تم التسليم", icon: "/marketer/icons/icon-192.png", tag: "m" + ORDER, renotify: true,
    lang: "ar", dir: "rtl", data: { app_scope: "marketer", binding_id: "binding-1", url: "/?order=" + ORDER + "&notification=1" } } }]);
  assert.deepEqual(plain(w.posted), [{ client: 0, message: { type: "naturecare:push-received", data: { app_scope: "marketer", binding_id: "binding-1", url: "/?order=" + ORDER + "&notification=1" } } }]);
});

test("a message for another account (or after sign-out) still shows, without its text", async () => {
  for (const binding of ["binding-2", null]) {
    const w = worker({ binding, windows: [{ url: "https://web.nature-care.net/" }] });
    await w.push(message);
    assert.equal(w.shown.length, 1, "iOS revokes a subscription whose pushes show nothing");
    assert.equal(w.shown[0].title, "NatureCare");
    assert.doesNotMatch(JSON.stringify(w.shown[0]), /12|تم التسليم|binding-1/);
    assert.equal(w.posted.length, 0);
  }
  const w = worker();
  await w.push("not json");
  assert.equal(w.shown[0].title, "NatureCare");
});

test("a link that is not the app's own path never leaves the worker", async () => {
  const w = worker();
  await w.push({ ...message, url: "https://evil.test/" });
  assert.equal((w.shown[0].options.data as { url: string }).url, "/?notification=1");
  await w.push({ ...message, url: "//evil.test/" });
  assert.equal((w.shown[1].options.data as { url: string }).url, "/?notification=1");
});

test("a tap focuses the open app and hands it the message, which checks the binding itself", async () => {
  const w = worker({ windows: [{ url: "https://web.nature-care.net/?s=home" }, { url: "https://web.nature-care.net/?s=orders", focused: true }] });
  await w.tap({ app_scope: "marketer", binding_id: "binding-1", url: "/?order=" + ORDER + "&notification=1" });
  assert.deepEqual(w.focused, [1]);
  assert.deepEqual(plain(w.posted), [{ client: 1, message: { type: "naturecare:push-tap", data: { app_scope: "marketer", binding_id: "binding-1", url: "/?order=" + ORDER + "&notification=1" } } }]);
  assert.deepEqual(w.opened, []);
});

test("a tap with the app closed opens it on the link with the message's binding", async () => {
  const w = worker();
  await w.tap({ app_scope: "marketer", binding_id: "binding-1", url: "/?order=" + ORDER + "&notification=1" });
  assert.deepEqual(w.opened, ["/?order=" + ORDER + "&notification=1&binding_id=binding-1&app_scope=marketer"]);
  const neutral = worker();
  await neutral.tap({ url: "/" });
  assert.deepEqual(neutral.opened, ["/"], "the neutral notification just opens the app");
});

test("a supervisor notification uses its own role when displayed and opened cold or warm", async () => {
  const scoped = { ...message, app_scope: "supervisor", url: "/?notification=1&team_notice=" + ORDER };
  const cold = worker({ scope: "supervisor" });
  await cold.push(scoped);
  assert.equal(cold.shown[0].title, scoped.title);
  await cold.tap(cold.shown[0].options.data);
  assert.deepEqual(cold.opened, [scoped.url + "&binding_id=binding-1&app_scope=supervisor"]);
  const warm = worker({ scope: "supervisor", windows: [{ url: "https://web.nature-care.net/" }] });
  await warm.push(scoped);
  await warm.tap(warm.shown[0].options.data);
  assert.equal(plain(warm.posted)[1].message.data.app_scope, "supervisor");
  await warm.push(message);
  assert.equal(warm.shown[1].title, "NatureCare");
  assert.equal(warm.posted.length, 2);
  const old = worker();
  await old.push(scoped);
  assert.equal(old.shown[0].title, "NatureCare");
});
