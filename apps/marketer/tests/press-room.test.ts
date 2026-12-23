// A press that begins while a screen or a card is still arriving. On the phone React's record of where a button is stays
// at the start of the entrance until the native animation ends, and a press is dropped at the finger's first move when
// that finger is outside the recorded place grown by Pressability's own offsets. So an entrance that moves a button
// further than those offsets costs her a second press, however right it looks on screen.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { expandStart } from "../src/live/layerMotion.ts";
import { root, sources } from "../../../packages/naturecare-ui/testing/screenRig.ts";

type Box = { left: number; top: number; right: number; bottom: number };
const room = { left: 20, right: 20, top: 20, bottom: 30 };
/** Pressability's own test of a finger that moved (_isTouchWithinResponderRegion). */
const holds = (recorded: Box, x: number, y: number) => x > recorded.left - room.left && x < recorded.right + room.right && y > recorded.top - room.top && y < recorded.bottom + room.bottom;

test("the room around a press is React Native's own", () => {
  const source = readFileSync(path.join(root, "apps/marketer/node_modules/react-native/Libraries/Pressability/Pressability.js"), "utf8");
  assert.match(source, /const DEFAULT_PRESS_RECT_OFFSETS = \{\s*bottom: 30,\s*left: 20,\s*right: 20,\s*top: 20,\s*\};/);
  assert.match(source, /touch\.pageX > regionLeft &&\s*touch\.pageX < regionRight &&\s*touch\.pageY > regionTop &&\s*touch\.pageY < regionBottom/);
});

test("«توسّع»: a press anywhere on the screen, on its first frame or its last, is never lost", () => {
  const steps = [0, 0.25, 0.5, 0.75, 1], size = 48;
  const missed: string[] = [];
  for (const area of [{ width: 320, height: 430 }, { width: 360, height: 640 }, { width: 412, height: 780 }, { width: 480, height: 900 }, { width: 820, height: 1100 }]) {
    for (const fx of steps) for (const fy of steps) {
      const { x, y, scale } = expandStart({ fx, fy }, area);
      // A point of the area where React's record has it: scaled about the centre, then moved.
      const atX = (p: number) => area.width / 2 + (p - area.width / 2) * scale + x, atY = (p: number) => area.height / 2 + (p - area.height / 2) * scale + y;
      for (const left of steps.map((at) => at * (area.width - size))) for (const top of steps.map((at) => at * (area.height - size))) {
        const button = { left, top, right: left + size, bottom: top + size };
        const recorded = { left: atX(button.left), top: atY(button.top), right: atX(button.right), bottom: atY(button.bottom) };
        // Her finger is on the button as it is drawn: at any moment between its recorded place and its own.
        for (const part of [0, 0.5, 1]) for (const [px, py] of [[button.left, button.top], [button.right, button.bottom], [button.left, button.bottom], [button.right, button.top]]) {
          const fingerX = atX(px) + (px - atX(px)) * part, fingerY = atY(py) + (py - atY(py)) * part;
          if (!holds(recorded, fingerX, fingerY)) missed.push(`${area.width}×${area.height}, tapped at ${fx},${fy}: a button at ${Math.round(left)},${Math.round(top)}, ${Math.round(Math.hypot(px - atX(px), py - atY(py)))} points off`);
        }
      }
    }
  }
  assert.equal(missed.length, 0, `${missed.length} presses lost, such as ${missed.slice(0, 3).join("; ")}`);
});

test("«توسّع» still grows from the card she tapped", () => {
  for (const [fx, fy] of [[0.5, 0.5], [0, 0], [1, 0.25], [0.3, 0.9]]) {
    const area = { width: 412, height: 780 }, { x, y, scale } = expandStart({ fx, fy }, area);
    assert.ok(scale >= 0.88 && scale < 0.98, `it can be seen to grow (${scale})`);
    // The tapped point itself does not move.
    assert.ok(Math.abs((fx - 0.5) * area.width * scale + x - (fx - 0.5) * area.width) < 1e-9 && Math.abs((fy - 0.5) * area.height * scale + y - (fy - 0.5) * area.height) < 1e-9);
  }
  assert.equal(expandStart({ fx: 0.5, fy: 0.5 }, { width: 200, height: 200 }).scale, 0.88, "a small area keeps the whole of it");
});

test("no Landing moves what it carries further than a press reaches", () => {
  const files = ["apps/marketer/src", "apps/captain/src", "apps/customer/src", "packages/naturecare-ui/src"].flatMap(sources);
  let read = 0;
  for (const file of files) for (const [, inside] of readFileSync(path.join(root, file), "utf8").matchAll(/\b(?:from=\{|from: |places = \{[^\n]*?|(?:above|below|left|right): )\{ ([xy](?:: -?[\d.]+)[^}]*)\}/g)) for (const [, axis, by] of inside.matchAll(/\b([xy]): (-?[\d.]+)/g)) {
    read++;
    assert.ok(Math.abs(Number(by)) <= 20, `${file}: ${axis} ${by}`);
  }
  assert.ok(read >= 10, `${read} distances read`);
});
