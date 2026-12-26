import { test } from "node:test";
import assert from "node:assert/strict";
import {
  film,
  shouldShow,
  displayed,
  percentage,
  bloomTime,
  type Film,
} from "../../../packages/naturecare-ui/intro/policy.ts";
const now = Date.parse("2026-12-26T20:59:59Z");
const f: Film = {
  digest: "a".repeat(64),
  bytes: 5000,
  duration: 6800,
  frequency: "daily",
  sound: true,
  skippable: true,
  trial: false,
  until: now + 86400000,
};
test("offline manifest expires and rejects invalid media", () => {
  assert.deepEqual(film(f, now), f);
  for (const invalid of [
    { digest: "../film" },
    { bytes: 41943041 },
    { duration: 60001 },
    { until: now },
    { frequency: "any" },
    { sound: "false" },
  ])
    assert.equal(film({ ...f, ...invalid }, now), null);
});
test("daily rolls at Damascus midnight, new film gets its own premiere", () => {
  const seen = displayed(f, {}, now);
  assert(!shouldShow(f, seen, now));
  assert(shouldShow(f, seen, now + 1000));
  assert(shouldShow({ ...f, digest: "b".repeat(64) }, seen, now));
  assert(!shouldShow({ ...f, frequency: "film" }, seen, now + 1000));
  assert(
    !shouldShow(
      { ...f, frequency: "install", digest: "b".repeat(64) },
      seen,
      now,
    ),
  );
  assert(shouldShow({ ...f, frequency: "always" }, seen, now));
  assert.deepEqual(displayed({ ...f, trial: true }, {}, now), {});
});
test("the bloom follows the approved frame curve and reserves 100 for verification", () => {
  let last = 0;
  for (let n = 0; n <= 1000; n++) {
    const seconds = bloomTime(n / 1000);
    assert(seconds >= last);
    last = seconds;
  }
  for (const [p, t] of [
    [10, 1.1],
    [35, 2.4],
    [65, 3.9],
    [99, 5.77],
    [100, 5.95],
  ])
    assert(Math.abs(bloomTime(p / 100) - t) < 0.001);
  assert.equal(percentage(1), 99);
  assert.equal(percentage(1, true), 100);
  assert.equal(percentage(NaN), 0);
});
