import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";
import { activeRead } from "../src/activeRead.ts";
import type { StoreProduct } from "../src/model.ts";
import type { AreaApi } from "../src/area.ts";
import type { Details } from "../src/useDetails.ts";

const address = { province: "p", provinceName: "المحافظة", area: "a", name: "المنطقة" };
const media = (url: string) => [{ kind: "image", url }];
const card = { id: "x", name: "منتج", price: 20, available: true, tags: [], media_count: 2, media: media("cover"),
  options: [{ id: "o", value: "صغير", price: 12, available: true, media: media("thumbnail") }] };
function response(version: number): StoreProduct {
  return { ...card, price: 900, available: false, warnings: "warning " + version, description: "description " + version,
    media: version === 3 ? [] : media("photo " + version),
    options: [{ ...card.options[0], price: 700, media: version === 3 ? [] : media("option " + version) }] };
}
const zones = (fee: number | null, served = true) => ({ door_fee: 5, provinces: [{ id: "p", name: "المحافظة", areas: [
  { id: "a", name: "المنطقة " + fee, fee, served, door: true, fulfillment: "delivery" },
] }] });
function events() {
  const handlers = new Set<() => void>();
  return { on: (fn: () => void) => { handlers.add(fn); return () => handlers.delete(fn); }, emit: () => handlers.forEach(fn => fn()) };
}

test("a late old revision cannot write into a replacement; only the last reader aborts", async () => {
  const cache = activeRead<number>();
  const old = Promise.withResolvers<number>();
  let signal!: AbortSignal;
  const first = cache.subscribe("a", s => { signal = s; return old.promise; }, () => {});
  const second = cache.subscribe("a", async () => 10, () => {});
  first();
  assert.equal(signal.aborted, false);
  second();
  assert.equal(signal.aborted, true);
  const close = cache.subscribe("a", async () => 2, () => {});
  old.resolve(1);
  await old.promise;
  assert.deepEqual(cache.snapshot("a"), { phase: "ready", value: 2 });
  close();
  assert.deepEqual(cache.snapshot("a"), { phase: "loading" });
});

test("customer page rechecks warnings, missing media, prices and coverage on open, return, revision, timer and retry", async t => {
  const back = events(), online = events();
  let networkDown = false;
  let version = 1, fee: number | null = 10, served = true, fail = false, front = true;
  let products = 0, places = 0, privateReads = 0;
  let saved: string = JSON.stringify(address);
  const app = phone({ stands: {
    "apps/customer/src/api.ts": {
      readProduct: async () => { products++; if (networkDown) throw { kind: "offline" }; return fail ? null : response(version); },
      readStorePlaces: async () => { places++; if (fail) throw new Error("offline"); return zones(fee, served); },
    },
    "apps/customer/src/account.ts": { inTime: (task: Promise<unknown>) => task, readPlaces: async () => { privateReads++; return zones(fee, served); } },
    "apps/customer/src/device.ts": { onReturn: back.on, onOnline: online.on, visible: () => front },
    "apps/customer/src/storage.ts": { load: async () => saved, save: async (_: string, value: string) => { saved = value; } },
  } });
  const { useDetails } = app.use<typeof import("../src/useDetails.ts")>("apps/customer/src/useDetails");
  const { useArea } = app.use<typeof import("../src/area.ts")>("apps/customer/src/area");
  let shown!: Details, area!: AreaApi;
  let product: StoreProduct = card, user: string | null = null;
  function Page() { shown = useDetails("shop", product); area = useArea("shop", "cart", user); return null; }
  function Shelf() { area = useArea("shop"); return null; }
  const { createElement, act } = app.React;
  const page = () => createElement(app.React.Fragment, null, createElement(Page), createElement(Page));
  t.mock.timers.enable({ apis: ["setInterval"] });
  await act(async () => app.show(createElement(Shelf)));
  t.after(() => app.leave());
  assert.equal(places, 0);
  await act(async () => app.render(page()));
  assert.deepEqual([shown.product.warnings, area.now?.fee, products, places], ["warning 1", 10, 1, 1]);
  await act(async () => app.render(createElement(Shelf)));
  assert.deepEqual([area.now], [undefined]);
  assert(!saved.includes('"fee"'));
  version = 2; fee = 25; product = { ...card, price: 21 };
  await act(async () => app.render(page()));
  assert.deepEqual([shown.product.price, shown.product.warnings, shown.product.options[0].price, shown.product.options[0].media,
    area.now?.fee, area.chosen?.name, products, places], [21, "warning 2", 12, media("option 2"), 25, "المنطقة 25", 2, 2]);
  version = 3; product = { ...product, dv: "new" };
  await act(async () => app.render(page()));
  assert.deepEqual([shown.product.media, shown.product.options[0].media, products], [[], [], 3]);
  fail = true;
  await act(async () => { back.emit(); online.emit(); });
  assert.deepEqual([shown.phase, shown.product.warnings, area.failed, area.now, products, places], ["failed", undefined, true, undefined, 4, 3]);
  assert.ok(area.places, "keep the area editor on screen without quoting the old fee");
  fail = false; served = false;
  await act(async () => { shown.retry(); area.retry(); });
  assert.deepEqual([shown.phase, area.now?.served], ["ready", false]);
  front = false;
  await act(async () => t.mock.timers.tick(300_000));
  assert.deepEqual([products, places], [5, 4]);
  front = true; fee = null; served = true;
  await act(async () => t.mock.timers.tick(60_000));
  assert.deepEqual([products, places, area.now?.fee], [5, 5, null]);
  await act(async () => t.mock.timers.tick(240_000));
  assert.equal(products, 6);
  networkDown = true;
  await act(async () => shown.retry());
  assert.deepEqual([shown.phase, shown.stale, shown.product.warnings], ["ready", true, "warning 3"]);
  networkDown = false;
  user = "one"; fee = 15;
  await act(async () => app.render(page()));
  assert.equal(area.zones?.door_fee, 5);
  user = "two"; fee = 16;
  await act(async () => app.render(page()));
  assert.deepEqual([area.now?.fee, privateReads], [16, 2]);
  await act(async () => area.choose({ ...address, area: "missing" }));
  assert.deepEqual([area.gone, area.now, privateReads], [true, null, 3]);
});

test("sign once per path, evict on error or expiry, release failed work, never evict a newer result", async t => {
  let calls = 0, fail = false;
  const app = phone({ stands: {
    "apps/customer/src/config.ts": { config: { url: "https://example.invalid", anonKey: "test" } },
    "apps/customer/src/shelf.ts": { shelf: { get: async () => [null], put: async () => {} } },
    "@naturecare/ui/src/limited-fetch": { limitedFetch: () => async () => {
      const n = ++calls;
      return { ok: !fail, status: fail ? 500 : 200, text: async () => JSON.stringify({ signedURL: "/signed/" + n }) };
    } },
  } });
  t.mock.timers.enable({ apis: ["Date"], now: 1 });
  const { photoUrl, forgetPhoto } = app.use<typeof import("../src/api.ts")>("apps/customer/src/api");
  const [a, b] = await Promise.all([photoUrl("pic"), photoUrl("pic")]);
  assert.ok(a && a === b);
  assert.equal(await photoUrl("pic"), a);
  assert.equal(calls, 1);
  await forgetPhoto(a);
  const next = await photoUrl("pic");
  assert.notEqual(next, a);
  await forgetPhoto(a);
  assert.equal(await photoUrl("pic"), next);
  t.mock.timers.tick(50 * 60_000);
  fail = true;
  assert.equal(await photoUrl("pic"), undefined);
  fail = false;
  assert.ok(await photoUrl("pic"));
  assert.equal(calls, 4);
});

test("returning after a subscription change cannot let an old answer restore chat settings", async t => {
  const back = events();
  const result = { available: true, subscribed: true, permission: "granted", platform: "desktop", support: "ready", standalone: false };
  const old = Promise.withResolvers<typeof result>();
  let requests = 0;
  const app = phone({ stands: {
    "apps/customer/src/device.ts": { onReturn: back.on },
    "apps/customer/src/push.ts": { push: {
      support: () => "ready", later: () => false,
      status: async () => ++requests === 1 ? old.promise : { ...result, subscribed: false, chatMuted: true },
    } },
  } });
  const { usePush } = app.use<typeof import("../src/usePush.ts")>("apps/customer/src/usePush");
  let push!: ReturnType<typeof usePush>;
  function Panel() { push = usePush(); return null; }
  app.show(app.React.createElement(Panel));
  t.after(() => app.leave());
  assert.equal(push.view.phase, "checking");
  await app.React.act(async () => back.emit());
  await app.React.act(async () => old.resolve(result));
  assert.deepEqual([push.view.phase, push.view.chatMuted, push.view.saved], ["off", true, false]);
});

test("a visible store rechecks a lapsed offer; a failed check gates checkout until verified", async t => {
  const back = events();
  let requests = 0, fail = false;
  const app = phone({ stands: {
    "apps/customer/src/device.ts": { onReturn: back.on, onOnline: back.on, visible: () => true },
    "apps/customer/src/api.ts": {
      ReadError: class extends Error {},
      readStore: async () => {
        requests++;
        if (fail) throw new TypeError("lost");
        const read = { status: "open", products: [], offers: requests === 1 ? [{ ends_at: new Date(30_000).toISOString() }] : [] };
        return { same: false, read, hash: String(requests), text: JSON.stringify(read) };
      },
    },
    "apps/customer/src/shelf.ts": { shelf: { get: async () => [null], keys: async () => [], put: async () => {}, piece: 10_000, room: 20_000, stores: 3 } },
    "apps/customer/src/timings.ts": { appTiming: { measure: (_: string, run: () => Promise<unknown>) => run() } },
  } });
  const { useStore } = app.use<typeof import("../src/useStore.ts")>("apps/customer/src/useStore");
  let state!: ReturnType<typeof useStore>["state"];
  function Page() { state = useStore("shop").state; return null; }
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1 });
  await app.React.act(async () => app.show(app.React.createElement(Page)));
  t.after(() => app.leave());
  assert.equal(requests, 1);
  fail = true;
  await app.React.act(async () => t.mock.timers.tick(60_000));
  assert.deepEqual([requests, state.phase === "ready" && state.kept?.failed], [2, "server"]);
  fail = false;
  await app.React.act(async () => back.emit());
  assert.deepEqual([requests, state.phase === "ready" && state.kept], [3, null]);
  await app.React.act(async () => app.render(null));
  fail = true;
  await app.React.act(async () => t.mock.timers.tick(16 * 60_000));
  await app.React.act(async () => app.render(app.React.createElement(Page)));
  assert.deepEqual([requests, state.phase, state.phase === "ready" && state.kept?.failed], [4, "ready", "server"]);
});

test("a background refresh never unmounts the current directory, including a failed refresh", async () => {
  const cache = activeRead<number>();
  let next = Promise.resolve(5);
  const phases: string[] = [];
  const leave = cache.subscribe("alice:A", () => next, () => phases.push(cache.snapshot("alice:A").phase));
  await next;
  const error = new Error("offline");
  next = Promise.reject(error);
  cache.refresh("alice:A");
  assert.deepEqual(cache.snapshot("alice:A"), { phase: "ready", value: 5, refreshing: true });
  await next.catch(() => {});
  assert.deepEqual(cache.snapshot("alice:A"), { phase: "ready", value: 5, stale: true, error });
  assert.equal(cache.snapshot("bob:A").phase, "loading");
  next = Promise.resolve(7);
  cache.refresh("alice:A");
  await next;
  assert.deepEqual(cache.snapshot("alice:A"), { phase: "ready", value: 7 });
  assert.equal(phases.slice(1).includes("loading"), false);
  leave();
  assert.equal(cache.snapshot("alice:A").phase, "loading");
});
