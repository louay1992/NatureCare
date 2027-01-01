import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf } from "../src/domain/address.ts";

test("the address of a page keeps the folder of the site in which the app is published", () => {
  assert.equal(addressOf("/orders", "/captain-app"), "/captain-app/orders");
  assert.equal(addressOf("/", "/captain-app/"), "/captain-app/");
  assert.equal(addressOf("/stock", "captain"), "/captain/stock");
});
test("at the root of its own site, and in a build that names no folder, it is the page alone", () => {
  for (const base of [undefined, "", "/"]) assert.equal(addressOf("/orders", base), "/orders");
});
