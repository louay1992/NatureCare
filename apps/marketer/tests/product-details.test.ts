// The product page's price card, its swipe-cards gallery, the brisk pump counter and the cart's empty scene (owner's
// brief, 7 December 2026). Pure rules only: the screens draw them.
import assert from "node:assert/strict";
import test from "node:test";
import { rollTiming } from "../../../packages/naturecare-ui/src/drum.ts";
import { axisLock, deckDrag, deckPose, deckRelease, deckStep, releaseSpeed, DECK_THROW } from "../../../packages/naturecare-ui/src/deck.ts";
import { priceEquation, equationLabel, profitForTarget, equivalentPieces } from "../src/live/storefront/priceEquation.ts";
import { cartView } from "../src/live/storefront/cartView.ts";
import { mediaKinds, firstOfKind } from "../src/live/storefront/media.ts";
import { nameKind, nameUnderHeader } from "../src/live/storefront/productName.ts";
import type { Product } from "../src/live/model.ts";

const product = (fields: Partial<Product> = {}): Product => ({
  id: "p1", name: "زيت الأرغان", category_id: "c1", description: "", price: 1890, max_profit: 945, max_order_qty: null, media: [], ...fields,
});

// ---- The equation: product price + her profit = the customer's price ---------------------------------------------

test("the owner's example reads 1,890 + 940 = 2,830 for one piece and 5,660 for two", () => {
  const one = priceEquation(product(), 1, "940");
  assert.equal(one.base, 1890);
  assert.equal(one.profit, 940);
  assert.equal(one.unit, 2830);
  assert.equal(one.total, 2830);
  assert.equal(one.problem, "");
  const two = priceEquation(product(), 2, "940");
  assert.equal(two.unit, 2830, "the piece price never changes with the quantity");
  assert.equal(two.total, 5660);
});

test("the cap is a valid profit and one more is refused with its reason, no customer price and no total", () => {
  const cap = priceEquation(product(), 1, "945");
  assert.equal(cap.unit, 2835);
  const over = priceEquation(product(), 1, "946");
  assert.equal(over.unit, null);
  assert.equal(over.total, null);
  assert.equal(over.profit, null);
  assert.match(over.problem, /السقف/);
  assert.equal(over.base, 1890, "the product price stays shown");
});

test("zero is a real profit; an empty or unreadable field shows no price and says why", () => {
  assert.equal(priceEquation(product(), 1, "0").unit, 1890);
  const empty = priceEquation(product(), 1, "");
  assert.equal(empty.unit, null);
  assert.match(empty.problem, /أدخلي/);
  assert.equal(priceEquation(product(), 1, "9,4,0").unit, null);
  assert.equal(priceEquation(product(), 1, "abc").unit, null);
});

test("Arabic digits and grouped thousands are read as typed", () => {
  assert.equal(priceEquation(product({ price: 105000, max_profit: 5000 }), 1, "٣١٥").unit, 105315);
  assert.equal(priceEquation(product({ price: 105000, max_profit: 5000 }), 1, "1,250").unit, 106250);
});

test("a large price keeps its sum exact (105,000 + 315 = 105,315)", () => {
  const e = priceEquation(product({ price: 105000, max_profit: 5000 }), 3, "315");
  assert.equal(e.unit, 105315);
  assert.equal(e.total, 315945);
});

test("a paid bundle sells at the regular price: the equation's product price is that price, not the offer's", () => {
  // linePreview's unit for a bundle (or a line she sold without its offer) is regular + profit.
  const e = priceEquation(product({ price: 1500, regular_price: 1890 }), 1, "100", { unit: 1990, profit: 100, total: 1990 });
  assert.equal(e.base, 1890);
  assert.equal(e.unit, 1990);
});

test("a screen reader hears each amount whole, with its currency, and «غير متاح» while the price is unknown", () => {
  assert.equal(equationLabel(priceEquation(product(), 1, "940")), "سعر المنتج 1,890 ل.س، زائد ربحك 940 ل.س، يساوي سعر الزبون 2,830 ل.س للقطعة");
  assert.equal(equationLabel(priceEquation(product(), 1, "")), "سعر المنتج 1,890 ل.س، زائد ربحك غير محدد، سعر الزبون غير متاح حتى يصح الربح");
});

// ---- The pump counter's brisk pace (the price card) --------------------------------------------------------------

test("the brisk pace rolls every wheel within 220–320 ms and staggers each place by 20 ms", () => {
  for (let steps = 1; steps <= 9; steps++) {
    const { duration } = rollTiming(steps, 0, "brisk");
    assert.ok(duration >= 220 && duration <= 320, `steps ${steps}: ${duration}`);
  }
  assert.equal(rollTiming(3, 2, "brisk").delay, 40);
  assert.equal(rollTiming(0, 0, "brisk").duration, 0);
  // The default pace is unchanged for the balances and goals that use it.
  assert.deepEqual(rollTiming(3, 1), { delay: 30, duration: 300 });
});

// ---- The swipe-cards deck --------------------------------------------------------------------------------------

test("a finger that stops before it lifts throws nothing: a speed older than the stillness window counts as zero", () => {
  // PanResponder keeps the last move's vx through a hold, so a quick nudge, a pause and a lift would read as a flick.
  assert.equal(releaseSpeed(0.9, 220), 0);
  assert.equal(releaseSpeed(-0.9, 120), 0);
  // A lift right after the move keeps its speed, so a real flick still throws.
  assert.equal(releaseSpeed(0.9, 16), 0.9);
  assert.equal(releaseSpeed(-0.6, 80), -0.6);
  assert.equal(deckRelease(30, releaseSpeed(0.9, 220), 360, 1, 4), "stay");
  assert.equal(deckRelease(30, releaseSpeed(0.9, 16), 360, 1, 4), "next");
});

test("the axis locks to the gesture: a vertical scroll is never taken by the deck", () => {
  assert.equal(axisLock(14, 3), "x");
  assert.equal(axisLock(4, 14), "y");
  assert.equal(axisLock(6, 4), null, "too small to decide");
  assert.equal(axisLock(12, 11), "y", "a diagonal leaves the page its scroll");
});

test("in Arabic a drag to the right throws the card and brings the next; a drag to the left brings the previous back", () => {
  assert.equal(deckRelease(150, 0, 360, 0, 4), "next");
  assert.equal(deckRelease(-150, 0, 360, 2, 4), "previous");
});

test("a short slow drag returns the card; a quick flick is enough on its own", () => {
  assert.equal(deckRelease(40, 0.1, 360, 1, 4), "stay");
  assert.equal(deckRelease(30, 0.9, 360, 1, 4), "next");
  assert.equal(deckRelease(-30, -0.9, 360, 1, 4), "previous");
  // A flick against the drag cancels it.
  assert.equal(deckRelease(150, -0.9, 360, 1, 4), "stay");
});

test("no throw past the last picture, no return before the first", () => {
  assert.equal(deckRelease(200, 1, 360, 3, 4), "stay");
  assert.equal(deckRelease(-200, -1, 360, 0, 4), "stay");
  assert.equal(deckRelease(200, 1, 360, 0, 1), "stay");
});

test("the drag follows the finger one to one, and resists past an end", () => {
  assert.equal(deckDrag(80, 360, 1, 4), 80);
  assert.equal(deckDrag(-80, 360, 1, 4), -80);
  const atEnd = deckDrag(200, 360, 3, 4);
  assert.ok(atEnd > 0 && atEnd < 60, `rubber ${atEnd}`);
  const atStart = deckDrag(-200, 360, 0, 4);
  assert.ok(atStart < 0 && atStart > -60, `rubber ${atStart}`);
});

test("the front card leans with the drag; the card behind rises to the front as the drag goes on; reduced motion stays flat", () => {
  const rest = deckPose(0, 0, false);
  assert.equal(rest.rotate, 0);
  const half = deckPose(0, 0.5, false);
  assert.ok(half.rotate > 0 && half.rotate <= 12, `lean ${half.rotate}`);
  const behindRest = deckPose(1, 0, false);
  const behindHalf = deckPose(1, 0.5, false);
  assert.ok(behindRest.scale < behindHalf.scale && behindHalf.scale < 1);
  assert.ok(behindRest.lift > behindHalf.lift);
  const flat = deckPose(0, 0.5, true);
  assert.equal(flat.rotate, 0);
  assert.equal(deckPose(1, 0.3, true).scale, 1);
  assert.ok(DECK_THROW > 1, "a thrown card leaves the frame entirely");
});

test("the buttons and the dots step one picture at a time within the deck", () => {
  assert.equal(deckStep(0, 1, 4), 1);
  assert.equal(deckStep(3, 1, 4), 3);
  assert.equal(deckStep(0, -1, 4), 0);
  assert.equal(deckStep(2, -1, 4), 1);
});

// ---- The media keys beside the gallery ---------------------------------------------------------------------------

test("only the kinds the product really has get a key, in a fixed order, each opening its first item", () => {
  const media = [
    { kind: "image" as const, url: "https://x/1.jpg" },
    { kind: "panorama" as const, url: "https://x/p.jpg" },
    { kind: "image" as const, url: "https://x/2.jpg" },
    { kind: "video" as const, url: "https://x/v.mp4" },
  ];
  assert.deepEqual(mediaKinds(media), ["image", "video", "panorama"]);
  assert.equal(firstOfKind(media, "video"), 3);
  assert.equal(firstOfKind(media, "spin360"), -1);
  assert.deepEqual(mediaKinds([{ kind: "image" as const, url: "https://x/1.jpg" }]), ["image"]);
});

// ---- The cart's states -------------------------------------------------------------------------------------------

test("the empty scene shows only once the cart is known to be empty", () => {
  assert.equal(cartView({ ready: false, storageError: "", lines: 0, pending: false }), "loading");
  assert.equal(cartView({ ready: false, storageError: "تعذّر قراءة المسودة", lines: 0, pending: false }), "error");
  assert.equal(cartView({ ready: true, storageError: "", lines: 0, pending: false }), "empty");
  assert.equal(cartView({ ready: true, storageError: "", lines: 2, pending: false }), "items");
  assert.equal(cartView({ ready: true, storageError: "", lines: 0, pending: true }), "pending");
});

// ---- The product name ------------------------------------------------------------------------------------------

test("a long product name drops to the heading size so it keeps to about two lines; a short one stays a title", () => {
  assert.equal(nameKind("زيت الأرغان المغربي"), "title");
  assert.equal(nameKind("غاميز خل التفاح و b12 لروتين الرشاقة المتوازن - 60 غاميز"), "heading");
  // Spaces around the name do not make it long.
  assert.equal(nameKind(`   ${"ا".repeat(32)}   `), "title");
  assert.equal(nameKind("ا".repeat(33)), "heading");
});

test("the header carries the name once the page's name has scrolled under it, and not before it was measured", () => {
  assert.equal(nameUnderHeader(0, 420), false);
  assert.equal(nameUnderHeader(380, 420), false);
  assert.equal(nameUnderHeader(412, 420), true);
  assert.equal(nameUnderHeader(900, 420), true);
  assert.equal(nameUnderHeader(500, 0), false);
});

test("the customer's unit price can be entered directly, without rounding away an invalid amount", () => {
  for (const raw of ["١٥٠٠", "۱٬۵۰۰", "1 500", "1,500.00", "1500٫00"]) {
    assert.equal(profitForTarget(raw, 1200, 720), "300");
  }
  assert.equal(profitForTarget("١٢٠٠", 1200, 720), "0");
  assert.equal(profitForTarget("1920", 1200, 720), "720");
  assert.equal(profitForTarget("1,23", 1.15, .08), "0.08");
  for (const raw of ["1199.99", "1920.01", "-1", "", "1e3", "1500.001", "1٬50٬0", "1.5.0"]) {
    const gain = profitForTarget(raw, 1200, 720);
    assert.equal(gain, "");
    assert.equal(priceEquation(product({price:1200}), 1, gain).unit, null);
  }
  assert.equal(profitForTarget("1510", 1890, 500), "", "regular paid piece of a bundle, not its temporary price");
});

test("profit comparison counts only paid pieces and rounds up to the nearest complete sale", () => {
  assert.deepEqual(equivalentPieces(300, 2, 372), {count:2,target:600,total:744,extra:144});
  assert.deepEqual(equivalentPieces(.1, 3, .3), {count:1,target:.3,total:.3,extra:0});
  assert.equal(equivalentPieces(0, 2, 10), null);
  assert.equal(equivalentPieces(3, 5, 0), null);
});
