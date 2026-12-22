// No message, button or figure of this app depends on an animation to be seen (docs/entering-animations.ar.md): nothing
// enters through Reanimated's `entering`, an entrance written by hand goes through the kit's landRun, and those that carry
// a result or an action run here with their animation lost.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entrancesIn } from "../../../packages/naturecare-ui/testing/enteringRule.ts";
import { endsIn } from "../../../packages/naturecare-ui/testing/endRule.ts";
import { playsIn, stale, unreviewed, type Reviewed } from "../../../packages/naturecare-ui/testing/handRule.ts";
import { endsReadable, nothing, text, type Kit, type Scene } from "../../../packages/naturecare-ui/testing/lostAnimation.ts";

const customer = "apps/customer/src/";
/** Reviewed: file, the function, the value, how many plays, and why it may stay plain. */
const reviewed: Reviewed[] = [
  [customer + "screens/CheckoutScreen.tsx", "Summary", "dim", 1, "read all along: it never goes under 0.6"],
];
const folders = ["apps/customer/src", "apps/customer/App.tsx"];
const all = playsIn(folders);

test("nothing enters through Reanimated's `entering`", () => {
  assert.deepEqual(entrancesIn(folders), [], "wrap it in the kit's Landing");
});

test("an entrance written by hand lands through the kit's landRun", () => {
  assert.deepEqual(unreviewed(all, reviewed), [], "hand it to landRun; only what carries no result, error, instruction or button may join the reviewed list, with its reason");
  assert.deepEqual(stale(all, reviewed), [], "the reviewed list says what is really there");
  assert.ok(all.filter((one) => one.landed).length >= 5, "and the scan really sees them");
});

test("what waits for an animation's end lands through the kit", () => {
  assert.deepEqual(unreviewed(endsIn(folders), []), [], "hand it to landRun, landFade or landTiming");
});

const scenes: Scene[] = [
  { name: "the cart and its button (CartSheet)", reads: ["السلة فارغة"],
    starts: (p, h) => { const cart = { cart: { lines: [] }, soldOut: [], changes: [] }, store = { products: [], offers: [], store: {} };
      const at = (open: boolean) => h(p.use<Kit>(customer + "CartSheet").CartSheet as never, { open, close: nothing, store, cart, openProduct: nothing } as never); p.show(at(false)); p.render(at(true)); } },
  { name: "a form's sheet (Sheet)", reads: ["رقم الهاتف"],
    starts: (p, h) => { const at = (open: boolean) => h(p.use<Kit>(customer + "form").Sheet as never, { open, close: nothing, title: "الدخول" } as never, text(p, "رقم الهاتف")); p.show(at(false)); p.render(at(true)); } },
  { name: "the way to the cart (CartBar)", reads: ["cart-bar"],
    starts: (p, h) => { p.show(h(p.use<Kit>(customer + "screens/StoreScreen").CartBar as never, { count: 2, total: 100, rise: true, onPress: nothing } as never)); p.layout(76); } },
  { name: "a product's picture (Picture)", reads: ["صورة المنتج"],
    starts: (p, h) => { p.show(h(p.use<Kit>(customer + "ui").Picture as never, { uri: "https://example.test/a.jpg", label: "صورة المنتج", style: {} } as never)); p.fire("onLoad"); } },
];
endsReadable(scenes);
