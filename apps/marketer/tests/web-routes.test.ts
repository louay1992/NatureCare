import assert from "node:assert/strict";
import test from "node:test";
import { cleanDeepLink, navDirection, readRoute, routeHref, routeToParam, type ShellRoute } from "../src/live/web/routes.ts";
import { notificationDestination } from "../src/live/storefront/notificationDestination.ts";

const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const RECEIPT = "11111111-2222-4333-8444-555555555555";
const home: ShellRoute = { tab: "home", productsView: "home", layers: [] };

test("the root writes no screen into the address", () => {
  assert.equal(routeToParam(home), "");
  assert.equal(routeHref("https://web.nature-care.net/?s=orders", home), "/");
  assert.equal(routeHref("https://web.nature-care.net/marketer/?x=1&s=orders#top", home), "/marketer/?x=1#top");
  assert.equal(routeHref("https://web.nature-care.net/marketer.html?order=6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b&x=1", home), "/marketer.html?x=1");
});

test("a route round-trips through the address, readable and private", () => {
  const route: ShellRoute = { tab: "orders", productsView: "home", layers: [{ k: "order", id: ORDER }, { k: "customers", details: "0933111222" }] };
  const param = routeToParam(route);
  assert.equal(param, "orders/order:" + ORDER + "/customers");
  // A customer's phone (the details key) never reaches the address or the browser history.
  assert.ok(!param.includes("0933"));
  assert.equal(routeHref("https://web.nature-care.net/", route), "/?s=orders/order:" + ORDER + "/customers");
  assert.deepEqual(readRoute("?s=" + param, { walletLocked: false }), { tab: "orders", productsView: "home", layers: [{ k: "order", id: ORDER }, { k: "customers" }] });
});

test("every restorable screen reads back as the shell opens it", () => {
  const cases: [string, ShellRoute][] = [
    ["products:catalog", { tab: "products", productsView: "catalog", layers: [] }],
    ["products:directory/product:p-12", { tab: "products", productsView: "directory", layers: [{ k: "product", id: "p-12" }] }],
    ["account/wallet:pickups", { tab: "account", productsView: "home", layers: [{ k: "wallet", view: "pickups" }] }],
    ["account/wallet:statement/invest:hub", { tab: "account", productsView: "home", layers: [{ k: "wallet", view: "statement" }, { k: "invest", route: { k: "hub" } }] }],
    ["account/programme/ads", { tab: "account", productsView: "home", layers: [{ k: "programme" }, { k: "ads" }] }],
    ["account/personalShop:history", { tab: "account", productsView: "home", layers: [{ k: "personalShop", view: "history" }] }],
    ["home/offers/activity", { tab: "home", productsView: "home", layers: [{ k: "offers" }, { k: "activity" }] }],
    ["account/settings", { tab: "account", productsView: "home", layers: [{ k: "settings" }] }],
    ["home/cart", { tab: "home", productsView: "home", layers: [{ k: "cart" }] }],
  ];
  for (const [param, route] of cases) {
    assert.deepEqual(readRoute("?s=" + param, { walletLocked: false }), route, param);
    assert.equal(routeToParam(route), param);
  }
});

test("the address is written for what is on screen, not for transient state", () => {
  // The receipt a link opened, the wallet entry of a transfer receipt and the club's focus are not kept: a reload opens
  // the list or the section, never a stale receipt or a replayed celebration.
  const route: ShellRoute = { tab: "account", productsView: "home", layers: [
    { k: "wallet", view: "pickups", receipt: RECEIPT },
    { k: "invest", route: { k: "transferReceipt", id: RECEIPT }, from: "wallet" },
    { k: "programme", focus: { tab: "rewards", section: "level", celebrate: 2, at: 1 }, via: "portal" },
  ] };
  assert.equal(routeToParam(route), "account/wallet:pickups/invest:hub/programme");
  // The products view only means something on the products tab.
  assert.equal(routeToParam({ tab: "orders", productsView: "catalog", layers: [] }), "orders");
});

test("a checkout restores as the cart it came from, and a reload never lands on a sent order's confirmation", () => {
  assert.equal(routeToParam({ tab: "orders", productsView: "home", layers: [{ k: "cart" }, { k: "checkout" }] }), "orders/cart/checkout");
  assert.deepEqual(readRoute("?s=orders/cart/checkout", { walletLocked: false })?.layers, [{ k: "cart" }]);
});

test("the wallet lock keeps every money screen behind the device check on a reload", () => {
  assert.deepEqual(readRoute("?s=account/wallet:pickups/order:" + ORDER, { walletLocked: true }), { tab: "account", productsView: "home", layers: [] });
  assert.deepEqual(readRoute("?s=account/programme/ads", { walletLocked: true })?.layers, [{ k: "programme" }]);
  assert.deepEqual(readRoute("?s=account/programme/invest:hub", { walletLocked: true })?.layers, [{ k: "programme" }]);
});

test("a damaged or foreign address opens what it can and nothing else", () => {
  assert.equal(readRoute("", { walletLocked: false }), null);
  assert.equal(readRoute("?order=" + ORDER, { walletLocked: false }), null);
  assert.equal(readRoute("?s=nowhere/order:" + ORDER, { walletLocked: false }), null);
  // Stops at the first segment it does not know: no screen is ever guessed.
  assert.deepEqual(readRoute("?s=orders/order:not-a-uuid/settings", { walletLocked: false })?.layers, []);
  assert.deepEqual(readRoute("?s=orders/settings/script:alert(1)/offers", { walletLocked: false })?.layers, [{ k: "settings" }]);
  assert.deepEqual(readRoute("?s=home/product:" + "x".repeat(65), { walletLocked: false })?.layers, []);
  assert.deepEqual(readRoute("?s=home/invest:transferReceipt", { walletLocked: false })?.layers, []);
  // The notification centre only ever sits on top.
  assert.deepEqual(readRoute("?s=home/activity/offers", { walletLocked: false })?.layers, [{ k: "activity" }]);
  // At most eight screens deep.
  const deep = Array.from({ length: 12 }, () => "offers").join("/");
  assert.equal(readRoute("?s=home/" + deep, { walletLocked: false })?.layers.length, 8);
});

test("push links are opened once and taken out of the address, keeping the screen and other parameters", () => {
  assert.equal(cleanDeepLink("https://web.nature-care.net/marketer.html?order=" + ORDER), "/marketer.html");
  assert.equal(cleanDeepLink("https://web.nature-care.net/marketer.html?club=goals&celebrate=2&binding_id=b1&x=1#h"), "/marketer.html?x=1#h");
  assert.equal(cleanDeepLink("https://web.nature-care.net/marketer.html?invest=1&s=account"), "/marketer.html?s=account");
  assert.equal(cleanDeepLink("https://web.nature-care.net/?s=orders"), null);
});

test("an investment push opens the investment hub on every platform", () => {
  assert.deepEqual(notificationDestination("/marketer.html?invest=1"), { kind: "invest" });
  assert.equal(notificationDestination("/marketer.html?invest=2"), null);
  // Order and pickup links keep their meaning and their strict checks.
  assert.deepEqual(notificationDestination("/marketer.html?order=" + ORDER), { kind: "order", id: ORDER });
  assert.equal(notificationDestination("/marketer.html?order=" + ORDER + "&invest=1"), null);
});

test("the direction of a move follows the stack: deeper is forward, shallower is back, a swap is a replacement", () => {
  const order = { k: "order", id: ORDER } as const;
  assert.equal(navDirection([], [order]), "forward");
  assert.equal(navDirection([order], [order, { k: "customers" }]), "forward");
  assert.equal(navDirection([order, { k: "customers" }], [order]), "back");
  assert.equal(navDirection([order], []), "back");
  assert.equal(navDirection([{ k: "product", id: "p1" }], [{ k: "product", id: "p2" }]), "replace");
  assert.equal(navDirection([{ k: "wallet", view: "statement" }], [{ k: "wallet", view: "pickups" }]), "replace");
  assert.equal(navDirection([order], [order]), "none");
  // The notification centre over a screen is neither a new screen nor a way back from it.
  assert.equal(navDirection([order], [order, { k: "activity" }]), "none");
  assert.equal(navDirection([order, { k: "activity" }], [order]), "none");
});
