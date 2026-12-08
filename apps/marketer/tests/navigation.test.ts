import assert from "node:assert/strict";
import test from "node:test";
import { dragClickGuard, dragPosition, liquidOutline, markerDrag, navigationCenter, navigationRelease, navigationTarget, projectedTab, releaseVelocity } from "../src/live/storefront/navigationGeometry.ts";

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

test("a drag keeps the origin it caught at the grant, with no read back from the UI thread", () => {
  const width = 375;
  const height = 82;
  const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
  // Where the marker was caught, in order: the first drag on the bar, then a second one from another tab. A shared value
  // written from JS and read back by the next move returned the previous drag's origin (or 0) until the UI thread caught
  // up; the drag must use what the grant's catch returned, at once.
  const caught = [centres[0] - 6, centres[2] + 4];
  let catches = 0;
  const drag = markerDrag(() => caught[catches++]);
  assert.equal(drag.grant(), caught[0]);
  assert.equal(catches, 1);
  assert.equal(drag.position(0, width), caught[0]);
  assert.equal(drag.position(-12, width), caught[0] - 12);
  // A quick flick: released before any move landed, it still chooses from the caught origin.
  const quick = drag.release(width, height, 0, centres[1] - caught[0], 0);
  assert.deepEqual({ target: quick.target, settle: quick.settle }, { target: 1, settle: centres[1] });
  assert.equal(catches, 1);
  // The next drag catches again and never moves from the old origin, not even on its first move.
  assert.equal(drag.grant(), caught[1]);
  assert.equal(catches, 2);
  assert.equal(drag.position(3, width), caught[1] + 3);
  assert.equal(drag.release(width, height, 1, 0, 0).target, 2);
});

test("after a swipe chooses a tab, the bar's retarget leaves the settle alone, once", () => {
  const width = 328;
  const height = 82;
  const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
  const drag = markerDrag(() => centres[1]);
  // Nothing settling yet: a tap's retarget animates as usual.
  assert.equal(drag.settlingTo(centres[2]), false);
  drag.grant();
  drag.release(width, height, 1, centres[3] - centres[1], 0);
  // The selection lands on tab 3: the marker is already settling there, so the bar does not restart its travel.
  assert.equal(drag.settlingTo(centres[3]), true);
  // Asked once only: a later change to the same tab (after a tap elsewhere and back) animates again.
  assert.equal(drag.settlingTo(centres[3]), false);
  // Another target (the bar resized, or a different tab) is never skipped.
  drag.grant();
  drag.release(width, height, 1, centres[0] - centres[1], 0);
  assert.equal(drag.settlingTo(centres[2]), false);
  assert.equal(drag.settlingTo(centres[0]), false);
  // A release that keeps the current tab, or a new grant before the choice lands, leaves nothing to skip.
  drag.grant();
  drag.release(width, height, 1, width / 2 - centres[1], 0);
  assert.equal(drag.settlingTo(centres[1]), false);
  drag.grant();
  drag.release(width, height, 1, centres[2] - centres[1], 0);
  drag.grant();
  assert.equal(drag.settlingTo(centres[2]), false);
});

// A release is judged by where it is heading (apple-design: momentum projection), not only by where the finger lifted.
// vx is PanResponder's, in px per ms; positive moves right, which in right-to-left is toward «الرئيسية» (tab 0).
test("a still release chooses exactly what the tab under the finger chooses", () => {
  for (const width of widths) {
    for (let x = -20; x <= width + 20; x += 3) assert.equal(projectedTab(width, x, 0), navigationTarget(width, x), `x ${x}`);
    // A drift too slow to be a throw is a still finger.
    assert.equal(projectedTab(width, navigationCenter(width, 2), 0.05), 2);
  }
});

test("a light flick lands on the next tab centre the way it travels, as a pager turns to the next page", () => {
  for (const width of widths) {
    const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
    // From «المنتجات» (tab 1) a light flick to the right lands on «الرئيسية» (tab 0).
    assert.equal(projectedTab(width, centres[1], 0.6), 0);
    // From «حسابي» (tab 3, the leftmost) a light flick to the right lands on «طلباتي» (tab 2), never further.
    assert.equal(projectedTab(width, centres[3], 0.9), 2);
    // Dragged from «الرئيسية» past the middle toward «المنتجات» and flicked on: «المنتجات», the centre she was heading
    // for, not one tab past it (the tab under the finger is already «المنتجات»).
    const pastMiddle = centres[1] + (centres[0] - centres[1]) * 0.3;
    assert.equal(navigationTarget(width, pastMiddle), 1);
    assert.equal(projectedTab(width, pastMiddle, -0.5), 1);
    // A flick just after the marker leaves «الرئيسية» turns to «المنتجات» too.
    assert.equal(projectedTab(width, centres[0] - 6, -0.5), 1);
    // Wherever she lets go over a tab, a flick below 1 px/ms lands on the first tab centre ahead of the finger the way it
    // travels (past the + gap if need be), or stays on the end tab when the bar ends that way: it never skips a tab.
    for (let x = 0; x <= width; x += 2) {
      const here = navigationTarget(width, x);
      if (here == null) continue;
      for (const vx of [-0.99, -0.6, -0.31, 0.31, 0.6, 0.99]) {
        const tab = projectedTab(width, x, vx);
        const ahead = [0, 1, 2, 3].filter((t) => (vx < 0 ? centres[t] < x : centres[t] > x))
          .sort((a, b) => Math.abs(centres[a] - x) - Math.abs(centres[b] - x))[0];
        assert.equal(tab, ahead ?? here, `width ${width} x ${x} vx ${vx}: ${here} → ${tab}`);
        assert.ok(tab != null && Math.abs(tab - here) <= 1, `width ${width} x ${x} vx ${vx}: ${here} → ${tab}`);
      }
    }
  }
});

test("a firm flick can cross the bar, and stops at its ends", () => {
  for (const width of widths) {
    const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
    assert.equal(projectedTab(width, centres[0], -6), 3, "from «الرئيسية» a hard throw left reaches «حسابي»");
    assert.equal(projectedTab(width, centres[3], 6), 0);
    // A firm throw goes further than a light one, but how far depends on the bar's width (a tablet's tabs are wider).
    assert.ok([1, 2, 3].includes(projectedTab(width, centres[0], -2.5) ?? -1));
    // At either end a throw outward keeps the end tab: the marker never leaves the bar.
    assert.equal(projectedTab(width, centres[0], 6), 0);
    assert.equal(projectedTab(width, centres[3], -6), 3);
  }
});

test("a release heading into the + gap chooses nothing; a throw through it lands on the tab beyond", () => {
  for (const width of widths) {
    const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
    const middle = width / 2;
    // Held still over the +, or slowing into it: nothing is chosen (the bar's long-standing cancel).
    assert.equal(projectedTab(width, middle, 0), null);
    assert.equal(projectedTab(width, middle, 0.1), null);
    // Thrown out of it, the release lands just past the gap in the way it travels (a light throw goes no further).
    assert.equal(projectedTab(width, middle, -0.8), 2, "left of the + is «طلباتي»");
    assert.equal(projectedTab(width, middle, 0.8), 1, "right of the + is «المنتجات»");
    // A slow drift from «طلباتي» that would only reach the + stays on «طلباتي», the last tab before it; a throw crosses
    // the + to «المنتجات», the next tab that way.
    const gapStart = ((width - 74) / 4) * 2;
    assert.equal(projectedTab(width, gapStart - 5, 0.2), 2);
    assert.equal(projectedTab(width, gapStart - 5, 0.9), 1);
    // Lifted over the + with a throw that would stay inside it: the tab beside it, the way it travels.
    assert.equal(projectedTab(width, middle, -0.31), 2);
    // From «المنتجات» a firm throw left passes the gap and lands on a tab beyond it.
    assert.ok([2, 3].includes(projectedTab(width, centres[1], -2) ?? -1));
  }
});

test("navigationRelease reads the finger's speed, still refuses a release far off the bar", () => {
  const width = 375, height = 82;
  const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
  assert.deepEqual(navigationRelease(width, height, 1, centres[1], 0, 0.6), { target: 0, settle: centres[0] });
  assert.deepEqual(navigationRelease(width, height, 1, centres[1], height, 3), { target: null, settle: centres[1] });
  // Without a speed it is the release it always was.
  assert.deepEqual(navigationRelease(width, height, 1, centres[2], 0), { target: 2, settle: centres[2] });
});

test("a finger that stopped before lifting is not a throw; a moving one is", () => {
  const width = 375, height = 82;
  const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
  const drag = markerDrag(() => centres[1]);
  drag.grant(1000);
  drag.position(4, width, 1016);
  // Lifted 8 ms after the last move: the speed counts, and a light throw right moves one tab.
  const moving = drag.release(width, height, 1, 4, 0, 0.6, 1024);
  assert.equal(moving.target, 0);
  assert.equal(moving.velocity, 0.6, "the spring takes the finger's speed toward the tab it settles on");
  // PanResponder keeps the last move's speed while the finger rests; lifted 200 ms after it stopped, nothing was thrown.
  drag.grant(2000);
  drag.position(4, width, 2016);
  const rested = drag.release(width, height, 1, 4, 0, 0.6, 2216);
  assert.equal(rested.target, 1);
  assert.equal(rested.velocity, 0);
});

test("the release spring carries the finger's speed only toward where the marker settles", () => {
  assert.equal(releaseVelocity(100, 180, 0.8), 0.8);
  assert.equal(releaseVelocity(180, 100, -0.8), -0.8);
  // Away from the settle (a throw outward at the end of the bar, or a release far off it): no push past the bar.
  assert.equal(releaseVelocity(100, 180, -0.8), 0);
  assert.equal(releaseVelocity(180, 100, 0.8), 0);
  assert.equal(releaseVelocity(120, 120, 0.8), 0);
  assert.equal(releaseVelocity(100, 180, Number.NaN), 0);
});

test("a throw that settles on an end tab says so, so its spring never carries the marker past the bar's end", () => {
  const width = 360, height = 82;
  const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
  const drag = markerDrag(() => centres[2]);
  // From «طلباتي», a firm throw left lands on «حسابي», the bar's left end: critically damped and clamped there.
  drag.grant(1000);
  drag.position(-75, width, 1024);
  const toEnd = drag.release(width, height, 2, -75, 0, -3, 1030);
  assert.equal(toEnd.target, 3);
  assert.equal(toEnd.end, true);
  // A throw right from «المنتجات» to «الرئيسية», the other end: the same.
  const fromProducts = markerDrag(() => centres[1]);
  fromProducts.grant(2000);
  fromProducts.position(30, width, 2016);
  const toHome = fromProducts.release(width, height, 1, 30, 0, 0.6, 2024);
  assert.equal(toHome.target, 0);
  assert.equal(toHome.end, true);
  // An inner tab keeps the 0.8 flick spring's little life.
  const inner = markerDrag(() => centres[3]);
  inner.grant(3000);
  inner.position(20, width, 3016);
  const toOrders = inner.release(width, height, 3, 20, 0, 0.6, 3024);
  assert.equal(toOrders.target, 2);
  assert.equal(toOrders.end, false);
});

test("only the click a mouse sends after its own drag is dropped, never a real tap", () => {
  // The press began on «الرئيسية», the mouse dragged the marker and let go: the browser's click on «الرئيسية» is dropped.
  const guard = dragClickGuard<string>();
  guard.pressIn("home");
  guard.dragEnd("mouse", 1000);
  assert.equal(guard.allows("home", 1010), false, "the drag's own click");
  assert.equal(guard.allows("home", 1100), true, "dropped once only");
  // After a mouse drag, a tap on another tab is a tap.
  guard.pressIn("home");
  guard.dragEnd("mouse", 2000);
  assert.equal(guard.allows("account", 2020), true);
  // A new press (pressIn) after the drag is a real tap, even on the tab the drag began on and however soon.
  guard.pressIn("home");
  guard.dragEnd("mouse", 3000);
  guard.pressIn("home");
  assert.equal(guard.allows("home", 3050), true);
  // A late click is not the drag's (the browser sends it at once).
  guard.pressIn("home");
  guard.dragEnd("mouse", 4000);
  assert.equal(guard.allows("home", 4400), true);
  // A finger (the phones, iPhone Safari, Android Chrome) is never gated: no click follows a touch that moved.
  guard.pressIn("home");
  guard.dragEnd("touch", 5000);
  assert.equal(guard.allows("home", 5010), true);
  guard.pressIn("orders");
  guard.dragEnd("touch", 6000);
  assert.equal(guard.allows("account", 6150), true, "a throw then a quick tap on another tab selects it");
  // A drag that began off every tab (the bar between them) arms nothing, even after an earlier tap.
  guard.pressIn("products");
  assert.equal(guard.allows("products", 6900), true);
  guard.dragEnd("mouse", 7000);
  assert.equal(guard.allows("products", 7010), true);
});
