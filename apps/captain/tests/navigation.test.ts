// The captain's own bottom bar: four known tabs once each, «حسابي» always kept, «أرباحي» only with private profit,
// swaps instead of repeats, and the right tab lit for every screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenDestinations, tabPresets as presets34, tabIds as ids34, parseTabs as parse34, activeTab, barTabs, defaultTabs, moveTab, parseTabs, placeTab } from "../src/domain/navigation.ts";
import { normalizePreferences } from "../src/domain/preferences.ts";

test("parseTabs keeps known tabs once, keeps حسابي and fills to four", () => {
  assert.deepEqual(parseTabs(undefined, false), defaultTabs);
  assert.deepEqual(parseTabs("withdrawals,home,withdrawals,bogus", false), ["withdrawals", "home", "account", "stock"]);
  assert.deepEqual(parseTabs("home,orders,stock,withdrawals,profits", true), ["home", "orders", "stock", "account"], "حسابي replaces the last slot");
  assert.deepEqual(parseTabs("profits,home,orders,account", false), ["home", "orders", "account", "stock"], "أرباحي needs private profit");
  assert.deepEqual(parseTabs("profits,home,orders,account", true), ["profits", "home", "orders", "account"]);
});

test("barTabs puts the + in the middle only when kept", () => {
  assert.deepEqual(barTabs(defaultTabs, true).map((t) => t[0]), ["home", "stock", "sale", "orders", "account"]);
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
  assert.equal(normalizePreferences({}).navTabs, "home,stock,orders,account");
  assert.equal(normalizePreferences({ navTabs: "withdrawals,orders" }).navTabs, "withdrawals,orders,account,home");
  assert.equal(normalizePreferences({navTabs:"home,orders,stock,account"}).navTabs,"home,orders,stock,account","existing captains keep their chosen order");
  assert.equal(normalizePreferences({ navPlus: false }).navPlus, false);
});

test("every destination stays reachable for every preset (bar or «المزيد»)", () => {
  for (const privateProfit of [false, true]) {
    for (const p of presets34) {
      const bar = parse34(p.tabs.join(","), privateProfit);
      const reachable = new Set([...bar, ...hiddenDestinations(bar, privateProfit)]);
      for (const id of ids34) if (id !== "profits" || privateProfit) assert.ok(reachable.has(id), `${p.id}: ${id}`);
    }
  }
  assert.ok(hiddenDestinations(["home", "orders", "withdrawals", "account"], false).includes("stock"), "the stock stays reachable when «القبض» replaces it");
});

test("the phone's back button follows each screen's header", async () => {
  const { backTarget } = await import("../src/domain/navigation.ts");
  assert.equal(backTarget("settings"), "hub", "settings open from «متجرك» and return there");
  assert.equal(backTarget("diagnostics"), "settings");
  assert.equal(backTarget("ring"), "settings", "«رنين الطلب السريع» falls back to «الأمان والتحديثات»");
  assert.equal(backTarget("club-rewards"), "hub");
  assert.equal(backTarget("invest-deposits"), "account", "«إيداعات المحفظة» is a money task: it falls back to «حسابي»");
  assert.equal(backTarget("shipping-accounts"), "account", "«الشحن والتسوية» opens from «حسابي» and returns to it");
  for (const s of ["hub", "finance-log", "statement", "round", "profits", "ledger"]) assert.equal(backTarget(s), "account", s);
  assert.equal(backTarget("incentives"), "hub", "«حوافز التوصيل» opens from «متجرك» and falls back to it");
  assert.equal(backTarget("incentive-orders"), "incentives", "«الطلبات المؤثرة» returns to the incentive it explains");
  assert.equal(backTarget("stock-transfers"), "stock");
  assert.equal(backTarget("stock-invoices"), "stock");
  assert.equal(backTarget("orders"), "home");
  assert.equal(backTarget("home"), null, "home leaves the app");
});

test("«إيداعات المحفظة» and «الشحن والتسوية» go back to where they were opened from", async () => {
  const { openedFrom } = await import("../src/domain/navigation.ts");
  assert.equal(openedFrom("hub"), "hub", "opened from «متجرك», back to «متجرك»");
  assert.equal(openedFrom("account"), "account");
  assert.equal(openedFrom("home"), "home");
  assert.equal(openedFrom("orders"), "orders");
  assert.equal(openedFrom("round"), "round", "his payments opened from the statement of his round, back to it");
  for (const s of ["settings", "statement", "shipping-accounts", "invest-deposits", "sale", ""]) assert.equal(openedFrom(s), "account", s || "(none)");
});
