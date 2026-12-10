import { test } from "node:test";
import assert from "node:assert/strict";
import { applySectionFilter, sectionFilterOptions, sectionAreaGroups } from "../src/domain/shipping-filters.ts";
import type { Order } from "../src/domain/types.ts";

const base = { captain_id: "c", customer_phone: "0944", total: 100, status: "assigned", fulfillment_type: "shipping", order_items: [{ qty: 1 }],
  created_at: "2026-12-02T08:00:00Z", status_at: "2026-12-02T08:00:00Z" } as unknown as Order;
const o = (n: number, extra: Partial<Order>) => ({ ...base, id: "o" + n, order_no: n, customer_name: "زبون " + n, ...extra }) as Order;
const areas = [{ id: "a1", name: "الشهباء", province: "حلب" }, { id: "a2", name: "الفرقان", province: "حلب" }, { id: "a3", name: "المزة", province: "دمشق" }];
const ctx = { due: {}, reminded: new Set<string>(), matches: new Set<string>(), companies: { co1: "زاجل", co2: "الأمل" }, areas, provinces: [], now: Date.parse("2026-12-02T12:00:00Z") };

test("confirm: contact outcome chips with counts, an area row when there are two areas or more", () => {
  const list = [o(1, { shipping_stage: "awaiting_confirmation", area_id: "a1" }), o(2, { shipping_stage: "awaiting_confirmation", area_id: "a2", shipping_contact: "no_answer" }),
    o(3, { shipping_stage: "awaiting_confirmation", area_id: "a2", shipping_contact: "closed" })];
  const opts = sectionFilterOptions("confirm", list, ctx);
  assert.deepEqual(opts.chips.map((c) => [c.key, c.label, c.count]), [["fresh", "لم يُتصل بعد", 1], ["no_answer", "لم يرد", 1], ["closed", "مغلق", 1]]);
  assert.deepEqual(opts.areas.map((a) => [a.key, a.label, a.count]), [["a2", "الفرقان", 2], ["a1", "الشهباء", 1]]);
  assert.equal(opts.companies.length, 0, "one company: no company row");
  assert.deepEqual(applySectionFilter("confirm", list, { chip: "no_answer" }, ctx).map((x) => x.order_no), [2]);
  assert.deepEqual(applySectionFilter("confirm", list, { area: "a2" }, ctx).map((x) => x.order_no), [2, 3]);
  assert.deepEqual(applySectionFilter("confirm", list, { area: "a2", chip: "fresh" }, ctx).map((x) => x.order_no), []);
});

test("a filter row appears only when it has two choices or more", () => {
  const one = [o(1, { shipping_stage: "awaiting_confirmation", area_id: "a1" }), o(2, { shipping_stage: "awaiting_confirmation", area_id: "a1" })];
  const opts = sectionFilterOptions("confirm", one, ctx);
  assert.equal(opts.areas.length, 0);
  assert.equal(opts.chips.length, 0, "every order is «لم يُتصل بعد»: nothing to choose");
});

test("ready: the match badge and filter use the same replacement availability", () => {
  const list = [o(1, { shipping_stage: "awaiting_handoff" }), o(2, { shipping_stage: "awaiting_handoff" })];
  const context = { ...ctx, matches: new Set(["o2"]) };
  const options = sectionFilterOptions("ready", list, context);
  assert.deepEqual(options.chips.map(({ key, count }) => [key, count]), [["match", 1], ["no_match", 1]]);
  assert.deepEqual(applySectionFilter("ready", list, { chip: "match" }, context).map((x) => x.id), ["o2"]);
  assert.deepEqual(applySectionFilter("ready", list, { chip: "no_match" }, context).map((x) => x.id), ["o1"]);
});

test("at the company: by stage and the notice to update; company row with two companies", () => {
  const list = [o(1, { shipping_stage: "handed_to_carrier", status: "in_delivery", shipping_company_id: "co1" }),
    o(2, { shipping_stage: "in_transit", status: "in_delivery", shipping_company_id: "co2", receipt_update_pending: true })];
  const opts = sectionFilterOptions("at_company", list, ctx);
  assert.deepEqual(opts.chips.map((c) => c.label), ["سُلّمت للشركة", "في الطريق", "إشعار يحتاج تحديثاً"]);
  assert.deepEqual(opts.companies.map((c) => [c.label, c.count]), [["الأمل", 1], ["زاجل", 1]]);
  assert.deepEqual(applySectionFilter("at_company", list, { company: "co1" }, ctx).map((x) => x.order_no), [1]);
  assert.deepEqual(applySectionFilter("at_company", list, { chip: "notice" }, ctx).map((x) => x.order_no), [2]);
});

test("pickup due: reminded today or not; delivered: today or the last seven days", () => {
  const pick = [o(1, { shipping_stage: "in_transit", status: "in_delivery" }), o(2, { shipping_stage: "arrived", status: "in_delivery" })];
  const opts = sectionFilterOptions("pickup_due", pick, { ...ctx, reminded: new Set(["o2"]) });
  assert.deepEqual(opts.chips.map((c) => [c.label, c.count]), [["لم يُذكَّر اليوم", 1], ["ذُكّر اليوم", 1]]);
  const done = [o(1, { shipping_stage: "delivered_by_carrier", status: "delivered", delivered_at: "2026-12-02T09:00:00Z" }),
    o(2, { shipping_stage: "delivered_by_carrier", status: "delivered", delivered_at: "2026-11-28T09:00:00Z" }),
    o(3, { shipping_stage: "delivered_by_carrier", status: "delivered", delivered_at: "2026-11-01T09:00:00Z" })];
  assert.deepEqual(applySectionFilter("delivered", done, { chip: "today" }, ctx).map((x) => x.order_no), [1]);
  assert.deepEqual(applySectionFilter("delivered", done, { chip: "week" }, ctx).map((x) => x.order_no), [1, 2]);
});

test("a stale choice that no longer exists shows everything instead of an empty list", () => {
  const list = [o(1, { shipping_stage: "awaiting_confirmation", area_id: "a1" })];
  assert.equal(applySectionFilter("confirm", list, { area: "gone" }, ctx).length, 1);
});

test("area groups: by province then area, the section's own order kept inside each group", () => {
  const list = [o(1, { area_id: "a3" }), o(2, { area_id: "a1" }), o(3, { area_id: "a2" }), o(4, { area_id: "a1" })];
  const g = sectionAreaGroups(list, ctx);
  assert.deepEqual(g.map((x) => [x.label, x.orders.map((y) => y.order_no)]), [["حلب · الشهباء", [2, 4]], ["حلب · الفرقان", [3]], ["دمشق · المزة", [1]]]);
  assert.equal(sectionAreaGroups([o(1, { area_id: "a1" })], ctx).length, 1);
  assert.equal(sectionAreaGroups([o(1, { area_id: "unknown", governorate: "حمص" })], ctx)[0].label, "حمص", "an unknown area reads as its province");
});
