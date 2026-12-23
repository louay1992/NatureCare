import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unpinLayer, unpinRef } from "../src/live/web/unpinLayer.ts";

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
  assert.match(shell, /import \{ webUnpin \} from "\.\/web\/unpinLayer"/);
});

// Any entrance outside Reanimated's built-in set (a Keyframe, or a preset given withInitialValues) is pinned the same way
// when it ends, exit or not. On «NatureCare Plus» the card and the section tabs left the flow and the section slid up
// over them (owner's screenshots, 8 December 2026). Every such layer takes the shared ref.
test("unpinRef unpins a node and hands back the cleanup; nothing for a missing node", () => {
  assert.equal(unpinRef(null), undefined);
  const element = pinned();
  const stop = unpinRef(element, FakeObserver as never);
  assert.equal(element.style.position, "");
  assert.equal(typeof stop, "function");
});

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const refs = (text: string) => (text.match(/ref=\{webUnpin\}/g) ?? []).length;

test("every layer with a custom entrance on the web takes the shared unpin ref", () => {
  const programme = source("../src/live/screens/Programme.tsx");
  assert.match(programme, /import \{ webUnpin \} from "\.\.\/web\/unpinLayer"/);
  assert.equal(refs(programme), 3, "the card, the section tabs and the section");
  const product = source("../src/live/screens/Product.tsx");
  assert.match(product, /<Landing \{\.\.\.CART_ENTER\} delay=\{reduced \? 0 : 360\}>/, "the kit's Landing pins nothing, so it needs no ref");
  // The ad scene keeps Reanimated's own layout: unpinning it pushed the composer's submit out of view
  // (the ad-funding journey, 8 December 2026).
  const ads = source("../src/live/ads/Motion.tsx");
  assert.equal(refs(ads), 0, "the ad scene is left to Reanimated");
  const shell = source("../src/live/Shell.tsx");
  assert.match(shell, /ref=\{webUnpin\}[^>]*testID="shell-layer"/);
});
