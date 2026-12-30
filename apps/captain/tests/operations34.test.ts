import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanced, callChoices, changeSummary, customerAsked, damascusDay, fromDamascus, groupByArea, isPostponedAway, pendingNew, postponeChoices,
  postponedGroups, reminderChoices, relative, shiftDay, sortWithDue, successor, unseen, validateCall, validatePostpone, when,
  custodySteps, ledgerIcon, ledgerKindChoices, ledgerKinds, ledgerRef, roundMoneyRows, stepsGap, investSummary,
  type AccountOverview, type RoundSummary, type Followup,
} from "../src/domain/operations34.ts";
import { fill, messageFor, unresolved, waNumber, waLink, defaultTemplates } from "../src/domain/whatsapp.ts";
import { destination, fullAddress } from "../src/domain/location.ts";

const order = (id: string, extra: Record<string, unknown> = {}) => ({
  id, order_no: Number(id.replace(/\D/g, "")) || 1, captain_id: "c", status: "in_delivery", customer_name: "", customer_phone: "",
  items_total: 0, delivery_fee: 0, total: 0, created_at: "", order_items: [{ id: "i", qty: 2, unit_price: 1, list_price: 1, products: { name: "x" } }],
  ...extra,
}) as any;
const f = (o: Partial<Followup>): Followup => ({ id: "f", order_id: "o", kind: "call", status: "open", due_at: new Date().toISOString(), postpone_count: 0, version: 1, ...o });

test("Damascus days and labels", () => {
  const noon = fromDamascus(2026, 12, 3, 12, 0).getTime();
  assert.equal(damascusDay(noon), "2026-12-03");
  assert.equal(damascusDay(fromDamascus(2026, 12, 3, 23, 59)), "2026-12-03", "late night stays on its Damascus day");
  assert.equal(damascusDay(fromDamascus(2026, 12, 4, 0, 1)), "2026-12-04", "midnight moves the day");
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  assert.equal(when(fromDamascus(2026, 12, 3, 15, 45), noon), "اليوم، 3:45 م");
  assert.equal(when(fromDamascus(2026, 12, 4, 9, 0), noon), "غداً، 9:00 ص");
  assert.equal(relative(noon - 45 * 60_000, noon), "متأخر 45 دقيقة");
  assert.equal(relative(noon + 12 * 60_000, noon), "بعد 12 دقيقة");
});

test("call reminder choices and validation", () => {
  const now = Date.now();
  const [a, b] = callChoices(now);
  assert.equal(a.at.getTime() - now, 15 * 60_000);
  assert.equal(b.at.getTime() - now, 30 * 60_000);
  assert.equal(validateCall(new Date(now - 1000), now), "اختر وقتاً لاحقاً");
  assert.equal(validateCall(new Date(now + 60_000), now), "");
});

test("postpone choices respect working hours and the reminder precedes the window", () => {
  const late = fromDamascus(2026, 12, 3, 20, 30).getTime();
  const choices = postponeChoices(late, { work_start: "09:00", work_end: "21:00" });
  assert.equal(choices.find((c) => c.key === "2h")!.valid, false, "in two hours falls after work");
  const am = choices.find((c) => c.key === "am")!;
  assert.equal(damascusDay(am.from), "2026-12-04");
  const rem = reminderChoices(am.from, late);
  assert.equal(rem.find((r) => r.key === "day")!.valid, false, "a day before is already past");
  assert.equal(validatePostpone(am.from, am.to, new Date(am.from.getTime() + 60_000), late), "التذكير يجب أن يسبق بداية فترة التوصيل");
  assert.equal(validatePostpone(new Date(late - 1), am.to, null, late), "موعد التوصيل في الماضي؛ اختر موعداً لاحقاً");
  assert.equal(validatePostpone(am.from, am.to, new Date(am.from.getTime() - 3600_000), late), "");
});

test("postponed orders leave current work until their window, and group by need", () => {
  const now = Date.now();
  const away = { postpone: f({ kind: "postpone", deliver_from: new Date(now + 3600_000).toISOString() }) };
  assert.equal(isPostponedAway(away, now), true);
  assert.equal(isPostponedAway({ postpone: f({ kind: "postpone", deliver_from: new Date(now - 1).toISOString() }) }, now), false);
  const dueLate = f({ kind: "postpone", due_at: new Date(now - 1).toISOString(), deliver_from: new Date(now - 1).toISOString() });
  assert.deepEqual(postponedGroups(dueLate, now), ["call_now", "late"], "an order may sit in two groups");
});

test("due reminders rise to the top, oldest first, without reordering the rest", () => {
  const now = Date.now();
  const list = [order("o1"), order("o2"), order("o3"), order("o4")];
  const map = new Map([
    ["o3", { call: f({ order_id: "o3", due_at: new Date(now - 60_000).toISOString() }) }],
    ["o4", { call: f({ order_id: "o4", due_at: new Date(now - 600_000).toISOString() }) }],
    ["o1", { call: f({ order_id: "o1", due_at: new Date(now + 600_000).toISOString() }) }],
  ]);
  assert.deepEqual(sortWithDue(list, map, now).map((o) => o.id), ["o4", "o3", "o1", "o2"]);
});

test("grouping by area keeps same-named areas of two provinces apart", () => {
  const areas = [{ id: "a1", name: "المزة", province: "دمشق" }, { id: "a2", name: "المزة", province: "حمص" }, { id: "a3", name: "الحمراء", province: "دمشق" }];
  const g = groupByArea([order("o1", { area_id: "a1" }), order("o2", { area_id: "a2" }), order("o3", { area_id: "a1" }), order("o4"), order("o5", { area_id: "a3" })], areas);
  assert.deepEqual(g.map((x) => [x.area, x.province, x.orders.length, x.showProvince]), [
    ["المزة", "حمص", 1, true], ["الحمراء", "دمشق", 1, false], ["المزة", "دمشق", 2, true], ["منطقة غير محددة", null, 1, false]]);
  assert.equal(g[2].pieces, 4);
});

test("new orders badge counts unique eligible orders only", () => {
  const shown = new Set(["o1"]);
  const latest = [order("o1"), order("o2"), order("o2"), order("o3", { status: "cancelled" }), order("o4")];
  assert.deepEqual(pendingNew(shown, latest, (o) => o.status === "in_delivery").map((o) => o.id), ["o2", "o4"]);
  assert.equal(successor(["a", "b", "c"], "b"), "c");
  assert.equal(successor(["a", "b", "c"], "c"), "b");
  assert.equal(successor(["a"], "a"), null);
});

test("revision summaries and the ledger equation", () => {
  const money = (n: number, c: string) => `${n.toLocaleString("en")} ${c}`;
  assert.equal(changeSummary([{ field: "total", before: 300000, after: 280000 }], "ل.س", money), "المطلوب صار 280,000 ل.س بدل 300,000 ل.س");
  assert.equal(changeSummary([{ field: "address", before: "a", after: "b" }], "ل.س", money), "تغيّر العنوان — اعرض الجديد");
  assert.equal(unseen({ order_id: "o", revision: 3, seen: 3, changes: [] }), false);
  assert.equal(unseen({ order_id: "o", revision: 3, seen: 2, changes: [{ field: "items", before: [], after: [] }] }), true);
  assert.equal(balanced({ opening: 500000, closing: 350000, day: { count: 3, in: 100000, out: 250000, net: -150000 } }), true);
});

test("WhatsApp templates: variables, missing names, numbers", () => {
  const t = fill(defaultTemplates.no_answer, { customer: "سارة", captain: "سامي", orderNo: 42 });
  assert.ok(t.startsWith("مرحباً سارة 🌿") && t.includes("معك سامي،") && t.includes("رقم 42"));
  const anon = fill(defaultTemplates.phone_off, { customer: "", captain: "", orderNo: 7 });
  assert.ok(anon.startsWith("مرحباً 🌿") && anon.includes("معك فريق توصيل NatureCare.") && !unresolved(anon));
  assert.equal(messageFor("closed"), "phone_off");
  assert.equal(messageFor("in_delivery"), null);
  assert.equal(waNumber("0944 123 456"), "963944123456");
  assert.equal(waNumber("+963 944 123 456"), "963944123456");
  assert.equal(waNumber("123"), null);
  assert.ok(waLink("963944123456", "مرحباً\nسطر").includes("%0A"), "lines and Arabic pass intact");
});

test("saved destinations and full addresses", () => {
  assert.deepEqual(destination("https://maps.google.com/?q=33.51,36.29"), { kind: "coords", lat: 33.51, lng: 36.29, url: "geo:33.51,36.29?q=33.51,36.29", fallback: "https://www.google.com/maps/search/?api=1&query=33.51,36.29" });
  assert.equal((destination("https://www.google.com/maps/@0,0,15z") as any).lat, 0, "zero is a valid coordinate");
  assert.equal(destination(null, 0, 0)?.kind, "coords");
  assert.equal(destination("https://evil.example/maps?q=1,2"), null, "unknown hosts are not opened");
  assert.equal(destination("javascript:alert(1)"), null);
  assert.equal(destination("https://maps.app.goo.gl/abc")?.kind, "link");
  assert.equal(destination(""), null);
  assert.equal(fullAddress({ customer_address: "شارع 1", governorate: "دمشق" }, "المزة"), "دمشق، المزة، شارع 1");
  assert.equal(fullAddress({ customer_address: "" }, null, null), "");
});

// ───────── Investment wallet deposits in the custody ledger (server contract, section 4) ─────────

const overview = (extra: Partial<AccountOverview> = {}) => ({
  opening: 500000, closing: 350000, orders: { count: 2, value: 100000, collected: 100000 }, pickups: { count: 1, deducted: 50000, net: 48000, fees: 2000 },
  payments: { count: 1, total: 200000 }, adjustments: { count: 0, total: 0 }, ...extra,
}) as AccountOverview;

test("how the custody formed: unchanged without wallet deposits, one more step with them, balanced either way", () => {
  const before = custodySteps(overview());
  assert.deepEqual(before.map((s) => [s.key, s.kind, s.value]), [["opening", "start", 500000], ["orders", "plus", 100000], ["pickups", "minus", 50000], ["payments", "minus", 200000], ["closing", "total", 350000]]);
  assert.equal(stepsGap(before), 0);
  // An older server sends no `invest_deposits`; a period without deposits sends zero: neither adds a line.
  assert.deepEqual(custodySteps(overview({ invest_deposits: { count: 0, total: 0 } })), before);
  const withDeposits = custodySteps(overview({ closing: 550000, invest_deposits: { count: 2, total: 200000 } }));
  assert.deepEqual(withDeposits.map((s) => s.key), ["opening", "orders", "invest", "pickups", "payments", "closing"]);
  assert.deepEqual(withDeposits[2], { key: "invest", kind: "plus", value: 200000 });
  assert.equal(stepsGap(withDeposits), 0, "opening + collections + deposits − pickups − payments = closing");
  // Corrections larger than the period's deposits: the line subtracts, and the equation still holds.
  const reversed = custodySteps(overview({ closing: 300000, invest_deposits: { count: 1, total: -50000 } }));
  assert.deepEqual(reversed[2], { key: "invest", kind: "minus", value: 50000 });
  assert.equal(stepsGap(reversed), 0);
  // Wallet fees and adjustments keep their places and signs.
  const full = custodySteps(overview({ closing: 344000.5, wallet_fees: 3000, adjustments: { count: 1, total: -2999.5 } }));
  assert.deepEqual(full.map((s) => [s.key, s.kind]), [["opening", "start"], ["orders", "plus"], ["pickups", "minus"], ["payments", "minus"], ["fees", "minus"], ["adjust", "signed"], ["closing", "total"]]);
  assert.equal(stepsGap(full), 0);
  assert.equal(stepsGap(custodySteps(overview({ closing: 349999.99 }))), -0.01, "a gap is told to the cent, never hidden");
});

test("the round's money lists wallet deposits only when the server reports them", () => {
  const money: RoundSummary["money"] = { opening: 500000, collections: 100000, pickups: 50000, payments: 200000, adjustments: 0, closing: 350000, wallet_fees: 0 };
  const rows = roundMoneyRows(money);
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [["رصيد بداية الجولة", 500000], ["تحصيل الطلبات", 100000], ["طلبات قبض دفعتها", -50000], ["تسديدات ومصاريف معتمدة", -200000]]);
  assert.equal(rows.reduce((n, r) => n + r.value, 0), money.closing);
  const withDeposits = roundMoneyRows({ ...money, invest_deposits: 200000, closing: 550000 });
  assert.deepEqual(withDeposits[2], { key: "invest", label: "إيداعات المحفظة المستلمة", value: 200000 });
  assert.equal(withDeposits.length, rows.length + 1);
  assert.equal(withDeposits.reduce((n, r) => n + r.value, 0), 550000, "the lines still add up to what is owed");
  assert.deepEqual(roundMoneyRows({ ...money, invest_deposits: 0 }), rows, "a zero is not a line");
  // What came to him stands before what left him.
  assert.deepEqual(roundMoneyRows({ ...money, peer_in: 10000, peer_out: 4000, invest_deposits: 5000, closing: 361000 }).map((r) => r.key),
    ["opening", "collections", "invest", "peer_in", "pickups", "payments", "peer_out"]);
});

test("ledger rows of a wallet deposit: their own icon, filter and reference", () => {
  assert.equal(ledgerIcon("invest_deposit"), "wallet");
  assert.equal(ledgerIcon("invest_deposit_reversal"), "undo");
  assert.equal(ledgerIcon("pickup_payout"), "cash", "a pickup keeps its own icon");
  assert.equal(ledgerRef({ deposit_no: 31 }), "إيداع #31");
  assert.equal(ledgerRef({ request_no: 4 }), "قبض #4");
  assert.equal(ledgerRef({ order_no: 42, deposit_no: 31 }), "طلب #42");
  assert.equal(ledgerRef({ peer_reference: "NC-P-9", deposit_no: 31 }), "NC-P-9");
  assert.equal(ledgerRef({}), "");
  // The filter chip appears only for a captain who has wallet deposits: nothing changes for the others.
  assert.deepEqual(ledgerKindChoices(false), ledgerKinds);
  assert.deepEqual(ledgerKindChoices(true).filter(([k]) => !ledgerKinds.some(([x]) => x === k)), [["invest_deposit", "إيداعات المحفظة"]]);
});

test("wallet deposits in the period's summary and the round: the server's net, named by its direction", () => {
  // An older server, or a period without deposits: no line.
  assert.equal(investSummary(undefined), null);
  assert.equal(investSummary({ count: 0, total: 0 }), null);
  assert.deepEqual(investSummary({ count: 2, total: 200000 }),
    { title: "إيداعات المحفظة المستلمة", sign: "", amount: 200000, detail: "2 إيداع · صافي ما دخل عهدتك منها" });
  // Only a correction falls in the period (the cash was taken earlier): it left his custody, and the line says so.
  assert.deepEqual(investSummary({ count: 0, total: -120000 }),
    { title: "تصحيح إيداعات المحفظة", sign: "−", amount: 120000, detail: "خرج من عهدتك بقيد تصحيح من الإدارة" });
  // The period's corrections outweigh what he took in it.
  assert.deepEqual(investSummary({ count: 1, total: -70000 }),
    { title: "تصحيح إيداعات المحفظة", sign: "−", amount: 70000, detail: "1 إيداع استلمته، والتصحيحات أكبر منه في هذه الفترة" });
  // Taken and corrected in full in the same period: nothing net, still told.
  assert.deepEqual(investSummary({ count: 1, total: 0 }),
    { title: "إيداعات المحفظة المستلمة", sign: "", amount: 0, detail: "1 إيداع · صافي ما دخل عهدتك منها" });
  // The round's line follows the same direction, and the lines still add up to what is owed.
  const money: RoundSummary["money"] = { opening: 500000, collections: 100000, pickups: 50000, payments: 200000, adjustments: 0, closing: 230000, wallet_fees: 0, invest_deposits: -120000 };
  const rows = roundMoneyRows(money);
  assert.deepEqual(rows[2], { key: "invest", label: "تصحيح إيداعات المحفظة", value: -120000 });
  assert.equal(rows.reduce((n, r) => n + r.value, 0), 230000);
});

test("the custody explanation includes both peer directions and company-funded reward delivery", () => {
  const steps = custodySteps(overview({ peer_in: 7000, peer_out: 3000, reward_delivery_fees: 1500, closing: 352500 }));
  assert.deepEqual(steps.filter(s => /peer_|reward_/.test(s.key)).map(s => [s.key,s.kind,s.value]), [
    ["peer_in","plus",7000], ["peer_out","minus",3000], ["reward_fees","minus",1500],
  ]);
  assert.equal(stepsGap(steps),0);
  assert.equal(ledgerIcon("reward_delivery_fee"),"truck");
  assert.equal(ledgerRef({reward_no:41}),"جائزة #41");
  const money: RoundSummary["money"] = { opening:1000,collections:0,pickups:0,payments:0,adjustments:0,closing:-500,reward_delivery_fees:1500 };
  assert.ok(roundMoneyRows(money).some(r => r.label === "أجور توصيل الجوائز" && r.value === -1500));
});

test("a call the customer asked for is urgent while due, with the time that suits her", () => {
  const noon = fromDamascus(2026, 12, 3, 12, 0).getTime();
  const past = new Date(noon - 60_000).toISOString();
  assert.equal(customerAsked(f({ due_at: past }), noon), null, "his own reminder is not hers");
  assert.deepEqual(customerAsked(f({ due_at: past, requested_by: "customer" }), noon),
    { text: "الزبون متاح الآن", label: "طلب الزبون أن تتصل به الآن", suits: null });
  const asked = customerAsked(f({ due_at: past, requested_by: "customer", suits_from: fromDamascus(2026, 12, 3, 15, 0).toISOString(),
    suits_to: fromDamascus(2026, 12, 3, 17, 0).toISOString() }), noon);
  assert.equal(asked?.text, "الزبون متاح · يناسبه اليوم، 3:00 م–5:00 م");
  assert.equal(customerAsked(f({ due_at: new Date(noon + 3600_000).toISOString(), requested_by: "customer" }), noon), null, "moved later: an ordinary reminder");
  assert.equal(customerAsked(f({ due_at: past, requested_by: "customer", status: "done" }), noon), null);
});
