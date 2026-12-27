import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyLens, defaultLenses, orderLayout, withLayout, isDefaultLens, lensKeyOf, moveItem, orderBy, parseIdList, parseLenses, parseManual, planBadge, planTime,
  serializeLenses, serializeManual, sortChoices, toHindi,
} from "../src/domain/lens.ts";
import { normalizePreferences } from "../src/domain/preferences.ts";

const order = (id: string, extra: Record<string, unknown> = {}) => ({
  id, order_no: 1, captain_id: "c", status: "in_delivery", customer_name: id, customer_phone: "", items_total: 0, delivery_fee: 0,
  total: 0, created_at: "2026-12-01T08:00:00Z", order_items: [{ id: "i", qty: 1, unit_price: 1, list_price: 1, products: { name: "x" } }],
  ...extra,
}) as any;
const ids = (list: { id: string }[]) => list.map((o) => o.id);

test("every state has its own lens; area grouping is on for new and in-delivery orders out of the box", () => {
  assert.equal(lensKeyOf("assigned"), "assigned");
  assert.equal(lensKeyOf("no_answer"), "followup");
  assert.equal(lensKeyOf("delivered"), "done");
  assert.equal(defaultLenses.assigned.group, true);
  assert.equal(defaultLenses.in_delivery.group, true);
  assert.equal(defaultLenses.in_delivery.sort, "plan");
  for (const choices of Object.values(sortChoices)) assert.ok(choices.length >= 2);
});

test("lenses round-trip and reject unknown states or sorts that do not belong to a state", () => {
  const parsed = parseLenses("assigned=0.amount;in_delivery=1.note;followup=1.plan;evil=1.oldest;postponed=x.soonest");
  assert.deepEqual(parsed.assigned, { group: false, sort: "amount" });
  assert.deepEqual(parsed.in_delivery, { group: true, sort: "note" });
  assert.deepEqual(parsed.followup, defaultLenses.followup, "«plan» is not a follow-up sort");
  assert.deepEqual(parseLenses(serializeLenses(parsed)), parsed);
  assert.equal(isDefaultLens("in_delivery", parsed.in_delivery), false);
  assert.equal(isDefaultLens("done", parsed.done), true);
});

test("manual orders and id lists are bounded, deduplicated and safe", () => {
  const manual = parseManual("in_delivery=a,b,a,../x,c;nope=z");
  assert.deepEqual(manual, { in_delivery: ["a", "b", "c"] });
  assert.equal(serializeManual(manual), "in_delivery=a,b,c");
  assert.deepEqual(parseIdList("x,y,x,<bad>,z", 2), ["x", "y"]);
  const prefs = normalizePreferences({ lenses: "assigned=0.pieces", manualOrders: "assigned=o1,o2", reorder: "arrows", askPlan: false, areaOrder: "a1,a2" });
  assert.equal(prefs.reorder, "arrows");
  assert.equal(prefs.askPlan, false);
  assert.equal(parseLenses(prefs.lenses).assigned.sort, "pieces");
  assert.equal(prefs.manualOrders, "assigned=o1,o2");
  assert.equal(normalizePreferences({ reorder: "swipe" }).reorder, "drag");
});

test("sorts: planned time first then without, notes together, route areas first, manual order kept", () => {
  const list = [
    order("late", { captain_eta: "2026-12-01T12:00:00Z", captain_note: "الشعلان" }),
    order("none", { created_at: "2026-12-01T07:00:00Z" }),
    order("soon", { captain_eta: "2026-12-01T10:00:00Z", captain_note: "المزة" }),
    order("mazza2", { captain_note: "المزة", created_at: "2026-12-01T09:00:00Z" }),
  ];
  assert.deepEqual(ids(applyLens(list, "plan")), ["soon", "late", "none", "mazza2"]);
  assert.deepEqual(ids(applyLens(list, "note")), ["late", "soon", "mazza2", "none"]);
  const route = [order("far", { area_id: "x" }), order("near", { area_id: "a", created_at: "2026-12-01T09:00:00Z" })];
  assert.deepEqual(ids(applyLens(route, "route", { routeAreas: new Set(["a"]) })), ["near", "far"]);
  assert.deepEqual(ids(applyLens(list, "manual", { manual: ["mazza2", "late"] })), ["mazza2", "late", "none", "soon"], "new ones join after, oldest first");
  const amounts = [order("a", { total: 10 }), order("b", { total: 90 })];
  assert.deepEqual(ids(applyLens(amounts, "amount")), ["b", "a"]);
});

test("follow-ups: due calls first, then the oldest; next call by time", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const followups = new Map([
    ["due", { call: { due_at: "2026-12-01T11:00:00Z" } }],
    ["later", { call: { due_at: "2026-12-01T15:00:00Z" } }],
  ]);
  const list = [order("plain", { created_at: "2026-12-01T06:00:00Z" }), order("later"), order("due")];
  assert.deepEqual(ids(applyLens(list, "overdue", { followups, now })), ["due", "plain", "later"]);
  assert.deepEqual(ids(applyLens(list, "nextCall", { followups, now })), ["due", "later", "plain"]);
});

test("moving and ordering by a saved list", () => {
  assert.deepEqual(moveItem(["a", "b", "c", "d"], 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(orderBy(["x", "y", "z"], (s) => s, ["z"]), ["z", "x", "y"]);
});

test("the plan badge reads in Arabic-Indic digits and says how late", () => {
  assert.equal(toHindi("4:15"), "٤:١٥");
  assert.match(planTime("2026-12-01T13:15:00Z"), /٤:١٥/, "16:15 in Damascus is ٤:١٥ م");
  const now = Date.parse("2026-12-01T13:35:00Z");
  const badge = planBadge({ captain_note: "المزة", captain_eta: "2026-12-01T13:15:00Z" }, now)!;
  assert.match(badge.text, /^المزة · ٤:١٥/);
  assert.equal(badge.late, "متأخر ٢٠ د");
  assert.equal(planBadge({ captain_note: " ", captain_eta: null }), null);
  assert.equal(planBadge({ captain_note: "عند الجامع", captain_eta: null })!.text, "عند الجامع");
});

test("the three layouts preserve sort and do not leak across statuses or density changes", () => {
  const previous = parseLenses("assigned=1.amount;in_delivery=0.note");
  assert.equal(orderLayout(previous.assigned),"area");
  assert.equal(orderLayout(previous.in_delivery),"single");
  for (const layout of ["single","area","joined"] as const) {
    const next = withLayout(previous.assigned,layout);
    const lenses = serializeLenses({...previous,assigned:next});
    for (const cardDensity of ["comfortable","compact","dense"] as const) {
      const current = parseLenses(normalizePreferences({cardDensity,lenses}).lenses);
      assert.equal(orderLayout(current.assigned),layout);
      assert.equal(current.assigned.sort,"amount");
      assert.deepEqual(current.in_delivery,previous.in_delivery);
    }
  }
  assert.deepEqual(parseLenses("constructor=1.amount;assigned=1.invalid.joined"),defaultLenses);
});
