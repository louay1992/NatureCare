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

function setup(address: string) {
  const fake = page(address);
  const { notificationDestination } = load<typeof import("../src/live/storefront/notificationDestination.ts")>("storefront/notificationDestination.ts", {});
  const routes = load<typeof import("../src/live/web/routes.ts")>("web/routes.ts", {});
  const stub = {};
  const { push } = load<{ push: Push }>("push.ts", {
    "react-native": { Platform: { OS: "web" } }, "expo-notifications": stub, "expo-constants": { expoConfig: { extra: {} } },
    "expo-crypto": stub, "./api": { client: stub, server: stub }, "./storefront/notificationDestination": { notificationDestination },
    "./web/routes": routes, "./tracking": { tracking: stub }, "./vault": { vault: stub },
  }, { globalThis: fake });
  return { fake, push };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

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
