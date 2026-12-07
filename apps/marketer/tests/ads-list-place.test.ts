import assert from "node:assert/strict";
import test from "node:test";
import { arrivalOffset, recordPlace, restoreStep, wizardOrigin, wizardReturn, type ListPlaces } from "../src/live/ads/listPlace.ts";

test("a campaign's details always open at their top, even with a saved place for the tab she left", () => {
  const places: ListPlaces = { campaigns: 1840, home: 300 };
  assert.equal(arrivalOffset(places, { id: "c1" }, "forward"), 0);
  assert.equal(arrivalOffset(places, { id: "c1" }, "back"), 0);
  assert.equal(arrivalOffset({}, { id: "c1" }, "peer"), 0);
});

test("Back to a tab returns to its saved place, or its top when nothing is saved", () => {
  const places: ListPlaces = { campaigns: 1840, home: 300 };
  assert.equal(arrivalOffset(places, { tab: "campaigns" }, "back"), 1840);
  assert.equal(arrivalOffset(places, { tab: "home" }, "back"), 300);
  assert.equal(arrivalOffset(places, { tab: "results" }, "back"), 0);
  assert.equal(arrivalOffset({}, { tab: "campaigns" }, "back"), 0);
});

test("a tab reached forward or from a peer tab starts at its top, whatever was saved", () => {
  const places: ListPlaces = { campaigns: 1840, results: 900 };
  assert.equal(arrivalOffset(places, { tab: "campaigns" }, "peer"), 0);
  assert.equal(arrivalOffset(places, { tab: "results" }, "forward"), 0);
});

test("the wizard owns its own scroller, so composing restores nothing", () => {
  assert.equal(arrivalOffset({ campaigns: 1840 }, { compose: null }, "forward"), null);
  assert.equal(arrivalOffset({ campaigns: 1840 }, { compose: "c1" }, "peer"), null);
});

test("places are kept per tab: the campaigns place never leaks into home", () => {
  const places: ListPlaces = { campaigns: 1840 };
  assert.equal(arrivalOffset(places, { tab: "home" }, "back"), 0);
  assert.equal(arrivalOffset(places, { tab: "pages" }, "back"), 0);
});

test("a target within reach is restored in one step", () => {
  assert.deepEqual(restoreStep(1200, 4000, 800), { y: 1200, done: true });
  assert.deepEqual(restoreStep(3200, 4000, 800), { y: 3200, done: true });
});

test("content not laid out yet clamps to the reachable range and keeps the restore pending", () => {
  assert.deepEqual(restoreStep(1200, 0, 800), { y: 0, done: false });
  assert.deepEqual(restoreStep(1200, 1500, 800), { y: 700, done: false });
  // The viewport is not measured yet: reaching the target cannot be confirmed.
  assert.deepEqual(restoreStep(1200, 4000, 0), { y: 1200, done: false });
  assert.deepEqual(restoreStep(1200, 0, 0), { y: 0, done: false });
});

test("once the content grows enough, the same target completes", () => {
  const target = 1200;
  assert.equal(restoreStep(target, 1500, 800).done, false);
  assert.deepEqual(restoreStep(target, 2600, 800), { y: 1200, done: true });
});

test("the top is always reachable", () => {
  assert.deepEqual(restoreStep(0, 0, 0), { y: 0, done: true });
  assert.deepEqual(restoreStep(0, 0, 800), { y: 0, done: true });
  assert.deepEqual(restoreStep(0, 300, 800), { y: 0, done: true });
});

test("negative or NaN measures count as zero", () => {
  assert.deepEqual(restoreStep(-40, 4000, 800), { y: 0, done: true });
  assert.deepEqual(restoreStep(Number.NaN, 4000, 800), { y: 0, done: true });
  assert.deepEqual(restoreStep(1200, Number.NaN, 800), { y: 0, done: false });
  assert.deepEqual(restoreStep(1200, 4000, -5), { y: 1200, done: false });
  assert.deepEqual(restoreStep(300, 4000, Number.NaN), { y: 300, done: false });
});

test("a scroll is recorded under the tab on screen", () => {
  assert.deepEqual(recordPlace({}, "campaigns", 640, false), { campaigns: 640 });
  assert.deepEqual(recordPlace({ campaigns: 640 }, "campaigns", 900, false), { campaigns: 900 });
});

test("scrolls while a campaign or the wizard is on screen leave the list place alone", () => {
  const places: ListPlaces = { campaigns: 1840 };
  assert.equal(recordPlace(places, null, 120, false), places);
});

test("scrolls while a restore is still pending are ignored", () => {
  const places: ListPlaces = { campaigns: 1840 };
  assert.equal(recordPlace(places, "campaigns", 700, true), places);
});

test("overscroll above the top is recorded as the top", () => {
  assert.deepEqual(recordPlace({}, "home", -60, false), { home: 0 });
  assert.deepEqual(recordPlace({}, "home", Number.NaN, false), { home: 0 });
});

test("recording one tab keeps the other tabs' places", () => {
  assert.deepEqual(recordPlace({ campaigns: 1840, home: 300 }, "results", 75, false), { campaigns: 1840, home: 300, results: 75 });
});

test("the very bottom counts as reached despite float noise in the measures", () => {
  // Android reports the offset as float32 DIPs, so the place she left at the bottom can sit a hair past content - viewport.
  assert.deepEqual(restoreStep(3200.0004, 4000, 800), { y: 3200, done: true });
  assert.deepEqual(restoreStep(3200.6, 4000, 800), { y: 3200, done: true });
  assert.equal(restoreStep(3202, 4000, 800).done, false);
});

test("once the list has settled after the route change, an unreachable place is clamped and the restore ends", () => {
  // She archived the last campaign from its details: the list came back one card shorter.
  assert.deepEqual(restoreStep(3200, 3000, 800, true), { y: 2200, done: true });
  // A list shorter than the screen: the top, and done.
  assert.deepEqual(restoreStep(1200, 500, 800, true), { y: 0, done: true });
  // A reachable place is the same either way.
  assert.deepEqual(restoreStep(1200, 4000, 800, true), { y: 1200, done: true });
});

test("the wizard returns to where it was opened from: a tab, or the campaign's details", () => {
  assert.deepEqual(wizardOrigin({ tab: "home" }), { tab: "home" });
  assert.deepEqual(wizardOrigin({ id: "c1", from: "home" }), { id: "c1", from: "home" });
  // Opened again while composing (never expected): the first origin is kept, never the wizard itself.
  assert.deepEqual(wizardOrigin({ compose: "c1", key: "k", from: { id: "c1", from: "campaigns" } }), { id: "c1", from: "campaigns" });
});

test("closing the wizard goes back to its origin, or to the details' tab when that campaign is gone", () => {
  const none = () => false;
  assert.deepEqual(wizardReturn({ tab: "home" }, none), { tab: "home" });
  assert.deepEqual(wizardReturn({ tab: "campaigns" }, () => true), { tab: "campaigns" });
  assert.deepEqual(wizardReturn({ id: "c1", from: "home" }, none), { id: "c1", from: "home" });
  // She deleted the draft she was editing from its details: nothing to return to but the list it came from.
  assert.deepEqual(wizardReturn({ id: "c1", from: "home" }, (id) => id === "c1"), { tab: "home" });
});
