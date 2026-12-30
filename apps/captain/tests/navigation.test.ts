// The captain's own bottom bar: four known tabs once each, «حسابي» always kept, «أرباحي» only with private profit,
// swaps instead of repeats, and the right tab lit for every screen.
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenDestinations, tabPresets as presets34, tabIds as ids34, parseTabs as parse34, activeTab, backLabel, defaultTabs, isPlace, moveTab, pageNames, parseTabs, placeOf, placeOrder, placeTab, tabCatalog } from "../src/domain/navigation.ts";
import { normalizePreferences } from "../src/domain/preferences.ts";

test("parseTabs keeps known tabs once, keeps حسابي and fills to four", () => {
  assert.deepEqual(parseTabs(undefined, false), defaultTabs);
  assert.deepEqual(parseTabs("withdrawals,home,withdrawals,bogus", false), ["withdrawals", "home", "account", "stock"]);
  assert.deepEqual(parseTabs("home,orders,stock,withdrawals,profits", true), ["home", "orders", "stock", "account"], "حسابي replaces the last slot");
  assert.deepEqual(parseTabs("profits,home,orders,account", false), ["home", "orders", "account", "stock"], "أرباحي needs private profit");
  assert.deepEqual(parseTabs("profits,home,orders,account", true), ["profits", "home", "orders", "account"]);
});

test("the places are his four tabs, the parts of the stock, and the round; every other screen lies over them", () => {
  for (const id of defaultTabs) assert.ok(isPlace(id, defaultTabs), id);
  assert.ok(isPlace("stock-invoices", defaultTabs), "a part of the stock");
  assert.ok(!isPlace("stock-invoices", ["home", "orders", "withdrawals", "account"]), "without the stock in the bar it is a page of its own");
  assert.ok(isPlace("home", ["orders", "stock", "stock-transfers", "account"]), "the app begins there also when it has no slot");
  for (const screen of ["sale", "hub", "preferences", "telecom", "round", "withdrawals", "ledger"]) assert.ok(!isPlace(screen, defaultTabs), screen);
});

test("the parts of the stock are one page, unless a part has its own slot", () => {
  assert.equal(placeOf("stock-transfers", defaultTabs), "stock");
  assert.equal(placeOf("stock-transfers", ["orders", "stock", "stock-transfers", "account"]), "stock-transfers");
  assert.equal(placeOf("orders", defaultTabs), "orders");
  assert.deepEqual(placeOrder(defaultTabs), defaultTabs);
  assert.deepEqual(placeOrder(["orders", "stock", "account"]), ["home", "orders", "stock", "account"]);
});

test("every page has a name, and the way back says where it leads", () => {
  for (const id of ids34) assert.ok(pageNames[id], id);
  assert.equal(tabCatalog.home.label, pageNames.home);
  assert.equal(backLabel("hub"), "رجوع إلى كل الأقسام");
  assert.equal(backLabel(null), "رجوع");
});

test("placeTab swaps instead of repeating and never removes حسابي", () => {
  const t = ["home", "orders", "stock", "account"] as const;
  assert.deepEqual(placeTab([...t], 2, "withdrawals"), ["home", "orders", "withdrawals", "account"]);
  assert.deepEqual(placeTab([...t], 0, "orders"), ["orders", "home", "stock", "account"]);
  assert.deepEqual(placeTab([...t], 3, "home"), [...t], "the حسابي slot keeps حسابي");
  assert.deepEqual(moveTab([...t], 3, -1), ["home", "orders", "account", "stock"]);
  assert.deepEqual(moveTab([...t], 0, -1), [...t]);
});

test("activeTab lights the place he is in, and nothing under a page that lies over the places", () => {
  const cash = ["home", "orders", "withdrawals", "account"] as const;
  assert.equal(activeTab("withdrawals", cash), "withdrawals");
  assert.equal(activeTab("withdrawals", defaultTabs), undefined);
  assert.equal(activeTab("stock-transfers", defaultTabs), "stock");
  assert.equal(activeTab("stock-transfers", ["orders", "stock-transfers", "stock", "account"]), "stock-transfers");
  assert.equal(activeTab("sale", cash), undefined);
  assert.equal(activeTab("home", ["orders", "stock", "stock-invoices", "account"]), undefined, "the round without a slot lights none");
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
  for (const s of ["diagnostics", "permissions", "ring", "updates", "profile"]) assert.equal(backTarget(s), "preferences", s + " stands in «الإعدادات»");
  assert.equal(backTarget("notifications"), "home", "«الإشعارات» opened by a notice itself");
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
  assert.equal(openedFrom("notifications"), "notifications", "a notice opened it, and he reads the next one");
  assert.equal(openedFrom("round"), "round", "his payments opened from the statement of his round, back to it");
  for (const s of ["settings", "statement", "shipping-accounts", "invest-deposits", "sale", ""]) assert.equal(openedFrom(s), "account", s || "(none)");
});

test("every page that has a route opens itself, not the home", () => {
  const app = readFileSync(new URL("../src/ui/CaptainApp.tsx", import.meta.url), "utf8"), at = app.indexOf("const screen: Screen = route");
  const known = app.slice(at, app.indexOf(': "home"', at));
  const routes = readdirSync(new URL("../src/app/", import.meta.url)).filter((f) => /^[a-z-]+\.tsx$/.test(f)).map((f) => f.replace(".tsx", ""));
  // «index» is the home; «captain» is the page the server's own links open.
  for (const route of routes.filter((r) => !["index", "captain"].includes(r))) assert.ok(known.includes(`"${route}"`), route + " opens itself");
});
