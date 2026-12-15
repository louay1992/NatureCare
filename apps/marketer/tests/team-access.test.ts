import { test } from "node:test";
import assert from "node:assert/strict";
import { boundsOf, restingPoint } from "../../../packages/naturecare-ui/src/portal.ts";
import { leafAction, orbitHit, readTeamAccess, secondTap, teamLayout } from "../src/live/storefront/teamAccess.ts";

test("new and malformed preferences restore orbit; physical side is independent", () => {
  for (const raw of [undefined, null, 7, { mode: "members", side: "centre" }])
    assert.deepEqual(readTeamAccess(raw), { mode: "orbit", side: "right" });
  for (const mode of ["orbit", "leaf", "flip"]) assert.deepEqual(readTeamAccess({ mode, side: "left" }), { mode, side: "left" });
});

test("leaf distinguishes tap, peek, inward travel and cancelled scrolling on narrow and wide phones", () => {
  assert.equal(leafAction(0, 1, 320), "preview");
  assert.equal(leafAction(50, 8, 390), "preview");
  assert.equal(leafAction(110, 5, 320), "open");
  assert.equal(leafAction(130, -20, 760), "open");
  for (const [x, y] of [[-30, 0], [16, 4], [60, 73], [0, -90]]) assert.equal(leafAction(x, y, 390), "cancel");
});

test("paired presses expire and never count an absent or future press", () => {
  assert.ok(secondTap(10, 350));
  for (const value of [null, 0, 402]) assert.ok(!secondTap(value, 401));
});

test("shortcut, Plus, its label and the offer action do not share resting orbits", () => {
  for (const [width, height] of [[320, 440], [390, 616], [760, 248], [700, 760]]) {
    const area = { width, height };
    const bounds = boundsOf(area);
    for (const side of ["left", "right"] as const) for (const fx of [0, .1, .5, .86, 1]) for (const fy of [0, .3, .7, 1]) {
      for (const reserved of [[], [{ x: 0, y: height - 82, height: 72, width }]]) {
        const point = restingPoint({ fx, fy }, bounds, reserved);
        const layout = teamLayout(area, side, point, reserved);
        if (!layout) { assert.ok(height < 300 && reserved.length); continue; }
        const { x, y, offsets, zone } = layout;
        assert.deepEqual(restingPoint({ fx, fy }, bounds, [...reserved, zone]), point);
        if (Math.abs(y - point.y) < 86) {
          assert.ok(Math.abs(x - point.x) >= 254);
          const edge = side === "right" ? width - layout.besideInset : layout.besideInset;
          assert.ok(Math.abs(edge - x) >= 46);
          assert.ok(Math.abs(edge - point.x) >= 208);
        } else assert.equal(layout.besideInset, 0);
        for (const band of reserved) assert.ok(y + 40 <= band.y || y - 40 >= band.y + band.height);
        assert.equal(orbitHit(offsets, 0, 0), -1);
        if (height >= 400) assert.equal(offsets.length, 3);
        offsets.forEach((p, i) => {
          assert.equal(orbitHit(offsets, p.x, p.y), i);
          assert.ok(x + p.x >= 36 && x + p.x <= width - 36);
          assert.ok(y + p.y >= 36 && y + p.y <= height - 36);
          for (const q of offsets.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 76);
        });
      }
    }
  }
  assert.equal(teamLayout({ width: 172, height: 64 }, "right", { x: 42, y: 36 }, []), null);
});
