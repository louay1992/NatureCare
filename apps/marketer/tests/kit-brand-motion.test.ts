// The kit's one logo (plan 026, motion map docs/motion-map.ar.md §2): the assembly fits duration.brand and plays once per
// place per session, a splash can hand over to it in place, its wait is visible, and each copy has its own gradients.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const kit = (file: string) => readFileSync(new URL(`../../../packages/naturecare-ui/src/${file}`, import.meta.url), "utf8");

test("the assembly is named once and fits duration.brand with its hand-over", () => {
  const logo = kit("AnimatedLogo.tsx");
  assert.match(logo, /export const logoIntro = \{ heartAfter: 0, heart: 420, innerAfter: 240, inner: 480, outerAfter: 520, outer: 720, turn: 9000 \} as const;/);
  // The real logo, on the native driver: the traced pieces, no hand-drawn petal, ring, seeds or leaf, no JS-driven draw.
  assert.match(logo, /from "\.\/flower"/);
  assert.doesNotMatch(logo, /const PETAL = |RING_R|SEED_R|strokeDashoffset|useNativeDriver: false|#[0-9a-fA-F]{6}/);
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
  assert.match(logo, /timing\(turn, 1, logoIntro\.turn, Easing\.linear\)/);
  assert.doesNotMatch(logo, /easing: ease\.inOut, useNativeDriver: native \}\)\),\n/, "the turn no longer stops every cycle");
});

test("each copy has its own gradients, and an unnamed logo is not announced", () => {
  const logo = kit("AnimatedLogo.tsx");
  assert.match(logo, /id=\{`\$\{ids\}dome\$\{g\}`\}/);
  assert.match(logo, /fill=\{`url\(#\$\{ids\}dome\$\{g\}\)`\}/);
  assert.match(logo, /accessible=\{!!label\}/);
});

test("screen entrances: one curve, no replay on a kind change, and a Back lean", () => {
  const st = kit("ScreenTransition.tsx");
  assert.match(st, /const CSS_EASE = \{ out: bezier\(curve\.out\), pop: bezier\(curve\.pop\) \};/);
  assert.match(st, /\}, \[transitionKey, reduced, t, ms, delay\]\); \/\/ eslint-disable-line/);
  assert.match(st, /leanBack: \{ opacity: 0, transform: \[\{ translateX: 12 \}\] \},/);
  assert.match(st, /kind === "leanBack" \? \[\{ translateX: t\.interpolate\(\{ inputRange: \[0, 1\], outputRange: \[12, 0\] \}\) \}\]/);
});

test("a page that takes another's place at once never opens on an empty frame", () => {
  // Measured on the web build, 25 December 2026: from opacity 0 the first frame of every page turn was blank.
  const st = kit("ScreenTransition.tsx");
  assert.match(st, /slideBack: \{ opacity: 0\.3, transform: \[\{ translateX: 25 \}\] \},/);
  assert.match(st, /const opacity = [^\n]*kind === "slideBack"[^\n]*outputRange: \[0\.3, 1\]/);
  for (const page of ["showcase/StoreWindow.tsx", "pricing/PricingRoom.tsx", "pricing/CustomerWindow.tsx", "supervisor/PricingSheet.tsx"]) {
    const code = readFileSync(new URL("../src/live/" + page, import.meta.url), "utf8");
    assert.match(code, /<ScreenTransition[^>]*slideIn/, page);
    assert.match(code, /<ScreenTransition[^>]*slideBack/, page);
    assert.doesNotMatch(code, /<ScreenTransition[^>]*"(forward|back)"/, page);
  }
});

test("a swapped screen leaves: it steps half the entrance the other way and fades on the exit token", () => {
  const swap = kit("ScreenSwap.tsx");
  assert.match(swap, /export const EXIT_SHIFT: Record<TransitionKind, number> = \{ forward: 14, back: -14, slideIn: 14, slideBack: -14, leanIn: 6, leanBack: -6,/);
  assert.match(swap, /Animated\.timing\(out, \{ toValue: 1, duration: duration\.exit, easing: ease\.out, useNativeDriver: native \}\)/);
  assert.match(swap, /animationDuration: duration\.exit \+ "ms", animationTimingFunction: `cubic-bezier\(\$\{curve\.out\.join\(","\)\}\)`/);
  assert.match(swap, /setLeaving\(reduced \? null : \{ key: `\$\{shown\.key\}#\$\{shown\.gen\}`, node: latest\.current, kind \}\);/, "reduced motion swaps at once");
  // A → B → A inside the 200 ms exit: every showing is a new generation, so A comes back as a new layer with its
  // entrance, never as the leaving instance snapped back to full opacity.
  assert.match(swap, /setShown\(\{ key: screenKey, gen: shown\.gen \+ 1 \}\);/);
  assert.match(swap, /const id = `\$\{shown\.key\}#\$\{shown\.gen\}`;/);
  assert.match(swap, /<Layer key=\{id\} kind=\{kind\}/);
  assert.doesNotMatch(swap, /<Layer key=\{screenKey\}/, "the shown layer is keyed by its generation, not by the screen");
  assert.match(kit("index.ts"), /export \{ EXIT_SHIFT, ScreenSwap \} from "\.\/ScreenSwap";/);
});

test("the leaving screen is hidden from screen readers on the web too", () => {
  const swap = kit("ScreenSwap.tsx");
  // react-native-web 0.21 ignores the native props, so the leaving layer needs aria-hidden there; the native props stay.
  assert.match(swap, /pointerEvents=\{leaving \? "none" : "auto"\} aria-hidden=\{leaving \? true : undefined\}/);
  assert.match(swap, /importantForAccessibility=\{leaving \? "no-hide-descendants" : "auto"\} accessibilityElementsHidden=\{!!leaving\}/);
});

test("an instance assembles at most once: later effect re-runs go straight to rest or the wait", () => {
  const logo = kit("AnimatedLogo.tsx");
  // active false -> true, a reduced-motion toggle, or a mode or image change re-runs the effect; none replays the assembly.
  assert.match(logo, /const assembled = useRef\(false\);/);
  assert.match(logo, /if \(still \|\| !assemble \|\| assembled\.current\) \{/);
  assert.doesNotMatch(logo, /if \(still \|\| !assemble\) \{/);
  assert.match(logo, /assembled\.current = true;\n\s+\[unfold, handover, \.\.\.grow\]\.forEach\(v => v\.setValue\(0\)\);/);
});
