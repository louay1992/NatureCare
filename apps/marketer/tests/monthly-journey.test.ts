import assert from "node:assert/strict";
import test from "node:test";
import type { MonthlyActivity, MonthlyTask } from "../src/live/plus/monthly/api.ts";
import { prizeAmount, prizeTerms, prizeText, receiptText, stepState, taskProgress, visibleStepTitle } from "../src/live/plus/monthly/journeyModel.ts";

const task: MonthlyTask = { position: 2, metric: "orders", title: "مهمة", description: null, target: 3, confirmed: 1, pending: 2, product_id: null, province: null, offer_ids: null };

test("only settled amounts advance the monthly ticket, with metric-specific units", () => {
  for (const metric of ["orders", "province", "offers", "product", "product_province"] as const) {
    const p = taskProgress({ ...task, metric }, false);
    assert.equal(p.percent, 33);
    assert.ok(p.hint.includes(metric.startsWith("product") ? "قطعتان" : "طلبان"));
    assert.match(p.waiting, /التسليم أو التحصيل/);
  }
  assert.equal(taskProgress({ ...task, confirmed: 5 }, false).percent, 100);
});

test("net-value missions never suggest topping up a different order, including when amounts are hidden", () => {
  const value = { ...task, metric: "value" as const, target: 1200000, confirmed: 650000, pending: 590000 };
  const visible = taskProgress(value, false);
  assert.match(visible.hint, /طلب واحد/);
  assert.match(visible.rule, /لا تُجمع/);
  assert.equal(visible.percent, 54);
  assert.doesNotMatch(JSON.stringify(visible), /550,000/);
  assert.doesNotMatch(JSON.stringify(taskProgress(value, true)), /650,?000|590,?000|1,?200,?000/);
});

test("the pending station announces a reveal without showing its title", () => {
  const step = { position: 2, state: "locked" as const, opened: false, title: "سرية" };
  const activity: MonthlyActivity = { status: "scratch", task: null, next: task, steps: [step], completed_count: 1,
    completion_id: "id", message: null, reward: null, campaign: null };
  assert.equal(stepState(step, activity), "جاهزة للكشف");
  assert.equal(visibleStepTitle(step, activity), null);
  assert.equal(visibleStepTitle({ ...step, state: "current", opened: true }, activity), null);
  assert.equal(visibleStepTitle({ ...step, state: "done", opened: true }, activity), step.title);
});

test("the ticket separates receiving a voucher from receiving a parcel and respects masked values", () => {
  const prize = { label: "جائزة", id: null, claimed_at: null, points: 1, value: 13000 };
  assert.match(receiptText({ ...prize, kind: "product_delivery" }, false), /اطلبي استلام/);
  assert.doesNotMatch(receiptText({ ...prize, kind: "invoice_percent" }, false), /اطلبي استلام/);
  assert.equal(prizeText("invoice_percent", 12, false), "خصم 12٪");
  assert.equal(prizeText(undefined, 2, false), "نقطتان");
  for (const kind of ["cash", "product_amount", "product_credit", "points"]) {
    assert.doesNotMatch(prizeText(kind, 13000, true), /13,?000/);
    assert.doesNotMatch(receiptText({ ...prize, kind }, true), /13,?000/);
  }
  const terms = prizeTerms({ ...prize, kind: "product_amount", terms: { version: 1, valid_days: 15, channels: ["customer"], min_unit: 27000 } }, true);
  assert.match(terms, /طلبات الزبائن/);
  assert.match(terms, /15 يوم/);
  assert.doesNotMatch(terms, /13,?000|27,?000/);
});


test("older monthly campaigns use their actual point grant, never the default reward value", () => {
  assert.equal(prizeAmount({ kind: "points", points: 1200, value: 1 }), 1200);
  assert.equal(prizeAmount({ points: 1200 }), 1200);
  assert.equal(prizeAmount({ kind: "cash", points: 1, value: 50000 }), 50000);
});
