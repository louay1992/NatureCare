import assert from "node:assert/strict";
import { test } from "node:test";
import type { Catalog, Order } from "../src/live/model.ts";
import {
  bestSeller, campaignFocus, countdown, dealFocus, goalPace, greetingOf, ordersSummary, pickupFocus, repeatCandidate, rewardFocus,
  salesWeek, stageOrder, tierProgress, welcomeLine,
} from "../src/live/storefront/homeStage.ts";

// Wednesday 9 December 2026, 10:00 in Damascus (07:00 UTC).
const now = Date.parse("2026-12-09T07:00:00Z");
const day = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();
const order = (id: string, status: string, at: number, extra: Partial<Order> = {}): Order => ({
  id, order_no: Number(id.replace(/\D/g, "")) || 1, status, customer_name: "ريم", customer_address: "", customer_phone: "0933" + id,
  created_at: iso(at), delivered_at: status === "delivered" ? iso(at) : null, delivery_fee: 5000, total: 55000, items_total: 50000,
  assignment_reason: null, items: [{ product_id: "p1", name: "كريم", qty: 1, unit_price: 50000, profit: 10000 }], ...extra,
});
const product = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: "منتج " + id, category_id: "c", description: "", price: 40000, max_profit: 5000, max_order_qty: 5, media: [], ...extra });
const catalog = (products: ReturnType<typeof product>[]): Catalog => ({ categories: [], provinces: [], areas: [], products } as unknown as Catalog);

test("the welcome greets by the hour in Damascus and says one true thing about her day", () => {
  assert.equal(greetingOf(Date.parse("2026-12-09T05:00:00Z")), "صباح الخير");
  assert.equal(greetingOf(Date.parse("2026-12-09T11:00:00Z")), "نهارك سعيد");
  assert.equal(greetingOf(Date.parse("2026-12-09T17:00:00Z")), "مساء الخير");
  assert.equal(welcomeLine({ moving: 2, cartCount: 3, todayOrders: 1 }), "طلبان في الطريق إلى زبوناتك الآن.");
  assert.equal(welcomeLine({ moving: 0, cartCount: 1, todayOrders: 0 }), "سلتك فيها منتج واحد بانتظار إكمال الطلب.");
  assert.equal(welcomeLine({ moving: 0, cartCount: 0, todayOrders: 3 }), "سجّلتِ اليوم 3 طلبات. استمري!");
});

test("the orders panel groups her orders and keeps the latest two", () => {
  const summary = ordersSummary([order("1", "in_delivery", now - 3 * day), order("2", "no_answer", now - day), order("3", "delivered", now), order("4", "cancelled", now - 2 * day)]);
  assert.deepEqual(summary.groups.map((g) => g.count), [1, 1, 1, 1]);
  assert.deepEqual(summary.latest.map((o) => o.id), ["3", "2"]);
});

test("sales cover seven days with the week before and today's figures merged in", () => {
  const orders = [order("1", "delivered", now - 1 * day), order("2", "delivered", now - 9 * day), order("3", "new", now - 3600_000), order("4", "cancelled", now - 1800_000)];
  const week = salesWeek(orders, now);
  assert.equal(week.days.length, 7);
  assert.equal(week.days[6].key, "2026-12-09");
  assert.equal(week.days[5].orders, 1);
  assert.equal(week.week, 50000);
  assert.equal(week.prior, 50000);
  assert.equal(week.change, 0);
  assert.equal(week.todayOrders, 2, "orders registered today, cancelled or not");
  assert.equal(week.todayProfit, 10000, "the cancelled one earns nothing");
});

test("the monthly goal says what is left, the days left and where her pace leads", () => {
  const pace = goalPace([order("1", "delivered", now - day), order("2", "delivered", now - 2 * day), order("3", "delivered", Date.parse("2026-11-20T10:00:00Z"))], 10, now);
  assert.equal(pace.delivered, 2);
  assert.equal(pace.remaining, 8);
  assert.equal(pace.daysLeft, 22);
  assert.equal(pace.forecast, 7);
  assert.equal(pace.percent, 20);
  assert.equal(pace.reached, false);
});

test("the points panel finds her tier, the next one and the way to it", () => {
  const tiers = [{ id: 1, title: "برونزية", threshold: 0, benefits: "" }, { id: 2, title: "فضية", threshold: 500, benefits: "" }, { id: 3, title: "ذهبية", threshold: 1500, benefits: "" }];
  const progress = tierProgress({ tiers, level_points: 1000, available: 820, expiring: 40, next_expiry: null });
  assert.equal(progress.tier, "فضية");
  assert.equal(progress.next, "ذهبية");
  assert.equal(progress.toNext, 500);
  assert.equal(progress.share, 0.5);
  assert.equal(tierProgress({ tiers, level_points: 2000, available: 0, expiring: 0 }).share, 1);
});

test("a reward ready to collect comes first, then the goal nearest its target, then a voucher", () => {
  const goal = (id: string, progress: number, extra = {}) => ({ id, title: "هدف " + id, reward: "", target: 10, progress, ends_at: iso(now + 5 * day), ...extra });
  assert.equal(rewardFocus({ goals: [goal("a", 4), goal("b", 10)], vouchers: [] } as never, now)?.kind, "claim");
  const closed = [{ ...goal("a", 9), winner_available: false }, { ...goal("b", 10), winner_available: false }];
  assert.equal(rewardFocus({ goals: closed, vouchers: [] } as never, now), null);
  assert.equal(rewardFocus({ goals: [...closed, goal("c", 2)], vouchers: [] } as never, now)?.kind, "goal");
  const open = rewardFocus({ goals: [goal("a", 4), goal("b", 7)], vouchers: [] } as never, now);
  assert.ok(open?.kind === "goal" && open.goal.id === "b" && open.daysLeft === 5);
  const voucher = rewardFocus({ goals: [], vouchers: [{ id: "v", code: "X", goal_id: null, title: "قسيمة", kind: "percent", value: 10, issued_at: iso(now), expires_at: iso(now + 2 * day), state: "active", status: "active" }] } as never, now);
  assert.equal(voucher?.kind, "voucher");
  assert.equal(rewardFocus(null, now), null);
});

test("campaigns and offers pick the one ending soonest, today's offer first", () => {
  const products = [
    product("a", { point_campaigns: [{ id: "1", title: "نقاط مضاعفة", extra_points: 20, ends_at: iso(now + 3 * day) }] }),
    product("b", { point_campaigns: [{ id: "2", title: "نقاط الخميس", extra_points: 10, ends_at: iso(now + day) }, { id: "3", title: "انتهت", extra_points: 10, ends_at: iso(now - day) }] }),
  ];
  assert.equal(campaignFocus(catalog(products), now)?.product.id, "b");
  assert.equal(campaignFocus(catalog([product("c")]), now), null);
  const offer = (ends: number, style?: string) => ({ id: "o" + ends, kind: "discount", title: "خصم", description: "", ends_at: iso(ends), max_per_order: null, remaining: null, discount_type: "percent", discount_value: 20, ...(style ? { style } : {}) });
  const deals = catalog([product("x", { offer: offer(now + 2 * day), regular_price: 50000 }), product("y", { offer: offer(now + 5 * day, "daily"), regular_price: 50000 })]);
  const deal = dealFocus(deals, now);
  assert.equal(deal?.product.id, "y", "today's 24-hour offer comes first");
  assert.equal(deal?.daily, true);
  assert.equal(deal?.count, 2);
  assert.equal(dealFocus(catalog([product("x", { offer: offer(now + 2 * day) }), product("z", { offer: offer(now + day) })]), now)?.product.id, "z");
});

test("a withdrawal shows while under review and for three days after its decision", () => {
  const w = (status: string, requested: number, decided?: number) => ({ id: status + requested, amount: 20000, status, requested_at: iso(requested), decided_at: decided ? iso(decided) : null });
  assert.equal(pickupFocus({ withdrawals: [w("paid", now - 9 * day, now - 8 * day), w("pending", now - day)] }, now)?.state, "pending");
  assert.equal(pickupFocus({ withdrawals: [w("paid", now - 2 * day, now - day)] }, now)?.state, "paid");
  assert.equal(pickupFocus({ withdrawals: [w("paid", now - 9 * day, now - 8 * day)] }, now), null);
  assert.equal(pickupFocus(null, now), null);
});

test("her best seller this month and a customer due for the same again", () => {
  const items = (id: string, qty: number) => [{ product_id: id, name: "x", qty, unit_price: 1, profit: 1 }];
  const orders = [order("1", "delivered", now - day, { items: items("p1", 2) }), order("2", "new", now, { items: items("p2", 3) }), order("3", "cancelled", now, { items: items("p3", 9) })];
  assert.equal(bestSeller(orders, catalog([product("p1"), product("p2"), product("p3")]), now)?.product.id, "p2");
  const due = order("9", "delivered", now - 30 * day, { customer_phone: "0999" });
  assert.equal(repeatCandidate([due], now)?.days, 30);
  assert.equal(repeatCandidate([due, order("10", "new", now - day, { customer_phone: "0999" })], now), null, "she ordered again since");
});

test("countdowns read in hours under a day and in days beyond", () => {
  assert.equal(countdown(now + 2 * 3600_000 + 14 * 60_000 + 9_000, now), "02:14:09");
  assert.equal(countdown(now + 3 * day + 5, now), "3 أيام");
  assert.equal(countdown(now - 5, now), "00:00:00");
});

test("«الأهم أولاً» moves what is happening now ahead, keeping her order otherwise", () => {
  const panels = [{ key: "sales", urgent: false }, { key: "balance", urgent: false }, { key: "tracking", urgent: true }];
  assert.deepEqual(stageOrder(panels, true).map((p) => p.key), ["tracking", "sales", "balance"]);
  assert.deepEqual(stageOrder(panels, false).map((p) => p.key), ["sales", "balance", "tracking"]);
});
