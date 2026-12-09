import assert from "node:assert/strict";
import { test } from "node:test";
import { STAGE_HEIGHT, stageDrag, stageHeight, stagePlace, stageRelease, stageReleaseSpeed, stageSegments, stageStep } from "../../../packages/naturecare-ui/src/stage.ts";

test("the stage keeps one height for every panel: 232 at the default text size, taller only for larger text", () => {
  assert.equal(STAGE_HEIGHT, 232);
  assert.equal(stageHeight(390, 1), 232);
  assert.equal(stageHeight(430, 0.85), 232, "a smaller text size never shrinks the frame");
  assert.ok(stageHeight(390, 1.3) > 232 && stageHeight(390, 1.3) < stageHeight(390, 1.6));
  assert.equal(stageHeight(390, 9), stageHeight(390, 1.85), "the growth is capped");
  assert.equal(stageHeight(320, 1), 248, "a narrow phone gets room for the lines that wrap there");
  assert.equal(stageHeight(390, Number.NaN), 232);
});

test("a step wraps round both ends", () => {
  assert.equal(stageStep(0, -1, 5), 4);
  assert.equal(stageStep(4, 1, 5), 0);
  assert.equal(stageStep(2, 1, 5), 3);
  assert.equal(stageStep(0, 1, 0), 0);
});

test("the segments show every panel of a short stage and a window of a long one", () => {
  assert.deepEqual(stageSegments(1, 0), []);
  const short = stageSegments(4, 2);
  assert.deepEqual(short.map((s) => s.state), ["seen", "seen", "current", "ahead"]);
  assert.ok(short.every((s) => !s.edge));
  const long = stageSegments(17, 10);
  assert.equal(long.length, 9);
  assert.equal(long.find((s) => s.state === "current")?.index, 10);
  assert.ok(long[0].edge && long[8].edge, "more panels lie beyond both edges");
  const first = stageSegments(17, 0);
  assert.equal(first[0].index, 0);
  assert.ok(!first[0].edge && first[8].edge);
  const last = stageSegments(17, 16);
  assert.equal(last[8].index, 16);
  assert.ok(last[0].edge && !last[8].edge);
});

test("a drag turns the panel past its share of the width or on a flick, the next one coming with a drag to the right", () => {
  assert.equal(stageRelease(140, 0, 390), 1);
  assert.equal(stageRelease(-140, 0, 390), -1);
  assert.equal(stageRelease(30, 0, 390), 0);
  assert.equal(stageRelease(30, 900, 390), 1, "a flick is enough");
  assert.equal(stageRelease(30, -900, 390), 0, "a flick against the drag settles back");
  assert.equal(stageRelease(4, 900, 390), 0, "a tap that shivers is not a flick");
  assert.equal(stageDrag(100, 3), 100);
  assert.ok(stageDrag(100, 1) < 50);
});

test("a finger held still before it lifts is not a flick, whatever its last move's speed was", () => {
  // Gesture Handler keeps the last move's velocity through a hold (on the web it is not updated on the lift), so a slow
  // short drag, a pause and a lift read as a flick and turned the panel (the Apple pass's journey, 8 December 2026).
  assert.equal(stageReleaseSpeed(520, 300), 0, "held still 300 ms: no speed");
  assert.equal(stageReleaseSpeed(-900, 101), 0);
  assert.equal(stageReleaseSpeed(900, 16), 900, "a flick lifts within a frame of its last move");
  assert.equal(stageReleaseSpeed(-900, 100), -900);
  assert.equal(stageReleaseSpeed(Number.NaN, 0), 0, "a speed that is not a number is none");
  assert.equal(stageRelease(30, stageReleaseSpeed(520, 300), 390), 0, "a slow short drag held still settles back");
  assert.equal(stageRelease(30, stageReleaseSpeed(520, 8), 390), 1, "the same drag lifted while moving is a flick");
});

test("the place is spoken in Arabic", () => {
  assert.equal(stagePlace(2, 7), "البطاقة 3 من 7");
});
