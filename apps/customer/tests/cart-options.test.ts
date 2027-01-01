import assert from "node:assert/strict";
import test from "node:test";
import { cartReducer, emptyCart, lineFor, lineKey, type Cart } from "../src/cart.ts";
import { cartSummary, planSwitch, switchAction } from "../src/cartOptions.ts";
import { store, ROSE } from "./fixture.ts";

function basket() {
  const shop = store(), [rose, oil] = shop.products;
  rose.options[1].available = true;
  rose.options[1].media = [{ kind: "image", url: "https://img/pink.jpg" }];
  rose.max_order_qty = 5;
  const red = lineFor(shop, rose, "red", 2)!, pink = lineFor(shop, rose, "pink", 3)!;
  const cart: Cart = { ...emptyCart(shop.store.code, 1), lines: [red, lineFor(shop, oil, null)!, pink] };
  return { shop, rose, cart, red, pink };
}

test("changing colour previews a merge before one atomic change, restoring prices, quantities and positions on undo", () => {
  const { shop, cart, red, pink } = basket();
  const result = planSwitch(cart, shop, lineKey(red), "pink", 2);
  assert.ok("plan" in result);
  const { plan } = result;
  assert.equal(plan.existingQty, 3);
  assert.equal(plan.to.qty, 5);
  assert.equal(plan.to.price * plan.to.qty, 600);
  assert.equal(cart.lines.length, 3);
  const switched = cartReducer(cart, switchAction(plan));
  assert.deepEqual(switched.lines, [cart.lines[1], { ...pink, qty: 5 }]);
  assert.deepEqual(cartReducer(switched, switchAction(plan, true, 3)), { ...cart, updated_at: 3 });
});

test("one option keeps the same position and gets its own price, name and image", () => {
  const { shop, cart, red } = basket();
  cart.lines.pop();
  const result = planSwitch(cart, shop, lineKey(red), "pink");
  assert.ok("plan" in result);
  assert.equal(result.plan.existingQty, 0);
  assert.deepEqual(result.plan.after.lines[0], {
    product_id: ROSE, option_id: "pink", qty: 2, price: 120, name: "كريم الورد", option: "وردي", image: "https://img/pink.jpg",
  });
});

test("over-limit merges, withdrawn options and missing lines change nothing", () => {
  const { shop, cart, red, rose } = basket();
  rose.max_order_qty = 4;
  assert.deepEqual(planSwitch(cart, shop, lineKey(red), "pink"), { error: "limit", qty: 5, max: 4 });
  rose.options[1].available = false;
  assert.deepEqual(planSwitch(cart, shop, lineKey(red), "pink"), { error: "unavailable" });
  assert.deepEqual(planSwitch(cart, shop, lineKey(red), "red"), { error: "unchanged" });
  assert.deepEqual(planSwitch(cart, shop, "unknown", "red"), { error: "unavailable" });
  assert.equal(red.qty, 2);
});

test("neither switch nor undo can overwrite a later edit or an order cleared in another tab", () => {
  const { shop, cart, red } = basket();
  const result = planSwitch(cart, shop, lineKey(red), "pink");
  assert.ok("plan" in result);
  const edited = cartReducer(cart, { type: "remove", key: lineKey(red) });
  assert.equal(cartReducer(edited, switchAction(result.plan)), edited);
  const placed = cartReducer(result.plan.after, { type: "clear" });
  assert.equal(cartReducer(placed, switchAction(result.plan, true)), placed);
});

test("a conflicting address excludes every affected option and its delivery offer without silently removing it", () => {
  const { shop, rose, cart, red, pink } = basket();
  rose.name += " / غير متوفر دمشق حمص";
  rose.deals = [{ id: "free", kind: "delivery", title: "توصيل مجاني" }];
  assert.equal(cartSummary(cart, [], shop, "دمشق").blocked.size, 0);
  rose.order_limit = 0;
  const summary = cartSummary(cart, [], shop, "دمشق");
  assert.deepEqual(summary.blocked, new Set([lineKey(red), lineKey(pink)]));
  assert.equal(summary.total, cart.lines[1].price);
  assert.equal(summary.free, false);
  assert.equal(summary.count.has(ROSE), false);
  assert.equal(cart.lines.length, 3);
  rose.order_limit = 3;
  const elsewhere = cartSummary(cart, [lineKey(pink)], shop, "حلب");
  assert.equal(elsewhere.blocked.size, 0);
  assert.equal(elsewhere.total, cart.lines[1].price + red.qty * red.price);
  assert.equal(elsewhere.count.get(ROSE), 2);
  assert.equal(elsewhere.free, true);
});
