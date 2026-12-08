import assert from "node:assert/strict";
import { test } from "node:test";
import { carouselIndex, carouselSettle, carouselStep } from "../src/live/storefront/carouselPosition.ts";

test("the carousel follows its chosen card while it is still there, wherever the list moved it", () => {
  assert.equal(carouselIndex(["welcome", "personal:goal", "campaign:a"], { id: "campaign:a", at: 1 }), 2);
  assert.equal(carouselIndex(["welcome", "campaign:a"], { id: "welcome", at: 1 }), 0);
});

test("a card that leaves while the home loads keeps her place, so a tap on «التالية» is never undone", () => {
  // She tapped «التالية» on the first, provisional list (the products before the campaigns arrive); the campaigns then
  // replace those cards: the carousel stays on the second card, the campaign, instead of jumping back to the welcome.
  const step = carouselStep(["welcome", "personal:tracking", "product:1", "product:2"], { id: "welcome", at: 0 }, 1);
  assert.deepEqual(step, { id: "personal:tracking", at: 1 });
  assert.equal(carouselIndex(["welcome", "campaign:a"], step), 1);
  // A shorter list keeps the last card; an empty one the first.
  assert.equal(carouselIndex(["welcome", "campaign:a"], { id: "product:3", at: 3 }), 1);
  assert.equal(carouselIndex([], { id: "product:3", at: 3 }), 0);
  // The first card on opening: the tracking card when it is offered, otherwise the welcome.
  assert.equal(carouselIndex(["welcome", "campaign:a"], { id: "personal:tracking", at: 0 }), 0);
});

test("the steps wrap round both ends, from the card shown", () => {
  const ids = ["welcome", "personal:goal", "campaign:a"];
  assert.deepEqual(carouselStep(ids, { id: "campaign:a", at: 2 }, 1), { id: "welcome", at: 0 });
  assert.deepEqual(carouselStep(ids, { id: "welcome", at: 0 }, -1), { id: "campaign:a", at: 2 });
  // From a card that has gone, the step starts where she was.
  assert.deepEqual(carouselStep(ids, { id: "product:9", at: 1 }, 1), { id: "campaign:a", at: 2 });
});

test("once the list has settled, the card shown becomes her place, so later changes follow it and not the card that left", () => {
  // «التالية» on the provisional list chose a product card; the campaigns replaced it and the campaign is shown.
  const shown = carouselSettle(["welcome", "campaign:a"], { id: "product:1", at: 1 });
  assert.deepEqual(shown, { id: "campaign:a", at: 1 });
  // Her personal cards arrive ahead of it: she stays on the campaign, and «السابقة» goes to the card before it.
  const ids = ["welcome", "personal:orders", "personal:goal", "campaign:a"];
  assert.equal(carouselIndex(ids, shown), 3);
  assert.deepEqual(carouselStep(ids, shown, -1), { id: "personal:goal", at: 2 });
  // A place whose card is there is kept as it is (the same object: nothing to store).
  const kept = { id: "campaign:a", at: 1 };
  assert.equal(carouselSettle(["welcome", "campaign:a"], kept), kept);
  // The opening wish waits for its card: the tracking card arrives after the first list and is shown first.
  const opening = { id: "personal:tracking", at: 0, waits: true };
  assert.equal(carouselSettle(["welcome", "campaign:a"], opening), opening);
  assert.equal(carouselIndex(["welcome", "personal:tracking", "campaign:a"], opening), 1);
  assert.equal(carouselSettle([], { id: "product:1", at: 1 }).id, "product:1");
});

test("while the home loads, a shorter list in between never takes back a step made on the provisional list", () => {
  // «التالية» on the provisional list (the default personal card and the products): her place is the second card.
  const step = carouselStep(["welcome", "personal:goal", "product:1"], { id: "welcome", at: 0 }, 1);
  assert.deepEqual(step, { id: "personal:goal", at: 1 });
  // Her saved layout arrives before the campaigns and removes the provisional cards: only the welcome is left. While
  // the feeds are loading, her place is kept (the welcome is drawn meanwhile) instead of becoming the welcome.
  const between = ["welcome"];
  assert.equal(carouselIndex(between, step), 0);
  const kept = carouselSettle(between, step, true);
  assert.equal(kept, step);
  // The campaign arrives: she is on it, the second card, as she asked.
  const final = ["welcome", "campaign:a"];
  assert.equal(carouselIndex(final, kept), 1);
  assert.deepEqual(carouselSettle(final, kept, true), { id: "campaign:a", at: 1 });
  // Once the home has loaded, a shorter list is final: the card shown there becomes her place, as before.
  assert.deepEqual(carouselSettle(between, step, false), { id: "welcome", at: 0 });
  assert.deepEqual(carouselSettle(between, step), { id: "welcome", at: 0 });
  // While loading, a list that still reaches her place settles on the card there.
  assert.deepEqual(carouselSettle(["welcome", "product:1", "product:2"], step, true), { id: "product:1", at: 1 });
});
