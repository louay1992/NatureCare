import { test } from "node:test";
import assert from "node:assert/strict";
import { addRoutine, cartCount, cartReducer, changeText, cartTotal, emptyCart, lineFor, lineKey, nextOfferEnd, readCart, reconcile } from "../src/cart.ts";
import { OIL, ROSE, SOAP, store } from "./fixture.ts";

const s = store();
const byId = (id: string) => s.products.find((p) => p.id === id)!;

test("adding the same product and option adds to its line, up to the limit", () => {
  let cart = emptyCart("SARA25", 1);
  const oil = lineFor(s, byId(OIL), null)!;
  assert.equal(oil.price, 52.2, "her discount is in the line");
  cart = cartReducer(cart, { type: "add", line: oil, max: 3 }, 2);
  cart = cartReducer(cart, { type: "add", line: { ...oil, qty: 5 }, max: 3 }, 3);
  assert.equal(cart.lines.length, 1);
  assert.equal(cart.lines[0].qty, 3);
  const red = lineFor(s, byId(ROSE), "red")!;
  cart = cartReducer(cart, { type: "add", line: red, max: 20 }, 4);
  assert.equal(cartCount(cart), 4);
  assert.equal(cartTotal(cart), 3 * 52.2 + 115);
  cart = cartReducer(cart, { type: "set", key: lineKey(red), qty: 0, max: 20 }, 5);
  assert.equal(cart.lines.length, 1, "zero removes the line");
  assert.equal(lineFor(s, byId(ROSE), "nope"), null);
});

test("a saved cart comes back, and anything else starts empty", () => {
  const cart = cartReducer(emptyCart("SARA25", 1), { type: "add", line: lineFor(s, byId(OIL), null)!, max: 3 }, 2);
  assert.deepEqual(readCart(JSON.stringify(cart), "SARA25"), cart);
  for (const raw of [null, "", "{", "[]", JSON.stringify({ ...cart, v: 0 }), JSON.stringify({ ...cart, code: "OTHER1" })]) {
    assert.deepEqual(readCart(raw, "SARA25", 9).lines, [], String(raw));
  }
  const broken = { ...cart, lines: [...cart.lines, { product_id: 1, qty: "x" }] };
  assert.equal(readCart(JSON.stringify(broken), "SARA25").lines.length, 1, "a broken line is dropped, the rest kept");
});

test("the cart follows the store and says what changed", () => {
  let cart = emptyCart("SARA25", 1);
  for (const [id, opt, price] of [[OIL, null, 52.2], [ROSE, "pink", 120], [SOAP, null, 25], ["gone", null, 10]] as const) {
    cart = cartReducer(cart, { type: "add", line: { product_id: id, option_id: opt, qty: 1, price, name: "اسم" }, max: 20 }, 2);
  }
  cart = cartReducer(cart, { type: "set", key: `${OIL}:`, qty: 5, max: 20 }, 3);
  const { cart: next, changes, soldOut } = reconcile(cart, s, 4);
  assert.deepEqual(changes.map((c) => c.kind).sort(), ["capped", "price", "withdrawn"]);
  assert.deepEqual(soldOut, [`${ROSE}:pink`], "the sold-out option stays, marked");
  assert.equal(next.lines.find((l) => l.product_id === SOAP)!.price, 30);
  assert.equal(next.lines.find((l) => l.product_id === OIL)!.qty, 3);
  assert.equal(next.lines.length, 3);
  const quiet = reconcile(next, s, 5);
  assert.equal(quiet.changes.length, 0);
  assert.equal(quiet.cart, next, "nothing changed: the same cart, so nothing is saved again");
});

test("adding a routine adds each step on sale once and says what it left out", () => {
  const routine = s.routines[0];
  const first = addRoutine(emptyCart("SARA25"), s, routine);
  assert.deepEqual(first.added, ["صابونة الغار", "كريم الورد"]);
  assert.equal(first.cart.lines.find((l) => l.product_id === ROSE)!.option_id, "red", "the first option on sale");
  const again = addRoutine(first.cart, s, routine);
  assert.deepEqual(again.added, []);
  assert.equal(again.skipped.length, 2);
  assert.equal(again.cart.lines.length, 2, "nothing doubled");
  const soldOut = store({ products: s.products.map((p) => (p.id === SOAP ? { ...p, available: false } : p)) });
  assert.deepEqual(addRoutine(emptyCart("SARA25"), soldOut, routine).skipped, [{ name: "صابونة الغار", why: "نفد حالياً" }]);
});

test("a product hidden and shown again comes back to the cart with its count and option; one that stays away is let go", () => {
  let cart = emptyCart("SARA25", 1);
  cart = cartReducer(cart, { type: "add", line: lineFor(s, byId(ROSE), "red")!, max: 20 }, 2);
  cart = cartReducer(cart, { type: "set", key: `${ROSE}:red`, qty: 4, max: 20 }, 3);
  cart = cartReducer(cart, { type: "add", line: lineFor(s, byId(OIL), null)!, max: 20 }, 4);
  const without = { ...s, products: s.products.filter((p) => p.id !== ROSE) };
  const hidden = reconcile(cart, without, 1000);
  assert.deepEqual(hidden.changes.map((c) => c.kind), ["withdrawn"]);
  assert.deepEqual(hidden.cart.lines.map((l) => l.product_id), [OIL], "it is neither counted nor ordered meanwhile");
  const kept = readCart(JSON.stringify(hidden.cart), "SARA25");
  assert.deepEqual(kept, JSON.parse(JSON.stringify(hidden.cart)), "closing the page keeps it");
  assert.equal(reconcile(kept, without, 2000).cart, kept, "still away: nothing to say or save");
  const back = reconcile(kept, s, 3000);
  assert.deepEqual(back.changes.map((c) => [c.kind, c.name]), [["back", byId(ROSE).name]]);
  assert.deepEqual(back.cart.lines.map((l) => [l.product_id, l.option_id, l.qty]), [[OIL, null, 1], [ROSE, "red", 4]]);
  assert.equal(back.cart.aside, undefined);
  assert.match(changeText(back.changes[0], String), /عاد إلى المعرض/);
  // She added it again herself in the meantime: her new line stands.
  const again = reconcile({ ...kept, lines: [...kept.lines, { ...lineFor(s, byId(ROSE), "red")!, qty: 1 }] }, s, 3000);
  assert.deepEqual(again.cart.lines.map((l) => [l.product_id, l.qty]), [[OIL, 1], [ROSE, 1]]);
  assert.equal(reconcile(kept, s, 1000 + 8 * 86400_000).cart.lines.length, 1, "after a week it is forgotten");
  assert.equal(cartReducer(kept, { type: "clear" }).aside, undefined);
});

test("an offer that ended or changed is named, beside the new price or the free piece she no longer gets", () => {
  const offer = (o: object) => store({ offers: [{ id: "o1", product_id: OIL, ...o } as never] });
  const cut = { kind: "discount", discount_type: "percent", discount_value: 10, offer_price: 52.2 };
  const free = { kind: "bundle", buy_qty: 1 };
  const none = store({ offers: [] });
  const has = (from: typeof s) => cartReducer(emptyCart("SARA25", 1), { type: "add", line: lineFor(from, byId(OIL), null)!, max: 3 }, 2);
  const told = (from: typeof s, to: typeof s) => reconcile(has(from), to, 9).changes.map((c) => changeText(c, (n) => String(n)).replace(/[\u2066\u2069]/g, ""));
  assert.deepEqual(told(offer(cut), none), ["زيت الأرغان: انتهى الخصم، فصار السعر 58 بدل 52.2."]);
  assert.deepEqual(told(offer(free), none), ["زيت الأرغان: انتهى عرض «١+١»، ولم يعد معه شيء مجاني."]);
  const [other] = told(offer(free), offer({ kind: "gift", buy_qty: 1, gift_product_id: SOAP, gift_qty: 1 }));
  assert.match(other, /^زيت الأرغان: تغيّر العرض من «١\+١» إلى «/);
  assert.deepEqual(told(offer(free), offer(free)), []);
  assert.deepEqual(told(none, offer(free)), [], "an offer that starts takes nothing from her");
  // Told once, and an old cart that never wrote its offer down is not told a story.
  const after = reconcile(has(offer(free)), none, 9);
  assert.equal(reconcile(after.cart, none, 10).changes.length, 0);
  const { offer: _none, ...old } = has(offer(free)).lines[0];
  assert.deepEqual(reconcile({ ...emptyCart("SARA25", 1), lines: [old] }, none, 9).changes, []);
});

test("an offer that runs out while the page is open is found at its own hour", () => {
  const ends = (at: string | undefined) => store({ offers: [{ id: "o1", kind: "bundle", product_id: OIL, buy_qty: 1, ends_at: at }] });
  const now = Date.parse("2026-12-25T10:00:00Z");
  const cart = cartReducer(emptyCart("SARA25", 1), { type: "add", line: lineFor(ends(undefined), byId(OIL), null)!, max: 3 }, 2);
  assert.equal(nextOfferEnd(cart, ends("2026-12-25T10:05:00Z"), now), 5 * 60_000);
  assert.equal(nextOfferEnd(cart, ends("2026-12-25T09:00:00Z"), now), null, "over already");
  assert.equal(nextOfferEnd(cart, ends(undefined), now), null);
  assert.equal(nextOfferEnd(emptyCart("SARA25", 1), ends("2026-12-25T10:05:00Z"), now), null, "not in her cart");
});
