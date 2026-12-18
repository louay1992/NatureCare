// Time-limited discounts (docs/offers-variants-plan.ar.md, phase 2; docs/offers-engine.ar.md). The server prices every
// offer; the apps only read what it sends and say it: the discount, how long it lasts, how many pieces are left, how
// many one order may take, what the customer saved, and why a saved profit was lowered to the offer's cap.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clampSavedProfit, countdownTick, discountLabel, discountSpoken, endedMessage, endedOffers, offerCountdown, offerQtyLimit, offerSavings,
  perOrderLabel, readLineOffer, readOffer, remainingHint, readableInk,
} from "../../../packages/naturecare-ui/src/offer.ts";

const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).getTime();
const iso = (time: number) => new Date(time).toISOString();
const HOUR = 3600_000, MINUTE = 60_000;

test("the discount reads «−20%» for a percent (one left-to-right run) and «خصم 10,000» for an amount", () => {
  assert.equal(discountLabel({ discount_type: "percent", discount_value: 20 }), "⁦−20%⁩");
  assert.equal(discountLabel({ discount_type: "percent", discount_value: "12.50" as never }), "⁦−12.5%⁩");
  assert.equal(discountLabel({ discount_type: "amount", discount_value: 10000 }), "خصم 10,000");
  assert.equal(discountLabel({ discount_type: "amount", discount_value: 1250000.5 }), "خصم 1,250,000.5");
  assert.equal(discountLabel({ discount_type: "other" as never, discount_value: 5 }), "عرض");
  assert.equal(discountSpoken({ discount_type: "percent", discount_value: 20 }), "خصم 20 بالمئة");
  assert.equal(discountSpoken({ discount_type: "amount", discount_value: 10000 }), "خصم 10,000 ليرة");
});

test("a narrow place (a compact row's pill) reads an amount as «−10,000», one left-to-right run; a percent is already short", () => {
  assert.equal(discountLabel({ discount_type: "amount", discount_value: 10000 }, { short: true }), "⁦−10,000⁩");
  assert.equal(discountLabel({ discount_type: "percent", discount_value: 20 }, { short: true }), "⁦−20%⁩");
  assert.equal(discountLabel({ discount_type: "other" as never, discount_value: 5 }, { short: true }), "عرض");
});

test("the countdown names hours and minutes under 72 hours, the weekday within a week, then the date; nothing without an end", () => {
  const now = at(2026, 12, 7, 10, 0); // a Monday
  assert.equal(offerCountdown(null, now), null);
  assert.equal(offerCountdown(undefined, now), null);
  assert.equal(offerCountdown("not a date", now), null);
  const soon = offerCountdown(iso(now + 5 * HOUR + 20 * MINUTE + 30_000), now)!;
  assert.equal(soon.text, "ينتهي خلال 5 س 20 د");
  assert.equal(soon.kind, "hours");
  assert.equal(soon.urgent, true);
  assert.equal(soon.spoken, "ينتهي العرض خلال 5 ساعات و20 دقيقة");
  // A narrow card says the time alone beside its clock icon.
  assert.equal(soon.short, "5 س 20 د");
  assert.equal(offerCountdown(iso(now + 3 * HOUR), now)!.text, "ينتهي خلال 3 س");
  assert.equal(offerCountdown(iso(now + 45 * MINUTE), now)!.text, "ينتهي خلال 45 د");
  assert.equal(offerCountdown(iso(now + 40_000), now)!.text, "ينتهي خلال أقل من دقيقة");
  const long = offerCountdown(iso(now + 50 * HOUR + 2 * MINUTE), now)!;
  assert.equal(long.text, "ينتهي خلال 50 س 2 د");
  assert.equal(long.urgent, false);
  assert.equal(long.spoken, "ينتهي العرض خلال 50 ساعة ودقيقتين");
  assert.equal(offerCountdown(iso(now + HOUR + MINUTE), now)!.spoken, "ينتهي العرض خلال ساعة ودقيقة");
  // 72 hours and more, within the week: the weekday it ends on.
  const thursday = offerCountdown(iso(at(2026, 12, 10, 18, 0)), now)!;
  assert.equal(thursday.text, "حتى الخميس");
  assert.equal(thursday.kind, "days");
  assert.equal(thursday.spoken, "ينتهي العرض يوم الخميس");
  assert.equal(thursday.short, "حتى الخميس");
  // Six days ahead keeps the weekday; the same weekday a week later would read as today, so it takes the date.
  assert.equal(offerCountdown(iso(at(2026, 12, 13, 9, 0)), now)!.text, "حتى الأحد");
  assert.equal(offerCountdown(iso(at(2026, 12, 14, 9, 0)), now)!.text, "حتى 14 كانون الأول");
  const later = offerCountdown(iso(at(2027, 1, 3, 12, 0)), now)!;
  assert.equal(later.text, "حتى 3 كانون الثاني 2027");
  assert.equal(later.kind, "date");
  // A narrow card cannot hold a month's name (it was cut to «حتى 17 كانون الثا…»): its short form is the day and month.
  assert.equal(offerCountdown(iso(at(2026, 12, 14, 9, 0)), now)!.short, "حتى 14/12");
  assert.equal(later.short, "حتى 3/1/2027");
  assert.equal(offerCountdown(iso(now - MINUTE), now)!.text, "انتهى العرض");
  assert.equal(offerCountdown(iso(now - MINUTE), now)!.kind, "ended");
  assert.equal(offerCountdown(iso(now - MINUTE), now)!.short, "انتهى");
});

test("the countdown wakes when its minute changes, never every second", () => {
  const now = at(2026, 12, 7, 10, 0, 0);
  // 5 h 20 min 30 s left: the minute changes in 30 s.
  assert.equal(countdownTick(iso(now + 5 * HOUR + 20 * MINUTE + 30_000), now), 30_000 + 250);
  assert.equal(countdownTick(iso(now + 5 * HOUR), now), MINUTE + 250);
  // Days away: once a minute is plenty (the weekday and the date change at most once a day).
  assert.equal(countdownTick(iso(now + 100 * HOUR), now), MINUTE);
  assert.equal(countdownTick(null, now), null);
  assert.equal(countdownTick(iso(now - 1), now), null);
  for (let offset = 1; offset < 80 * HOUR; offset += 7919_000) assert.ok(countdownTick(iso(now + offset), now)! >= 250);
});

test("the pieces left are named only when 20 or fewer remain", () => {
  assert.equal(remainingHint(null), null);
  assert.equal(remainingHint(undefined), null);
  assert.equal(remainingHint(21), null);
  assert.equal(remainingHint(20), "بقي 20 قطعة");
  assert.equal(remainingHint(11), "بقي 11 قطعة");
  assert.equal(remainingHint(7), "بقي 7 قطع");
  assert.equal(remainingHint(3), "بقي 3 قطع");
  assert.equal(remainingHint(2), "بقيت قطعتان");
  assert.equal(remainingHint(1), "بقيت قطعة واحدة");
  assert.equal(remainingHint(0), null);
  assert.equal(remainingHint(Number.NaN), null);
});

test("one order takes the smallest of the product's limit, the offer's per-order limit and the pieces left", () => {
  assert.deepEqual(offerQtyLimit({ max_order_qty: 10 }), { max: 10, by: "product" });
  assert.deepEqual(offerQtyLimit({ max_order_qty: null }), { max: 10000, by: "product" });
  assert.deepEqual(offerQtyLimit({ max_order_qty: 10, offer: { max_per_order: 3, remaining: null } }), { max: 3, by: "offer" });
  assert.deepEqual(offerQtyLimit({ max_order_qty: 10, offer: { max_per_order: 5, remaining: 2 } }), { max: 2, by: "remaining" });
  assert.deepEqual(offerQtyLimit({ max_order_qty: 2, offer: { max_per_order: 5, remaining: 9 } }), { max: 2, by: "product" });
  assert.deepEqual(offerQtyLimit({ max_order_qty: null, offer: { max_per_order: null, remaining: null } }), { max: 10000, by: "product" });
  assert.equal(perOrderLabel(1), "قطعة واحدة في الطلب الواحد");
  assert.equal(perOrderLabel(2), "قطعتان في الطلب الواحد");
  assert.equal(perOrderLabel(3), "حتى 3 قطع في الطلب الواحد");
  assert.equal(perOrderLabel(12), "حتى 12 قطعة في الطلب الواحد");
});

test("the customer's saving is the regular unit price less the offer unit price, for every offer line of the quote", () => {
  assert.equal(offerSavings([]), 0);
  assert.equal(offerSavings([
    { qty: 2, unit_price: 45000, offer: { regular_unit_price: 55000 } },
    { qty: 1, unit_price: 30000 },
    { qty: 3, unit_price: 19999.99, offer: { regular_unit_price: 25000 } },
  ]), 2 * 10000 + 3 * 5000.01);
  // A malformed or higher «regular» price never shows a negative saving.
  assert.equal(offerSavings([{ qty: 2, unit_price: 45000, offer: { regular_unit_price: 40000 } }, { qty: 1, unit_price: 1, offer: { regular_unit_price: "x" as never } }]), 0);
});

test("a saved profit above the offer's lower cap is lowered to the cap, and says so", () => {
  assert.deepEqual(clampSavedProfit(null, 5000), { amount: null, clamped: false });
  assert.deepEqual(clampSavedProfit(undefined, 5000), { amount: null, clamped: false });
  assert.deepEqual(clampSavedProfit(4000, 5000), { amount: 4000, clamped: false });
  assert.deepEqual(clampSavedProfit(5000, 5000), { amount: 5000, clamped: false });
  assert.deepEqual(clampSavedProfit(8000, 5000), { amount: 5000, clamped: true });
  assert.deepEqual(clampSavedProfit(Number.NaN, 5000), { amount: null, clamped: false });
});

test("an offer is read only when its shape is whole; numbers sent as text are accepted", () => {
  const raw = { id: "o1", kind: "discount", title: "عرض الشتاء", description: "", discount_type: "percent", discount_value: "20.00",
    starts_at: "2026-12-01T00:00:00Z", ends_at: null, max_per_order: "3", remaining: null };
  assert.deepEqual(readOffer(raw), { id: "o1", kind: "discount", title: "عرض الشتاء", description: "", discount_type: "percent", discount_value: 20,
    starts_at: "2026-12-01T00:00:00Z", ends_at: null, max_per_order: 3, remaining: null });
  assert.equal(readOffer(null), undefined);
  assert.equal(readOffer(false), undefined);
  assert.equal(readOffer({ ...raw, title: "" }), undefined);
  assert.equal(readOffer({ ...raw, discount_type: "free" }), undefined);
  assert.equal(readOffer({ ...raw, discount_value: 0 }), undefined);
  assert.equal(readOffer({ ...raw, ends_at: "soon" })?.ends_at, null);
  const line = readLineOffer({ id: "o1", kind: "discount", role: "discount", title: "عرض الشتاء", discount_type: "amount", discount_value: 10000,
    ends_at: "2026-12-10T00:00:00Z", regular_unit_price: "55000", regular_price: 50000 });
  assert.deepEqual(line, { id: "o1", kind: "discount", role: "discount", title: "عرض الشتاء", discount_type: "amount", discount_value: 10000,
    ends_at: "2026-12-10T00:00:00Z", regular_unit_price: 55000, regular_price: 50000 });
  assert.equal(readLineOffer(null), undefined);
  assert.equal(readLineOffer({ title: "x" }), undefined);
});

test("a re-quote names the offers that ended since the last quote: a line that had an offer comes back without one", () => {
  const before = [
    { product_id: "a", name: "كريم", offer: { title: "عرض الشتاء" } },
    { product_id: "b", name: "شامبو", offer: { title: "أسبوع الشعر" } },
    { product_id: "c", name: "سيروم" },
  ];
  assert.deepEqual(endedOffers(before, [
    { product_id: "a", name: "كريم" },
    { product_id: "b", name: "شامبو", offer: { title: "أسبوع الشعر" } },
    { product_id: "c", name: "سيروم" },
  ]), [{ product_id: "a", name: "كريم", title: "عرض الشتاء" }]);
  // A product removed from the cart is not an ended offer; each line that lost its offer is named.
  assert.deepEqual(endedOffers(before, [{ product_id: "c", name: "سيروم" }]), []);
  assert.deepEqual(endedOffers([{ product_id: "a", name: "كريم", offer: { title: "عرض" } }, { product_id: "d", name: "مقشر", offer: { title: "عرض" } }],
    [{ product_id: "a", name: "كريم" }, { product_id: "d", name: "مقشر" }]).map((x) => x.title), ["عرض", "عرض"]);
  assert.deepEqual(endedOffers(undefined, []), []);
  assert.equal(endedMessage([{ product_id: "a", name: "كريم", title: "عرض الشتاء" }]), "انتهى عرض «عرض الشتاء»؛ عاد السعر العادي.");
  assert.equal(endedMessage([{ product_id: "a", name: "كريم", title: "عرض" }, { product_id: "d", name: "مقشر", title: "عرض" }]), "انتهى عرض «عرض»؛ عاد السعر العادي.");
  assert.equal(endedMessage([{ product_id: "a", name: "كريم", title: "عرض الشتاء" }, { product_id: "b", name: "شامبو", title: "أسبوع الشعر" }]),
    "انتهى عرضا «عرض الشتاء» و«أسبوع الشعر»؛ عادت الأسعار العادية.");
  assert.equal(endedMessage([{ product_id: "a", name: "1", title: "أ" }, { product_id: "b", name: "2", title: "ب" }, { product_id: "c", name: "3", title: "ج" }]),
    "انتهت عروض «أ» و«ب» و«ج»؛ عادت الأسعار العادية.");
  assert.equal(endedMessage([]), "");
});

test("the discount tag's ink is whichever of the two inks reads better on the theme's accent", () => {
  assert.equal(readableInk("#d4aa5c", "#14301f", "#ffffff"), "#14301f");
  assert.equal(readableInk("#292823", "#14301f", "#ffffff"), "#ffffff");
  assert.equal(readableInk("#DDB86E", "#14301f", "#ffffff"), "#14301f");
  assert.equal(readableInk("#E19AA6", "#14301f", "#ffffff"), "#14301f");
});
