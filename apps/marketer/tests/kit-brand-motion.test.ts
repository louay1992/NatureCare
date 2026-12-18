// The kit's one logo (plan 026, motion map docs/motion-map.ar.md §2): the assembly fits duration.brand and plays once per
// place per session, a splash can hand over to it in place, its wait is visible, and each copy has its own gradients.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const kit = (file: string) => readFileSync(new URL(`../../../packages/naturecare-ui/src/${file}`, import.meta.url), "utf8");

test("the assembly is named once and fits duration.brand with its hand-over", () => {
  const logo = kit("AnimatedLogo.tsx");
  assert.match(logo, /export const logoIntro = \{ ring: 700, bloomAfter: 180, petal: 420, seedsAfter: 520, seeds: 620, leafAfter: 820, leaf: 420, turn: 9000 \} as const;/);
  assert.match(logo, /export const LOGO_HANDOVER = duration\.brand - INTRO_END;/);
  assert.doesNotMatch(logo, /duration: (700|620|360|9000),/, "no local literal for a named moment");
});

test("it assembles once per place per session, and can start in place after a splash", () => {
  const logo = kit("AnimatedLogo.tsx");
  assert.match(logo, /const played = new Set<string>\(\);/);
  assert.match(logo, /const \[assemble\] = useState\(\(\) => intro && !\(once && played\.has\(once\)\)\);/);
  assert.match(logo, /useEffect\(\(\) => \{ if \(once\) played\.add\(once\); \}, \[once\]\);/);
});

test("the wait is visible with an image: it breathes on the root and turns linearly", () => {
  const logo = kit("AnimatedLogo.tsx");
  assert.match(logo, /<Animated\.View testID=\{testID\}[^>]*transform: \[\{ scale: breath \}\]/);
  assert.doesNotMatch(logo, /\{ scale: emblemScale \}, \{ scale: breath \}/, "not on the emblem that hides behind the image");
  assert.match(logo, /duration: logoIntro\.turn, easing: Easing\.linear/);
  assert.doesNotMatch(logo, /easing: ease\.inOut, useNativeDriver: native \}\)\),\n/, "the turn no longer stops every cycle");
});

test("each copy has its own gradients, and an unnamed logo is not announced", () => {
  const logo = kit("AnimatedLogo.tsx");
  assert.match(logo, /id=\{`\$\{ids\}petal\$\{i\}`\}/);
  assert.match(logo, /fill=\{`url\(#\$\{ids\}leaf\)`\}/);
  assert.doesNotMatch(logo, /id="leaf"|url\(#leaf\)|`petal\$\{i\}`/);
  assert.match(logo, /accessible=\{!!label\}/);
});
