import assert from "node:assert/strict";
import test from "node:test";
import {
  cardPose,
  focusIndex,
  galleryCounter,
  galleryPosition,
  galleryTarget,
  galleryWindow,
  revealDelta,
} from "../../../packages/naturecare-ui/src/gallery.ts";
import { offerStanding, rewardsCount, rewardStanding } from "../src/live/plus/rewardGallery.ts";
import { readStorefrontOptions } from "../src/live/storefront/preferences.ts";
import { clubRewards, rewardFilters, type RewardFilter } from "../src/live/storefront/club.ts";
import type { Programme, Reward } from "../src/live/programme.ts";

const offer: Reward = { id: "first", name: "العرض الاول", description: "مكافأة ترحيبية", kind: "gift", category: "cash", points: 5000, cash: 0, quantity: 4, badge: "new" };

test("the cards gallery is the default for a new account and for an account with no saved choice", () => {
  assert.equal(readStorefrontOptions().rewardsLayout, "cards");
  assert.equal(readStorefrontOptions({}).rewardsLayout, "cards");
  // An account saved before this release has every other preference but this one.
  assert.equal(readStorefrontOptions({ orderDensity: "detailed", categoryLayout: "list" }).rewardsLayout, "cards");
  assert.equal(readStorefrontOptions({ rewardsLayout: "list" }).rewardsLayout, "list");
  assert.equal(readStorefrontOptions({ rewardsLayout: "cards" }).rewardsLayout, "cards");
  // An unknown value from a newer app falls back to the default rather than breaking the store.
  assert.equal(readStorefrontOptions({ rewardsLayout: "grid" as never }).rewardsLayout, "cards");
});

test("the owner's example: 3,300 redeemable points against a 5,000-point reward lacks 1,700 (level points do not count)", () => {
  assert.deepEqual(rewardStanding(offer, 3300), { text: "ينقصكِ 1,700 نقطة", tone: "soft" });
  assert.deepEqual(offerStanding(offer, 3300), { text: "ينقصكِ 1,700 نقطة", tone: "soft" });
  // 8,300 achievement points would cover it: the store must be given the redeemable balance, never the level points.
  assert.deepEqual(rewardStanding(offer, 8300), { text: "برصيدك الآن", tone: "success" });
  assert.deepEqual(rewardStanding(offer, 5000), { text: "برصيدك الآن", tone: "success" });
});

test("both views share one honest standing: sold out, limited stock, then the balance", () => {
  assert.deepEqual(offerStanding({ ...offer, quantity: 0 }, 9000), { text: "نفدت الكمية", tone: "warning" });
  assert.deepEqual(offerStanding({ ...offer, badge: "limited", quantity: 3 }, 9000), { text: "بقيت 3 قطع فقط", tone: "warning" });
  assert.deepEqual(rewardStanding({ ...offer, quantity: 0 }, 9000), { text: "بانتظار عودة التوفر", tone: "warning" });
  assert.deepEqual(rewardStanding({ ...offer, points: 3302 }, 3300), { text: "ينقصكِ نقطتان", tone: "soft" });
});

test("a drag follows the finger: in Arabic the next reward waits on the left, so a drag to the right brings it", () => {
  // Step 300 dp between card centres; the drag starts on the third reward of five.
  assert.equal(galleryPosition(2, 150, 300, 5), 2.5);
  assert.equal(galleryPosition(2, -150, 300, 5), 1.5);
  // Stopping halfway and reversing goes back through the same positions.
  assert.equal(galleryPosition(2, 60, 300, 5), 2.2);
  assert.equal(galleryPosition(2, 0, 300, 5), 2);
});

test("past the first or the last reward, and beyond one step, the gallery resists instead of running away", () => {
  const first = galleryPosition(0, -300, 300, 5);
  assert.ok(first < 0 && first > -0.4, `rubber band before the first reward (${first})`);
  const last = galleryPosition(4, 300, 300, 5);
  assert.ok(last > 4 && last < 4.4, `rubber band after the last reward (${last})`);
  const far = galleryPosition(2, 900, 300, 5);
  assert.ok(far > 3 && far < 3.6, `one swipe moves at most one reward (${far})`);
  // A single reward stays centred alone: it only gives a little under the finger.
  const alone = galleryPosition(0, 200, 300, 1);
  assert.ok(alone > 0 && alone < 0.3, `a single reward barely moves (${alone})`);
  assert.equal(galleryPosition(0, 200, 0, 5), 0, "an unmeasured gallery never divides by zero");
});

test("on release the gallery settles on the nearest reward, or the next one after a flick", () => {
  assert.equal(galleryTarget(2, 2.3, 0, 5), 2);
  assert.equal(galleryTarget(2, 2.6, 0, 5), 3);
  assert.equal(galleryTarget(2, 1.4, 0, 5), 1);
  // A flick carries one reward in its direction, even from a short drag (velocity in dp per ms, as PanResponder reports).
  assert.equal(galleryTarget(2, 2.1, 0.6, 5), 3);
  assert.equal(galleryTarget(2, 1.9, -0.6, 5), 1);
  // Dragged forward then flicked back: the flick wins and she stays.
  assert.equal(galleryTarget(2, 2.4, -0.7, 5), 2);
  // Never past the ends, never more than one step.
  assert.equal(galleryTarget(0, -0.3, -1.2, 5), 0);
  assert.equal(galleryTarget(4, 4.3, 1.2, 5), 4);
  assert.equal(galleryTarget(2, 3.4, 2, 5), 3);
  assert.equal(galleryTarget(0, 0.2, 1, 1), 0);
  assert.equal(galleryTarget(0, 0, 0, 0), 0, "an empty result settles nowhere");
});

test("the centred card stands straight, the outgoing one tilts outwards a little, the neighbours peek", () => {
  const centre = cardPose(0, false);
  assert.deepEqual(centre, { rotate: 0, scale: 1, lift: 0, fade: 1 });
  // Distance = index − position: a later reward (positive) sits on the left in Arabic and leans its top to the left.
  const next = cardPose(1, false);
  assert.ok(next.rotate < 0 && next.rotate >= -4, `the next card leans left (${next.rotate}°)`);
  assert.ok(next.scale < 1 && next.scale >= 0.9);
  const previous = cardPose(-1, false);
  assert.equal(previous.rotate, -next.rotate, "the previous card leans the other way");
  // Halfway through a drag both cards are half tilted: the motion is tied to the drag, not played afterwards.
  assert.equal(cardPose(0.5, false).rotate, next.rotate / 2);
  // Far cards are capped (they are off screen anyway).
  assert.deepEqual(cardPose(3, false), cardPose(1.6, false));
  // Reduced motion: no tilt, no scale, no lift; the cards only slide with the finger.
  assert.deepEqual(cardPose(0.5, true), { rotate: 0, scale: 1, lift: 0, fade: 1 });
  assert.deepEqual(cardPose(1, true), { rotate: 0, scale: 1, lift: 0, fade: 1 });
});

test("the reward she was browsing is kept by id across filters, views and refreshes", () => {
  const ids = ["a", "b", "c", "d"];
  assert.equal(focusIndex(ids, "c"), 2);
  assert.equal(focusIndex(ids, "gone"), 0, "a reward that left the results falls back to the first");
  assert.equal(focusIndex(ids, undefined), 0);
  assert.equal(focusIndex([], "a"), 0);
});

test("only the rewards around the centre are drawn, so a long store stays light", () => {
  assert.deepEqual(galleryWindow(0, 1), [0, 0]);
  assert.deepEqual(galleryWindow(0, 30), [0, 2]);
  assert.deepEqual(galleryWindow(10, 30), [8, 12]);
  assert.deepEqual(galleryWindow(29, 30), [27, 29]);
  assert.deepEqual(galleryWindow(0, 0), [0, -1]);
});

test("counts read in Arabic with Latin digits", () => {
  assert.equal(rewardsCount(1), "جائزة واحدة");
  assert.equal(rewardsCount(2), "جائزتان");
  assert.equal(rewardsCount(3), "3 جوائز");
  assert.equal(rewardsCount(10), "10 جوائز");
  assert.equal(rewardsCount(11), "11 جائزة");
  assert.equal(rewardsCount(104), "104 جوائز");
  assert.equal(rewardsCount(111), "111 جائزة");
  assert.equal(galleryCounter(2, 7), "3 من 7");
});

test("from the cards, the list shows the same reward's row, scrolling only as much as it needs", () => {
  // Revealing a row (both measured on the screen): nothing moves when it is already in full view; otherwise the page
  // scrolls by just what brings it to the top of the view with a margin (down for a row below, up for one above).
  assert.equal(revealDelta(1104, 96, 1000, 750, 16), null);
  assert.equal(revealDelta(1000, 750, 1000, 750, 16), null, "a row exactly as tall as the view is in full view");
  assert.equal(revealDelta(1900, 96, 1000, 750, 16), 884);
  assert.equal(revealDelta(1700, 96, 1000, 750, 16), 684, "a row cut by the bottom of the view");
  assert.equal(revealDelta(400, 96, 1000, 750, 16), -616);
});

test("both views read the same rewards in the same order for every filter and for search", () => {
  const rewards: Reward[] = [
    offer,
    { ...offer, id: "serum", name: "سيروم", category: "product", kind: "product", points: 900, badge: null },
    { ...offer, id: "bag", name: "حقيبة عرض", category: "sales", kind: "gift", points: 3000, badge: null },
    { ...offer, id: "gone", name: "قناع", category: "product", kind: "product", points: 100, quantity: 0, badge: null },
  ];
  const data: Programme = { available: 3300, expiring: 0, debt: 0, goals: [], lots: [], claims: [], rewards, favourites: ["bag"], level_points: 8300 };
  const expected: Record<RewardFilter, string[]> = {
    all: ["first", "serum", "bag", "gone"], available: ["serum", "bag"], near: ["first"], product: ["serum", "gone"],
    sales: ["bag"], cash: ["first"], voucher:[], favourites: ["bag"],
  };
  for (const filter of Object.keys(rewardFilters) as RewardFilter[]) {
    assert.deepEqual(clubRewards(data, filter).map((r) => r.id), expected[filter], filter);
  }
  assert.deepEqual(clubRewards(data, "all", "العرض").map((r) => r.id), ["first"], "a search with one result");
});

 test("voucher store filter keeps coupon offers regardless of their merchandising category",()=>{
 const coupon:Reward={...offer,id:"coupon",kind:"voucher",category:"sales",voucher_kind:"invoice_percent",voucher_value:10,voucher_terms:{version:1,valid_days:30,channels:["customer"],max_invoice:10000}};
 const data={available:6000,expiring:0,debt:0,goals:[],lots:[],claims:[],rewards:[offer,coupon],favourites:[],level_points:0} as Programme;
 assert.deepEqual(clubRewards(data,"voucher").map(r=>r.id),["coupon"]);
 });
