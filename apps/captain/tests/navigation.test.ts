// The captain's own bottom bar: four known tabs once each, «حسابي» always kept, «أرباحي» only with private profit,
// swaps instead of repeats, and the right tab lit for every screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { activeTab, barTabs, defaultTabs, moveTab, parseTabs, placeTab } from "../src/domain/navigation.ts";
import { normalizePreferences } from "../src/domain/preferences.ts";

test("parseTabs keeps known tabs once, keeps حسابي and fills to four", () => {
  assert.deepEqual(parseTabs(undefined, false), defaultTabs);
  assert.deepEqual(parseTabs("withdrawals,home,withdrawals,bogus", false), ["withdrawals", "home", "account", "orders"]);
  assert.deepEqual(parseTabs("home,orders,stock,withdrawals,profits", true), ["home", "orders", "stock", "account"], "حسابي replaces the last slot");
  assert.deepEqual(parseTabs("profits,home,orders,account", false), ["home", "orders", "account", "stock"], "أرباحي needs private profit");
  assert.deepEqual(parseTabs("profits,home,orders,account", true), ["profits", "home", "orders", "account"]);
});

test("barTabs puts the + in the middle only when kept", () => {
  assert.deepEqual(barTabs(defaultTabs, true).map((t) => t[0]), ["home", "orders", "sale", "stock", "account"]);
  assert.deepEqual(barTabs(defaultTabs, false).map((t) => t[0]), defaultTabs);
});

test("placeTab swaps instead of repeating and never removes حسابي", () => {
  const t = ["home", "orders", "stock", "account"] as const;
  assert.deepEqual(placeTab([...t], 2, "withdrawals"), ["home", "orders", "withdrawals", "account"]);
  assert.deepEqual(placeTab([...t], 0, "orders"), ["orders", "home", "stock", "account"]);
  assert.deepEqual(placeTab([...t], 3, "home"), [...t], "the حسابي slot keeps حسابي");
  assert.deepEqual(moveTab([...t], 3, -1), ["home", "orders", "account", "stock"]);
  assert.deepEqual(moveTab([...t], 0, -1), [...t]);
});

test("activeTab lights the screen's own tab, else the tab that leads to it", () => {
  const cash = ["home", "orders", "withdrawals", "account"] as const;
  assert.equal(activeTab("withdrawals", [...cash]), "withdrawals");
  assert.equal(activeTab("withdrawals", [...defaultTabs]), "orders");
  assert.equal(activeTab("stock-transfers", [...defaultTabs]), "stock");
  assert.equal(activeTab("stock-transfers", ["orders", "stock-invoices", "home", "account"]), "stock-invoices");
  assert.equal(activeTab("stock", [...cash]), "account");
  assert.equal(activeTab("sale", [...cash]), "sale");
});

test("saved preferences normalise the bar", () => {
  assert.equal(normalizePreferences({}).navTabs, "home,orders,stock,account");
  assert.equal(normalizePreferences({ navTabs: "withdrawals,orders" }).navTabs, "withdrawals,orders,account,home");
  assert.equal(normalizePreferences({ navPlus: false }).navPlus, false);
});
