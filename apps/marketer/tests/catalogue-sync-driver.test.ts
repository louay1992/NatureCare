// Phase B of the change-only catalogue sync (catalogue-delta spec §10.1): the driver (src/live/catalogueSync/sync.ts)
// that asks the sync RPC page by page with her cursor, applies the pages once the last one arrived, repairs a patch that
// does not fit or a lost order, retries a busy server with a random spread, and falls back to the old full read on a
// server that does not have the sync yet (PGRST202). Driven with a stub server.
import assert from "node:assert/strict";
import test from "node:test";
import { BUSY_MESSAGE, createCatalogueSync, LOST_TRIES, RETRY, WAIT, waitRetry } from "../src/live/catalogueSync/sync.ts";
import { emptyState, gkey, orderHash, type CatalogueState, type SyncAnswer } from "../src/live/catalogueSync/merge.ts";
import type { Product } from "../src/live/model.ts";
import { createHash } from "node:crypto";

type Call = { rpc: string; cursor: string | null; page: string | null };
const card = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, category_id: "c", description: "", price: 1, max_profit: 1, max_order_qty: null, media: [], ...extra }) as Product;
const fail = (code: string) => Object.assign(Error(code), { code });
function server(script: (call: Call, n: number) => SyncAnswer | Error) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  let fallbacks = 0;
  const fallbackSales: boolean[] = [];
  const io = {
    call: async (rpc: string, args: { p_cursor: string | null; p_page: string | null }) => {
      const call = { rpc, cursor: args.p_cursor, page: args.p_page };
      calls.push(call);
      const out = script(call, calls.length);
      if (out instanceof Error) throw out;
      return out;
    },
    fallback: async (_signal?: AbortSignal, supervisorSale?: boolean) => { fallbacks++; fallbackSales.push(!!supervisorSale); return { categories: [], provinces: [], areas: [], products: [card("old")] }; },
    sleep: async (ms: number) => { sleeps.push(ms); },
    random: () => 0.5,
  };
  return { io, calls, sleeps, fallbacks: () => fallbacks, fallbackSales };
}
const top = { categories: [], provinces: [], areas: [] };

test("a first sync reads every page with the same cursor, then applies them at once; the cursor comes from the last", async () => {
  const s = server((call) => call.page === null
    ? { schema: 2, mode: "full", complete: true, reason: "first", cards: [card("a")], top, page: "p1.1" }
    : { schema: 2, mode: "full", complete: true, cards: [card("b")], order: ["s:a", "s:b"], cursor: "c1.x" });
  const sync = createCatalogueSync(s.io);
  const r = await sync.run(emptyState(), { supervisorSale: false });
  assert.deepEqual(s.calls, [{ rpc: "catalogue_sync", cursor: null, page: null }, { rpc: "catalogue_sync", cursor: null, page: "p1.1" }]);
  assert.equal(r.mode, "full");
  assert.equal(r.state.cursor, "c1.x");
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["a", "b"]);
});

test("the supervisor's shared storefront asks supervisor_catalogue_sync, as service.catalog mirrors her RPC", async () => {
  const s = server(() => ({ schema: 2, mode: "delta", cursor: "c1.y" }));
  await createCatalogueSync(s.io).run({ ...emptyState(), cursor: "c1.x" }, { supervisorSale: true });
  assert.equal(s.calls[0].rpc, "supervisor_catalogue_sync");
  assert.equal(s.calls[0].cursor, "c1.x");
});

test("an interrupted run keeps the old state and cursor: nothing of its pages is applied", async () => {
  const s = server((call) => (call.page === null ? { schema: 2, mode: "delta", cards: [card("z")], page: "p1.1" } : fail("08006")));
  const start = { ...emptyState(), cursor: "c1.old" };
  await assert.rejects(createCatalogueSync(s.io).run(start, { supervisorSale: false }));
  assert.equal(start.cursor, "c1.old");
  assert.equal(start.byKey.size, 0);
});

test("a busy server (55P03, 57014) is asked again after a random spread that grows, at most RETRY.tries times", async () => {
  let busy = 2;
  const s = server(() => (busy-- > 0 ? fail(busy ? "55P03" : "57014") : { schema: 2, mode: "delta", cursor: "c1.y" }));
  const r = await createCatalogueSync(s.io).run({ ...emptyState(), cursor: "c1.x" }, { supervisorSale: false });
  assert.equal(r.state.cursor, "c1.y");
  assert.equal(s.sleeps.length, 2);
  assert.ok(s.sleeps[1] > s.sleeps[0], "the spread grows");
  assert.ok(s.sleeps.every((ms) => ms >= RETRY.base / 2 && ms <= RETRY.max));
  const always = server(() => fail("55P03"));
  await assert.rejects(createCatalogueSync(always.io).run(emptyState(), { supervisorSale: false }), (e: { code?: string }) => e.code === "55P03");
  assert.equal(always.calls.length, RETRY.tries + 1);
});

test("the first download asks a lost page again and keeps the pages that came; a later sync does not", async () => {
  // Web check at 5,200 products on 3G with a six times slower CPU: one page of sixteen passed the 15 s of a request, the
  // whole download was thrown away, and nothing asked again before the 15-minute safety check: no catalogue for 13 minutes.
  const lost = () => Object.assign(Error("lost"), { connection: true, status: 0 });
  const pages: Record<string, SyncAnswer> = {
    "": { schema: 2, mode: "full", complete: true, reason: "first", cards: [card("a")], top, page: "p1.1" },
    "p1.1": { schema: 2, mode: "full", complete: true, cards: [card("b")], page: "p1.2" },
    "p1.2": { schema: 2, mode: "full", complete: true, cards: [card("c")], order: ["s:a", "s:b", "s:c"], cursor: "c1.x" },
  };
  const s = server((call, n) => (n === 1 || n === 3 || n === 4 ? lost() : pages[call.page ?? ""]));
  const r = await createCatalogueSync(s.io).run(emptyState(), { supervisorSale: false });
  assert.deepEqual(s.calls.map((c) => c.page), [null, null, "p1.1", "p1.1", "p1.1", "p1.2"], "only the lost page, never the ones before it");
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["a", "b", "c"]);
  assert.equal(r.state.cursor, "c1.x");
  assert.ok(s.sleeps.every((ms) => ms >= RETRY.base / 2 && ms <= RETRY.max));
  // The cards and the order a first download may still ask at its end are part of it.
  let dropped = false;
  const repair = server((call) => {
    if (call.page === null) return { schema: 2, mode: "full", complete: true, reason: "first", cards: [card("a")], top, order: ["s:a", "s:b"], cursor: "c1.x" };
    if (!dropped) { dropped = true; return lost(); }
    return { schema: 2, mode: "delta", cursor: "c1.x", ...(call.page === "order" ? { order: ["s:a", "s:b"] } : { cards: [card("b")] }) };
  });
  const repaired = await createCatalogueSync(repair.io).run(emptyState(), { supervisorSale: false });
  assert.deepEqual(repaired.state.catalog.products.map((p) => p.id), ["a", "b"]);
  assert.equal(repair.calls.filter((c) => c.page === null).length, 1, "the pages that came are kept");
  // So is the complete set a broken copy is healed with (HEAL), though its run started from a cursor.
  let gap = true;
  const healed = server((call) => {
    if (call.cursor !== null) return call.page === null ? { schema: 2, mode: "delta", cursor: "c1.z", patches: [{ f: ["price"], r: [["s:gone", 2]] }] } : { schema: 2, mode: "delta", cursor: "c1.z" };
    if (call.page === "p1.1" && gap) { gap = false; return lost(); }
    return pages[call.page ?? ""];
  });
  const whole = await createCatalogueSync(healed.io).run({ ...emptyState(), cursor: "c1.y" }, { supervisorSale: false });
  assert.deepEqual(whole.state.catalog.products.map((p) => p.id), ["a", "b", "c"]);
  // Out of reach for good: the error she can act on comes after LOST_TRIES more tries of that page.
  const gone = server(() => lost());
  await assert.rejects(createCatalogueSync(gone.io).run(emptyState(), { supervisorSale: false }), /lost/);
  assert.equal(gone.calls.length, LOST_TRIES + 1);
  // With a catalogue held, the offline mode and the next event take over at once, as before.
  const held = server(() => lost());
  await assert.rejects(createCatalogueSync(held.io).run({ ...emptyState(), cursor: "c1.x" }, { supervisorSale: false }), /lost/);
  assert.equal(held.calls.length, 1);
  // Signed out or replaced by another load while it waited: nothing more is asked.
  const stop = new AbortController();
  const left = server(() => lost());
  left.io.sleep = async () => { stop.abort(); };
  await assert.rejects(createCatalogueSync(left.io).run(emptyState(), { supervisorSale: false, signal: stop.signal }), { name: "AbortError" });
  assert.equal(left.calls.length, 1);
});

test("other errors (a gate refusal) are thrown at once, for the definitive-denial path", async () => {
  const s = server(() => fail("42501"));
  await assert.rejects(createCatalogueSync(s.io).run(emptyState(), { supervisorSale: false }), /42501/);
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.sleeps, []);
});

test("a server without the sync (PGRST202) reads the old full catalogue, with no cursor, and is not asked again", async () => {
  const s = server(() => fail("PGRST202"));
  const sync = createCatalogueSync(s.io);
  const r = await sync.run(emptyState(), { supervisorSale: false });
  assert.equal(r.mode, "legacy");
  assert.equal(r.state.cursor, null);
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["old"]);
  await sync.run(r.state, { supervisorSale: false });
  assert.equal(s.calls.length, 1, "this launch keeps to the old read");
  assert.equal(s.fallbacks(), 2);
  // A light sync (an event, the safety cycle) keeps the catalogue on screen, as before the sync: no full read on a timer.
  const kept = await sync.run(r.state, { supervisorSale: false, light: true });
  assert.equal(kept.state, r.state);
  assert.equal(kept.changed, false);
  assert.equal(s.fallbacks(), 2);
  assert.deepEqual(s.fallbackSales, [false, false]);
});

test("a patch that does not fit fetches those cards; an order mismatch fetches the order, then any missing card", async () => {
  const held = { schema: 2, mode: "full", complete: true, cards: [card("a"), card("b")], top, order: ["s:a", "s:b"], cursor: "c1.a" } as SyncAnswer;
  const s = server((call) => {
    if (call.page === null) return held;
    return { schema: 2 };
  });
  const sync = createCatalogueSync(s.io);
  const first = (await sync.run(emptyState(), { supervisorSale: false })).state;
  const target = ["s:c", "s:b"];
  const s2 = server((call) => {
    if (call.page === null) return { schema: 2, mode: "delta", patches: [{ f: ["price"], r: [["s:a", "other", 9]] }], order_hash: orderHash(target), cursor: "c1.b" };
    if (call.page === "cards:other") return { schema: 2, cards: [card("a", { price: 9 })] };
    if (call.page === "order") return { schema: 2, order: target };
    if (call.page === "cards:c") return { schema: 2, cards: [card("c")] };
    throw Error("unexpected " + call.page);
  });
  const r = await createCatalogueSync(s2.io).run(first, { supervisorSale: false });
  assert.deepEqual(s2.calls.map((c) => c.page), [null, "cards:other", "order", "cards:c"]);
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["c", "b"]);
  assert.equal(r.state.cursor, "c1.b");
  assert.equal(gkey(r.state.catalog.products[0]), "s:c");
});

test("cards are fetched at most 150 ids a call: an option's id adds its family, and the server answers 300 families", async () => {
  const ids = Array.from({ length: 650 }, (_, i) => "p" + i);
  const s = server((call) => {
    if (call.page === null) return { schema: 2, mode: "delta", patches: [{ f: ["price"], r: ids.map((id) => ["s:" + id, id, 2]) }], cursor: "c1.b" };
    const asked = String(call.page).slice(6).split(",");
    return { schema: 2, cards: asked.map((id) => card(id)), after: Object.fromEntries(asked.map((id) => ["s:" + id, null])) };
  });
  await createCatalogueSync(s.io).run({ ...emptyState(), cursor: "c1.a" }, { supervisorSale: false });
  const sizes = s.calls.filter((c) => c.page?.startsWith("cards:")).map((c) => String(c.page).slice(6).split(",").length);
  assert.deepEqual(sizes, [150, 150, 150, 150, 50]);
});

test("a 404 without a code, or an answer that is not a sync answer (schema 2), is also a server without the sync", async () => {
  const notFound = server(() => Object.assign(Error("not in this fixture"), { status: 404 }));
  assert.equal((await createCatalogueSync(notFound.io).run(emptyState(), { supervisorSale: false })).mode, "legacy");
  const other = server(() => ({} as SyncAnswer));
  const r = await createCatalogueSync(other.io).run(emptyState(), { supervisorSale: false });
  assert.equal(r.mode, "legacy");
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["old"]);
  const denied = server(() => Object.assign(Error("refused"), { status: 403, code: "42501" }));
  await assert.rejects(createCatalogueSync(denied.io).run(emptyState(), { supervisorSale: false }), /refused/);
});

test("the order hash is computed by io.digest (native, off the JS thread), and not again when nothing moved", async () => {
  const keys = ["s:a", "s:b"];
  let answer: SyncAnswer = { schema: 2, mode: "full", complete: true, cards: [card("a"), card("b")], top, order: keys, order_hash: orderHash(keys), cursor: "c1.a" };
  const s = server(() => answer);
  const digested: string[] = [];
  const io = { ...s.io, digest: async (text: string) => { digested.push(text); return createHash("sha256").update(text).digest("hex"); } };
  const sync = createCatalogueSync(io);
  const first = await sync.run(emptyState(), { supervisorSale: false });
  assert.deepEqual(digested, ["s:a,s:b"]);
  answer = { schema: 2, mode: "delta", patches: [{ f: ["price"], r: [["s:a", "a", 5]] }], order_hash: orderHash(keys), cursor: "c1.b" };
  const idle = await sync.run(first.state, { supervisorSale: false });
  assert.equal(idle.state.catalog.products[0].price, 5);
  assert.equal(digested.length, 1, "the same order and the same hash: not hashed again");
  answer = { schema: 2, mode: "delta", order_hash: "0123456789abcdef", cursor: "c1.c" };
  s.calls.length = 0;
  await sync.run(idle.state, { supervisorSale: false }).catch(() => {});
  assert.ok(digested.length >= 2, "a different hash is hashed");
  assert.equal(s.calls[1]?.page, "order", "a different hash asks for the order");
});

test("a requested card neither returned nor removed is asked once more; still missing, the stale card is never kept", async () => {
  const family = { ...card("b"), family: { id: "F", name: "F", option_name: "x" }, options: [{ ...card("b"), option_value: "1", available: true }, { ...card("c"), option_value: "2", available: true }] } as Product;
  const keys = ["s:a", "f:F"];
  const held = await createCatalogueSync(server(() => ({ schema: 2, mode: "full", complete: true, cards: [card("a"), family], top, order: keys, cursor: "c1.a" })).io)
    .run(emptyState(), { supervisorSale: false });
  const s = server((call) => {
    if (call.page === null) return { schema: 2, mode: "delta", patches: [{ f: ["price"], r: [["s:a", "a2", 9], ["f:F", "c", 8]] }], cursor: "c1.b" };
    if (call.page === "cards:a2,c") return { schema: 2, mode: "delta", cards: [card("a", { price: 9 })], removed: [], after: { "s:a": null } };
    if (call.page === "cards:c") return { schema: 2, mode: "delta", cards: [], removed: [] };
    throw Error("unexpected " + call.page);
  });
  await assert.rejects(createCatalogueSync(s.io).run(held.state, { supervisorSale: false }), /catalogue_sync_unrepaired|unexpected/);
  assert.deepEqual(s.calls.slice(0, 3).map((c) => c.page), [null, "cards:a2,c", "cards:c"]);
});

test("repairs that do not converge reset to a complete set once, after a spread; a second failure soon after does not", async () => {
  let clock = 1_000_000;
  const s = server((call) => {
    if (call.page === "order") return { schema: 2 } as SyncAnswer;
    if (call.cursor === null) return { schema: 2, mode: "full", complete: true, reason: "first", cards: [card("a"), card("b")], top, order: ["s:a", "s:b"], cursor: "c1.z" };
    return { schema: 2, mode: "delta", cards: [card("q")], cursor: "c1.y" };
  });
  const sync = createCatalogueSync({ ...s.io, now: () => clock });
  const held = { ...emptyState(), cursor: "c1.x" };
  const r = await sync.run(held, { supervisorSale: false });
  assert.equal(r.mode, "full");
  assert.equal(r.state.cursor, "c1.z");
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["a", "b"]);
  assert.deepEqual(s.calls.map((c) => [c.cursor, c.page]), [["c1.x", null], ["c1.y", "order"], [null, null]]);
  assert.equal(s.sleeps.length, 1, "a spread before the complete set");
  s.calls.length = 0;
  clock += 1_000;
  await assert.rejects(sync.run({ ...r.state, cursor: "c1.x" }, { supervisorSale: false }), /catalogue_sync_order/);
  assert.equal(s.calls.some((c) => c.cursor === null), false, "not reset again within the backoff");
});

test("a server still busy after the retries is not a lost connection: no offline mode, a busy message", async () => {
  const s = server(() => Object.assign(fail("57014"), { connection: true, definitive: false, status: 500 }));
  const problem = await createCatalogueSync(s.io).run({ ...emptyState(), cursor: "c1.x" }, { supervisorSale: false }).catch((e: unknown) => e) as { connection?: boolean; message?: string; code?: string };
  assert.equal(s.calls.length, RETRY.tries + 1);
  assert.equal(problem.connection, false, "she is online: the copy on screen does not switch to offline mode");
  assert.equal(problem.code, "57014");
  assert.equal(problem.message, BUSY_MESSAGE);
});

test("an order repair over more than one cards: call (201 missing) keeps every card in its place", async () => {
  const ids = Array.from({ length: 200 }, (_, i) => "n" + i);
  const target = ["s:a", ...ids.map((id) => "s:" + id)];
  const s = server((call) => {
    if (call.cursor === null) return { schema: 2, mode: "full", complete: true, cards: [card("a")], top, order: ["s:a"], cursor: "c1" };
    if (call.page === null) return { schema: 2, mode: "delta", order_hash: "0000000000000000", cursor: "c2" };
    if (call.page === "order") return { schema: 2, order: target };
    // Answered with no place: the order already gave every card its place.
    return { schema: 2, cards: String(call.page).slice(6).split(",").map((id) => card(id)) };
  });
  const sync = createCatalogueSync(s.io);
  const first = await sync.run(emptyState(), { supervisorSale: false });
  const r = await sync.run(first.state, { supervisorSale: false });
  assert.deepEqual(s.calls.slice(1).map((c) => c.page?.slice(0, 6) ?? null), [null, "order", "cards:", "cards:"]);
  assert.deepEqual(r.state.order, target);
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["a", ...ids], "the cards of the second chunk are not dropped by the first");
  assert.equal(r.state.byKey.size, 201);
  assert.equal(r.state.cursor, "c2");
});

test("the outcome carries the server clock's offset from the phone's (server_time), for the next_change_at timer", async () => {
  const server0 = Date.UTC(2026, 11, 21, 9);
  const phone = server0 + 2 * 3_600_000; // the phone's clock runs two hours ahead
  const s = server(() => ({ schema: 2, mode: "delta", server_time: new Date(server0).toISOString(), next_change_at: new Date(server0 + 3_600_000).toISOString(), cursor: "c1.b" }));
  const r = await createCatalogueSync({ ...s.io, now: () => phone }).run({ ...emptyState(), cursor: "c1.a" }, { supervisorSale: false });
  assert.equal(r.clockOffset, -2 * 3_600_000);
  const none = server(() => ({ schema: 2, mode: "delta", cursor: "c1.b" }));
  assert.equal((await createCatalogueSync(none.io).run({ ...emptyState(), cursor: "c1.a" }, { supervisorSale: false })).clockOffset, null);
});

// ---- A wide event's page not ready yet: `mode: 'wait'` (doc §19.2) ----

const offerOf = (id: string, remaining: number) => ({ id, kind: "percent", value: 10, remaining });
async function heldWithLabels() {
  const s = server(() => ({ schema: 2, mode: "full", complete: true, cards: [card("a", { offer: offerOf("o1", 5) }), card("b")], top, order: ["s:a", "s:b"], cursor: "c1.a",
    next_change_at: "2026-12-22T00:00:00Z", labels: { all: true, dict: { k1: { label: "available" } }, set: { a: "k1" } } }));
  return (await createCatalogueSync(s.io).run(emptyState(), { supervisorSale: false })).state;
}

test("a wait answer applies its narrow parts as a delta, keeps the cursor and the order, and never asks the order or cards", async () => {
  const held = await heldWithLabels();
  const s = server((call) => call.page === null
    ? { schema: 2, mode: "wait", retry_ms: 2500, server_time: "2026-12-21T09:00:00Z",
      cards: [card("b", { price: 7 }), card("n")], patches: [{ f: ["price"], r: [["s:a", "a", 9], ["s:zz", "zz", 3]] }],
      remaining: { o1: 0 }, labels: { dict: { k2: { label: "out" } }, set: { a: "k2" } } }
    : Error("unexpected " + call.page));
  const r = await createCatalogueSync(s.io).run(held, { supervisorSale: false });
  assert.deepEqual(s.calls.map((c) => [c.cursor, c.page]), [["c1.a", null]], "no order, no cards: while the wide event is pending");
  assert.equal(r.mode, "wait");
  assert.equal(r.retryMs, 2500);
  assert.equal(r.state.cursor, "c1.a", "her cursor stays: the same call is asked again");
  assert.equal(r.state.nextChangeAt, "2026-12-22T00:00:00Z");
  assert.deepEqual(r.state.order, ["s:a", "s:b"]);
  assert.deepEqual(r.state.catalog.products.map((p) => [p.id, p.price]), [["a", 9], ["b", 7]]);
  assert.equal((r.state.catalog.products[0].offer as { remaining: number }).remaining, 0, "the limited offer that ran out shows at once");
  assert.equal(r.state.byKey.has("s:n"), false, "a card she lacks waits for the answer that ends the wait (its place)");
  assert.deepEqual(r.state.labels?.products, { a: { label: "out" } });
  assert.equal(r.changed, true);
});

test("a wait on a later page applies the pages before it as narrow parts too, and keeps the cursor", async () => {
  const held = await heldWithLabels();
  const s = server((call) => call.page === null
    ? { schema: 2, mode: "delta", server_time: "2026-12-21T09:00:00Z", patches: [{ f: ["price"], r: [["s:a", "a", 4]] }], cards: [card("m")], after: { "s:m": "s:b" }, page: "p.1",
      next_change_at: "2026-12-21T12:00:00Z" }
    : { schema: 2, mode: "wait", retry_ms: 900, server_time: "2026-12-21T09:00:01Z", removed: ["s:b"] });
  const r = await createCatalogueSync(s.io).run(held, { supervisorSale: false });
  assert.deepEqual(s.calls.map((c) => c.page), [null, "p.1"]);
  assert.equal(r.mode, "wait");
  assert.equal(r.state.cursor, "c1.a");
  assert.deepEqual(r.state.order, ["s:a"]);
  assert.deepEqual(r.state.catalog.products.map((p) => [p.id, p.price]), [["a", 4]]);
});

test("a wait retry is exactly one RPC, the storefront's sync: no order, no cards, no old full read", async () => {
  const held = await heldWithLabels();
  for (const supervisorSale of [false, true]) {
    const s = server(() => ({ schema: 2, mode: "wait", retry_ms: 2_000, cards: [card("b", { price: 3 }), card("n")], removed: ["s:zz"] }));
    // As App's wait retry runs it (syncCatalog(true, …, true)): light, from the state held for her.
    const r = await createCatalogueSync(s.io).run(held, { supervisorSale, light: true });
    assert.deepEqual(s.calls.map((c) => [c.rpc, c.cursor, c.page]), [[supervisorSale ? "supervisor_catalogue_sync" : "catalogue_sync", "c1.a", null]]);
    assert.equal(s.fallbacks(), 0);
    assert.equal(r.mode, "wait");
  }
});

// A server of 20261223230000 (`since`): what it sent once is not sent again, and the cards she lacks come by name.
// `shown`: the products shown again since her cursor, side by side in the catalogue's order, named as fields in another
// order; the first 100 in the catalogue's order of those she asks for are sent, each with the five keys before it.
// `strange`: products the event itself shows, which come before every other and of which she knows nothing.
function waitServer(shown: string[], options: { old?: boolean; placeless?: () => boolean; strange?: number; fail?: (n: number) => Error | null } = {}) {
  let time = 0;
  const changes: { at: number; id: string }[] = shown.map((id) => ({ at: 0, id }));
  const s = server((call, n) => {
    const broken = options.fail?.(n);
    if (broken) return broken;
    const [, since] = (call.page ?? "").split("|");
    if (call.page !== null && (options.old || since === undefined)) return fail("22023");
    const [, at, , ids] = (since ?? "w1.-1..").split(".");
    const asked = new Set((ids ?? "").split(",").filter(Boolean));
    assert.ok(asked.size <= 1_000, "at most 1,000 names");
    const news = changes.filter((c) => c.at > Number(at)).map((c) => c.id).filter((id) => !asked.has(id)).reverse();
    // No order can be read: a card asked for has no place and is not sent.
    const cards = options.placeless?.() ? [] : shown.filter((id) => asked.has(id)).slice(0, 100);
    const now = ++time;
    const before = [...Array.from({ length: options.strange ?? 0 }, (_, i) => `strange${i}`), ...shown];
    const place = (id: string) => {
      const i = before.indexOf(id), near = before.slice(Math.max(0, i - 5), i).reverse().map((x) => "s:" + x);
      return near.length < 5 ? [...near, "s:b", null].slice(0, 5) : near;
    };
    return { schema: 2, mode: "wait", retry_ms: 2_000, ...(options.old ? {} : { since: `w1.${now}.${now}:${now}:` }),
      ...(cards.length ? { cards: cards.map((id) => card(id)) } : {}),
      ...(cards.length ? { place: Object.fromEntries(cards.map((id) => ["s:" + id, place(id)])) } : {}),
      ...(news.length ? { patches: [{ f: ["price"], r: [...new Set(news)].map((id) => ["s:" + id, id, 9]) }] } : {}) };
  });
  return { ...s, change: (id: string) => changes.push({ at: ++time, id }) };
}
const many = (n: number) => Array.from({ length: n }, (_, i) => "x" + String(i).padStart(3, "0"));

test("more than 100 products shown again during a store-wide event all come at once, in bounded answers, and are not sent again", async () => {
  const held = await heldWithLabels();
  for (const [count, calls] of [[40, 2], [150, 3], [400, 5]]) {
    const s = waitServer(many(count));
    const sync = createCatalogueSync(s.io);
    let r = await sync.run(held, { supervisorSale: false, light: true });
    assert.equal(r.mode, "wait");
    assert.equal(s.calls.length, calls, `${count}: one answer, then ${calls - 1} of at most 100 cards`);
    assert.deepEqual(r.state.order, ["s:a", "s:b", ...many(count).map((id) => "s:" + id)], "in their places");
    assert.equal(r.stats.cards, count, "each of them once");
    assert.ok(s.calls.every((c) => c.cursor === "c1.a"));
    // The next retry: from where the last one ended, nothing asked by name; it draws nothing.
    const before = r.state.catalog;
    r = await sync.run(r.state, { supervisorSale: false, light: true });
    assert.equal(s.calls.length, calls + 1);
    assert.equal(s.calls.at(-1)!.page, `|w1.${calls}.${calls}:${calls}:`);
    assert.equal(r.changed, false);
    assert.equal(r.state.catalog, before);
    // One more change is the only thing sent.
    s.change("a");
    r = await sync.run(r.state, { supervisorSale: false, light: true });
    assert.equal(r.stats.patches, 1);
    assert.equal(r.state.catalog.products[0].price, 9);
  }
});

test("past eight answers in a row the rest waits for the next retry", async () => {
  const held = await heldWithLabels();
  const s = waitServer(many(950));
  const sync = createCatalogueSync(s.io);
  let r = await sync.run(held, { supervisorSale: false, light: true });
  assert.equal(s.calls.length, 9);
  assert.equal(r.state.order.length, 802);
  r = await sync.run(r.state, { supervisorSale: false, light: true });
  assert.equal(r.state.order.length, 952, "the next retry brings the rest");
  assert.equal(s.calls.length, 11);
});

test("cards that cannot be placed: asked again only when that can change, and never sent on every retry", async () => {
  const held = await heldWithLabels();
  const run = async (sync: ReturnType<typeof createCatalogueSync>, state: CatalogueState) => (await sync.run(state, { supervisorSale: false, light: true }));
  // No order can be read for now: nothing is sent, one ask a retry; the first retry that can read it brings them.
  let busy = true;
  const none = waitServer(many(150), { placeless: () => busy });
  const one = createCatalogueSync(none.io);
  let r = await run(one, held);
  assert.equal(none.calls.length, 2);
  r = await run(one, r.state);
  assert.equal(none.calls.length, 3);
  assert.equal(r.stats.cards, 0);
  busy = false;
  r = await run(one, r.state);
  assert.equal(r.state.order.length, 152);
  assert.equal(none.calls.length, 5);
  // The event itself shows more cards right before them than a place names: only its own pages can tell where they go.
  // They are asked for once, not on every retry, and again after a card was added to her catalogue.
  const s = waitServer(many(3), { strange: 9 });
  const two = createCatalogueSync(s.io);
  r = await run(two, held);
  assert.equal(r.stats.cards, 3);
  for (let i = 0; i < 3; i++) { r = await run(two, r.state); assert.equal(r.stats.calls, 1); assert.equal(r.stats.cards, 0); }
  assert.equal(r.state.order.length, 2);
  assert.equal(r.state.wait?.missing?.length, 3, "still known to be missing");
});

test("cards another viewer's call is computing are asked again with the next retry", async () => {
  const held = await heldWithLabels();
  // No `since`: the answer left some out, whatever places it names.
  let partial = true;
  const whole = waitServer(many(3));
  const io = { ...whole.io, call: async (name: string, args: { p_cursor: string | null; p_page: string | null }) => {
    const { since, cards, ...answer } = await whole.io.call(name, args) as SyncAnswer;
    return partial && args.p_page?.includes(".x") ? { ...answer, cards: cards?.slice(0, 1) } : { ...answer, since, cards };
  } } as typeof whole.io;
  const sync = createCatalogueSync(io);
  let r = await sync.run(held, { supervisorSale: false, light: true });
  assert.equal(whole.calls.length, 2, "not asked again at once");
  assert.equal(r.state.order.length, 3);
  partial = false;
  r = await sync.run(r.state, { supervisorSale: false, light: true });
  assert.deepEqual(r.state.order, ["s:a", "s:b", "s:x000", "s:x001", "s:x002"]);
});

test("the answers that follow a wait: one that fails keeps what came, and an app stopped meanwhile stops", async () => {
  const held = await heldWithLabels();
  const s = waitServer(many(150), { fail: (n) => (n === 3 ? Object.assign(Error("lost"), { connection: true }) : null) });
  const sync = createCatalogueSync(s.io);
  const r = await sync.run(held, { supervisorSale: false, light: true });
  assert.equal(r.mode, "wait");
  assert.equal(r.state.order.length, 102, "the hundred that came are on screen, the wait goes on");
  assert.equal((await sync.run(r.state, { supervisorSale: false, light: true })).state.order.length, 152);
  const stop = new AbortController();
  const t = waitServer(many(150), { fail: (n) => { if (n === 2) stop.abort(); return n === 2 ? Object.assign(Error("x"), { name: "AbortError" }) : null; } });
  await assert.rejects(createCatalogueSync(t.io).run(held, { supervisorSale: false, light: true, signal: stop.signal }), { name: "AbortError" });
});

test("a server without `since` is asked as before, also when it was rolled back during a wait", async () => {
  const held = await heldWithLabels();
  const old = waitServer(many(150), { old: true });
  const before = await createCatalogueSync(old.io).run(held, { supervisorSale: false, light: true });
  assert.deepEqual(old.calls.map((c) => c.page), [null]);
  assert.equal(before.state.wait?.since, undefined);
  // It offered `since`, then its migration was undone: refused once, then plain for the rest of the launch.
  const back = waitServer(many(1), { old: true });
  const sync = createCatalogueSync(back.io);
  const waiting = { ...held, wait: { page: 0, from: held, since: "w1.5.5:5:", missing: ["s:x000"] } };
  const r = await sync.run(waiting, { supervisorSale: false, light: true });
  assert.equal(r.mode, "wait");
  assert.deepEqual(back.calls.map((c) => c.page), ["|w1.5.5:5:.x000", null]);
  await sync.run(r.state, { supervisorSale: false, light: true });
  assert.deepEqual(back.calls.slice(2).map((c) => c.page), [null]);
});

test("the next try after a wait: the server's hint with a spread, clamped, bounded by WAIT.budget", () => {
  assert.deepEqual(waitRetry(0, 2_000, () => 0.5), { delay: 2_000, tries: 1, waited: 2_000 });
  const low = waitRetry(3, 2_000, () => 0)!, high = waitRetry(3, 2_000, () => 0.99999)!;
  assert.ok(low.delay < 2_000 && high.delay > 2_000 && low.delay >= 1_500 && high.delay <= 2_500, "a spread around the hint");
  assert.equal(low.tries, 4);
  assert.equal(waitRetry(0, 60_000, () => 0.5)!.delay, WAIT.max);
  assert.equal(waitRetry(0, 10, () => 0.5)!.delay, WAIT.min);
  assert.equal(waitRetry(0, undefined, () => 0.5)!.delay, WAIT.fallback, "no hint: the default");
  assert.equal(waitRetry(40, 2_000, () => 0.5, WAIT.budget + 1), null, "bounded: then the next event or the safety cycle");
});

test("the waits end on a time budget, not a count: many short hints keep trying, five minutes of waiting stop", () => {
  // 25 short hints (0.7 s each, a small backlog) are 17.5 s of waiting: the wide event may still be converging.
  const short = waitRetry(25, 700, () => 0.5, 25 * 700);
  assert.deepEqual(short, { delay: 700, tries: 26, waited: 25 * 700 + 700 });
  // The waiting so far is summed; once WAIT.budget is spent, the next event or the safety cycle asks instead.
  assert.equal(waitRetry(30, 8_000, () => 0.5, WAIT.budget), null);
  assert.equal(waitRetry(0, 8_000, () => 0.5)!.waited, 8_000);
});

// Reviews of the app (acceptance rounds 5 and 6): a wide event whose page k>0 is not ready. Asking every page again on
// each retry downloaded up to 60 pages at 5,200 SKUs; keeping the pages that came (round 5) made a hide, a price, a stock
// change, an offer that ran out or a label flip wait up to 30 s, because the kept pages and the token of page k carry the
// first page's snapshot. Now every sync asks the first page afresh, then the page that waited with that fresh token
// (`p1.<page>.<pages>.…`: only its page number is changed), and the pages before it last: every page of a sync carries
// one snapshot, a wait answer carries the narrow part of every page at it, and nothing is kept between syncs.
//
// The server here is a model of catalogue_sync_core: a page's token carries the first page's snapshot; a ready page
// carries the narrow part of its own families only, a wait that of every page; the lanes, the labels and the top-level
// keys ride on the first page; a page sends only what differs between her cursor and the snapshot.
type Item = { price: number; stock: boolean; hidden: boolean; name?: string };
type World = { items: Map<string, Item>; remaining: number; label: string; title: string };
const clone = (w: World): World => ({ ...w, items: new Map([...w.items].map(([k, v]) => [k, { ...v }])) });
function wideServer(count: number, pages: number) {
  const history: { at: number; world: World; touched: Set<string> }[] = [];
  const items = new Map<string, Item>();
  for (let i = 0; i < count; i++) items.set("p" + String(i).padStart(3, "0"), { price: 100 + i, stock: true, hidden: false });
  history.push({ at: 0, world: { items, remaining: 5, label: "available", title: "home" }, touched: new Set() });
  let t = 1;
  const ready = Array.from({ length: pages }, () => true);
  const calls: Call[] = [];
  const at = (time: number) => history.filter((h) => h.at <= time).at(-1)!.world;
  const bucket = (id: string) => Number(id.slice(1)) % pages;
  const cardOf = (id: string, w: World) => {
    const x = w.items.get(id)!;
    return card(id, { price: x.price, family: { id: "f" + id }, options: [{ ...card(id), option_value: "1", available: x.stock }],
      ...(id === "p001" ? { offer: offerOf("o1", w.remaining) } : {}) });
  };
  const shown = (w: World) => [...w.items].filter(([, x]) => !x.hidden).map(([id]) => id).sort();
  const keyOf = (id: string) => "f:f" + id;
  /** A change commits: `narrow` names the products it logs one by one; the wide event logs none. */
  const commit = (change: (w: World) => void, narrow: string[] = []) => {
    const world = clone(history.at(-1)!.world);
    change(world);
    history.push({ at: ++t, world, touched: new Set(narrow) });
  };
  const call = (c: Call): SyncAnswer | Error => {
    calls.push(c);
    const now = ++t;
    const old = Number(c.cursor!.split(".")[1]);
    let page = 0, first = now;
    if (c.page === "order") return { schema: 2, order: shown(at(now)).map(keyOf) };
    if (c.page?.startsWith("cards:")) {
      const ids = c.page.slice(6).split(","), w = at(now);
      return { schema: 2, cards: ids.filter((id) => !w.items.get(id)!.hidden).map((id) => cardOf(id, w)), removed: ids.filter((id) => w.items.get(id)!.hidden).map(keyOf) };
    }
    if (c.page) {
      const m = /^p1\.(\d+)\.(\d+)\.(\d+)\.snap\.-$/.exec(c.page);
      if (!m || Number(m[2]) !== pages || Number(m[1]) < 1 || Number(m[1]) >= pages || Number(m[3]) > now || Number(m[3]) < old) return fail("22023");
      page = Number(m[1]); first = Number(m[3]);
    }
    const before = at(old), after = at(first);
    const touched = new Set(history.filter((h) => h.at > old && h.at <= first).flatMap((h) => [...h.touched]));
    const waits = !ready[page];
    const rows: unknown[][] = [], cards: Product[] = [], removed: string[] = [];
    const place = shown(after);
    const out: SyncAnswer = { schema: 2, server_time: new Date(Date.UTC(2026, 11, 21) + now).toISOString() };
    for (const [id, x] of after.items) {
      const mine = bucket(id) === page, y = before.items.get(id)!;
      if (!(waits ? touched.has(id) : mine)) continue;
      if (x.hidden) { if (!y.hidden) removed.push(keyOf(id)); }
      else if (y.hidden) { cards.push(cardOf(id, after)); (out.after ??= {})[keyOf(id)] = keyOf(place[place.indexOf(id) - 1] ?? "") === "f:f" ? null : keyOf(place[place.indexOf(id) - 1]); }
      else if (x.price !== y.price) rows.push([keyOf(id), id, x.price, [[id, x.price]]]);
    }
    if (rows.length) out.patches = [{ f: ["price"], r: rows }];
    if (cards.length) out.cards = cards;
    if (removed.length) out.removed = removed;
    if (page === 0) {
      const w = at(now); // the lanes are read at the call
      if (w.remaining !== before.remaining || touched.has("o1")) out.remaining = { o1: w.remaining };
      out.stock = Object.fromEntries([...after.items].filter(([id]) => touched.has("stock:" + id)).map(([id]) => [id, w.items.get(id)!.stock]));
      if (touched.has("label")) out.labels = { checked_at: out.server_time, dict: { k: { label: after.label } }, set: { p002: "k" } };
      if (after.title !== before.title) out.top_patch = { home: after.title };
    }
    if (waits) { delete out.after; return { ...out, mode: "wait", retry_ms: 2_000 }; }
    return { ...out, mode: "delta", ...(page < pages - 1 ? { page: `p1.${page + 1}.${pages}.${first}.snap.-` } : { cursor: "c1." + first }) };
  };
  const sums = (w: World) => shown(w).map((id) => `${id}=${w.items.get(id)!.price},${w.items.get(id)!.stock}`);
  return {
    calls, ready, commit, bucket, at, sums, world: () => history.at(-1)!.world,
    touchedSince: (from: number) => new Set(history.filter((h) => h.at > from).flatMap((h) => [...h.touched])),
    /** The page numbers asked since the last look. */
    asked: () => calls.splice(0).map((c) => (c.page === null ? 0 : Number(c.page.split(".")[1]) || c.page)),
    async start() {
      const w = at(0);
      const s = server(() => ({ schema: 2, mode: "full", complete: true, cards: shown(w).map((id) => cardOf(id, w)), top: { ...top, home: w.title } as Record<string, unknown>,
        order: shown(w).map(keyOf), cursor: "c1.0", labels: { all: true, checked_at: "2026-12-21T00:00:00Z", dict: { k: { label: "available" } }, set: { p002: "k" } } }));
      return (await createCatalogueSync(s.io).run(emptyState(), { supervisorSale: false })).state;
    },
    io: { ...server(() => Error("unused")).io, call: async (rpc: string, a: { p_cursor: string | null; p_page: string | null }) => {
      const r = call({ rpc, cursor: a.p_cursor, page: a.p_page });
      if (r instanceof Error) throw r;
      return JSON.parse(JSON.stringify(r)) as SyncAnswer;
    } },
  };
}
type View = Awaited<ReturnType<ReturnType<typeof createCatalogueSync>["run"]>>["state"];
const seen = (s: View) => s.catalog.products.map((p) => `${p.id}=${p.price},${p.options![0].available}`).sort();
const offerLeft = (s: View) => (s.catalog.products.find((p) => p.id === "p001")?.offer as { remaining?: number } | undefined)?.remaining;
const homeOf = (s: View) => (s.catalog as unknown as { home: string }).home;
const reprice = (by: number) => (w: World) => { for (const x of w.items.values()) x.price += by; };

test("while a later page waits, a hide, price, stock, sold-out offer or label flip on any page reaches her at the next sync", async () => {
  for (const waiting of [1, 3, 5]) {
    const s = wideServer(24, 6);
    const sync = createCatalogueSync(s.io);
    let state = await s.start();
    s.commit(reprice(1_000));
    s.ready[waiting] = false;
    const first = await sync.run(state, { supervisorSale: false });
    assert.equal(first.mode, "wait");
    state = first.state;
    s.asked();
    // One hide and one price change on every page of the event, made after the first wait.
    for (let page = 0; page < 6; page++) {
      const hide = "p" + String(page + 6).padStart(3, "0"), price = "p" + String(page + 12).padStart(3, "0");
      s.commit((w) => { w.items.get(hide)!.hidden = true; w.items.get(price)!.price = 7; }, [hide, price]);
    }
    s.commit((w) => { w.remaining = 0; w.items.get("p020")!.stock = false; w.label = "out"; }, ["o1", "stock:p020", "label"]);
    const next = await sync.run(state, { supervisorSale: false, light: true });
    assert.equal(next.mode, "wait", "the wide event is still waiting");
    for (let page = 0; page < 6; page++) {
      assert.equal(next.state.byKey.has("f:fp" + String(page + 6).padStart(3, "0")), false, `page ${page}: hidden at the next sync (page ${waiting} waits)`);
      assert.equal(next.state.byKey.get("f:fp" + String(page + 12).padStart(3, "0"))!.price, 7, `page ${page}: its new price at the next sync (page ${waiting} waits)`);
    }
    assert.equal(offerLeft(next.state), 0, "the offer that ran out");
    assert.equal(next.state.byKey.get("f:fp020")!.options![0].available, false, "the stock lane");
    assert.deepEqual(next.state.labels!.products.p002, { label: "out" });
    assert.deepEqual(s.asked(), waiting === 1 ? [0, 1] : [0, waiting], "the first page afresh, then the page that waited");
  }
});

test("a wait on a later page: each retry asks the first page and that page; the sync that ends it asks every page once, exact", async () => {
  const s = wideServer(24, 6);
  const sync = createCatalogueSync(s.io);
  s.commit(reprice(1_000));
  s.ready[3] = s.ready[5] = false;
  let out = await sync.run(await s.start(), { supervisorSale: false });
  assert.deepEqual([out.mode, s.asked()], ["wait", [0, 1, 2, 3]]);
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["wait", [0, 3]]);
  s.ready[3] = true;
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["wait", [0, 3, 4, 5]]);
  assert.equal(out.state.cursor, "c1.0");
  s.commit((w) => { w.items.get("p001")!.hidden = true; }, ["p001"]);
  s.ready[5] = true;
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["delta", [0, 5, 1, 2, 3, 4]], "every page at one snapshot, the one that waited first");
  assert.deepEqual(seen(out.state), s.sums(s.world()));
  // A page before it that waits (its patch was dropped meanwhile) is the one asked first next.
  s.commit(reprice(5));
  s.ready[4] = false;
  out = await sync.run(out.state, { supervisorSale: false });
  s.asked();
  s.ready[4] = true; s.ready[2] = false;
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["wait", [0, 4, 5, 1, 2]]);
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["wait", [0, 2]]);
  s.ready[2] = true;
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["delta", [0, 2, 3, 4, 5, 1]]);
  assert.deepEqual(seen(out.state), s.sums(s.world()));
  assert.equal(out.state.wait, undefined, "nothing of the wait is held once it ended");
  // The first page itself waits meanwhile (the order it needs for a card that moved): the page known to wait stays known.
  s.commit(reprice(9));
  s.ready[4] = false;
  out = await sync.run(out.state, { supervisorSale: false });
  s.ready[0] = false;
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  s.asked();
  s.ready[0] = true;
  out = await sync.run(out.state, { supervisorSale: false, light: true });
  assert.deepEqual([out.mode, s.asked()], ["wait", [0, 4]]);
});

test("a value that went back during the wait to what she held at her cursor is exact at its end", async () => {
  // The delta sends what differs between her cursor and its snapshot (the top-level keys by their hash), so it does not
  // name a value that came back. The answer that ends the wait is applied to the copy she held at that cursor, not to
  // what the waits put on screen since.
  const s = wideServer(12, 3);
  const sync = createCatalogueSync(s.io);
  let state = await s.start();
  s.commit(reprice(1_000));
  s.commit((w) => { w.title = "sale"; }, ["p000"]);
  s.ready[2] = false;
  state = (await sync.run(state, { supervisorSale: false })).state;
  assert.equal(homeOf(state), "sale");
  s.commit(reprice(-1_000));
  s.commit((w) => { w.title = "home"; }, ["p000"]);
  s.ready[2] = true;
  const end = await sync.run(state, { supervisorSale: false, light: true });
  assert.equal(end.mode, "delta");
  assert.deepEqual(seen(end.state), s.sums(s.world()));
  assert.equal(homeOf(end.state), "home");
  assert.equal(end.changed, true, "what is on screen changed, though it equals her copy at the cursor");
});

test("random narrow changes during wide events: no sync ever shows an older value than the one before it, and every end is exact", async () => {
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let waits = 0;
  for (let round = 0; round < 150; round++) {
    const pages = 2 + Math.floor(rnd() * 5);
    const s = wideServer(24, pages);
    // The phone's clock jumps about: nothing here may depend on it.
    const sync = createCatalogueSync({ ...s.io, now: () => Math.floor(rnd() * 1e12) });
    let state = await s.start();
    s.commit(reprice(1_000));
    for (let p = 0; p < pages; p++) s.ready[p] = rnd() < 0.4;
    let ended = false;
    for (let n = 0; n < 60 && !ended; n++) {
      for (let k = Math.floor(rnd() * 3); k > 0; k--) {
        const id = "p" + String(Math.floor(rnd() * 24)).padStart(3, "0"), what = rnd();
        if (what < 0.3) s.commit((w) => { w.items.get(id)!.hidden = !w.items.get(id)!.hidden; }, [id]);
        else if (what < 0.7) s.commit((w) => { w.items.get(id)!.price = rnd() < 0.3 ? 100 + Number(id.slice(1)) : Math.floor(rnd() * 500); }, [id]);
        else if (what < 0.8) s.commit((w) => { w.items.get(id)!.stock = !w.items.get(id)!.stock; }, ["stock:" + id]);
        else if (what < 0.9) s.commit((w) => { w.remaining = Math.floor(rnd() * 5); }, ["o1"]);
        else s.commit((w) => { w.title = rnd() < 0.5 ? "home" : "t" + n; }, ["p000"]);
      }
      if (n > 20) s.ready.fill(true); else for (let p = 0; p < pages; p++) if (rnd() < 0.2) s.ready[p] = !s.ready[p];
      const cursor = Number(state.cursor!.split(".")[1]);
      const out = await sync.run(state, { supervisorSale: false, light: true });
      state = out.state;
      const truth = s.world(), shown = new Map(state.catalog.products.map((p) => [p.id, p]));
      if (out.mode !== "wait") {
        assert.deepEqual(seen(state), s.sums(truth), `round ${round}: exact at the end`);
        assert.equal(homeOf(state), truth.title);
        ended = true;
      } else waits++;
      // On screen after every sync: every narrow change committed so far, at its latest value.
      for (const id of s.touchedSince(cursor)) {
        const x = truth.items.get(id), p = shown.get(id);
        if (!x) continue;
        if (x.hidden) assert.equal(p, undefined, `round ${round} sync ${n}: ${id} is hidden`);
        // A product shown again waits for its place, as before.
        else if (p && x.price !== s.at(cursor).items.get(id)!.price) assert.equal(p.price, x.price, `round ${round} sync ${n}: ${id}'s latest price`);
      }
      const o = shown.get("p001");
      if (o && s.touchedSince(cursor).has("o1")) assert.equal(offerLeft(state), truth.remaining, `round ${round} sync ${n}: the offer's latest count`);
    }
    assert.ok(ended, `round ${round} ended`);
  }
  assert.ok(waits > 300, `${waits} waits`);
});

test("page tokens of another form, or refused, fall back to the pages in order; a failed page applies nothing", async () => {
  // A token whose form is not known is never edited (heldWithLabels' "p.1").
  const page0: SyncAnswer = { schema: 2, mode: "delta", patches: [{ f: ["price"], r: [["s:a", "a", 4]] }], page: "p.1" };
  const other = server((call) => (call.page === null ? page0 : call.page === "p.1" ? { schema: 2, mode: "delta", page: "p.2" } : { schema: 2, mode: "wait", retry_ms: 900 }));
  const sync = createCatalogueSync(other.io);
  const w = await sync.run(await heldWithLabels(), { supervisorSale: false });
  await sync.run(w.state, { supervisorSale: false, light: true });
  assert.deepEqual(other.calls.map((c) => c.page), [null, "p.1", "p.2", null, "p.1", "p.2"]);
  // An edited token the server refuses: that sync fails and keeps what she holds, and the next asks the pages in order.
  const s = wideServer(24, 6);
  s.commit(reprice(1_000));
  s.ready[3] = false;
  let refuse = false;
  const strict = createCatalogueSync({ ...s.io, call: async (rpc, a) => {
    if (refuse && a.p_page?.startsWith("p1.3.") && s.calls.at(-1)?.page === null) { s.calls.push({ rpc, cursor: a.p_cursor, page: a.p_page }); throw fail("22023"); }
    return s.io.call(rpc, a);
  } });
  const held = (await strict.run(await s.start(), { supervisorSale: false })).state;
  s.asked();
  refuse = true;
  await assert.rejects(strict.run(held, { supervisorSale: false, light: true }), /22023/);
  assert.deepEqual(s.asked(), [0, 3]);
  const after = await strict.run(held, { supervisorSale: false, light: true });
  assert.deepEqual([after.mode, s.asked()], ["wait", [0, 1, 2, 3]]);
});

// Review of the app (acceptance round 5, nit): a proxy's or captive portal's 404, or an answer that is not the sync's, on
// a light sync (an event, the boundary timer, a wait retry) started the old full read (8.5 MB). A light sync with a
// catalogue held fails instead, keeps the catalogue on screen and leaves the server's sync in use; only a full load
// falls back to the old read.
test("a light sync that meets a 404 or an answer that is not the sync's fails without the old full read", async () => {
  const held = await heldWithLabels();
  for (const answer of [() => Object.assign(Error("not found"), { status: 404 }), () => ({}) as SyncAnswer]) {
    let seen = 0;
    const s = server(() => { seen++; return seen === 1 ? answer() : { schema: 2, mode: "delta", cursor: "c1.b" }; });
    const sync = createCatalogueSync(s.io);
    await assert.rejects(sync.run(held, { supervisorSale: false, light: true }));
    assert.equal(s.fallbacks(), 0, "no old full read on a light sync");
    const next = await sync.run(held, { supervisorSale: false, light: true });
    assert.equal(next.mode, "delta", "the sync stays in use for the launch");
  }
  const old = server(() => fail("PGRST202"));
  assert.equal((await createCatalogueSync(old.io).run(held, { supervisorSale: false })).mode, "legacy", "a full load still falls back");
});
