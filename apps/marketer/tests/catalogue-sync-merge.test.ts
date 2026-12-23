// Phase B of the change-only catalogue sync (catalogue-delta spec §10.1, §20.1, §21): the app's merge engine
// (src/live/catalogueSync/merge.ts). Every answer of the sync RPCs is merged into the catalogue the phone holds, changing
// only what the answer names, and the result must equal what the server-side test client
// (tests/support/catalogue-sync-client.cjs, checked against a fresh full read on the real migration chain) assembles from
// the same answers. Unchanged products keep their objects, and an answer that changes nothing keeps the very catalogue.
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { applyAnswers, applyNarrow, applyOrder, emptyState, gkey, orderHash, stateFromCatalog, type SyncAnswer } from "../src/live/catalogueSync/merge.ts";
import { sha256Hex } from "../src/live/catalogueSync/sha256.ts";
import { createHash } from "node:crypto";
import type { Product } from "../src/live/model.ts";

const reference = createRequire(import.meta.url)("../../../tests/support/catalogue-sync-client.cjs");

type Card = Product & Record<string, unknown>;
const offer = (id: string, remaining?: number) => ({ id, kind: "discount", percent: 10, ...(remaining === undefined ? {} : { remaining }) });
const card = (id: string, extra: Record<string, unknown> = {}): Card =>
  ({ id, name: "منتج " + id, category_id: "c", description: "", price: 100, max_profit: 20, max_order_qty: null, media: [], ...extra }) as Card;
const family = (fam: string, ids: string[], extra: Record<string, unknown> = {}): Card => ({
  ...card(ids[0], extra), family: { id: fam, name: "عائلة " + fam, option_name: "الحجم" },
  options: ids.map((id, i) => ({ ...card(id), option_value: String(i + 1), available: true })),
}) as Card;
const top = { categories: [{ id: "c1", name: "أعشاب" }], provinces: [], areas: [], schema: 2 };
const full = (cards: Card[], extra: Partial<SyncAnswer> = {}): SyncAnswer => ({
  schema: 2, mode: "full", complete: true, reason: "first", cards, top, order: cards.map(gkey), cursor: "c1.a", ...extra,
});

test("the order hash is the server's: the first 16 hex of sha256 over the joined keys", () => {
  const keys = ["s:1", "f:2", "s:عربي"];
  assert.equal(sha256Hex(keys.join(",")), createHash("sha256").update(keys.join(","), "utf8").digest("hex"));
  assert.equal(orderHash(keys), reference.orderHash(keys));
  assert.equal(sha256Hex(""), createHash("sha256").update("").digest("hex"));
  assert.equal(sha256Hex("x".repeat(1000)), createHash("sha256").update("x".repeat(1000)).digest("hex"));
});

test("sha256Hex encodes UTF-8 straight into its buffer: astral, Arabic and lone surrogates (U+FFFD) match node", () => {
  for (const text of ["s:😀,f:عربي", "\ud800", "a\udc00b", "x\ud83d", "ص".repeat(40) + "😀".repeat(17)]) {
    assert.equal(sha256Hex(text), createHash("sha256").update(text, "utf8").digest("hex"), JSON.stringify(text));
  }
});

test("a complete set builds the catalogue; an answer that changes nothing keeps the very same objects", () => {
  const first = applyAnswers(emptyState(), [full([card("a"), family("F", ["b", "c"]), card("d")])]);
  assert.equal(first.needsOrder, false);
  assert.deepEqual(first.needCards, []);
  const { catalog } = first.state;
  assert.deepEqual(catalog.products.map((p) => p.id), ["a", "b", "d"]);
  assert.deepEqual(catalog.categories, top.categories);
  assert.equal(first.state.cursor, "c1.a");
  const idle = applyAnswers(first.state, [{ schema: 2, mode: "delta", cursor: "c1.b", server_time: "x", next_change_at: null }]);
  assert.equal(idle.state.catalog, catalog, "nothing changed: the same catalogue object");
  assert.equal(idle.state.cursor, "c1.b");
  assert.equal(idle.changed, false);
});

test("a delta replaces only the returned cards, drops removed keys and places moved cards after their predecessor", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), card("b"), card("c")])]).state;
  const [a, b, c] = s0.catalog.products;
  const order = ["s:a", "s:c", "s:n", "s:b"];
  const r = applyAnswers(s0, [{ schema: 2, mode: "delta", cards: [card("n"), card("b", { name: "ب" })], removed: [],
    after: { "s:n": "s:c", "s:b": "s:n" }, order_hash: orderHash(order), cursor: "c1.b" }]);
  assert.equal(r.needsOrder, false);
  assert.deepEqual(r.state.catalog.products.map((p) => p.id), ["a", "c", "n", "b"]);
  assert.equal(r.state.catalog.products[0], a, "unchanged cards keep their objects");
  assert.equal(r.state.catalog.products[1], c);
  assert.notEqual(r.state.catalog.products[3], b);
  const gone = applyAnswers(r.state, [{ schema: 2, mode: "delta", removed: ["s:a", "f:zz"], cursor: "c1.c" }]);
  assert.deepEqual(gone.state.catalog.products.map((p) => p.id), ["c", "n", "b"]);
});

test("a card with no place, or an order hash that differs, asks for the order; the order page repairs it", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), card("b")])]).state;
  const unknown = applyAnswers(s0, [{ schema: 2, mode: "delta", cards: [card("z")], cursor: "c1.b" }]);
  assert.equal(unknown.needsOrder, true);
  const fixed = applyOrder(unknown.state, { order: ["s:z", "s:b", "s:a"] });
  assert.deepEqual(fixed.missing, []);
  assert.deepEqual(fixed.state.catalog.products.map((p) => p.id), ["z", "b", "a"]);
  const wrong = applyAnswers(s0, [{ schema: 2, mode: "delta", cards: [card("a", { name: "x" })], order_hash: "0000000000000000", cursor: "c1.b" }]);
  assert.equal(wrong.needsOrder, true);
  const lost = applyOrder(s0, { order: ["s:a", "s:q", "s:b"] });
  assert.deepEqual(lost.missing, ["q"], "a key the order lists but the phone lacks is fetched as a card");
});

test("an order already checked against the same hash is not hashed again; a moved card is (checkHash: false defers it)", () => {
  const cards = [card("a"), card("b"), card("c")];
  const s0 = applyAnswers(emptyState(), [full(cards, { order_hash: orderHash(cards.map(gkey)) })]).state;
  const idle = applyAnswers(s0, [{ schema: 2, mode: "delta", cards: [card("a", { price: 7 })], order_hash: orderHash(s0.order), cursor: "c1.b" }], { checkHash: false });
  assert.equal(idle.orderCheck, null, "nothing moved: no hash to compute");
  assert.equal(idle.needsOrder, false);
  const order = ["s:a", "s:n", "s:b", "s:c"];
  const moved = applyAnswers(s0, [{ schema: 2, mode: "delta", cards: [card("n")], after: { "s:n": "s:a" }, order_hash: orderHash(order), cursor: "c1.b" }], { checkHash: false });
  assert.equal(moved.orderCheck, orderHash(order), "a moved card: the caller checks the new order");
});

test("field patches set, delete and resolve interned values on the card and its options; a misfit asks for the card", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a", { offer: offer("o1") }), family("F", ["b", "c"]), card("d")])]).state;
  const before = s0.catalog.products;
  const store = { id: "o9", kind: "discount", percent: 30 };
  const r = applyAnswers(s0, [{ schema: 2, mode: "delta", dict: { h1: store }, cursor: "c1.b",
    patches: [
      { f: ["price", "offer"], r: [["s:a", null, 90, "~"], ["f:F", "b", 80, { $: "h1" }, [["b", 80, { $: "h1" }], ["c", 81, "~"]]]] },
      { f: ["price"], r: [["s:d", "other", 1], ["s:missing", null, 5]] },
    ] }]);
  const [a, f, d] = r.state.catalog.products;
  assert.equal(a.price, 90);
  assert.equal("offer" in a, false);
  assert.equal(f.price, 80);
  assert.deepEqual(f.offer, store);
  assert.equal(f.options?.[0].price, 80);
  assert.deepEqual(f.options?.[0].offer, store);
  assert.equal(f.options?.[1].price, 81);
  assert.equal(d, before[2], "a row for another card id is not applied");
  assert.deepEqual(r.needCards.sort(), ["missing", "other"]);
});

test("the remaining lane patches offers on cards, options and the daily deals; stock patches options; others stay", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a", { offer: offer("o1", 5) }), family("F", ["b", "c"], { free_offer: offer("o2", 3) }), card("d")],
    { top: { ...top, daily_deals: { live: { id: "o3", remaining: 4, product_ids: ["a"] }, next: null } } })]).state;
  const [, , d] = s0.catalog.products;
  const r = applyAnswers(s0, [{ schema: 2, mode: "delta", remaining: { o1: 2, o2: 0, o3: -1 }, stock: { c: false }, cursor: "c1.b" }]);
  const [a, f, d2] = r.state.catalog.products;
  assert.equal((a.offer as { remaining: number }).remaining, 2);
  assert.equal((f.free_offer as { remaining: number }).remaining, 0);
  assert.equal(f.options?.[1].available, false);
  assert.equal(f.options?.[0].available, true);
  assert.equal(d2, d, "a card the lanes do not touch keeps its object");
  assert.equal((r.state.catalog.daily_deals as { live: { remaining: number } }).live.remaining, 0, "clamped at 0");
});

test("top replaces the top-level keys, top_patch only the keys it names; price guidance re-flags open profits", () => {
  const guidance = { revision: 1, enabled: true, bands: [], skip: [], categories: [], open: ["a"] };
  const s0 = applyAnswers(emptyState(), [full([card("a"), card("b")], { top: { ...top, price_guidance: guidance } })]).state;
  assert.equal(s0.catalog.products[0].open_profit, true);
  assert.equal(s0.catalog.products[1].open_profit, false);
  const r = applyAnswers(s0, [{ schema: 2, mode: "delta", top_patch: { price_guidance: { ...guidance, open: ["b"] } }, cursor: "c1.b" }]);
  assert.deepEqual(r.state.catalog.categories, top.categories, "keys the patch does not name stay");
  assert.equal(r.state.catalog.products[0].open_profit, false);
  assert.equal(r.state.catalog.products[1].open_profit, true);
  const none = applyAnswers(r.state, [{ schema: 2, mode: "delta", top: { ...top }, cursor: "c1.c" }]);
  assert.equal(none.state.catalog.price_guidance, undefined);
  assert.equal("open_profit" in none.state.catalog.products[1], false, "no open list: the flag goes as in a full read");
});

test("the labels lane: all replaces, set and del change, multi_provinces only with all", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a")], { labels: { checked_at: "t1", all: true, dict: { k1: { state: "immediate" } }, set: { a: "k1", b: "k1" }, multi_provinces: ["p1"] } })]).state;
  assert.deepEqual(s0.labels, { checked_at: "t1", products: { a: { state: "immediate" }, b: { state: "immediate" } }, multi_provinces: ["p1"] });
  const r = applyAnswers(s0, [{ schema: 2, mode: "delta", cursor: "c1.b", labels: { checked_at: "t2", all: false, dict: { k2: { state: "hidden" } }, set: { b: "k2" }, del: ["a"] } }]);
  assert.deepEqual(r.state.labels, { checked_at: "t2", products: { b: { state: "hidden" } }, multi_provinces: ["p1"] });
  assert.equal(r.state.catalog, s0.catalog, "labels alone leave the catalogue object");
  assert.equal(r.changed, true);
});

test("a restored catalogue becomes a state whose cards keep their objects", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), family("F", ["b"])])]).state;
  const restored = stateFromCatalog(s0.catalog, "c1.a", s0.labels);
  assert.deepEqual(restored.order, ["s:a", "f:F"]);
  assert.equal(restored.catalog, s0.catalog);
  assert.equal(restored.byKey.get("f:F"), s0.catalog.products[1]);
  const r = applyAnswers(restored, [{ schema: 2, mode: "delta", cursor: "c1.b" }]);
  assert.equal(r.state.catalog, s0.catalog);
});

// A wide event's wait answer (applyNarrow): a card she lacks waits for the answer that ends the wait. A product that
// changed key in that answer (it joined or left a family) must not vanish meanwhile: the card that would drop it stays
// as it was until the answer that ends the wait (verifier, round 3: a re-keyed product was gone for the whole wait).
const products = (s: { catalog: { products: Product[] } }) =>
  [...new Set(s.catalog.products.flatMap((p) => [p.id, ...(p.options ?? []).map((o) => o.id)]))].sort();
test("a wait answer never drops a product that joined a family: its old card stays until the wait ends", () => {
  const s0 = applyAnswers(emptyState(), [full([card("x"), card("y"), card("h")])]).state;
  // x joins family F (a new card f:F she does not hold, and s:x removed); h is hidden (removed with no card anywhere).
  const r = applyNarrow(s0, [{ schema: 2, mode: "wait", retry_ms: 2000, cards: [family("F", ["x", "z"])], removed: ["s:x", "s:h"] }]);
  assert.deepEqual(products(r.state), ["x", "y"], "x stays (its old card), the hidden h goes at once");
  assert.equal(r.state.byKey.get("s:x"), s0.byKey.get("s:x"), "the old card, untouched");
  assert.equal(r.state.byKey.has("f:F"), false, "the family card she lacks still waits for its place");
  assert.equal(r.state.cursor, s0.cursor);
});

test("a wait answer never drops a product that left a family: the family card she holds stays until the wait ends", () => {
  const s0 = applyAnswers(emptyState(), [full([family("F", ["x", "y"]), family("G", ["w"]), card("a")])]).state;
  // x leaves F (F comes back without it, and a new card s:x she does not hold); w leaves G, the family is gone (f:G removed).
  const r = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [family("F", ["y"]), card("x"), card("w"), card("a", { price: 7 })], removed: ["f:G"] }]);
  assert.deepEqual(products(r.state), ["a", "w", "x", "y"], "no product the server still offers disappears");
  // F is replaced at once (its other options as the server sends them now) and keeps x, as it was, until the wait ends.
  const F = r.state.byKey.get("f:F")!;
  assert.deepEqual(F.options?.map((o) => o.id), ["y", "x"]);
  assert.deepEqual(F.options?.[0], family("F", ["y"]).options?.[0], "y as the answer sends it");
  assert.equal(F.options?.[1], s0.byKey.get("f:F")!.options?.[0], "x's option object, untouched");
  assert.equal(r.state.byKey.get("f:G"), s0.byKey.get("f:G"), "G's only product waits in it: the card as it was");
  assert.equal(r.state.byKey.get("s:a")?.price, 7, "a card she holds that drops nothing is replaced in place");
  // A held family card that only loses a hidden option is replaced at once.
  const hidden = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [family("F", ["y"])] }]);
  assert.deepEqual(products(hidden.state), ["a", "w", "y"]);
});

// Review of the app (acceptance round 5): the strand rule kept the whole held card, so a sibling's hide or price change
// waited for the whole wait. The card is now replaced at once and keeps only the product that waits for its new card.
const optionPrices = (s: { catalog: { products: Product[] } }) =>
  s.catalog.products.flatMap((p) => (p.options?.length ? p.options : [p]).map((o) => o.id + "=" + o.price));
const priced = (fam: string, rows: [string, number][]): Card => {
  const f = family(fam, rows.map(([id]) => id));
  return { ...f, price: rows[0][1], options: f.options!.map((o, i) => ({ ...o, price: rows[i][1] })) } as Card;
};
test("a wait answer that re-keys one product of a family applies the sibling's hide and price at once, with no product lost or doubled", () => {
  const s0 = applyAnswers(emptyState(), [full([priced("F", [["x", 10], ["y", 20], ["z", 30]]), card("s1", { price: 5 })])]).state;
  // y is hidden, z repriced, and x joins a new family G she lacks, all in one wait answer.
  const F2 = priced("F", [["z", 99]]), G = priced("G", [["x", 10], ["w", 40]]);
  const r = applyNarrow(s0, [{ schema: 2, mode: "wait", retry_ms: 2000, cards: [F2, G] }]);
  assert.deepEqual(optionPrices(r.state), ["z=99", "x=10", "s1=5"], "y gone and z at 99 now; x kept once, in F, until G has its place");
  assert.equal(r.state.byKey.has("f:G"), false);
  assert.equal(r.state.byKey.get("f:F")!.id, "z", "the card is the server's new F");
  assert.equal(r.changed, true);
  // The answer that ends the wait: F without x, G after F. Every product once.
  const end = applyAnswers(r.state, [{ schema: 2, mode: "delta", cursor: "c1.b", cards: [F2, G], after: { "f:G": "f:F" } }]);
  assert.deepEqual(optionPrices(end.state), ["z=99", "x=10", "w=40", "s1=5"]);
  assert.equal(end.needsOrder, false);
});

test("a family removed in a wait answer keeps only the product that waits for its new card; a hidden sibling goes at once", () => {
  for (const ids of [["w", "v"], ["v", "w"]]) {
    const s0 = applyAnswers(emptyState(), [full([family("G", ids), card("a")])]).state;
    // The family dissolves: w becomes a single product she lacks (s:w), v is hidden.
    const r = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [card("w")], removed: ["f:G"] }]);
    assert.deepEqual(products(r.state), ["a", "w"], "v hidden at once, w kept until s:w has its place");
    const G = r.state.byKey.get("f:G")!;
    assert.deepEqual(G.options?.map((o) => o.id), ["w"]);
    assert.equal(G.id, "w", "the card is its first remaining product's, as the server builds a family card");
    const end = applyAnswers(r.state, [{ schema: 2, mode: "delta", cursor: "c1.b", cards: [card("w")], removed: ["f:G"], after: { "s:w": "s:a" } }]);
    assert.deepEqual(products(end.state), ["a", "w"]);
    assert.equal(end.state.byKey.has("f:G"), false);
  }
});

// Review of the app (acceptance round 5): each identical wait retry rebuilt the catalogue (a new object, a copied map of
// 4,600 cards and `changed`), so the storefront re-rendered every 2-3 s for up to five minutes.
test("an answer that carries nothing new keeps the very same catalogue, cards, top-level keys and labels", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), family("F", ["x", "y"]), card("b", { offer: offer("o1", 3) })],
    { labels: { all: true, dict: { k1: { label: "available" } }, set: { a: "k1" } } })]).state;
  const wait = (): SyncAnswer => JSON.parse(JSON.stringify({ schema: 2, mode: "wait", retry_ms: 2000,
    cards: [card("a", { price: 7 }), family("G", ["x", "n"])], patches: [{ f: ["price"], r: [["s:b", "b", 9]] }],
    removed: ["s:gone"], top, remaining: { o1: 2 }, stock: { y: false },
    labels: { dict: { k2: { label: "out" } }, set: { a: "k2" } } }));
  const first = applyNarrow(s0, [wait()]);
  assert.equal(first.changed, true);
  const again = applyNarrow(first.state, [wait()]);
  assert.equal(again.changed, false, "the same answer again changes nothing");
  assert.equal(again.state.catalog, first.state.catalog, "the very same catalogue object: no re-render");
  assert.equal(again.state.byKey, first.state.byKey);
  assert.equal(again.state.labels, first.state.labels);
  assert.equal(again.state.top, first.state.top);
  // Outside a wait the deep comparison is not run (review of round 5: it made every wide delta dearer on Hermes): what a
  // delta re-sends replaces her copy, equal, and the cards it does not name keep their objects.
  const delta = applyAnswers(again.state, [{ schema: 2, mode: "delta", cursor: "c1.c", cards: [JSON.parse(JSON.stringify(again.state.byKey.get("s:a")))] }]);
  assert.notEqual(delta.state.byKey.get("s:a"), again.state.byKey.get("s:a"), "no deep comparison of the cards of a delta");
  assert.deepEqual(delta.state.catalog, again.state.catalog);
  assert.equal(delta.state.byKey.get("s:b"), again.state.byKey.get("s:b"));
  assert.equal(delta.state.cursor, "c1.c");
  // A real change still lands, and only on its own card.
  const priceChange = applyAnswers(delta.state, [{ schema: 2, mode: "delta", cursor: "c1.d", patches: [{ f: ["price"], r: [["s:b", "b", 8]] }] }]);
  assert.notEqual(priceChange.state.catalog, delta.state.catalog);
  assert.equal(priceChange.state.byKey.get("s:a"), delta.state.byKey.get("s:a"));
  assert.equal(priceChange.state.byKey.get("s:b")?.price, 8);
});

// Review of round 5: the server builds the labels lane with `checked_at` = the time of the call, so every identical wait
// retry whose first page carries it counted as a change and re-rendered every availability label.
test("a wait retry whose labels differ only in checked_at changes nothing, and the time they were confirmed moves", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a")], { labels: { all: true, checked_at: "2026-12-21T09:00:00Z", dict: { k1: { label: "available" } }, set: { a: "k1" } } })]).state;
  const wait = (checked_at: string, label = "out"): SyncAnswer => ({ schema: 2, mode: "wait", labels: { checked_at, dict: { k2: { label } }, set: { a: "k2" }, del: [] } });
  const first = applyNarrow(s0, [wait("2026-12-21T09:00:02Z")]);
  assert.equal(first.changed, true);
  const again = applyNarrow(first.state, [wait("2026-12-21T09:00:04Z")]);
  assert.equal(again.changed, false);
  assert.equal(again.state.labels, first.state.labels, "the very same labels: no label is drawn again");
  assert.equal(again.state.labels!.checked_at, "2026-12-21T09:00:04Z", "confirmed by the retry");
  const flip = applyNarrow(again.state, [wait("2026-12-21T09:00:06Z", "low")]);
  assert.equal(flip.changed, true);
  assert.notEqual(flip.state.labels, again.state.labels);
  // Outside a wait, a lane is new labels, as before.
  const delta = applyAnswers(flip.state, [{ ...wait("2026-12-21T09:00:08Z", "low"), mode: "delta", cursor: "c1.b" }]);
  assert.equal(delta.changed, true);
  assert.equal(delta.state.labels!.checked_at, "2026-12-21T09:00:08Z");
});

// Random answer sequences through both merges: the app's catalogue must equal the reference client's assembly.
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }
// Acceptance, 22 December 2026: a product hidden and shown again during a store-wide event stayed missing until the event
// ended, since its card had nowhere to go. The wait answer now names the nearest cards before it (`place`).
test("a wait answer places a card she lacks after the nearest card before it that she holds: hidden then shown is back at once", () => {
  const s0 = applyAnswers(emptyState(), [full(["a", "b", "c", "d"].map((id) => card(id)))]).state;
  const hidden = applyNarrow(s0, [{ schema: 2, mode: "wait", removed: ["s:c"] }]).state;
  assert.deepEqual(hidden.order, ["s:a", "s:b", "s:d"]);
  // `s:n` is a card the event itself will bring: not on her screen yet, so the one before it is taken.
  const back: SyncAnswer = { schema: 2, mode: "wait", cards: [card("c", { price: 90 })], place: { "s:c": ["s:n", "s:b", "s:a", null] } };
  const r = applyNarrow(hidden, [back]);
  assert.deepEqual(r.state.order, s0.order);
  assert.deepEqual(r.state.catalog.products.map((p) => [p.id, p.price]), [["a", 100], ["b", 100], ["c", 90], ["d", 100]]);
  assert.equal(r.state.cursor, "c1.a", "her cursor stays");
  assert.deepEqual([r.needsOrder, r.needCards], [false, []], "nothing is asked");
  assert.equal(r.state.catalog.products[0], s0.catalog.products[0], "the others keep their objects");
  const again = applyNarrow(r.state, [back]);
  assert.equal(again.state.catalog, r.state.catalog, "sent again by the next retry: nothing is drawn again");
  assert.equal(again.changed, false);
  const first = applyNarrow(applyNarrow(s0, [{ schema: 2, mode: "wait", removed: ["s:a"] }]).state,
    [{ schema: 2, mode: "wait", cards: [card("a")], place: { "s:a": [null] } }]);
  assert.deepEqual(first.state.order, s0.order, "the first card of the catalogue");
});

test("a wait answer with several cards to place keeps the server's order; one with no known neighbour waits, as from an earlier server", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), card("k"), card("z")])]).state;
  const cards = ["d", "c", "b", "y"].map((id) => card(id));
  const place = { "s:b": ["s:a", null], "s:c": ["s:b", "s:a", null], "s:d": ["s:c", "s:b", "s:a", null], "s:y": ["s:x1", "s:x2", "s:x3", "s:x4", "s:x5"] };
  const r = applyNarrow(s0, [{ schema: 2, mode: "wait", cards, place }]);
  assert.deepEqual(r.state.order, ["s:a", "s:b", "s:c", "s:d", "s:k", "s:z"]);
  // A ready page sent the same card before the page that waits: it is there once.
  const twice = applyNarrow(s0, [{ schema: 2, mode: "delta", cards: [card("b")], after: { "s:b": "s:a" } }, { schema: 2, mode: "wait", cards, place }]);
  assert.deepEqual(twice.state.order, r.state.order);
  // A card before it that this very answer removes is no neighbour.
  const gone = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [card("m")], removed: ["s:k"], place: { "s:m": ["s:k", "s:a", null] } }]);
  assert.deepEqual(gone.state.order, ["s:a", "s:m", "s:z"]);
  // Renamed: it moves, and what follows it goes after it.
  const moved = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [card("z", { name: "أول" }), card("n")], place: { "s:z": [null], "s:n": ["s:z", null] } }]);
  assert.deepEqual(moved.state.order, ["s:z", "s:n", "s:a", "s:k"]);
  const old = applyNarrow(s0, [{ schema: 2, mode: "wait", cards }]);
  assert.equal(old.state.catalog, s0.catalog, "no place (an earlier server): they wait for the end of the event");
});

// Second review of the catch-up: thousands of products published together during a store-wide event come in one answer,
// each after the one before it, and following those neighbours one inside the other ran out of stack.
test("thousands of neighbouring cards in one wait answer all find their places, whatever their order", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), card("z")])]).state;
  const keys = Array.from({ length: 6_000 }, (_, i) => "p" + String(i).padStart(5, "0"));
  const place = Object.fromEntries(keys.map((id, i) => ["s:" + id, [i ? "s:" + keys[i - 1] : "s:a", null]]));
  for (const ids of [[...keys].reverse(), keys]) {
    const r = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: ids.map((id) => card(id)), place }]);
    assert.deepEqual(r.state.order, ["s:a", ...keys.map((id) => "s:" + id), "s:z"]);
  }
  // Two that name each other, and nothing she holds: neither has a place, and nothing hangs.
  const loop = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [card("x"), card("y")], place: { "s:x": ["s:y"], "s:y": ["s:x"] } }]);
  assert.deepEqual(loop.state.order, s0.order);
});

test("a wait answer that places a product's new card replaces the old one at once, with no product lost or doubled", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), card("x"), family("G", ["m", "n"])])]).state;
  const r = applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [family("G", ["n"]), family("F", ["x", "m"])], removed: ["s:x"],
    place: { "f:F": ["s:a", null], "f:G": ["f:F", "s:a", null] } }]);
  assert.deepEqual(r.state.order, ["s:a", "f:F", "f:G"]);
  const ids = r.state.catalog.products.flatMap((p) => p.options?.map((o) => o.id) ?? [p.id]);
  assert.deepEqual(ids, ["a", "x", "m", "n"]);
});

// Review of 22 December 2026: the server sent whole cards for the products an offer, a price or a margin may have shown
// again, the same 100 on every retry. It now sends their fields, and the app asks the cards it lacks by name.
test("a wait answer names the cards she lacks, each until it comes or goes", () => {
  const s0 = applyAnswers(emptyState(), [full([card("a"), family("G", ["m", "n"]), card("z")])]).state;
  const rows = (...keys: string[]) => [{ f: ["price"], r: keys.map((k) => [k, k.slice(2), 5]) }];
  const first = applyNarrow(s0, [{ schema: 2, mode: "wait", patches: rows("s:a", "s:q", "s:b"), cards: [card("c")] }]);
  assert.deepEqual(first.missing, ["s:c", "s:q", "s:b"], "a card with no place, and patches of cards she does not hold");
  assert.equal(first.stranded, false);
  const wait = { page: 0, from: s0, missing: first.missing };
  // One comes with its place, one is hidden again, one is not named: still missing.
  const next = applyNarrow({ ...first.state, wait }, [{ schema: 2, mode: "wait", cards: [card("q")], place: { "s:q": ["s:a", null] }, removed: ["s:c"] }]);
  assert.deepEqual(next.missing, ["s:b"]);
  assert.deepEqual(next.state.order, ["s:a", "s:q", "f:G", "s:z"]);
  // Her own card with other options: the whole card is needed; a patch that fits settles it.
  const other = applyNarrow(s0, [{ schema: 2, mode: "wait", patches: [{ f: ["price"], r: [["f:G", "m", 5, [["m", 5]]]] }] }]);
  assert.deepEqual(other.missing, ["f:G"]);
  const fits = applyNarrow({ ...s0, wait: { page: 0, from: s0, missing: ["f:G"] } }, [{ schema: 2, mode: "wait", patches: [{ f: ["price"], r: [["f:G", "m", 5, [["m", 5], ["n", 5]]]] }] }]);
  assert.deepEqual(fits.missing, []);
  // Only the wait answer names them: what a ready page's event shows comes with the end of the event.
  const page = applyNarrow(s0, [{ schema: 2, mode: "delta", patches: rows("s:event") }, { schema: 2, mode: "wait", patches: rows("s:q") }]);
  assert.deepEqual(page.missing, ["s:q"]);
  // A product kept in its old card until its new one has a place: that old card's change must be sent again.
  assert.equal(applyNarrow(s0, [{ schema: 2, mode: "wait", cards: [family("F", ["a"])], removed: ["s:a"] }]).stranded, true);
});

test("random answer sequences: the app's merge equals the server tests' reference client", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const random = rng(seed);
    const pick = <T,>(xs: T[]) => xs[Math.floor(random() * xs.length)];
    let n = 0;
    const fresh = (): Card => (random() < 0.3 ? family("F" + ++n, ["p" + n + "x", "p" + n + "y"]) : card("p" + ++n, { offer: random() < 0.5 ? offer("o" + (n % 4), 9) : null }));
    const start = Array.from({ length: 12 }, fresh);
    let mine = applyAnswers(emptyState(), [full(start)]).state;
    let theirs = reference.applyAnswers(reference.empty(), [full(start)]).state;
    for (let step = 0; step < 25; step++) {
      const held = [...mine.byKey.values()] as Card[];
      const order = [...mine.order];
      const answer: SyncAnswer = { schema: 2, mode: "delta", cursor: "c1." + step };
      const kind = random();
      if (kind < 0.25 && held.length) {
        const k = gkey(pick(held));
        answer.removed = [k];
        order.splice(order.indexOf(k), 1);
        answer.order_hash = orderHash(order);
      } else if (kind < 0.5) {
        const c = fresh();
        const k = gkey(c);
        const prev = order.length && random() < 0.8 ? pick(order) : null;
        order.splice(prev === null ? 0 : order.indexOf(prev) + 1, 0, k);
        answer.cards = [c];
        answer.after = { [k]: prev };
        answer.order_hash = orderHash(order);
      } else if (kind < 0.75 && held.length) {
        const c = pick(held);
        const opts = c.options as Card[] | undefined;
        answer.dict = { h: offer("o7", 3) };
        answer.patches = [{ f: ["price", "offer"], r: [[gkey(c), c.id, Math.round(random() * 100), random() < 0.5 ? "~" : { $: "h" },
          ...(opts ? [opts.map((o) => [o.id, 5, "~"])] : [])]] }];
      } else {
        answer.remaining = { ["o" + Math.floor(random() * 4)]: Math.floor(random() * 5) };
        const option = held.flatMap((c) => (c.options as Card[] | undefined) ?? [])[0];
        if (option) answer.stock = { [option.id]: random() < 0.5 };
        if (random() < 0.3) answer.top_patch = { categories: [{ id: "c" + step, name: "ف" }] };
      }
      const a = applyAnswers(mine, [answer]);
      const b = reference.applyAnswers(theirs, [answer]);
      // The reference client on this branch predates §21.1 (top_patch): the patch is merged into its top by hand.
      if (answer.top_patch) b.state.top = { ...b.state.top, ...answer.top_patch };
      assert.equal(a.needsOrder, b.needsOrder, `seed ${seed} step ${step}: needsOrder`);
      assert.deepEqual([...a.needCards].sort(), [...b.needCards].sort(), `seed ${seed} step ${step}: needCards`);
      mine = a.state;
      theirs = b.state;
      assert.deepEqual(JSON.parse(JSON.stringify(mine.catalog)), JSON.parse(JSON.stringify(reference.assemble(theirs))), `seed ${seed} step ${step}`);
    }
  }
});
