import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// The web app's push links (src/live/push.ts listenWebLink), with the real parser and address cleaner, in a fake page.
type Push = typeof import("../src/live/push.ts").push;
type Destination = import("../src/live/storefront/notificationDestination.ts").NotificationDestination;

function load<T>(file: string, mocks: Record<string, unknown>, globals: Record<string, unknown> = {}): T {
  const code = ts.transpileModule(readFileSync(new URL("../src/live/" + file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require: (name: string) => {
    if (!(name in mocks)) throw Error("Unexpected dependency: " + name);
    return mocks[name];
  }, URL, URLSearchParams, queueMicrotask, ...globals });
  return exports as T;
}

function page(address: string) {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  const page = {
    location: new URL(address),
    history: {
      state: { nc: "base" } as unknown,
      replaceState(state: unknown, _title: string, url: string) { page.history.state = state; page.location = new URL(url, page.location.href); },
      pushState(state: unknown, _title: string, url: string) { page.history.state = state; page.location = new URL(url, page.location.href); },
    },
    addEventListener(type: string, listener: (event: Event) => void) { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(listener); },
    removeEventListener(type: string, listener: (event: Event) => void) { listeners.get(type)?.delete(listener); },
    fire(type: string, event: object = {}) { for (const listener of [...(listeners.get(type) ?? [])]) listener(event as Event); },
    count(type: string) { return listeners.get(type)?.size ?? 0; },
  };
  return page;
}

function setup(address: string, owns: (binding: string, scope: string) => Promise<boolean> = async () => true) {
  const fake = page(address);
  const { notificationDestination } = load<typeof import("../src/live/storefront/notificationDestination.ts")>("storefront/notificationDestination.ts", {});
  const routes = load<typeof import("../src/live/web/routes.ts")>("web/routes.ts", { "../storefront/notificationDestination.ts": { notificationDestination } });
  const stub = {};
  // The worker's messages (web/webPush.ts listen): the test hands one in through `worker`.
  const worker: { open?: (target: Destination) => void; received?: () => void; stopped: number } = { stopped: 0 };
  const webPush = { ownsBinding: owns, listen(open: (target: Destination) => void, received: () => void) {
    worker.open = open; worker.received = received; return () => { worker.stopped++; };
  } };
  const { push } = load<{ push: Push }>("push.ts", {
    "react-native": { Platform: { OS: "web" } }, "expo-notifications": stub, "expo-constants": { expoConfig: { extra: {} } },
    "expo-crypto": stub, "./variant":{appVariant:"marketer"},"./api": { client: stub, server: stub }, "./storefront/notificationDestination": { notificationDestination },
    "./web/routes": routes, "./web/webPush": { webPush }, "./tracking": { tracking: stub }, "./vault": { vault: stub },
  }, { globalThis: fake });
  return { fake, push, worker, routes };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

test("a direct order launch writes the order before the deferred tap, then syncs it exactly once", async () => {
  const id = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
  const { fake, push, routes } = setup("https://web.nature-care.net/marketer.html?order=" + id + "&x=1#h");
  const opened: Destination[] = [];
  const first = routes.launchRoute(fake.location.search, { walletLocked: true });
  assert.ok(first);
  const stop = push.listenDestinations((target) => opened.push(target), () => {});
  // Same commit as the listener: the shell writes the initial screen before the queued callback.
  assert.equal(opened.length, 0);
  assert.equal(fake.location.search, "?x=1");
  const address = routes.routeHref(fake.location.href, first);
  assert.equal(address, "/marketer.html?x=1&s=orders/order:" + id + "#h");
  fake.history.replaceState(fake.history.state, "", address);
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [{ kind: "order", id }]);
  fake.fire("popstate");
  await settle();
  assert.equal(opened.length, 1);
  stop();
});

test("the first screen never anticipates a binding check, a wallet gate or an invalid order", () => {
  const { routes } = setup("https://web.nature-care.net/");
  const id = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
  const locked = { walletLocked: true };
  for (const suffix of ["&binding_id=", "&binding_id=other", "&app_scope=", "&app_scope=supervisor", "&pickup=" + id, "&invest=1", "&team_notice=" + id]) {
    assert.equal(routes.launchRoute("?order=" + id + suffix, locked), null, suffix);
  }
  assert.equal(routes.launchRoute("?order=invalid", locked), null);
  assert.equal(routes.launchRoute("?pickup=" + id, locked), null);
  const saved = "?s=account/wallet:pickups&order=" + id + "&binding_id=other";
  assert.deepEqual(JSON.parse(JSON.stringify(routes.launchRoute(saved, locked))), { tab: "account", productsView: "home", layers: [] });
});

test("a push link opens its screen once and leaves the address", async () => {
  const { fake, push } = setup("https://web.nature-care.net/marketer.html?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b&binding_id=x&app_scope=marketer");
  const opened: Destination[] = [];
  const stop = push.listenDestinations((target) => opened.push(target), () => {});
  assert.equal(fake.location.search, "", "the link's parameters are gone before anything opens");
  await settle();
  assert.equal(JSON.stringify(opened), JSON.stringify([{ kind: "order", id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b" }]));
  fake.fire("popstate", { state: fake.history.state });
  await settle();
  assert.equal(opened.length, 1, "Back never replays it");
  stop();
});

test("a link reached inside the open page (same-document navigation) opens once and is cleaned", async () => {
  const { fake, push } = setup("https://web.nature-care.net/marketer.html");
  const opened: Destination[] = [];
  const stop = push.listenDestinations((target) => opened.push(target), () => {});
  await settle();
  assert.equal(opened.length, 0);
  fake.history.pushState(fake.history.state, "", "/marketer.html?club=goals&celebrate=4&notification=1");
  fake.fire("popstate", { state: fake.history.state });
  await settle();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].kind, "club");
  assert.equal(fake.location.search, "", "the link's parameters are taken out of the address");
  fake.fire("popstate", { state: fake.history.state });
  await settle();
  assert.equal(opened.length, 1, "an ordinary Back afterwards opens nothing");
  stop();
  assert.equal(fake.count("popstate"), 0, "the listener goes with the screen that set it up");
});

test("an address without a push link is left alone, and a link nobody listens for any more does not open", async () => {
  const { fake, push } = setup("https://web.nature-care.net/marketer.html?s=orders");
  const opened: Destination[] = [];
  const stop = push.listenDestinations((target) => opened.push(target), () => {});
  stop();
  await settle();
  assert.equal(fake.location.search, "?s=orders");
  assert.equal(opened.length, 0);
});

test("a link the worker opened (a notification tapped while the app was closed) opens only for this browser's binding of her account", async () => {
  const asked: string[] = [];
  const { fake, push } = setup("https://web.nature-care.net/?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b&notification=1&binding_id=old-account&app_scope=marketer",
    async (binding) => { asked.push(binding); return false; });
  const opened: Destination[] = [];
  const stop = push.listenDestinations((target) => opened.push(target), () => {});
  assert.equal(fake.location.search, "", "the link leaves the address either way");
  await settle();
  assert.deepEqual(asked, ["old-account"]);
  assert.equal(opened.length, 0, "a message queued for another account never opens its order");
  stop();
});

test("the worker's taps and arrivals reach the app while it is open, and stop with it", async () => {
  const { push, worker } = setup("https://web.nature-care.net/");
  const opened: Destination[] = [];
  let received = 0;
  const stop = push.listenDestinations((target) => opened.push(target), () => { received++; });
  worker.open?.({ kind: "pickup", id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d" });
  worker.received?.();
  assert.equal(JSON.stringify(opened), JSON.stringify([{ kind: "pickup", id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d" }]));
  assert.equal(received, 1);
  stop();
  assert.equal(worker.stopped, 1);
});

test("only a scoped, bound, unambiguous supervisor follow-up reaches the team resolver once", async () => {
  const binding = "4b8e6c1a-2f3d-4e5a-9b6c-7d8e9f0a1b2c", notice = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
  const valid = "&binding_id=" + binding + "&app_scope=supervisor";
  for (const suffix of [valid, "", "&app_scope=supervisor", valid + "&order=" + notice, valid.replace("supervisor", "marketer"), valid.replace(binding, notice)]) {
    const { fake, push } = setup("https://web.nature-care.net/?notification=1&team_notice=" + notice + suffix,
      async (id, scope) => id === binding && scope === "supervisor");
    const opened: Destination[] = [];
    const stop = push.listenDestinations((target) => opened.push(target), () => {});
    await settle();
    assert.equal(fake.location.search, "");
    assert.deepEqual(JSON.parse(JSON.stringify(opened)), suffix === valid ? [{ kind: "team-follow", notice, binding }] : []);
    stop();
  }
});

test("a supervisor's web push to a personal draw opens one coupon, only for the current supervisor binding", async () => {
  const id = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b", uid = "4b8e6c1a-2f3d-4e5a-9b6c-7d8e9f0a1b2c";
  const binding = "a8d262ff-d3bf-4962-bee3-56eb1f046f0a";
  const link = "https://web.nature-care.net/?notification=1&plus_campaign=" + id + "&plus_ticket=" + uid;
  for (const suffix of ["supervisor", "marketer", "supervisor&team_notice=" + id]) {
    const { fake, push } = setup(link + "&binding_id=" + binding + "&app_scope=" + suffix,
      async (value, scope) => value === binding && scope === "supervisor");
    const opened: Destination[] = [];
    const stop = push.listenDestinations(target => opened.push(target), () => {});
    await settle();
    fake.fire("popstate");
    await settle();
    assert.equal(fake.location.search, "");
    assert.deepEqual(JSON.parse(JSON.stringify(opened)), suffix === "supervisor" ? [{kind:"plus-ticket", id, uid}] : []);
    stop();
  }
});
