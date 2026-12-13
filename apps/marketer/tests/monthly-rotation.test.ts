import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// A UI worklet gets an animation object from withTiming. Coercing it to a string
// produces "[object Object]deg", which Android cannot parse as a rotation.
for (const [component, flag] of [["CampaignHeader", "expanded"], ["MonthlyActivity", "details"]]) {
  test(`${component} rotates with an intact timing object or an immediate angle`, () => {
    const source = readFileSync(new URL(`../src/live/plus/monthly/${component}.tsx`, import.meta.url), "utf8");
    const style = source.match(/const turn = useAnimatedStyle\(([^]*?)\n  \}\);/);
    assert.ok(style);
    for (const open of [false, true]) {
      const expected = open ? "180deg" : "0deg";
      for (const reduced of [false, true]) {
        const animation = { toValue: expected };
        const result = runInNewContext(`(${style[1]}})()`, {
          [flag]: open, reduced, ReduceMotion: { System: "system" },
          withTiming(value: string) {
            assert.equal(value, expected);
            return animation;
          },
        });
        assert.equal(result.transform[0].rotate, reduced ? expected : animation);
      }
    }
  });
}
