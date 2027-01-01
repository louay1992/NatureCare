// «كل الأقسام»: every section in one fixed place, and what waits for him written inside its own cell. Gold only on what waits on him.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findCells, hubColumns, hubGroups, type HubFacts } from "../src/domain/hub.ts";

const nothing: HubFacts = { left: 0, fresh: 0, offers: 0, rapid: 0, follow: 0, bags: 0, pickups: 0, exchanges: 0, online: true, telecom: true, empty: 0, holds: 0, supply: true, peers: true, peerWaits: 0,
  cart: 0, unsold: 0, profit: true, deposits: 0, wallet: true, shipping: true, going: 0, urgent: 0, unread: 0, update: null, noticesOff: false };
const all = (facts: Partial<HubFacts> = {}) => hubGroups({ ...nothing, ...facts }).flatMap((group) => group.cells);
const cell = (id: string, facts: Partial<HubFacts> = {}) => all(facts).find((c) => c.id === id);

test("the groups stand in one order, and a section he may not use is not there", () => {
  assert.deepEqual(hubGroups(nothing).map((g) => g.title), ["العمل", "المخزون", "بيعك الخاص", "المال", "الشحن", "التطبيق"]);
  assert.deepEqual(hubGroups({ ...nothing, shipping: false }).map((g) => g.title), ["العمل", "المخزون", "بيعك الخاص", "المال", "التطبيق"]);
  assert.equal(cell("invest-deposits", { wallet: false }), undefined);
  assert.equal(cell("peer", { peers: false }), undefined);
  assert.equal(cell("supply", { supply: false }), undefined);
  assert.equal(cell("telecom", { telecom: false }), undefined);
  const ids = all().map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});
test("what waits is said in its own cell, and the count agrees with its noun", () => {
  assert.equal(cell("home", { left: 6 })?.note, "بقي 6 طلبات");
  assert.equal(cell("home", { left: 1 })?.note, "بقي طلب واحد");
  assert.equal(cell("orders", { fresh: 2 })?.note, "طلبان جديدان");
  assert.equal(cell("orders", { fresh: 5 })?.note, "5 طلبات جديدة");
  assert.equal(cell("orders", { fresh: 12 })?.note, "12 طلباً جديداً");
  assert.equal(cell("basket", { bags: 5 })?.note, "بقي 5 أكياس");
  assert.equal(cell("withdrawals", { pickups: 3 })?.note, "3 لم تُدفع");
  assert.equal(cell("withdrawals", { pickups: 1 })?.note, "واحد لم يُدفع");
  assert.equal(cell("exchanges", { exchanges: 2 })?.note, "مهمتان بانتظارك");
  assert.equal(cell("my-sales", { unsold: 1 })?.note, "بيع واحد لم يُسلَّم");
  assert.equal(cell("sale", { cart: 3 })?.note, "3 قطع في السلة");
  assert.equal(cell("notifications", { unread: 2 })?.note, "إشعاران جديدان");
  for (const c of all()) assert.equal(c.note, "", c.id + " says nothing when nothing waits");
});
test("the fast delivery says what stands behind it: an offer, the order he took, or whether offers reach him", () => {
  assert.equal(cell("express", { offers: 1, rapid: 3020, receives: true })?.note, "عرض ينتظرك");
  assert.equal(cell("express", { rapid: 3020, receives: true })?.note, "الطلب 3020 معك");
  assert.equal(cell("express", { receives: true })?.note, "تصلك العروض");
  assert.equal(cell("express", { receives: false })?.note, "متوقف");
  assert.equal(cell("express")?.note, "", "nothing is said before the server has answered");
});
test("gold is for what waits on him alone; an ordinary count is plain", () => {
  const hot = (facts: Partial<HubFacts>) => all(facts).filter((c) => c.hot).map((c) => c.id);
  assert.deepEqual(hot({ left: 6, fresh: 5, bags: 4, pickups: 3, unread: 7, unsold: 2, cart: 1, going: 8 }), []);
  assert.deepEqual(hot({ offers: 1 }), ["express"]);
  assert.deepEqual(hot({ follow: 2 }), ["follow"]);
  assert.deepEqual(hot({ empty: 2 }), ["stock"]);
  assert.deepEqual(hot({ peerWaits: 1 }), ["peer"]);
  assert.deepEqual(hot({ deposits: 1 }), ["invest-deposits"]);
  assert.deepEqual(hot({ urgent: 1 }), ["shipping"]);
  assert.deepEqual(hot({ noticesOff: true }), ["settings"]);
  assert.deepEqual(hot({ update: { step: "found" } }), ["updates"]);
  assert.deepEqual(hot({ update: { step: "loading", percent: 40 } }), []);
});
test("a service that needs the network says so and is shut without it; the private profit says that it is off", () => {
  assert.equal(cell("telecom", { online: false })?.why, "خدمات الاتصالات تحتاج اتصالاً");
  assert.equal(cell("telecom", { online: false })?.note, "تحتاج اتصالاً");
  assert.equal(cell("telecom")?.why, undefined);
  assert.equal(cell("profits", { profit: false })?.note, "الربح متوقف");
  assert.equal(cell("updates", { update: { step: "ready" } })?.note, "جاهز للتثبيت");
  assert.equal(cell("updates", { update: { step: "loading", percent: 42 } })?.note, "⁦42%⁩");
});
test("a search finds a section by its name, its line, its group or another word for it, with or without «ال»", () => {
  const find = (q: string) => findCells(hubGroups(nothing), q).map((c) => c.id);
  assert.deepEqual(find("قبض"), ["withdrawals"]);
  assert.ok(find("الجرد").includes("stock"));
  assert.ok(find("مرتجع").includes("exchanges"));
  assert.ok(find("الشحن").includes("shipping-accounts"));
  assert.deepEqual(find("كلمة لا وجود لها"), []);
  assert.deepEqual(find("  "), []);
});

test("two sections stand beside each other while the longest word of a name fits whole beside its icon", () => {
  const at = (width: number, ...letters: number[]) => letters.map((n) => hubColumns(width, n));
  assert.deepEqual(at(320, 1, 1.15, 1.3, 1.6), [2, 2, 1, 1]);
  assert.deepEqual(at(360, 1, 1.15, 1.3, 1.6), [2, 2, 1, 1]);
  assert.deepEqual(at(390, 1, 1.15, 1.3, 1.6), [2, 2, 2, 1]);
  assert.deepEqual([hubColumns(740, 1), hubColumns(1200, 1)], [4, 4]);
});
