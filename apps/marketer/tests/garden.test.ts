import assert from "node:assert/strict";
import test from "node:test";
import {
  BLOOM_AT,
  carryCelebration,
  GARDEN_TIMING,
  gardenEvent,
  gardenHeadline,
  gardenPlants,
  gardenScripts,
  gardenSummary,
  plantStatus,
  pointsWord,
  progressStage,
  stageOf,
  lifeSegments,
  SWAY_SETTLE,
  timelineEnd,
} from "../src/live/storefront/garden.ts";
import { budPath, leavesPath, petalsPath, plantForm, pollenPath, stem, stemPath } from "../src/live/storefront/gardenArt.ts";

const tiers = [
  { id: 3, title: "متميزة", threshold: 1500, benefits: "" },
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "إنجازك محفوظ" },
];

test("progress maps to the plant's stages and only a reached tier flowers", () => {
  assert.equal(progressStage(0), "seed");
  assert.equal(progressStage(0.05), "sprout");
  assert.equal(progressStage(0.15), "stem");
  assert.equal(progressStage(0.3), "leaves");
  assert.equal(progressStage(0.85), "bud");
  assert.equal(progressStage(0.999), "bud");
  assert.equal(progressStage(1), "flower");
  assert.equal(stageOf(Number.NaN), "seed");
  assert.equal(stageOf(BLOOM_AT), "bud");
});

test("plants follow tier order: reached ones bloom, the earned one grows, later ones wait", () => {
  const plants = gardenPlants(40, tiers);
  assert.deepEqual(plants.map((p) => p.tier.title), ["بداية", "متألقة", "متميزة"]);
  assert.deepEqual(plants.map((p) => p.status), ["bloomed", "growing", "ghost"]);
  assert.equal(plants[0].current, true);
  assert.equal(plants[1].progress, 0.08);
  assert.equal(plants[1].remaining, 460);
  assert.equal(plants[1].life, 0.08 * BLOOM_AT);
  assert.equal(plants[2].remaining, 1460);
  const mid = gardenPlants(1000, tiers);
  assert.deepEqual(mid.map((p) => p.status), ["bloomed", "bloomed", "growing"]);
  assert.equal(mid[1].current, true);
  assert.equal(mid[2].progress, 0.5);
  // A plant one point short is a full bud, never an open flower.
  assert.ok(gardenPlants(1499, tiers)[2].life < BLOOM_AT);
  assert.deepEqual(gardenPlants(1500, tiers).map((p) => p.status), ["bloomed", "bloomed", "bloomed"]);
  assert.deepEqual(gardenPlants(-20, tiers).map((p) => p.status), ["growing", "ghost", "ghost"]);
  assert.deepEqual(gardenPlants(10, []), []);
});

test("events compare the points she last saw with the points now", () => {
  assert.deepEqual(gardenEvent(null, 600, tiers), { kind: "first" });
  assert.deepEqual(gardenEvent(600, 600, tiers), { kind: "same" });
  assert.deepEqual(gardenEvent(40, 120, tiers), { kind: "gain", delta: 80 });
  assert.deepEqual(gardenEvent(700, 650, tiers), { kind: "loss", delta: -50 });
  const up = gardenEvent(480, 520, tiers);
  assert.equal(up.kind, "tierUp");
  assert.equal(up.kind === "tierUp" && up.tier.title, "متألقة");
  const leap = gardenEvent(100, 1600, tiers);
  assert.equal(leap.kind === "tierUp" && leap.tier.title, "متميزة");
  const down = gardenEvent(520, 480, tiers);
  assert.equal(down.kind === "tierDown" && down.tier.title, "متألقة");
});

test("scripts: arrival grows only the growing plant; a tier up blooms it, bursts pollen and celebrates once", () => {
  const first = gardenScripts(null, 40, tiers, true);
  assert.equal(first.celebrate, null);
  assert.deepEqual(first.scripts[0], { from: 1, steps: [], retarget: false });
  assert.equal(first.scripts[1].from, 0);
  assert.equal(first.scripts[1].steps[0].to, 0.08 * BLOOM_AT);
  assert.deepEqual(first.scripts[2], { from: 0, steps: [], retarget: false });

  const gain = gardenScripts(40, 240, tiers, true);
  assert.equal(gain.scripts[1].drop, 480);
  assert.deepEqual(gain.change, { at: 860, ms: GARDEN_TIMING.grow, curve: "out" });
  assert.equal(gain.scripts[1].sway?.kind, "gain");
  assert.equal(gain.scripts[1].steps.at(-1)?.to, 0.48 * BLOOM_AT);

  const up = gardenScripts(480, 520, tiers, false);
  assert.equal(up.scripts[1].drop, undefined, "no second drop for a change while she watches");
  assert.equal(gardenScripts(480, 520, tiers, true).scripts[1].drop, GARDEN_TIMING.dropAt);
  assert.equal(up.scripts[1].steps.at(-1)?.to, 1);
  assert.equal(up.scripts[1].steps.at(-1)?.curve, "linear", "the bloom runs on linear time; the petal geometry eases it");
  assert.equal(up.scripts[1].retarget, true, "a change on screen continues from the current frame");
  assert.ok(up.scripts[1].burst != null);
  assert.equal(up.celebrate?.tier.title, "متألقة");
  assert.ok(up.scripts[2].steps.at(-1)!.at > up.scripts[1].steps.at(-1)!.at, "the next plant sprouts after the bloom");

  const loss = gardenScripts(700, 650, tiers, false);
  assert.equal(loss.scripts[2].sway?.kind, "loss");
  assert.equal(loss.scripts[2].drop, undefined);
  assert.equal(loss.scripts[2].steps.at(-1)?.curve, "inOut");
  const down = gardenScripts(520, 480, tiers, false);
  assert.equal(down.scripts[1].steps.at(-1)?.to, 0.96 * BLOOM_AT);
  assert.equal(down.scripts[2].steps.at(-1)?.to, 0);
  assert.equal(down.celebrate, null);
});

test("Arabic copy: count words, summary and statuses", () => {
  assert.equal(pointsWord(1), "نقطة واحدة");
  assert.equal(pointsWord(2), "نقطتان");
  assert.equal(pointsWord(7), "7 نقاط");
  assert.equal(pointsWord(11), "11 نقطة");
  assert.equal(pointsWord(460), "460 نقطة");
  assert.equal(pointsWord(1500), "1,500 نقطة");
  assert.equal(pointsWord(103), "103 نقاط");
  const plants = gardenPlants(40, tiers);
  assert.equal(gardenSummary(plants, 0), "حديقة إنجازك: المستوى بداية، 8% نحو متألقة، باقي 460 نقطة");
  assert.equal(gardenSummary(gardenPlants(2000, tiers), 1), "حديقة إنجازك: أزهرت كل المستويات، أنتِ في متميزة");
  assert.equal(gardenSummary([], 0.42, true), "حديقة إنجازك: 42% من هدفك الحالي");
  assert.equal(plantStatus(plants[0]), "مستواكِ الحالي");
  assert.equal(plantStatus(plants[1]), "تنمو الآن · باقي 460 نقطة");
  assert.equal(plantStatus(plants[2]), "القادم · عند 1,500 نقطة");
  assert.equal(gardenHeadline(gardenPlants(0, tiers.slice(1))), "بذرة متألقة في التربة");
  assert.equal(gardenHeadline(gardenPlants(920, tiers)), "متميزة تكبر");
  assert.equal(gardenHeadline(gardenPlants(1400, tiers)), "برعم متميزة على وشك التفتح");
});

test("the drawing is finite at every stage and the top tier wears the gold crown", () => {
  const o = { x: 50, y: 130, s: 0.9 };
  const forms = [0, 1, 2, 3].map((i) => plantForm(i, 4));
  assert.deepEqual(forms.map((f) => f.species), ["daisy", "blossom", "tulip", "crown"]);
  for (const form of forms)
    for (const life of [0, 0.03, 0.2, 0.45, 0.7, 0.8, 0.9, 1]) {
      const s = stem(life, 3, form);
      const d = stemPath(s, o) + leavesPath(life, s, form, o, 1) + leavesPath(life, s, form, o, -1, true) + budPath(life, s, form, o) + petalsPath(life, s, form, o, 0) + petalsPath(life, s, form, o, 1);
      assert.ok(!/NaN|Infinity/.test(d), `finite path for ${form.species} at ${life}`);
    }
  assert.equal(petalsPath(0.6, stem(0.6, 0, forms[0]), forms[0], o, 0), "M50 130", "no petals before the tier is reached");
  assert.ok(petalsPath(1, stem(1, 0, forms[0]), forms[0], o, 0).split("Z").length > 10);
  assert.equal(pollenPath(0.5, 50, 50, 1).split("M").length - 1, 8, "eight grains in one path");
  assert.equal(pollenPath(0, 50, 50, 1), "M0 0");
});

test("an unfired tier up is carried into the next timeline and never celebrated twice", () => {
  const up = gardenScripts(480, 520, tiers, true);
  const fired = new Set<number>();
  assert.equal(carryCelebration(up, null, fired).celebrate?.tier.id, 2);
  // Points changed again before the bloom: measured from the settled 480 it is still the same tier up.
  const again = carryCelebration(gardenScripts(480, 560, tiers, false), up.celebrate!.tier, fired);
  assert.equal(again.celebrate?.tier.id, 2);
  // A later change that no longer crosses the tier still owes the celebration.
  const carried = carryCelebration(gardenScripts(520, 540, tiers, false), up.celebrate!.tier, fired);
  assert.equal(carried.celebrate?.tier.id, 2);
  assert.equal(carried.scripts[1].burst, 0);
  fired.add(2);
  const done = carryCelebration(gardenScripts(480, 560, tiers, false), up.celebrate!.tier, fired);
  assert.equal(done.celebrate, null);
  assert.equal(done.scripts[1].burst, undefined);
  assert.equal(up.scripts[1].burst != null, true, "carrying never mutates the original timeline");
});

test("timelines end after their last movement; losses are shorter and in-out", () => {
  assert.equal(timelineEnd(gardenScripts(600, 600, tiers, false)), 0, "a still revisit settles at once");
  assert.equal(timelineEnd(gardenScripts(null, 40, tiers, true)), GARDEN_TIMING.arrive);
  const up = gardenScripts(480, 520, tiers, true);
  assert.equal(timelineEnd(up), up.celebrate!.at + GARDEN_TIMING.burst);
  const loss = gardenScripts(700, 650, tiers, false);
  assert.deepEqual(loss.change, { at: 0, ms: 480, curve: "inOut" });
  assert.equal(timelineEnd(loss), GARDEN_TIMING.droop);
});

test("life segments: a retarget finishes the climb in the wait; the bloom is linear only above BLOOM_AT", () => {
  const up = gardenScripts(480, 520, tiers, false).scripts[1];
  const from = up.from, bloom = up.steps[0];
  // A refresh during the arrival: the plant is still at 0.6.
  const segs = lifeSegments(up, 0.6);
  assert.deepEqual(segs[0], { wait: 0, to: from, ms: GARDEN_TIMING.climb, curve: "out" });
  assert.equal(segs[1].wait, bloom.at - GARDEN_TIMING.climb);
  assert.equal(segs[1].to, BLOOM_AT);
  assert.equal(segs[1].curve, "out");
  assert.deepEqual({ to: segs[2].to, curve: segs[2].curve, wait: segs[2].wait }, { to: 1, curve: "linear", wait: 0 });
  assert.equal(segs[1].ms + segs[2].ms, bloom.ms);
  // Already past the start: no climb, and the bud finishes on the ease-out before the linear bloom.
  assert.equal(lifeSegments(up, 0.78)[0].to, BLOOM_AT);
  // Arrival scripts start from their own `from`, ignoring the current value.
  const arrive = gardenScripts(null, 40, tiers, true).scripts[1];
  assert.deepEqual(lifeSegments(arrive, 0.5), [{ wait: 0, to: 0.08 * BLOOM_AT, ms: GARDEN_TIMING.arrive, curve: "out" }]);
  // A bloom that starts at BLOOM_AT or above stays one linear step.
  assert.deepEqual(lifeSegments({ from: 0.85, steps: [{ at: 0, to: 1, ms: 720, curve: "linear" }] }, 0.85), [{ wait: 0, to: 1, ms: 720, curve: "linear" }]);
});

test("the gain sway counts its real spring settle in the timeline", () => {
  assert.equal(SWAY_SETTLE, 600);
  const gain = gardenScripts(150, 300, tiers, false);
  assert.equal(timelineEnd(gain), Math.max(gain.scripts[1].sway!.at + SWAY_SETTLE, GARDEN_TIMING.fall + GARDEN_TIMING.grow));
});
