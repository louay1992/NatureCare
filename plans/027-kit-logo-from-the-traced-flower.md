# 027 — Animate the real logo: assemble the traced flower's 24 pieces instead of a hand-drawn emblem

- **Status**: DONE (owner decision 1, 18 December 2026: the traced flower was chosen; `docs/motion-map.ar.md` §7)
- **Commit**: —
- **Severity**: HIGH (brand)
- **Category**: 7. Cohesion & tokens + 2. Performance
- **Estimated scope**: 2 files plus one test.
  - `packages/naturecare-ui/src/AnimatedLogo.tsx`: the file is replaced, about 190 lines.
  - `apps/marketer/tests/kit-brand-motion.test.ts`: three tests adjusted, about 15 lines.
- **Tests first**: yes, in `apps/marketer/tests/`, which Probity does not guard. Still write the tests first.
- **UI only**: yes.

## Run order

- **After 026.** This plan replaces the whole file, keeping every prop and behaviour that 026 added: `intro`, `once`, the visible wait, `useId` gradients and the accessible label.
- **Before 029–031 and 033 are reviewed on a device**, so the new mark is what they show. Those plans do not depend on its geometry and can run in any order relative to this one.

## Problem

There are two different logo drawings in the product.

**1. The animated emblem is drawn by hand.**

```tsx
// packages/naturecare-ui/src/AnimatedLogo.tsx:17-23 — current
const PETALS = 8;
// 100×100 drawing grid. A petal points up from the centre; the others are rotations of it.
const PETAL = "M50 50 C63 38 63 24 50 16 C37 24 37 38 50 50 Z";
const SEED_R = 17;
const RING_R = 44;
const RING_C = 2 * Math.PI * RING_R;
const SEED_C = 2 * Math.PI * SEED_R;
```

- It also has a gold ring, eight cream seed circles and a leaf, with hard-coded colours: `#3f8f1c`/`#7cc234` (lines 172-173), `#5aa51e`/`#a6dc4a` (195-196) and `#f7ecd3` (184).
- It is drawn as **11 `Svg` roots**: one per petal (line 169) plus three more.
- The ring and seeds are drawn by `strokeDashoffset` on the JS thread (`useNativeDriver: false`, lines 122 and 124). That is the most likely part to stutter at start-up.

**2. The company's logo is the traced flower.**

```ts
// packages/naturecare-ui/src/flower.ts:1-2 — current
// The NatureCare flower: the company's own logo, eight connected leaves, without its circle (owner, 3 December 2026:
// «لوغو الشركة فقط … ورقات متصلين بشكل اللوجو … بدون اضافات»). Traced once from the owner's logo file (potrace, from the
```

- `NatureCareFlower` (`Flower.tsx:86`) draws it. The customer store (`ui.tsx:120`, `Showcase.tsx:99/155/292`) and the console (`.nc-bloom` from `ads-flower.svg`, built from `FLOWER_PETALS` by `scripts/build-web.cjs:66-67`) show it.
- So the customer's front door shows one mark (`AnimatedLogo`) and the store under it shows another.
- `docs/naturecare-apps-design-reference.ar.md:205` asks for «مكون من الشعار الفعلي؛ رسم مسارات أو تجمع عناصر إذا سمح الأصل».

**The pieces fall into three clean rings by distance from the centre.** Computed from `FLOWER_PIECE_CENTRES` at `d6d0f8e6`:

| Ring | Distance from the centre | Pieces |
| --- | --- | --- |
| Heart | 106–114 | 7, 8, 10, 12, 13, 14, 16, 18 |
| Inner leaves | 230–242 | 2, 4, 6, 9, 11, 19, 20, 21 |
| Outer leaves | 380–388 | 0, 1, 3, 5, 15, 17, 22, 23 |

## Target

| What | Target | Source |
| --- | --- | --- |
| Drawing | `FLOWER_PIECES` in three layers (heart, inner, outer), split by distance (< 170 heart, < 310 inner, else outer), each one `Svg` with the relief dome per piece (`FLOWER_RELIEF` crest/body/edge, as `Flower.tsx:123-127`), and `flowerDetail(size)` inset at small sizes. **3 `Svg` roots**, no ring, no seeds, no leaf, no colour literal | `flower.ts`, `Flower.tsx` |
| Assembly | heart from 0, 420 ms, scale 0.5 → 1, `ease.out`; inner from 240, 480 ms, scale 0.7 → 1, `ease.out`; outer from 520, 720 ms, scale 0.85 → 1, `ease.pop` (the one overshoot), turning −24° → 0 over the whole 1240 ms on `ease.out`. Opacity follows each layer's progress. **All on the native driver.** Ends at 1240; `LOGO_HANDOVER` stays 1400 − 1240 = 160 | `duration.brand` |
| `logoIntro` | `{ heartAfter: 0, heart: 420, innerAfter: 240, inner: 480, outerAfter: 520, outer: 720, turn: 9000 }` | — |
| Wait | unchanged from 026: the root breathes; without an image the flower turns linearly in 9000 ms | — |
| `save` | the three layers pulse in turn (heart → inner → outer), `logoVariantMotion.petalStep` apart, each `petalPulse` (out `ease.out`, back `ease.inOut`), while the flower turns linearly in `logoVariantMotion.turn` | `logoVariantMotion` unchanged |
| `fetch` | the outer layer dims to 0.35 and back over `ringDraw` (900, `ease.inOut`), looping, **native** | replaces the JS ring redraw |
| `done` | unchanged: the layers gather to 0.6 and fade, and `StateGlyph` draws | — |
| Colours | the logo's own greens (`FLOWER_RELIEF`); no `theme.gold`/`goldSoft` disc | owner, 3 Dec 2026 |

## Repo conventions to follow

- `Flower.tsx` is the reference for the relief, the per-instance `useId` and `flowerDetail` insets.
- The kit uses core `Animated` with `useNativeDriver: native`.
- Keep `logoVariantMotion` exported and unchanged: `apps/captain/src/ui/shippingMotionCore.ts` reads it.

## Steps

### A. Tests first

1. In `apps/marketer/tests/kit-brand-motion.test.ts` (created by 026), replace the line

   ```ts
     assert.match(logo, /export const logoIntro = \{ ring: 700, bloomAfter: 180, petal: 420, seedsAfter: 520, seeds: 620, leafAfter: 820, leaf: 420, turn: 9000 \} as const;/);
   ```

   with

   ```ts
     assert.match(logo, /export const logoIntro = \{ heartAfter: 0, heart: 420, innerAfter: 240, inner: 480, outerAfter: 520, outer: 720, turn: 9000 \} as const;/);
     // The real logo, on the native driver: the traced pieces, no hand-drawn petal, ring, seeds or leaf, no JS-driven draw.
     assert.match(logo, /from "\.\/flower"/);
     assert.doesNotMatch(logo, /const PETAL = |RING_R|SEED_R|strokeDashoffset|useNativeDriver: false|#[0-9a-fA-F]{6}/);
   ```

   In the same file, replace `assert.match(logo, /duration: logoIntro\.turn, easing: Easing\.linear/);` with
   `assert.match(logo, /timing\(turn, 1, logoIntro\.turn, Easing\.linear\)/);` (the new file times through a local helper).
2. In the same file, replace

   ```ts
     assert.match(logo, /id=\{`\$\{ids\}petal\$\{i\}`\}/);
     assert.match(logo, /fill=\{`url\(#\$\{ids\}leaf\)`\}/);
     assert.doesNotMatch(logo, /id="leaf"|url\(#leaf\)|`petal\$\{i\}`/);
   ```

   with

   ```ts
     assert.match(logo, /id=\{`\$\{ids\}dome\$\{g\}`\}/);
     assert.match(logo, /fill=\{`url\(#\$\{ids\}dome\$\{g\}\)`\}/);
   ```

3. Run `cd apps/marketer && node --experimental-strip-types --test tests/kit-brand-motion.test.ts`. The three edited tests FAIL: «the assembly is named once and fits duration.brand with its hand-over» (the new `logoIntro`, the `./flower` import), «the wait is visible with an image: it breathes on the root and turns linearly» (the `timing(turn, …)` helper) and «each copy has its own gradients, and an unnamed logo is not announced» (the `dome` ids). The fourth, «it assembles once per place per session…», still passes.

### B. Replace `packages/naturecare-ui/src/AnimatedLogo.tsx`

4. Read the file as 026 left it. Confirm it has `logoIntro`, `LOGO_HANDOVER`, `played`, `assemble`, `waitLoop` and the `Animated.View` root with `{ scale: breath }`. If any is missing, STOP: 026 has not run.
5. Replace the whole file with:

```tsx
// The NatureCare logo, animated from the company's own mark (flower.ts: the traced flower, 24 pieces, no circle; owner,
// 3 December 2026): the heart gathers, the inner leaves open round it and the outer leaves unfold with a small turn,
// all on the native driver. With `image` (the app logo: the gold bag or the delivery bike) the flower then hands over to
// that logo. `mode="wait"` keeps a calm loop for long waits: the whole mark breathes, and the flower turns slowly when it
// is not handed over to an image. Static with reduced motion. One component for start-up, sign-in, splash hand-off and
// general waiting in every app (docs/motion-map.ar.md §2). `once` plays the assembly once per place per session;
// `intro={false}` starts with the settled mark (the app's logo in place), for the screen right after a splash.
// `variant` (save | fetch | done) reuses the same flower for short, purposeful states: "save" pulses its three rings in
// turn while the flower turns, "fetch" dims and restores the outer leaves, "done" gathers the flower into a drawn green
// check. A variant ignores `mode` and `image`.
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, View, type ImageSourcePropType } from "react-native";
import Svg, { Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { FLOWER_PIECE_CENTRES, FLOWER_PIECES, FLOWER_RELIEF, FLOWER_VIEWBOX, flowerDetail } from "./flower";
import { duration, ease, native } from "./motion";
import { StateGlyph } from "./StateGlyph";
import { useReduceMotion } from "./theme";

/** The flower's three rings, by each piece's distance from the centre: the heart, the inner leaves, the outer leaves. */
const RINGS: readonly (readonly number[])[] = (() => {
  const ring = (i: number) => { const [x, y] = FLOWER_PIECE_CENTRES[i]; const r = Math.hypot(x - 500, y - 500); return r < 170 ? 0 : r < 310 ? 1 : 2; };
  return [0, 1, 2].map((g) => FLOWER_PIECES.map((_, i) => i).filter((i) => ring(i) === g));
})();
/** Each ring's starting scale: the heart gathers from further, the outer leaves only settle. */
const FROM = [0.5, 0.7, 0.85] as const;

export type AnimatedLogoVariant = "save" | "fetch" | "done";
/** Pace of the variants (ms). Kept here so the captain's `shippingMotion` and the kit cannot drift apart. */
export const logoVariantMotion = { petalStep: 90, petalPulse: 360, turn: 1800, ringDraw: 900, ringFade: 200, gather: 220, done: 480 } as const;
/** The assembly (ms from the start): heart, inner leaves, outer leaves; the outer leaves turn into place over all of it.
 *  The turn is the wait loop's one revolution. */
export const logoIntro = { heartAfter: 0, heart: 420, innerAfter: 240, inner: 480, outerAfter: 520, outer: 720, turn: 9000 } as const;
const INTRO_END = Math.max(logoIntro.heartAfter + logoIntro.heart, logoIntro.innerAfter + logoIntro.inner, logoIntro.outerAfter + logoIntro.outer);
/** The hand-over to the app's logo fits the whole brand moment in duration.brand (1240 + 160 = 1400 ms). */
export const LOGO_HANDOVER = duration.brand - INTRO_END;
/** The places (`once` keys) whose assembly already played in this session: the JavaScript module's lifetime. */
const played = new Set<string>();

export type AnimatedLogoProps = {
  size?: number;
  /** "intro": plays once and settles. "wait": plays, then loops gently while something is pending. */
  mode?: "intro" | "wait";
  /** The app logo to hand over to after the flower assembles (marketer bag, captain bike). */
  image?: ImageSourcePropType;
  /** Stop all motion (for example when the screen is hidden). */
  active?: boolean;
  label?: string;
  testID?: string;
  onSettled?: () => void;
  /** Short purposeful state drawn from the same flower: save (loop), fetch (loop), done (plays once). */
  variant?: AnimatedLogoVariant;
  /** `done` only: called when the check has finished drawing (immediately with reduced motion). */
  onDone?: () => void;
  /** Assemble when it first shows (default). Off: the settled mark is drawn at once (the app's logo in place when `image`
   *  is given) and "wait" goes straight to its breathing: a native or web splash showed this logo just before. */
  intro?: boolean;
  /** Assemble once per session for this place: a later mount with the same key is drawn settled (and, in "wait",
   *  breathes). */
  once?: string;
};

export function AnimatedLogo({ size = 120, mode = "intro", image, active = true, label = "شعار NatureCare", testID, onSettled, variant, onDone: onDoneProp, intro = true, once }: AnimatedLogoProps) {
  const reduced = useReduceMotion();
  const still = reduced || !active;
  // Each copy's own gradient ids: two logos on one web page must not share url(#dome0).
  const ids = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Decided once per mount: the assembly plays unless it is turned off or this place already played it this session.
  const [assemble] = useState(() => intro && !(once && played.has(once)));
  useEffect(() => { if (once) played.add(once); }, [once]);
  const atRest = still || !assemble;
  const m = logoVariantMotion;
  const grow = useMemo(() => RINGS.map(() => new Animated.Value(atRest ? 1 : 0)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const pulse = useMemo(() => RINGS.map(() => new Animated.Value(0)), []);
  const unfold = useRef(new Animated.Value(atRest ? 1 : 0)).current;
  const dim = useRef(new Animated.Value(0)).current;
  const gather = useRef(new Animated.Value(still && variant === "done" ? 1 : 0)).current;
  const checkIn = useRef(new Animated.Value(still && variant === "done" ? 1 : 0)).current;
  const handover = useRef(new Animated.Value(atRest && image ? 1 : 0)).current;
  const turn = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const doneCb = useRef(onDoneProp);
  doneCb.current = onDoneProp;
  const settled = useRef(onSettled);
  settled.current = onSettled;
  if (variant) image = undefined;

  useEffect(() => {
    let alive = true;
    let loop: Animated.CompositeAnimation | undefined;
    const all = [unfold, dim, gather, checkIn, handover, turn, breathe, ...grow, ...pulse];
    all.forEach(v => v.stopAnimation());
    const timing = (v: Animated.Value, toValue: number, ms: number, easing: (t: number) => number, delay = 0) =>
      Animated.timing(v, { toValue, duration: ms, delay, easing, useNativeDriver: native });
    // The calm wait: the whole mark breathes (on the root, so it shows with an image too); the flower also turns, at an
    // even pace, when it is not handed over to an image.
    const waitLoop = () => Animated.parallel([
      ...(image ? [] : [Animated.loop(timing(turn, 1, logoIntro.turn, Easing.linear))]),
      Animated.loop(Animated.sequence([timing(breathe, 1, duration.breathe, ease.breathe), timing(breathe, 0, duration.breathe, ease.breathe)])),
    ]);
    if (variant) {
      // The flower is already assembled: variants only add the one motion that tells the state.
      [unfold, ...grow].forEach(v => v.setValue(1));
      handover.setValue(0); turn.setValue(0); breathe.setValue(0); dim.setValue(0); gather.setValue(0); checkIn.setValue(0);
      pulse.forEach(v => v.setValue(0));
      if (variant === "done") {
        if (still) { gather.setValue(1); checkIn.setValue(1); doneCb.current?.(); return; }
        const run = Animated.parallel([
          timing(gather, 1, m.gather, ease.out),
          timing(checkIn, 1, 160, ease.out, 60),
          Animated.delay(m.done),
        ]);
        run.start(({ finished }) => { if (finished && alive) doneCb.current?.(); });
        return () => { alive = false; run.stop(); all.forEach(v => v.stopAnimation()); };
      }
      if (still) return;
      if (variant === "save") {
        const cycle = m.turn;
        const pulses = Animated.stagger(m.petalStep, pulse.map(v => Animated.sequence([
          timing(v, 1, m.petalPulse / 2, ease.out), timing(v, 0, m.petalPulse / 2, ease.inOut),
        ])));
        loop = Animated.parallel([
          Animated.loop(timing(turn, 1, cycle, Easing.linear)),
          Animated.loop(Animated.sequence([pulses, Animated.delay(Math.max(0, cycle - ((RINGS.length - 1) * m.petalStep + m.petalPulse)))])),
        ]);
      } else {
        loop = Animated.loop(Animated.sequence([timing(dim, 1, m.ringDraw / 2, ease.inOut), timing(dim, 0, m.ringDraw / 2, ease.inOut)]));
      }
      loop.start();
      return () => { alive = false; loop?.stop(); all.forEach(v => v.stopAnimation()); };
    }
    if (still || !assemble) {
      [unfold, ...grow].forEach(v => v.setValue(1));
      handover.setValue(image ? 1 : 0); turn.setValue(0); breathe.setValue(0);
      settled.current?.();
      if (still || mode !== "wait") return;
      loop = waitLoop();
      loop.start();
      return () => { alive = false; loop?.stop(); all.forEach(v => v.stopAnimation()); };
    }
    [unfold, handover, ...grow].forEach(v => v.setValue(0));
    const intro = Animated.sequence([
      Animated.parallel([
        timing(grow[0], 1, logoIntro.heart, ease.out, logoIntro.heartAfter),
        timing(grow[1], 1, logoIntro.inner, ease.out, logoIntro.innerAfter),
        timing(grow[2], 1, logoIntro.outer, ease.pop, logoIntro.outerAfter),
        timing(unfold, 1, INTRO_END, ease.out),
      ]),
      ...(image ? [timing(handover, 1, LOGO_HANDOVER, ease.out)] : []),
    ]);
    intro.start(({ finished }) => {
      if (!finished || !alive) return;
      settled.current?.();
      if (mode !== "wait") return;
      loop = waitLoop();
      loop.start();
    });
    return () => { alive = false; intro.stop(); loop?.stop(); all.forEach(v => v.stopAnimation()); };
  }, [still, assemble, mode, image, variant, m, unfold, dim, gather, checkIn, handover, turn, breathe, grow, pulse]);

  const flowerOpacity = variant === "done" ? gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
    : image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1;
  const flowerScale = image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) : 1;
  const spin = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const breath = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });
  const fill = { position: "absolute" as const, top: 0, left: 0, width: size, height: size };
  const { inset } = flowerDetail(size);
  // Each piece drawn in a little towards its own centre at small sizes, so the open lines stay about a dp wide.
  const at = (i: number) => {
    if (inset === 1) return undefined;
    const [cx, cy] = FLOWER_PIECE_CENTRES[i];
    return `translate(${cx} ${cy}) scale(${inset}) translate(${-cx} ${-cy})`;
  };

  return (
    <Animated.View testID={testID} accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label || undefined}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"} accessibilityElementsHidden={!label}
      style={{ width: size, height: size, transform: [{ scale: breath }] }}>
      <Animated.View style={[fill, { opacity: flowerOpacity, transform: [{ scale: flowerScale }, { rotate: spin }] }]}>
        {RINGS.map((pieces, g) => (
          <Animated.View key={g} style={[fill, {
            opacity: g === 2 ? Animated.multiply(grow[g], dim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] })) : grow[g],
            transform: [
              ...(g === 2 ? [{ rotate: unfold.interpolate({ inputRange: [0, 1], outputRange: ["-24deg", "0deg"] }) }] : []),
              { scale: grow[g].interpolate({ inputRange: [0, 1], outputRange: [FROM[g], 1] }) },
              { scale: pulse[g].interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
              { scale: gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) },
            ] }]}>
            <Svg width={size} height={size} viewBox={FLOWER_VIEWBOX}>
              <Defs>
                {/* Each piece's dome, fitted to the piece itself (Flower.tsx): lit at its crest, deepening to its edge. */}
                <RadialGradient id={`${ids}dome${g}`} cx="0.5" cy="0.5" r="0.62">
                  <Stop offset="0" stopColor={FLOWER_RELIEF.crest} />
                  <Stop offset="0.5" stopColor={FLOWER_RELIEF.body} />
                  <Stop offset="1" stopColor={FLOWER_RELIEF.edge} />
                </RadialGradient>
              </Defs>
              {pieces.map((i) => <Path key={i} d={FLOWER_PIECES[i]} transform={at(i)} fill={`url(#${ids}dome${g})`} />)}
            </Svg>
          </Animated.View>
        ))}
      </Animated.View>
      {variant === "done" ? (
        <Animated.View pointerEvents="none" style={[fill, { alignItems: "center", justifyContent: "center", opacity: checkIn,
          transform: [{ scale: checkIn.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}>
          <StateGlyph meaning="done" size={size * 0.9} play={!still} />
        </Animated.View>
      ) : null}
      {image ? (
        <Animated.View style={[fill, { opacity: handover, transform: [{ scale: handover.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
          <Image source={image} accessible={false} style={{ width: size, height: size, borderRadius: size * 0.24 }} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
```

6. `View` and `useUITheme` are no longer used. Leave `View` out of the import list. If `react-native-svg`'s `Circle`, `LinearGradient` or `useUITheme` are still imported anywhere in the file, remove them.

### C. Check

7. Run the test of step 3: it passes. Then run:
   - `cd apps/marketer && npm test`
   - `cd apps/captain && npm test`
   - `cd apps/customer && npm test`
   - the three apps' `npx tsc --noEmit -p .`
8. Grep the apps for code that relied on the emblem's geometry:
   - `grep -rn "emblem" apps/marketer/src/live/rank` finds `rankArt.ts:27`: «The NatureCare emblem drawn by the kit (AnimatedLogo at rest): centre and size in grid units».
   - `RankSymbol.tsx:74` draws `AnimatedLogo` at rest inside the rank art.
   - Open the marketer's rank symbols (Plus programme, رتبتي) and check that the flower without its gold disc still sits right in the art. If the art drew around the gold disc, report it. Do not redraw the rank art here.

## Boundaries

- The owner chose the traced flower (decision 1, 18 December 2026); `docs/design-quality-standard.ar.md` §3 already describes it. Do not bring back the ring, seeds or leaf.
- Keep every prop, `logoVariantMotion`, `logoIntro`'s role, `LOGO_HANDOVER`, `once`/`intro` and the visible wait exactly as 026 made them.
- Do NOT edit `flower.ts`, `Flower.tsx`, `rankArt.ts` or any caller.
- Do NOT add Reanimated or a dependency.
- `docs/design-quality-standard.ar.md` §3 still lists the ring, seeds and leaf. Do not edit it in this plan; the owner's decision updates it.

## Verification

- **Mechanical**:
  - The four tests in `kit-brand-motion.test.ts` pass, and the three apps' `npm test` and `tsc` pass.
  - `grep -c "useNativeDriver: false" packages/naturecare-ui/src/AnimatedLogo.tsx` prints `0` (grep exits 1).
  - `grep -c "<Svg" packages/naturecare-ui/src/AnimatedLogo.tsx` prints `1` (one `Svg` per ring, mapped).
- **Feel check** (captain `KitGallery` intro and hand-over side by side; customer front door on the web):
  - The heart gathers first, the inner leaves open round it, then the outer leaves unfold with a small turn and settle with a barely visible overshoot. The bag or bike takes over at about 1.4 s.
  - The front door's flower is now the same mark as the store's cover watermark and tiles: put them side by side.
  - Wait mode: the flower turns evenly. With an image, the image breathes.
  - `save` (captain shipping): the three rings pulse in turn while turning. `fetch`: the outer leaves dim and return about once a second. `done`: the flower gathers and the green check draws.
  - Sizes 20, 36, 56, 110: the white lines between pieces stay open at 20 (inset).
- **Device checks not run here**:
  - Android mid-range: the start-up assembly holds 60 fps while the JS thread loads the session (no JS-driven draw is left).
  - iPhone: the dome gradients render per piece (react-native-svg objectBoundingBox).
  - Dark theme: the logo's greens read on the dark surface.
- **Done when**: the app logo, the store flower and the console bloom are one mark, assembled on the native driver within 1400 ms.
