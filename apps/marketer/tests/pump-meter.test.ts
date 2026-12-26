import { test } from "node:test";
import assert from "node:assert/strict";
import { meterCrossing, pumpMeterModel } from "../../../packages/naturecare-ui/src/meter.ts";
import { carryLeaving, drumRoll, drumSlots, drumStrip, flightPosition, pumpFigure, rollDirection, rollTiming, wholeTurn } from "../../../packages/naturecare-ui/src/drum.ts";
import { withAlpha } from "../../../packages/naturecare-ui/src/color.ts";

// ---- The pump meter (المتاح للقبض) -------------------------------------------------------------------------------

test("the meter shows what stays available after the request, and the share of the balance it leaves", () => {
  const model = pumpMeterModel({ available: 70425, requested: 50000 });
  assert.equal(model.remaining, 20425);
  assert.equal(model.requested, 50000);
  assert.equal(model.over, 0);
  assert.equal(model.isOver, false);
  assert.ok(Math.abs(model.ratio - 20425 / 70425) < 1e-9);
});

test("an empty or unreadable request leaves the whole balance (a full gauge)", () => {
  for (const requested of [null, undefined, 0, Number.NaN, -500]) {
    const model = pumpMeterModel({ available: 70425, requested });
    assert.deepEqual([model.remaining, model.ratio, model.requested, model.isOver], [70425, 1, 0, false], String(requested));
  }
});

test("asking for more than is available empties the meter and says by how much", () => {
  const model = pumpMeterModel({ available: 70425, requested: 80000 });
  assert.deepEqual([model.remaining, model.ratio, model.over, model.isOver], [0, 0, 9575, true]);
  // Exactly everything is not over: the gauge is empty but nothing is wrong.
  const all = pumpMeterModel({ available: 70425, requested: 70425 });
  assert.deepEqual([all.remaining, all.ratio, all.over, all.isOver], [0, 0, 0, false]);
});

test("amounts keep their piastres without floating-point drift", () => {
  const model = pumpMeterModel({ available: 100.3, requested: 0.1 });
  assert.equal(model.remaining, 100.2);
  assert.equal(pumpMeterModel({ available: 0.3, requested: 0.4 }).over, 0.1);
});

test("an empty balance never divides by zero", () => {
  const model = pumpMeterModel({ available: 0, requested: 0 });
  assert.deepEqual([model.remaining, model.ratio, model.isOver], [0, 0, false]);
  assert.equal(pumpMeterModel({ available: 0, requested: 10 }).over, 10);
  assert.equal(pumpMeterModel({ available: -40, requested: null }).remaining, 0);
});

test("the quarter and half picks mark where the gauge will stop (share of the balance left)", () => {
  // The chips round down to the thousand, so the ticks follow the chips, not a bare 75% and 50%.
  const model = pumpMeterModel({ available: 70425, requested: 0, marks: [17000, 35000] });
  assert.equal(model.ticks.length, 2);
  assert.ok(Math.abs(model.ticks[0] - (1 - 17000 / 70425)) < 1e-9);
  assert.ok(Math.abs(model.ticks[1] - (1 - 35000 / 70425)) < 1e-9);
  // A pick that would take everything, nothing, or more than the balance has no tick; duplicates collapse.
  assert.deepEqual(pumpMeterModel({ available: 1000, requested: 0, marks: [0, 1000, 1500, 500, 500] }).ticks, [0.5]);
  assert.deepEqual(pumpMeterModel({ available: 0, requested: 0, marks: [500] }).ticks, []);
});

test("a labelled pick carries its label to its tick («¼», «½»)", () => {
  const model = pumpMeterModel({ available: 70425, requested: 0, marks: [{ amount: 17000, label: "¼" }, { amount: 35000, label: "½" }] });
  assert.deepEqual(model.tickMarks.map(({ label }) => label), ["¼", "½"]);
  assert.deepEqual(model.tickMarks.map(({ at }) => at), model.ticks);
  // Plain amounts still work, without a label; a duplicate keeps the first label.
  assert.deepEqual(pumpMeterModel({ available: 1000, requested: 0, marks: [500, { amount: 500, label: "½" }] }).tickMarks, [{ at: 0.5, label: undefined }]);
});

test("the warning plays only at the moment the request crosses the available amount", () => {
  assert.equal(meterCrossing(false, true), "over");
  assert.equal(meterCrossing(true, false), "back");
  assert.equal(meterCrossing(true, true), null, "a further keystroke while over is silent");
  assert.equal(meterCrossing(false, false), null);
});

// ---- The drum (rolling digits) -------------------------------------------------------------------------------------

test("the figure reads as the app's amounts: Latin digits, grouped by thousands, at most two decimals, never negative", () => {
  assert.equal(pumpFigure(70425), "70,425");
  assert.equal(pumpFigure(0), "0");
  assert.equal(pumpFigure(1234567.5), "1,234,567.5");
  assert.equal(pumpFigure(12.345), "12.35");
  assert.equal(pumpFigure(-20), "0");
  assert.equal(pumpFigure(Number.NaN), "0");
});

test("the wheels roll the way the number moves", () => {
  assert.equal(rollDirection(100, 250), 1);
  assert.equal(rollDirection(250, 100), -1);
  assert.equal(rollDirection(250, 250), 0);
});

test("a wheel moving up rolls forward through its figures, wrapping 9 to 0 instead of rewinding", () => {
  assert.deepEqual(drumRoll(3, 7, 1), { start: 3, end: 7, steps: 4 });
  // 8 → 2 going up passes 9, 0, 1: four steps forward on the strip's second turn.
  assert.deepEqual(drumRoll(8, 2, 1), { start: 8, end: 12, steps: 4 });
  assert.deepEqual(drumRoll(9, 0, 1), { start: 9, end: 10, steps: 1 });
  // The longest roll still fits on the strip (two turns of 0–9).
  assert.ok(drumRoll(9, 8, 1).end <= 19);
});

test("a wheel moving down rolls backward, wrapping 0 to 9 instead of rewinding", () => {
  assert.deepEqual(drumRoll(7, 3, -1), { start: 17, end: 13, steps: 4 });
  assert.deepEqual(drumRoll(0, 9, -1), { start: 10, end: 9, steps: 1 });
  assert.deepEqual(drumRoll(2, 8, -1), { start: 12, end: 8, steps: 4 });
  assert.ok(drumRoll(0, 1, -1).end >= 0);
});

test("a roll caught mid-flight carries on from where the wheel is, in the new direction", () => {
  // Halfway between 8 and 9 going up, then asked for 2: three and a half steps on, through 9 and 0.
  assert.deepEqual(drumRoll(8.5, 2, 1), { start: 8.5, end: 12, steps: 3.5 });
  // Halfway between 2 and 3, now going down to 8: back through 2, 1, 0 and 9.
  assert.deepEqual(drumRoll(2.5, 8, -1), { start: 12.5, end: 8, steps: 4.5 });
  // A wheel resting on its second turn (13 shows 3) starts again from the first when it rolls up.
  assert.deepEqual(drumRoll(13, 5, 1), { start: 3, end: 5, steps: 2 });
  for (const from of [0, 4.2, 9.9, 13, 19.5]) for (const to of [0, 5, 9]) for (const direction of [1, -1] as const) {
    const { end } = drumRoll(from, to, direction);
    assert.ok(end >= 0 && end < 20 && Math.abs(end % 10 - to) < 1e-9, `${from}→${to} (${direction}) lands on ${end}`);
  }
});

test("where a rolling wheel is at a given moment, so an interruption does not jump", () => {
  const flight = { start: 3, end: 7, t0: 1000, delay: 30, duration: 200 };
  const linear = (t: number) => t;
  assert.equal(flightPosition(flight, 1000, linear), 3, "still waiting for its stagger");
  assert.equal(flightPosition(flight, 1130, linear), 5);
  assert.equal(flightPosition(flight, 5000, linear), 7);
  assert.equal(flightPosition(null, 5000, linear), null, "nothing in flight");
});

test("an unchanged wheel stays put", () => {
  assert.deepEqual(drumRoll(4, 4, 1), { start: 4, end: 4, steps: 0 });
  assert.deepEqual(drumRoll(4, 4, -1), { start: 4, end: 4, steps: 0 });
});

test("lower places lead, higher places follow a beat later, and longer rolls take a little longer", () => {
  assert.deepEqual(rollTiming(1, 0), { delay: 0, duration: 260 });
  assert.equal(rollTiming(1, 3).delay, 90);
  assert.ok(rollTiming(9, 0).duration > rollTiming(1, 0).duration);
  assert.ok(rollTiming(9, 0).duration <= 440);
  assert.equal(rollTiming(0, 2).duration, 0);
});

test("wheels are keyed from the units, so a new leading digit enters instead of reshuffling the others", () => {
  const slots = drumSlots("9,500", "10,000");
  assert.deepEqual(slots.map(({ key, char, state }) => `${key}:${char}:${state}`),
    ["d5:1:enter", "d4:0:stay", "s3:,:stay", "d2:0:stay", "d1:0:stay", "d0:0:stay"]);
  assert.equal(slots[1].digit, 0);
  assert.equal(slots[2].digit, null);
  // The stagger counts digits only: the new leading 1 is the fifth place (the separator does not count).
  assert.deepEqual(slots.map(({ place }) => place), [4, 3, 3, 2, 1, 0]);
});

test("a leading digit that goes away collapses in place rather than jumping", () => {
  const slots = drumSlots("10,000", "9,500");
  assert.deepEqual(slots.map(({ key, char, state }) => `${key}:${char}:${state}`),
    ["d5:1:leave", "d4:9:stay", "s3:,:stay", "d2:5:stay", "d1:0:stay", "d0:0:stay"]);
  // The thousands separator goes with the digits it grouped.
  assert.deepEqual(drumSlots("1,000", "999").map(({ key, state }) => `${key}:${state}`),
    ["d4:leave", "s3:leave", "d2:stay", "d1:stay", "d0:stay"]);
});

test("a wheel's strip has a spare 0 at its foot, so a down roll caught between 9 and 10 never shows an empty half", () => {
  const strip = drumStrip();
  assert.equal(strip.length, 21);
  assert.equal(strip[20], "0");
  assert.deepEqual(strip.slice(0, 10), ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  // Caught at 9.5 while rolling, a down roll starts at 19.5: the half below shows position 20.
  const roll = drumRoll(9.5, 3, -1);
  assert.equal(roll.start, 19.5);
  assert.ok(Math.ceil(roll.start) < strip.length);
});

test("wheels still collapsing from an earlier change keep collapsing when the figure changes again", () => {
  // 10,000 → 9,500 starts the leading 1 collapsing; before it is gone the figure becomes 9,400.
  const first = drumSlots("10,000", "9,500");
  const next = carryLeaving(first, drumSlots("9,500", "9,400"));
  assert.deepEqual(next.map(({ key, state }) => `${key}:${state}`), ["d5:leave", "d4:stay", "s3:stay", "d2:stay", "d1:stay", "d0:stay"]);
  // A key that is back in the new figure is not doubled: it simply stays.
  const back = carryLeaving(first, drumSlots("9,500", "19,500"));
  assert.equal(back.filter(({ key }) => key === "d5").length, 1);
  assert.equal(back.find(({ key }) => key === "d5")?.state, "enter");
});

test("a first render has nothing entering or leaving", () => {
  assert.ok(drumSlots("", "70,425").every(({ state }) => state === "stay"));
  assert.ok(drumSlots("70,425", "70,425").every(({ state }) => state === "stay"));
});

// ---- Colours ---------------------------------------------------------------------------------------------------------

test("a theme colour is faded without picking a new hue", () => {
  assert.equal(withAlpha("#f7f8f3", 0), "rgba(247,248,243,0)");
  assert.equal(withAlpha("#F0EADC", 0.5), "rgba(240,234,220,0.5)");
  assert.equal(withAlpha("#abc", 1), "rgba(170,187,204,1)");
  assert.equal(withAlpha("#11223380", 0.25), "rgba(17,34,51,0.25)");
  assert.equal(withAlpha("rgba(8,30,18,0.70)", 0.2), "rgba(8,30,18,0.2)");
  assert.equal(withAlpha("rgb(1, 2, 3)", 2), "rgba(1,2,3,1)");
  assert.equal(withAlpha("teal", 0.4), "teal", "an unknown format is returned as it is");
});

test("at the pump's pace the units turn once whole when only a higher place changed, and a longer roll runs longer", () => {
  assert.deepEqual(drumRoll(8, 8, 1), { start: 8, end: 8, steps: 0 }, "elsewhere a wheel whose figure stays does not move");
  assert.deepEqual(drumRoll(8, 8, 1, true), { start: 8, end: 18, steps: 10 }, "8 to 18: up through 9 and 0");
  assert.deepEqual(drumRoll(8, 8, -1, true), { start: 18, end: 8, steps: 10 }, "18 to 8: back down the same way");
  assert.deepEqual(drumRoll(2, 8, 1, true), { start: 2, end: 8, steps: 6 }, "a figure that changes takes its own way");
  for (const from of [0, 9]) for (const direction of [1, -1] as const) {
    const { start, end } = drumRoll(from, from, direction, true);
    assert.ok(Math.max(start, end) < drumStrip().length - 1, "the whole turn stays on the strip");
  }
  assert.ok(wholeTurn("8", "18") && wholeTurn("18", "8") && wholeTurn("12.5", "22.5"));
  assert.ok(!wholeTurn("12", "18") && !wholeTurn("8", "8") && !wholeTurn("", "8"));
  const meter = [1, 4, 6, 10].map((steps) => rollTiming(steps, 0, "meter").duration);
  assert.deepEqual(meter, [450, 540, 600, 720]);
  assert.equal(rollTiming(4, 1, "meter").delay, 40, "the tens follow the units");
  assert.equal(rollTiming(0, 1, "meter").duration, 0);
});
