import { test } from "node:test";
import assert from "node:assert/strict";
import { GLOW_REACH, glowInk, glowOffset, glowStrokes, glowTiming, roundedPerimeter } from "../../../packages/naturecare-ui/src/glow.ts";
import { choiceName, choiceOrder, filterChoices } from "../../../packages/naturecare-ui/src/choice.ts";

// The auth brief (owner, 7 December 2026): one ivory-gold focus glow for every sign-in and sign-up field, a shine that
// laps the rounded edge every 1.65 s and joins up where the lap ends, and a governorate list found by part of its name.

test("the glow keeps the brief's rhythm and colours", () => {
  assert.equal(glowTiming.lap, 1650);
  assert.ok(glowTiming.appear >= 130 && glowTiming.appear <= 180);
  assert.equal(glowTiming.fade, 140);
  assert.equal(glowInk.light, "#fff0c8");
  assert.equal(glowInk.gold, "#d4aa5c");
  assert.ok(GLOW_REACH >= 3 && GLOW_REACH <= 6);
});

test("the outline of a rounded field is its straight sides plus the corner arcs", () => {
  assert.equal(roundedPerimeter(100, 50, 0), 300);
  // A pill: two straight sides of 50 and a full circle of radius 25.
  assert.ok(Math.abs(roundedPerimeter(100, 50, 25) - (2 * 50 + 2 * Math.PI * 25)) < 1e-9);
  // A radius larger than fits is clamped to half the shorter side.
  assert.equal(roundedPerimeter(100, 50, 80), roundedPerimeter(100, 50, 25));
  assert.equal(roundedPerimeter(-5, 10, 4), roundedPerimeter(0, 10, 4));
});

test("each stroke of the shine is one dash and one gap covering the whole outline, all ending at the head", () => {
  const perimeter = roundedPerimeter(320, 56, 14);
  const strokes = glowStrokes(perimeter);
  assert.equal(strokes.length, 3);
  for (const s of strokes) {
    assert.ok(Math.abs(s.dash[0] + s.dash[1] - perimeter) < 1e-9);
    // Shifted by its own length, every dash ends where the head is: one tapering comet, no gaps between its parts.
    assert.equal(s.lead, s.dash[0]);
  }
  assert.equal(strokes.at(-1)?.tone, "light", "the bright head is drawn last, on top");
  assert.ok(strokes[0].dash[0] > strokes[1].dash[0] && strokes[1].dash[0] > strokes[2].dash[0], "tail longer than body, body longer than head");
  assert.ok(strokes[0].opacity < strokes[1].opacity && strokes[1].opacity <= strokes[2].opacity, "the light fades towards the tail");
  assert.deepEqual(glowStrokes(0), []);
});

test("a full lap brings the shine back to where it started, so the loop has no jump", () => {
  const perimeter = 700;
  for (const lead of [0, 40, 120]) {
    assert.equal(glowOffset(0, perimeter, lead), glowOffset(1, perimeter, lead));
    assert.equal(glowOffset(0.25, perimeter, lead), glowOffset(3.25, perimeter, lead));
  }
  // Moving forward along the path is a falling offset.
  assert.ok(glowOffset(0.5, perimeter, 0) < glowOffset(0.1, perimeter, 0));
});

const provinces = [
  { id: "1", name: "دمشق" }, { id: "2", name: "ريف دمشق" }, { id: "3", name: "حلب" }, { id: "4", name: "حمص" }, { id: "5", name: "حماة" },
  { id: "6", name: "اللاذقية" }, { id: "7", name: "طرطوس" }, { id: "8", name: "إدلب" }, { id: "9", name: "الحسكة" }, { id: "10", name: "دير الزور" },
  { id: "11", name: "الرقة" }, { id: "12", name: "درعا" }, { id: "13", name: "السويداء" }, { id: "14", name: "القنيطرة" },
];

test("«دمشق» finds Damascus and its countryside, the closer match first", () => {
  assert.deepEqual(filterChoices(provinces, "دمشق").map((p) => p.name), ["دمشق", "ريف دمشق"]);
  assert.deepEqual(filterChoices(provinces, "  دِمَشق ").map((p) => p.id), ["1", "2"]);
});

test("search ignores diacritics, the forms of alef and ta marbuta, and finds part of a name", () => {
  assert.deepEqual(filterChoices(provinces, "ادلب").map((p) => p.id), ["8"]);
  assert.deepEqual(filterChoices(provinces, "حماه").map((p) => p.id), ["5"]);
  assert.deepEqual(filterChoices(provinces, "لاذق").map((p) => p.id), ["6"]);
  assert.deepEqual(filterChoices(provinces, "زور").map((p) => p.id), ["10"]);
  assert.deepEqual(filterChoices(provinces, "باريس"), []);
  assert.equal(filterChoices(provinces, "").length, 14);
});

test("the list keeps the source's order, or the Arabic alphabet without «ال» when the source gives none", () => {
  assert.deepEqual(choiceOrder(provinces, true).map((p) => p.id), provinces.map((p) => p.id));
  const sorted = choiceOrder(provinces, false).map((p) => p.name);
  assert.equal(sorted[0], "إدلب");
  assert.ok(sorted.indexOf("الحسكة") < sorted.indexOf("حلب"), "«الحسكة» sorts under ح, before «حلب»");
  assert.equal(sorted.length, 14);
});

test("the chosen item is named from the list, and nothing is shown for an id no longer listed", () => {
  assert.equal(choiceName(provinces, "2"), "ريف دمشق");
  assert.equal(choiceName(provinces, "99"), "");
  assert.equal(choiceName(null, "2"), "");
});
