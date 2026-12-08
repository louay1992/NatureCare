// The step indicator of order creation (packages/naturecare-ui/src/steps.ts, Stepper.tsx): every step keeps its circle
// and name while each has room for its name; on a narrow screen or with large text it folds into «الخطوة ٢ من ٤» with the
// current step's name and a segmented bar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STEP_MIN_WIDTH, stepCaption, stepCompact } from "../../../packages/naturecare-ui/src/steps.ts";

test("the full track while every step has room for its name", () => {
  assert.equal(stepCompact(390, 4, 1), false);
  assert.equal(stepCompact(358, 3, 1), false);
  assert.equal(stepCompact(0, 4, 1), false, "not measured yet: the full track, never a flash of the short one");
});

test("a narrow screen folds the track", () => {
  assert.equal(STEP_MIN_WIDTH, 76);
  assert.equal(stepCompact(288, 4, 1), true, "320 px less the page padding, four steps: 72 each");
  assert.equal(stepCompact(288, 3, 1), false);
});

test("large text folds it earlier", () => {
  assert.equal(stepCompact(358, 4, 1.3), true);
  assert.equal(stepCompact(600, 4, 1.3), false);
  assert.equal(stepCompact(358, 3, 1.6), true);
});

test("the caption names the place in Arabic digits and the current step", () => {
  assert.equal(stepCaption(1, 4), "الخطوة ٢ من ٤");
  assert.equal(stepCaption(0, 3), "الخطوة ١ من ٣");
});
