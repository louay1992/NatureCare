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
