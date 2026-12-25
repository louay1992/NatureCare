// No message, button or figure of this app depends on an animation to be seen (docs/entering-animations.ar.md): nothing
// enters through Reanimated's `entering`, an entrance written by hand goes through the kit's landRun, and those that carry
// a result or an action run here with their animation lost.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entrancesIn } from "../../../packages/naturecare-ui/testing/enteringRule.ts";
import { endsIn } from "../../../packages/naturecare-ui/testing/endRule.ts";
import { playsIn, stale, unreviewed, type Reviewed } from "../../../packages/naturecare-ui/testing/handRule.ts";
import { endsReadable, nothing, type Kit, type Scene } from "../../../packages/naturecare-ui/testing/lostAnimation.ts";

const customer = "apps/customer/src/";
/** Reviewed: file, the function, the value, how many plays, and why it may stay plain. */
const reviewed: Reviewed[] = [
  [customer + "screens/CheckoutScreen.tsx", "Summary", "dim", 1, "read all along: it never goes under 0.6"],
  [customer + "screens/ReorderScreen.tsx", "Comparison", "dim", 1, "read all along: it never goes under 0.6"],
  [customer + "PushNotice.tsx", "Bell", "breath", 2, "a wait: the bell breathing while the browser answers; the words beside it say so"],
];
const folders = ["apps/customer/src", "apps/customer/App.tsx"];
const all = playsIn(folders);

test("nothing enters through Reanimated's `entering`", () => {
  assert.deepEqual(entrancesIn(folders), [], "wrap it in the kit's Landing");
});

test("an entrance written by hand lands through the kit's landRun", () => {
  assert.deepEqual(unreviewed(all, reviewed), [], "hand it to landRun; only what carries no result, error, instruction or button may join the reviewed list, with its reason");
  assert.deepEqual(stale(all, reviewed), [], "the reviewed list says what is really there");
  assert.ok(all.filter((one) => one.landed).length >= 3, "and the scan really sees them");
});

test("what waits for an animation's end lands through the kit", () => {
  assert.deepEqual(unreviewed(endsIn(folders), []), [], "hand it to landRun, landFade or landTiming");
});

const scenes: Scene[] = [
  { name: "the cart and its button (CartSheet)", reads: ["السلة فارغة"],
    starts: (p, h) => { const cart = { cart: { lines: [] }, soldOut: [], changes: [] }, store = { products: [], offers: [], store: {} };
      const at = (open: boolean) => h(p.use<Kit>(customer + "CartSheet").CartSheet as never, { open, close: nothing, store, cart, openProduct: nothing } as never); p.show(at(false)); p.render(at(true)); } },
  { name: "what she took out and its way back (CartSheet)", reads: ["أزلنا منتجين من السلة", "تراجع"],
    starts: (p, h) => { const cart = { cart: { lines: [] }, soldOut: [], changes: [] }, store = { products: [], offers: [], store: {} };
      const at = (undo: unknown) => h(p.use<Kit>(customer + "CartSheet").CartSheet as never, { open: true, close: nothing, store, cart, undo, openProduct: nothing } as never);
      p.show(at(null)); p.render(at({ text: "أزلنا منتجين من السلة", back: nothing })); } },
  { name: "the bottom bar coming back (BottomBar)", reads: ["٢"],
    starts: (p, h) => { const at = (tab: string | null) => h(p.use<Kit>(customer + "BottomBar").BottomBar as never, { tab, open: nothing, count: 2 } as never); p.show(at(null)); p.render(at("home")); } },
  { name: "a product's picture (Picture)", reads: ["صورة المنتج"],
    starts: (p, h) => { p.show(h(p.use<Kit>(customer + "ui").Picture as never, { uri: "https://example.test/a.jpg", label: "صورة المنتج", style: {} } as never)); p.fire("onLoad"); } },
  { name: "the lines of «أعد الطلب» (Comparison)", reads: ["ارتفع السعر", "لم يعد في المعرض"],
    starts: (p, h) => { const place = { id: "a", name: "المزة", province_id: "p", province: "دمشق" }, line = { product_id: "x", name: "كريم الورد", qty: 2, then_unit_price: 115, then_line_total: 230 };
      const missing = { ...line, product_id: "y", name: "زيت", change: "missing", reason: "not_in_store" };
      const answer = { status: "ok", order: { order_no: 8, created_at: "2026-12-16T10:00:00Z" }, lines: [{ ...line, now_unit_price: 119, now_line_total: 238, change: "up" }, missing], missing: [missing],
        area: { then: place, now: place, changed: false }, store: { name: "معرض رنا", code: "RANA25", changed: false }, delivery: { then: "street", now: "street" },
        totals: { then_total: 288, now_total: 245, then_items: 288, now_items: 238, then_delivery: 0, now_delivery: 7 }, quote: { status: "ok", lines: [], total: 245 } };
      p.show(h(p.use<Kit>(customer + "screens/ReorderScreen").ReorderScreen as never, { state: { phase: "ready", answer, pricing: false, error: null }, placed: null, retry: nothing,
        back: nothing, chooseArea: nothing, confirm: nothing, toCart: nothing, openOrder: nothing, openOrders: nothing, signIn: nothing, shop: nothing } as never)); } },
];
endsReadable(scenes);
