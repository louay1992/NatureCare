import { test } from "node:test";
import assert from "node:assert/strict";
import { cartReducer, emptyCart, lineFor, lineKey, readCart, type Cart } from "../src/cart.ts";
import { orderLeaves, syncCart, type AccountCart, type CartShelf, type Sent } from "../src/cartSync.ts";
import type { ServerItem } from "../src/checkout.ts";
import { OIL, ROSE, SOAP, store } from "./fixture.ts";

const CODE = "SARA25", USER = "nour", s = store();
const IDS = s.products.filter((p) => !p.options.length).map((p) => p.id);
const product = (id: string, qty = 1) => { const p = s.products.find((x) => x.id === id)!; return lineFor(s, p, p.options.find((o) => o.available)?.id ?? null, qty)!; };
const key = (id: string) => lineKey(product(id));
const wait = (n = 1) => new Promise<void>((go) => { const next = () => (n-- > 0 ? setImmediate(next) : go()); next(); });

/** Her account, saved and ordered from as the server does (20261216120000, 20261216140000). */
function account() {
  const cart: AccountCart = { items: [], revision: 0 };
  return {
    cart,
    save(items: ServerItem[], revision: number): AccountCart {
      if (revision !== cart.revision) throw new Error("CART_REVISION");
      cart.items = structuredClone(items); cart.revision++;
      return structuredClone(cart);
    },
    order(sent: Sent) {
      const went = new Set(sent.lines!.map(lineKey));
      cart.items = cart.items.filter((i) => !went.has(`${i.product_id}:${i.option_id ?? ""}`)); cart.revision++;
    },
  };
}
type Line = "ok" | "never" | "unheard";
/** A device: its storage, which all its tabs share, and its syncs one at a time. `line` says what becomes of each call. */
function device(server: ReturnType<typeof account>, line: () => Line = () => "ok", slow = () => 0) {
  const kept: Record<string, string | null> = { cart: null, met: null };
  let clock = 1, turn: Promise<unknown> = Promise.resolve(), step: Promise<unknown> = Promise.resolve();
  const d = {
    user: USER as string | null, unseen: null as Sent | null,
    get cart() { return readCart(kept.cart, CODE, 1); },
    set cart(cart: Cart) { kept.cart = JSON.stringify(cart); },
    has: () => Object.fromEntries(d.cart.lines.map((l) => [l.product_id, l.qty])),
    set(id: string, qty: number) {
      const at = d.cart.lines.some((l) => lineKey(l) === key(id));
      if (!at && !qty) return;
      d.cart = cartReducer(d.cart, at ? { type: "set", key: key(id), qty, max: 20 } : { type: "add", line: product(id, qty), max: 20 }, 2);
    },
    kept,
    shelf: null as unknown as CartShelf,
    sync(from?: AccountCart) {
      const server = from && { ...structuredClone(from), at: clock++ };
      return (turn = turn.then(() => syncCart(d.shelf, s, server)).catch(() => undefined)) as Promise<void>;
    },
  };
  const call = async <T,>(work: () => T): Promise<T> => {
    const how = line();
    await wait(slow());
    if (how === "never") throw new Error("offline");
    const answer = work();
    await wait(slow());
    if (how === "unheard") throw new Error("offline");
    return answer;
  };
  d.shelf = {
    user: USER, code: CODE,
    cart: async () => kept.cart, putCart: async (raw) => { kept.cart = raw; },
    met: async () => kept.met, putMet: async (raw) => { kept.met = raw; },
    hers: async () => d.user === USER, unseen: async () => d.unseen,
    read: () => call(() => structuredClone(server.cart)),
    save: (items, revision) => call(() => server.save(items, revision)),
    moved: (e) => e instanceof Error && e.message === "CART_REVISION", now: () => clock++, show: () => undefined,
    hold: <T,>(work: () => Promise<T>) => { const mine = step.then(work); step = mine.catch(() => undefined); return mine; },
  };
  return d;
}
const has = (server: ReturnType<typeof account>) => Object.fromEntries(server.cart.items.map((i) => [i.product_id, i.qty]));

test("a line one tab could not save is saved by the next sync of any tab, and one it removed stays removed", async () => {
  const server = account(), lines: Line[] = [], d = device(server, () => lines.shift() ?? "ok");
  d.set(ROSE, 1); await d.sync(server.cart);
  assert.deepEqual(has(server), { [ROSE]: 1 });
  d.set(OIL, 1); lines.push("never"); await d.sync();
  assert.deepEqual(has(server), { [ROSE]: 1 });
  d.set(ROSE, 2); await d.sync();
  assert.deepEqual([d.has(), has(server)], [{ [ROSE]: 2, [OIL]: 1 }, { [ROSE]: 2, [OIL]: 1 }]);
  d.set(OIL, 0); lines.push("never"); await d.sync();
  d.set(ROSE, 3); await d.sync();
  assert.deepEqual([d.has(), has(server)], [{ [ROSE]: 3 }, { [ROSE]: 3 }]);
});

test("a save that landed unheard is not taken for another device's: a count she lowered since stays lowered", async () => {
  const server = account(), lines: Line[] = [], d = device(server, () => lines.shift() ?? "ok");
  d.set(ROSE, 1); await d.sync(server.cart);
  d.set(ROSE, 2); lines.push("unheard"); await d.sync();
  d.set(ROSE, 1); await d.sync();
  assert.deepEqual([d.has(), has(server)], [{ [ROSE]: 1 }, { [ROSE]: 1 }], "back to what was last confirmed, it is still sent");
  d.set(ROSE, 2); lines.push("unheard"); await d.sync();
  d.set(ROSE, 1); d.set(OIL, 1); await d.sync();
  assert.deepEqual([d.has(), has(server)], [{ [ROSE]: 1, [OIL]: 1 }, { [ROSE]: 1, [OIL]: 1 }]);
});

test("a product added while the order is on its way stays, and so does another piece of an ordered one", async () => {
  for (const more of [{ [OIL]: 1 }, { [ROSE]: 2 }, { [ROSE]: 2, [OIL]: 1 }]) for (const early of [true, false]) {
    const server = account(), d = device(server);
    d.set(ROSE, 1); await d.sync(server.cart);
    const sent: Sent = { lines: d.cart.lines };
    d.unseen = sent;
    for (const [id, qty] of Object.entries(more)) d.set(id, qty);
    if (early) await d.sync();
    server.order(sent);
    d.set(SOAP, 1);
    if (!early) await d.sync();
    await orderLeaves(d.shelf, sent);
    d.unseen = null;
    await d.sync(server.cart);
    assert.deepEqual([d.has(), has(server)], [{ ...more, [SOAP]: 1 }, { ...more, [SOAP]: 1 }], JSON.stringify({ more, early }));
  }
});

test("an order whose answer was lost: its products stay in her cart until she is told, then leave both", async () => {
  const server = account(), d = device(server);
  d.set(ROSE, 1); d.set(OIL, 2); await d.sync(server.cart);
  const sent: Sent = { lines: d.cart.lines.slice(0, 1) };
  d.unseen = sent; server.order(sent);
  await d.sync(server.cart);
  assert.deepEqual(d.has(), { [ROSE]: 1, [OIL]: 2 });
  await orderLeaves(d.shelf, sent); d.unseen = null; await d.sync(server.cart);
  assert.deepEqual([d.has(), has(server)], [{ [OIL]: 2 }, { [OIL]: 2 }]);
});

test("a cart that cannot be read on the device never empties her account", async () => {
  const server = account(), d = device(server);
  d.set(ROSE, 2); await d.sync(server.cart);
  for (const raw of [null, "{", "{}"]) {
    d.kept.cart = raw; await d.sync();
    assert.deepEqual([d.has(), has(server)], [{ [ROSE]: 2 }, { [ROSE]: 2 }]);
  }
  d.cart = emptyCart(CODE, 3); await d.sync();
  assert.deepEqual(has(server), {}, "one she emptied does");
});

test("signed out while a save is on its way: nothing is written on the device after", async () => {
  const server = account(), d = device(server, () => "ok", () => 3);
  d.set(ROSE, 1);
  const going = d.sync(server.cart);
  await wait(2);
  d.user = "salma"; d.kept.cart = d.kept.met = null;
  await going;
  assert.deepEqual([d.kept.cart, d.kept.met], [null, null]);
});

test("signed out and in again as herself while a save is on its way: her account keeps its cart, and what she added since joins it", async () => {
  for (const since of [{}, { [SOAP]: 1 }]) for (let at = 0; at < 9; at++) {
    const server = account(), d = device(server, () => "ok", () => 3);
    d.set(ROSE, 1); await d.sync(server.cart);
    d.set(OIL, 1);
    const going = d.sync();
    await wait(at);
    // Signing out empties the open page's cart, which writes it back as an empty one.
    d.cart = emptyCart(CODE, 3); d.kept.met = null;
    for (const [id, qty] of Object.entries(since)) d.set(id, qty);
    const saved = server.cart.items.length > 1;
    await Promise.all([going, d.sync(server.cart)]); await d.sync();
    const want = { [ROSE]: 1, ...(saved ? { [OIL]: 1 } : has(server)[OIL] ? { [OIL]: 1 } : {}), ...since };
    assert.deepEqual([d.has(), has(server)], [want, want], JSON.stringify({ since, at }));
  }
});

/** A repeatable stream of numbers for each run. */
const random = (seed: number) => (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };

test("whatever she does on one device, over any line and with orders between, both end as she left it", async () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const r = random(seed), log: string[] = [], server = account();
    let good = false;
    const d = device(server, () => (good ? "ok" : (["ok", "ok", "never", "unheard"] as const)[r(4)]), () => r(3));
    const want: Record<string, number> = {}, runs: Promise<unknown>[] = [d.sync(server.cart)];
    let sent: Sent | null = null, placed = false;
    for (let step = 0; step < 14; step++) {
      const what = r(10), id = IDS[r(IDS.length)];
      if (what < 6) { const qty = r(4); log.push(`set ${IDS.indexOf(id)}=${qty}`); d.set(id, qty); if (qty) want[id] = qty; else delete want[id]; if (r(3)) runs.push(d.sync()); }
      else if (what === 6 && !sent && d.cart.lines.length) { log.push("order"); sent = { lines: d.cart.lines }; d.unseen = sent; placed = false; }
      else if (what === 7 && sent && !placed) { log.push("lands"); server.order(sent); placed = true; }
      else if (what === 8 && sent && placed) {
        log.push("answer");
        for (const l of sent.lines!) if (want[l.product_id] === l.qty) delete want[l.product_id];
        await orderLeaves(d.shelf, sent); d.unseen = null;
        runs.push(d.sync(server.cart)); sent = null;
      } else { log.push("sync"); runs.push(d.sync()); }
      await wait(r(4));
    }
    if (sent) { if (!placed) server.order(sent); for (const l of sent.lines!) if (want[l.product_id] === l.qty) delete want[l.product_id]; await orderLeaves(d.shelf, sent); d.unseen = null; }
    good = true;
    await Promise.all(runs); await d.sync(seed % 2 ? server.cart : undefined); await d.sync();
    assert.deepEqual([d.has(), has(server)], [want, want], `seed ${seed}: ${log.join(", ")}`);
  }
});

test("two devices that each change their own products both end with every change", async () => {
  for (let seed = 1; seed <= 1000; seed++) {
    const r = random(seed), server = account(), want: Record<string, number> = {};
    let good = false;
    const line = () => (good ? "ok" as const : (["ok", "ok", "never", "unheard"] as const)[r(4)]);
    const both = [device(server, line, () => r(3)), device(server, line, () => r(3))], runs: Promise<unknown>[] = [];
    for (const d of both) await d.sync(server.cart);
    for (let step = 0; step < 14; step++) {
      const at = r(2), mine = IDS.filter((_, i) => i % 2 === at), id = mine[r(mine.length)], qty = r(4);
      both[at].set(id, qty); if (qty) want[id] = qty; else delete want[id];
      if (r(3)) runs.push(both[at].sync());
      await wait(r(4));
    }
    good = true;
    await Promise.all(runs);
    for (let i = 0; i < 2; i++) for (const d of both) { await d.sync(server.cart); }
    for (const x of [...both.map((d) => d.has()), has(server)]) assert.deepEqual(x, want, `seed ${seed}`);
  }
});
