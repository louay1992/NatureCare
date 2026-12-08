import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unpinLayer } from "../src/live/web/unpinLayer.ts";

// Reanimated's web layout animations pin a screen that has both a Keyframe entrance and an exit: once the entrance ends
// it writes position:absolute and the size it had then. A phone turned or a window resized then left the screen at its
// old width, cut off (the checkout's steps at 320 px in the payment review). Each layer is unpinned at once.

class FakeObserver {
  static last: FakeObserver | undefined;
  callback: () => void;
  observed: unknown[] = [];
  disconnected = false;
  constructor(callback: () => void) { this.callback = callback; FakeObserver.last = this; }
  observe(target: unknown, options: unknown) { this.observed.push([target, options]); }
  disconnect() { this.disconnected = true; }
}

const pinned = () => ({ style: { flex: "1 1 0%", position: "absolute", top: "0px", left: "0px", width: "375px", height: "706px", margin: "0px", animationName: "REA-ENTERING-8" } as Record<string, string> });

test("a layer pinned by its entrance goes back to its flexible size; its own style and animation stay", () => {
  const element = pinned();
  const stop = unpinLayer(element, FakeObserver as never);
  assert.deepEqual(element.style, { flex: "1 1 0%", position: "", top: "", left: "", width: "", height: "", margin: "", animationName: "REA-ENTERING-8" });
  stop();
  assert.equal(FakeObserver.last?.disconnected, true);
});

test("a pin written later (the entrance's cleanup runs after it) is undone when it lands; only the style is watched", () => {
  const element = { style: { flex: "1 1 0%" } as Record<string, string> };
  unpinLayer(element, FakeObserver as never);
  const observer = FakeObserver.last!;
  assert.deepEqual(observer.observed, [[element, { attributes: true, attributeFilter: ["style"] }]]);
  Object.assign(element.style, pinned().style);
  observer.callback();
  assert.equal(element.style.position, "");
  assert.equal(element.style.width, "");
  assert.equal(element.style.flex, "1 1 0%");
});

test("an element that is not pinned is left untouched", () => {
  const element = { style: { flex: "1 1 0%", position: "relative", width: "50%" } as Record<string, string> };
  unpinLayer(element, FakeObserver as never);
  assert.deepEqual(element.style, { flex: "1 1 0%", position: "relative", width: "50%" });
});

test("the shell's screens are unpinned on the web through their ref", () => {
  const shell = readFileSync(new URL("../src/live/Shell.tsx", import.meta.url), "utf8");
  assert.match(shell, /import \{ unpinLayer \} from "\.\/web\/unpinLayer"/);
  assert.match(shell, /ref=\{layerRef\}[^>]*testID="shell-layer"|testID="shell-layer"[^>]*ref=\{layerRef\}/);
});
