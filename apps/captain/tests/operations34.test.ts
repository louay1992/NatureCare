import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanced, callChoices, changeSummary, damascusDay, fromDamascus, groupByArea, isPostponedAway, pendingNew, postponeChoices,
  postponedGroups, reminderChoices, relative, shiftDay, sortWithDue, successor, unseen, validateCall, validatePostpone, when,
  type Followup,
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
