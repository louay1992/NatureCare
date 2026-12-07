import assert from "node:assert/strict";
import test from "node:test";
import { dragPosition, liquidOutline, navigationCenter, navigationRelease, navigationTarget } from "../src/live/storefront/navigationGeometry.ts";

test("RTL tab centres select their own destination and leave + independent", () => {
  for (const width of [288, 328, 375, 620]) {
    const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
    assert.ok(centres[0] > centres[1] && centres[1] > centres[2] && centres[2] > centres[3]);
    centres.forEach((center, tab) => assert.equal(navigationTarget(width, center), tab));
    assert.equal(navigationTarget(width, width / 2), null);
    assert.equal(navigationTarget(width, -10), null);
    assert.equal(navigationTarget(width, width + 10), null);
  }
});

test("liquid notch follows all four tab positions with valid edge geometry", () => {
  const paths = [0, 1, 2, 3].map((tab) => liquidOutline(328, 82, navigationCenter(328, tab), 32));
  assert.equal(new Set(paths).size, 4);
  paths.forEach((path) => assert.ok(!/NaN|Infinity/.test(path)));
  assert.notEqual(liquidOutline(328, 82, 200, 32), liquidOutline(328, 82, 200, 0));
});

const widths = [288, 328, 375, 620];

test("a drag on the bar starts exactly where the marker was caught and follows the finger 1:1", () => {
  for (const width of widths) {
    for (const origin of [0, 1, 2, 3].map((tab) => navigationCenter(width, tab))) {
      // dx is 0 at the grant (PanResponder resets it), so the marker does not move when the drag begins.
      assert.equal(dragPosition(origin, 0, width), origin);
      assert.equal(dragPosition(origin, 9, width), Math.min(width, origin + 9));
      assert.equal(dragPosition(origin, -9, width), Math.max(0, origin - 9));
    }
    assert.equal(dragPosition(20, 7.5, width), 27.5);
    assert.equal(dragPosition(20, -7.5, width), 12.5);
    // Past either end the marker stays on the bar.
    assert.equal(dragPosition(10, -50, width), 0);
    assert.equal(dragPosition(width - 10, 50, width), width);
  }
});

test("releasing a drag picks the tab under the finger in RTL order and settles on a tab centre", () => {
  for (const width of widths) {
    const height = 82;
    const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
    for (const current of [0, 1, 2, 3]) {
      centres.forEach((center, tab) => {
        // Tab 0 («الرئيسية») is the rightmost on the bar.
        assert.deepEqual(navigationRelease(width, height, current, center, 0), { target: tab, settle: center });
      });
      // The + gap and positions outside the dock choose nothing: the marker goes back to the current tab.
      for (const x of [width / 2, -1, width + 1]) {
        assert.deepEqual(navigationRelease(width, height, current, x, 0), { target: null, settle: centres[current] });
      }
      // A release far above or below the bar is not a choice, even over another tab.
      const other = (current + 1) % 4;
      assert.deepEqual(navigationRelease(width, height, current, centres[other], height), { target: null, settle: centres[current] });
      assert.deepEqual(navigationRelease(width, height, current, centres[other], -height - 1), { target: null, settle: centres[current] });
      assert.equal(navigationRelease(width, height, current, centres[other], height - 1).target, other);
      // Over the current tab: the caller selects nothing.
      assert.equal(navigationRelease(width, height, current, centres[current] + 3, 0).target, current);
      // Wherever she lets go, the marker settles on one of the four centres, never between two tabs.
      for (let x = -20; x <= width + 20; x += 7) {
        const { target, settle } = navigationRelease(width, height, current, x, 0);
        assert.ok(centres.includes(settle));
        assert.equal(settle, centres[target ?? current]);
      }
    }
  }
});
