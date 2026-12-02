import assert from "node:assert/strict";
import test from "node:test";
import {
  BLOOM_AT,
  gardenEvent,
  gardenHeadline,
  gardenPlants,
  gardenScripts,
  gardenSummary,
  plantStatus,
  pointsWord,
  progressStage,
  stageOf,
} from "../src/live/storefront/garden.ts";
import { budPath, leavesPath, petalsPath, plantForm, stemPath } from "../src/live/storefront/gardenArt.ts";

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
  assert.deepEqual(first.scripts[0], { from: 1, steps: [] });
  assert.equal(first.scripts[1].from, 0);
  assert.equal(first.scripts[1].steps[0].to, 0.08 * BLOOM_AT);
  assert.deepEqual(first.scripts[2], { from: 0, steps: [] });

  const gain = gardenScripts(40, 240, tiers, true);
  assert.equal(gain.scripts[1].drop, 900);
  assert.equal(gain.scripts[1].sway?.kind, "gain");
  assert.equal(gain.scripts[1].steps.at(-1)?.to, 0.48 * BLOOM_AT);

  const up = gardenScripts(480, 520, tiers, false);
  assert.equal(up.scripts[1].drop, 0);
  assert.equal(up.scripts[1].steps.at(-1)?.to, 1);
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
      const d = stemPath(life, 3, form, o) + leavesPath(life, 3, form, o, 1) + leavesPath(life, -2, form, o, -1, true) + budPath(life, 0, form, o) + petalsPath(life, 0, form, o, 0) + petalsPath(life, 0, form, o, 1);
      assert.ok(!/NaN|Infinity/.test(d), `finite path for ${form.species} at ${life}`);
    }
  assert.equal(petalsPath(0.6, 0, forms[0], o, 0), "M50 130", "no petals before the tier is reached");
  assert.ok(petalsPath(1, 0, forms[0], o, 0).split("Z").length > 10);
});
