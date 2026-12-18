// The kit's motion tokens in one place (plan 022, 18 December 2026): one family of curves for core Animated and
// Reanimated, the offers' shared moments (the gold wash, the success pop) named once, the sheets on the kit's clock,
// and one arrival hook. The components are pinned by their source; drum.ts is pure and imported.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { briskSlotTiming } from "../../../packages/naturecare-ui/src/drum.ts";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const kit = (file: string) => read(`../../../packages/naturecare-ui/src/${file}`);

test("the kit has one family of curves: curves.ts builds the Reanimated twins from motion.ts's control points", () => {
  const motion = kit("motion.ts");
  assert.match(motion, /out: \[0\.16, 1, 0\.3, 1\]/);
  assert.match(motion, /inOut: \[0\.65, 0, 0\.35, 1\]/);
  assert.match(motion, /pop: \[0\.34, 1\.56, 0\.64, 1\]/);
  assert.match(motion, /drawer: \[0\.32, 0\.72, 0, 1\]/);
  const curves = kit("curves.ts");
  assert.match(curves, /export const EASE_OUT = Easing\.bezier\(\.\.\.curve\.out\);/);
  assert.match(curves, /export const EASE_IN_OUT = Easing\.bezier\(\.\.\.curve\.inOut\);/);
  assert.match(curves, /export const EASE_POP = Easing\.bezier\(\.\.\.curve\.pop\);/);
  for (const file of ["curves.ts", "OfferPrice.tsx", "PlacePicker.tsx"]) assert.doesNotMatch(kit(file), /Easing\.bezier\(\d/, `${file}: the shared curves, not a copy`);
  assert.doesNotMatch(read("../src/live/screens/Product.tsx"), /Easing\.bezier\(/, "the product page takes design/motion's curves");
  for (const file of ["CartSheet.tsx", "form.tsx"]) {
    const sheet = read(`../../customer/src/${file}`);
    assert.doesNotMatch(sheet, /Easing\.(bezier|out)\(/, `${file}: the kit's drawer and exit`);
    assert.match(sheet, /duration: reduced \? 120 : open \? duration\.screen : duration\.exit, easing: open \? ease\.drawer : ease\.out/);
  }
});

test("the offers' gold wash and success pop are named once, in motion.ts", () => {
  const motion = kit("motion.ts");
  assert.match(motion, /\n  pop: 320,\n/);
  assert.match(motion, /\n  popAfter: 80,\n/);
  assert.match(motion, /export const washTiming = \{ in: 180, out: 600 \} as const;/);
  assert.match(kit("OfferPitch.tsx"), /washIn: washTiming\.in, washOut: washTiming\.out, check: duration\.pop \}/);
  assert.match(kit("FreeOffer.tsx"), /popDelay: duration\.popAfter, pop: duration\.pop, washIn: washTiming\.in, washOut: washTiming\.out,/);
  assert.match(kit("Basket.tsx"), /washIn: washTiming\.in, washOut: washTiming\.out, words: 220 \}/);
  assert.match(kit("Deals.tsx"), /export const dealTiming = \{ rise: duration\.enter, stagger: duration\.stagger, pop: duration\.pop \} as const;/);
  assert.match(kit("BasketGift.tsx"), /popAfter: duration\.popAfter, pop: duration\.pop,/);
  for (const file of ["FreeOffer.tsx", "Basket.tsx"]) assert.doesNotMatch(kit(file), /720ms/, `${file}: the motion map says 600ms`);
});

test("a digit leaving the pump counter eases out like one arriving; brisk 220/160 is named beside rollTiming", () => {
  assert.deepEqual(briskSlotTiming, { enter: 220, leave: 160 });
  const pump = kit("PumpCounter.tsx");
  assert.doesNotMatch(pump, /ease\.inOut/);
  assert.match(pump, /\(want \? briskSlotTiming\.enter : briskSlotTiming\.leave\)/);
});

test("one arrival hook for the showcase and the deals, which lands at rest when it is interrupted", () => {
  const hook = kit("useArrival.ts");
  assert.match(hook, /export function useArrival\(delay: number, rise: number, arrives = true\)/);
  assert.match(hook, /return \(\) => \{ run\.stop\(\); fade\.setValue\(1\); \};/);
  for (const file of ["Showcase.tsx", "Deals.tsx"]) {
    const source = kit(file);
    assert.doesNotMatch(source, /function useArrival\(/, `${file} uses the kit's hook`);
    assert.match(source, /import \{ useArrival \} from "\.\/useArrival";/);
  }
  assert.match(kit("index.ts"), /export \{ useArrival \} from "\.\/useArrival";/);
});

test("the motion maps say what the code does", () => {
  assert.match(kit("OfferPitch.tsx"), /it pops from 0\.92 and fades in over 200ms \(ease\.out\)/);
  assert.match(kit("OfferPrice.tsx"), /comes up in 60ms and fades over 280ms/);
  assert.match(kit("OfferPrice.tsx"), /withTiming\(1, \{ duration: 60, easing: EASE_OUT \}\)/);
});
