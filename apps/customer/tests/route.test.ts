import { test } from "node:test";
import assert from "node:assert/strict";
import { depthOf, parseRoute, routePath, safeReturn, stepOf } from "../src/route.ts";

test("the four addresses the store keeps", () => {
  assert.deepEqual(parseRoute("/"), { kind: "home" });
  assert.deepEqual(parseRoute("/s/SARA25"), { kind: "store", code: "SARA25", view: {} });
  assert.deepEqual(parseRoute("/s/sara25/"), { kind: "store", code: "SARA25", view: {} }, "a code typed in lower case still opens");
  assert.deepEqual(parseRoute("/s/SARA25/p/abc-123"), { kind: "product", code: "SARA25", id: "abc-123", view: {} });
  assert.deepEqual(parseRoute("/c/aaaaaaaaaaaaaaaaaaaa"), { kind: "prepared", token: "aaaaaaaaaaaaaaaaaaaa" });
});

test("anything else is unknown, never a store", () => {
  for (const path of ["/s", "/s/AB", "/s/AB$CD", "/s/SARA25/x/1", "/s/SARA25/p", "/c/short", "/admin", "/s/SARA25/p/a/b"]) {
    assert.equal(parseRoute(path).kind, "unknown", path);
  }
});

test("the store's view rides in the query and comes back the same", () => {
  const route = parseRoute("/s/SARA25", "?q=%D9%88%D8%B1%D8%AF&sort=price_asc&cat=cat1&cart");
  assert.deepEqual(route, { kind: "store", code: "SARA25", view: { q: "ورد", sort: "price_asc", cat: "cat1", cart: true } });
  const again = routePath(route);
  assert.deepEqual(parseRoute(again.split("?")[0], again.split("?")[1]), route);
  assert.equal(routePath({ kind: "store", code: "SARA25", view: { sort: "featured" } }), "/s/SARA25", "the default sort is not written");
  assert.deepEqual(parseRoute("/s/SARA25", "?sort=bogus&cat=<x>").kind === "store" && (parseRoute("/s/SARA25", "?sort=bogus&cat=<x>") as { view: object }).view, {});
});

test("depth tells a step in from a step back", () => {
  assert.ok(depthOf(parseRoute("/s/SARA25/p/1")) > depthOf(parseRoute("/s/SARA25")));
  assert.ok(depthOf(parseRoute("/s/SARA25")) > depthOf(parseRoute("/")));
});

test("a move's direction: a step in, a step back, or the same screen", () => {
  assert.equal(stepOf(1, 2), "forward");
  assert.equal(stepOf(2, 1), "back");
  assert.equal(stepOf(1, 1), "none");
  // The browser's Back and Forward compare the history entries' depths the same way.
  assert.equal(stepOf(3, 0), "back");
});

test("after signing in, only the store's own addresses are a way back", () => {
  assert.equal(safeReturn("/s/SARA25/p/1?cart"), "/s/SARA25/p/1?cart");
  for (const bad of ["https://evil.example/s/SARA25", "//evil.example", "/admin", "", null, undefined, "javascript:alert(1)"]) {
    assert.equal(safeReturn(bad as string), "/", String(bad));
  }
});

test("her checkout is an address of its own, a step deeper than the store", () => {
  assert.deepEqual(parseRoute("/s/sara25/checkout"), { kind: "checkout", code: "SARA25" });
  assert.equal(routePath({ kind: "checkout", code: "SARA25" }), "/s/SARA25/checkout");
  assert.equal(depthOf({ kind: "checkout", code: "SARA25" }), 2);
  assert.equal(safeReturn("/s/SARA25/checkout"), "/s/SARA25/checkout");
});

test("«طلباتي» and one order are addresses of their own, with the tab in the query", () => {
  const id = "69fa5f74-d6cf-4c38-8cdf-c33abfbfd873";
  assert.deepEqual(parseRoute("/orders"), { kind: "orders", view: {} });
  assert.deepEqual(parseRoute("/orders", "?tab=active"), { kind: "orders", view: { tab: "active" } });
  assert.deepEqual(parseRoute("/orders", "?tab=all"), { kind: "orders", view: {} }, "«الكل» is the default and is not kept");
  assert.deepEqual(parseRoute("/orders", "?tab=bogus"), { kind: "orders", view: {} });
  assert.deepEqual(parseRoute(`/orders/${id}`), { kind: "order", id });
  assert.deepEqual(parseRoute(`/orders/${id.toUpperCase()}`), { kind: "order", id }, "an id typed in capitals is the same order");
  assert.deepEqual(parseRoute(`/orders/${id}`, "?tab=completed"), { kind: "order", id, tab: "completed" });
  for (const tab of ["active", "completed", "cancelled"] as const) {
    const path = routePath({ kind: "orders", view: { tab } });
    assert.equal(path, `/orders?tab=${tab}`);
    assert.deepEqual(parseRoute(path.split("?")[0], path.split("?")[1]), { kind: "orders", view: { tab } });
  }
  assert.equal(routePath({ kind: "orders", view: {} }), "/orders");
  assert.equal(routePath({ kind: "order", id }), `/orders/${id}`);
  assert.equal(routePath({ kind: "order", id, tab: "active" }), `/orders/${id}?tab=active`);
});

test("an order address that is not an order id is unknown, and never reaches the server", () => {
  for (const path of ["/orders/123", "/orders/abc", "/orders/x/y", "/orders/69fa5f74-d6cf-4c38-8cdf-c33abfbfd873/receipt", "/orders/'; drop"]) {
    assert.equal(parseRoute(path).kind, "unknown", path);
  }
});

test("the list is a step in from the front door, an order a step in from the list", () => {
  const id = "69fa5f74-d6cf-4c38-8cdf-c33abfbfd873";
  assert.equal(stepOf(depthOf({ kind: "orders", view: {} }), depthOf({ kind: "order", id })), "forward");
  assert.equal(stepOf(depthOf({ kind: "order", id }), depthOf({ kind: "orders", view: { tab: "active" } })), "back");
  assert.equal(stepOf(depthOf({ kind: "home" }), depthOf({ kind: "orders", view: {} })), "forward");
  assert.equal(stepOf(depthOf({ kind: "orders", view: {} }), depthOf({ kind: "orders", view: { tab: "cancelled" } })), "none", "a tab is not a move");
});

test("signing in from an order link comes back to that order", () => {
  const id = "69fa5f74-d6cf-4c38-8cdf-c33abfbfd873";
  assert.equal(safeReturn(`/orders/${id}`), `/orders/${id}`);
  assert.equal(safeReturn("/orders?tab=cancelled"), "/orders?tab=cancelled");
  assert.equal(safeReturn("//evil.example/orders"), "/");
});

test("the store's new places: sections, account, saved products and the conversation", async () => {
  const { tabOf, codeOf, isList, isRoot } = await import("../src/route.ts");
  for (const kind of ["sections", "account", "saved"] as const) {
    assert.deepEqual(parseRoute(`/s/rose1/${kind}`), { kind, code: "ROSE1" });
    assert.equal(routePath({ kind, code: "ROSE1" }), `/s/ROSE1/${kind}`);
  }
  assert.deepEqual(parseRoute("/s/ROSE1/chat", "?product=p-1&option=o-2"), { kind: "chat", code: "ROSE1", product: "p-1", option: "o-2" });
  assert.equal(routePath({ kind: "chat", code: "ROSE1", product: "p-1" }), "/s/ROSE1/chat?product=p-1");
  assert.deepEqual(parseRoute("/s/ROSE1/chat", "?option=o-2"), { kind: "chat", code: "ROSE1" }, "an option without its product says nothing");
  assert.equal(safeReturn("/s/ROSE1/chat?product=p-1"), "/s/ROSE1/chat?product=p-1");
  assert.equal(tabOf(parseRoute("/s/ROSE1")), "home");
  assert.equal(tabOf(parseRoute("/s/ROSE1", "?cart")), null, "the open cart has its own total and its own action");
  assert.equal(tabOf(parseRoute("/s/ROSE1/saved")), "account");
  assert.equal(tabOf(parseRoute("/s/ROSE1/p/x")), null, "a product has its own action at the bottom");
  assert.equal(tabOf(parseRoute("/s/ROSE1/checkout")), null);
  assert.equal(codeOf(parseRoute("/orders")), null);
  // From one tab's first page to another's is a change of place, not a step in: a list or the cart is a step.
  for (const path of ["/s/ROSE1", "/s/ROSE1/sections", "/s/ROSE1/account", "/orders"]) assert.equal(isRoot(parseRoute(path)), true, path);
  for (const [path, query] of [["/s/ROSE1", "?q=x"], ["/s/ROSE1", "?cart"], ["/s/ROSE1/saved", ""], ["/s/ROSE1/p/x", ""]]) assert.equal(isRoot(parseRoute(path, query)), false, path + query);
  assert.equal(isList({}), false);
  assert.equal(isList({ cart: true }), false);
  assert.equal(isList({ near: true }), true);
});

test("the filters and the words before a suggestion live in the address, and a bad one is dropped", () => {
  const query = "?q=%D9%88%D8%A7%D9%82%D9%8A&was=x&brand=anua&type=%D8%B3%D9%8A%D8%B1%D9%88%D9%85&min=500&max=1500&avail&near&cart";
  const route = parseRoute("/s/ROSE1", query);
  assert.deepEqual(route, { kind: "store", code: "ROSE1", view: { q: "واقي", was: "x", brand: "anua", type: "سيروم", min: 500, max: 1500, avail: true, near: true, cart: true } });
  assert.deepEqual(parseRoute("/s/ROSE1", routePath(route).split("?")[1]), route, "there and back");
  assert.deepEqual(parseRoute("/s/ROSE1", "?min=900&max=100&brand=%3Cscript%3E&sec=evil&was=x"), { kind: "store", code: "ROSE1", view: { min: 900 } });
  assert.deepEqual(parseRoute("/s/ROSE1", "?sec=c-abc"), { kind: "store", code: "ROSE1", view: { sec: "c-abc" } });
});

test("the notification centre is an address of its own, over the page she was on", () => {
  assert.deepEqual(parseRoute("/notices"), { kind: "notices" });
  assert.equal(parseRoute("/notices/1").kind, "unknown");
  assert.equal(routePath({ kind: "notices" }), "/notices");
});
