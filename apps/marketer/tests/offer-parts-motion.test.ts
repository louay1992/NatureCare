import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The marketer's offer pieces on the motion clock (plan 024, 18 December 2026): ease-out on the kit's durations, one
// entrance for an arriving free line, a gentle fade under reduced motion, and a bundle's pop when it becomes whole.
const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the free offer's fades run on the kit's durations with ease-out, and an arriving free line has one entrance", () => {
  const parts = source("live/storefront/FreeOfferParts.tsx");
  // The same fade in the kit's Landing (its curve is ease.out), kept under reduced motion (`gentle`).
  assert.match(parts, /const fadeIn = \{ ms: duration\.feedback, gentle: true \} as const;/);
  assert.equal((parts.match(/<Landing \{\.\.\.fadeIn\}/g) ?? []).length, 4);
  assert.match(parts, /exiting: FadeOut\.duration\(duration\.exit\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.Never\)/);
  assert.match(parts, /layout: LinearTransition\.duration\(duration\.exit\)\.easing\(EASE_IN_OUT\)\.reduceMotion\(ReduceMotion\.System\)/);
  assert.doesNotMatch(parts, /\.duration\(\d+\)/, "no hand-typed durations");
  assert.match(parts, /<Landing \{\.\.\.fadeIn\} play=\{!arrive \|\| reduced\}>/, "the kit's FreeLine arrival plays alone");
});

test("a removed cart line eases out on the exit's clock, and only fades with reduced motion", () => {
  const cart = source("live/screens/Cart.tsx");
  assert.match(cart, /const LINE_EXIT = FadeOutRight\.duration\(duration\.exit\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.System\);/);
  assert.match(cart, /const LINE_EXIT_QUIET = FadeOut\.duration\(duration\.exit\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.Never\);/);
  assert.match(cart, /const LINE_SHIFT = LinearTransition\.duration\(duration\.exit\)\.easing\(EASE_IN_OUT\)\.reduceMotion\(ReduceMotion\.System\);/);
  assert.match(cart, /layout=\{reduced \? undefined : LINE_SHIFT\}/);
  assert.match(cart, /exiting=\{reduced \? LINE_EXIT_QUIET : LINE_EXIT\}/);
  assert.doesNotMatch(cart, /\.duration\(220\)/);
});

test("a bundle that becomes whole in the cart pops its tag once, as the kit's ComboCard pops its count", () => {
  const cart = source("live/screens/Cart.tsx");
  assert.match(cart, /<CartCombos catalog=\{catalog\} cart=\{sales\.cart\} arrive=\{touched\} \/>/);
  const row = cart.slice(cart.indexOf("function CartComboRow"), cart.indexOf("function QuoteLine"));
  assert.ok(row.length > 0, "CartComboRow sits before QuoteLine");
  assert.match(row, /const last = useRef\(arrive \? 0 : sets\);/, "bundles whole when the cart opens stay still");
  assert.match(row, /scale\.set\(0\.6\);/);
  assert.match(row, /withTiming\(1, \{ duration: duration\.pop, easing: EASE_POP, reduceMotion: ReduceMotion\.Never \}\)/);
  assert.match(row, /withTiming\(1, \{ duration: duration\.feedback, easing: EASE_OUT, reduceMotion: ReduceMotion\.Never \}\)/, "reduced motion: a fade");
  assert.match(source("design/motion.ts"), /export \{ EASE_POP \} from "@naturecare\/ui\/src\/curves";/);
});

test("the offers sheet's faces rise 6pt as they fade in, and only fade with reduced motion", () => {
  const offers = source("live/showcase/ShowcaseOffers.tsx");
  assert.match(offers, /const appear = \{ from: \{ y: 6 \}, ms: 200, gentle: true \} as const;/, "gentle: only the fade under reduced motion");
  assert.equal((offers.match(/<Landing \{\.\.\.appear\}/g) ?? []).length, 3);
});
