# 026 — The kit's logo: assemble once per place per session, start in place after a splash, and keep its wait visible

- **Status**: DONE
- **Commit**: —
- **Severity**: HIGH
- **Category**: 1. Purpose & frequency + 2. Performance + 7. Cohesion & tokens + 6. Accessibility
- **Estimated scope**: 3 files.
  - `packages/naturecare-ui/src/AnimatedLogo.tsx`: about 45 changed lines.
  - `packages/naturecare-ui/src/Brand.tsx`: 1 line.
  - New test `apps/marketer/tests/kit-brand-motion.test.ts`: about 45 lines.
- **Tests first**: yes, in `apps/marketer/tests/` (the house's source-pinning tests for the kit, like `kit-motion-tokens.test.ts`). This path is not under Probity's `tests/**` guard, but write and run the test red first all the same.
- **UI only**: yes. No server, no migration.

## Run order

This is the first plan of the brand-motion set (`docs/motion-map.ar.md`).
- Plans 029–031 and 033 use its new props `intro` and `once`, so run it first.
- Plan 027 redraws the emblem in the same file and must run after it.
- No earlier plan (001–025) edits `AnimatedLogo.tsx` or `Brand.tsx`: 022 and 023 list the kit files they touch, and neither is among them.

Find every anchor by its quoted text. If a quote does not match exactly, STOP and report.

## Problem

All verified at `d6d0f8e6`.

**1. The intro replays on every mount.** There is no once-per-session guard. Every caller that assembles (the default `mode="intro"`, or `mode="wait"` before its loop) plays the full assembly again on every mount:

- `apps/customer/src/screens/HomeScreen.tsx:19` (the front door) and `apps/customer/src/screens/StateScreens.tsx:22` (the slow line);
- `apps/marketer/src/design/BrandLoading.tsx:43` (the launch and every route loader), `apps/marketer/src/live/goals/GoalGalleryWaiting.tsx:26` and `apps/marketer/src/live/supervisor/TeamMotion.tsx:21` (when `intro` is set);
- `apps/captain/src/ui/CaptainApp.tsx:2210` and `:2443` (the hub and update cards, raw kit `KitLogo`), and, through the captain wrapper `apps/captain/src/ui/AnimatedLogo.tsx:14`, `CaptainApp.tsx:2835` (the session check), `apps/captain/src/ui/Dashboard.tsx:468`, `apps/captain/src/ui/PeerMotion.tsx:247` and `apps/captain/src/ui/StockHold.tsx:167`;
- `apps/captain/src/ui/Finance.tsx:452` and `:875` (raw `KitLogo`, `mode="wait"`);
- `packages/naturecare-ui/src/Preferences.tsx:364` (`mode="wait"`) and `packages/naturecare-ui/src/Brand.tsx:33` (`StoreButton`, unused today);
- `apps/captain/src/review/KitGallery.tsx:45-46` (the review gallery, on purpose).

The others never assemble: a `variant` (`apps/marketer/src/live/web/InstallInvite.tsx:213`, `apps/captain/src/ui/ExchangeTasks.tsx:232`, `apps/captain/src/ui/ClubRewards.tsx:588`, `apps/captain/src/ui/ShippingMotion.tsx:169`) or `active={false}` (`apps/marketer/src/live/rank/RankSymbol.tsx:74`, `apps/captain/src/ui/PlusMark.tsx:42`, `apps/captain/src/ui/CaptainApp.tsx:2248`, `apps/captain/src/ui/Finance.tsx:856`). This list is every `<AnimatedLogo` and `<KitLogo` in `apps/` and `packages/` at `d6d0f8e6` (`grep -rn "<AnimatedLogo\|<KitLogo" apps packages --include=*.tsx`).

The decision is made only by `still`:

```tsx
// packages/naturecare-ui/src/AnimatedLogo.tsx:49 — current
  const still = reduced || !active;
```

**2. With an `image`, the wait loop runs on an invisible layer.** After the hand-over the emblem's opacity is `1 - handover`, which is 0, yet the loop turns and breathes exactly that layer. The visible image carries only the hand-over scale, so every wait with an image (listed below the quote) freezes after about 1.6 s while two native loops run for nothing:

```tsx
// AnimatedLogo.tsx:145-147 — current
  const emblemOpacity = variant === "done" ? gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
    : image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1;
  const emblemScale = image ? handover.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) : 1;
// AnimatedLogo.tsx:154 — current
      <Animated.View style={[fill, { opacity: emblemOpacity, transform: [{ scale: emblemScale }, { scale: breath }] }]}>
// AnimatedLogo.tsx:161 — current
        <Animated.View style={[fill, { transform: [{ rotate: spin }] }]}>
```

The waits with an image are `apps/marketer/src/design/BrandLoading.tsx:43` (`image={require("../../assets/marketer-mark.png")}`), `apps/captain/src/review/KitGallery.tsx:46`, and every wait through the captain wrapper `apps/captain/src/ui/AnimatedLogo.tsx:14`, which passes the bike as `image` unless a `variant` is set: `apps/captain/src/ui/CaptainApp.tsx:2835` (the session check), `apps/captain/src/ui/PeerMotion.tsx:247` (`PeerWaiting`) and `apps/captain/src/ui/StockHold.tsx:167`.

**3. The wait turn stops and restarts every 9 s.** It is a 0→1 timing on `ease.inOut`, while the save variant turns with `Easing.linear` (line 96):

```tsx
// AnimatedLogo.tsx:134 — current
        Animated.loop(Animated.timing(turn, { toValue: 1, duration: 9000, easing: ease.inOut, useNativeDriver: native })),
```

**4. No way to continue from a splash.**
- The marketer (`apps/marketer/app.json:59-67`, expo-splash-screen with `assets/marketer-splash.png`) and the captain (`apps/captain/app.config.js:91-97`, `assets/captain-192.png`) show their app logo on the native splash. The JS loader then starts the emblem from nothing (ring at 0, petals at 0) and hands back to the same logo about 1.6 s later.
- The logo shows twice, with a blank frame between.

**5. The intro timings are local literals, and the whole moment is longer than `duration.brand` (1400):**

```tsx
// AnimatedLogo.tsx:118-128 — current
    const bloom = Animated.stagger(duration.stagger + 25, petals.map(v =>
      Animated.timing(v, { toValue: 1, duration: 420, easing: ease.pop, useNativeDriver: native })));
    const intro = Animated.sequence([
      Animated.parallel([
        Animated.timing(ring, { toValue: 1, duration: 700, easing: ease.inOut, useNativeDriver: false }),
        Animated.sequence([Animated.delay(180), bloom]),
        Animated.sequence([Animated.delay(520), Animated.timing(seeds, { toValue: 1, duration: 620, easing: ease.out, useNativeDriver: false })]),
        Animated.sequence([Animated.delay(820), Animated.timing(leaf, { toValue: 1, duration: 420, easing: ease.pop, useNativeDriver: native })]),
      ]),
      ...(image ? [Animated.timing(handover, { toValue: 1, duration: 360, easing: ease.out, useNativeDriver: native })] : []),
    ]);
```

- The assembly ends at max(700, 180 + 7 × 70 + 420, 520 + 620, 820 + 420) = **1240 ms**.
- With the 360 ms hand-over the whole moment is **1600 ms**, against `duration.brand` = 1400.

**6. SVG gradient ids are shared between instances.** Two logos on one web page resolve `url(#petal0)` to whichever comes first in the DOM. `packages/naturecare-ui/src/Flower.tsx:103` uses `useId` for exactly this reason.

```tsx
// AnimatedLogo.tsx:171 — current
                  <LinearGradient id={`petal${i}`} x1="0" y1="1" x2="0" y2="0">
// AnimatedLogo.tsx:176 — current
                <Path d={PETAL} fill={`url(#petal${i})`} />
// AnimatedLogo.tsx:194 — current
              <LinearGradient id="leaf" x1="0" y1="1" x2="1" y2="0">
// AnimatedLogo.tsx:199 — current
            <Path d="M18 18 C20 9 27 4 35 3 C34 11 28 17 18 18 Z" fill="url(#leaf)" />
```

**7. An empty label is still an accessible image.**
- `packages/naturecare-ui/src/Brand.tsx:33`, `apps/marketer/src/live/rank/RankSymbol.tsx:74`, `apps/captain/src/ui/PlusMark.tsx:42`, `apps/captain/src/ui/CaptainApp.tsx:2248` and `apps/captain/src/ui/Finance.tsx:856` pass `label=""`.
- The root is always `accessible accessibilityRole="image"`, so a screen reader meets an unnamed image:

```tsx
// AnimatedLogo.tsx:153 — current
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
```

## Target

| What | Target | Source |
| --- | --- | --- |
| Intro schedule | `logoIntro = { ring: 700, bloomAfter: 180, petal: 420, seedsAfter: 520, seeds: 620, leafAfter: 820, leaf: 420, turn: 9000 }`, exported | the current values, named once |
| Hand-over | `LOGO_HANDOVER = duration.brand - INTRO_END` = 1400 − 1240 = **160 ms**, `ease.out` | `duration.brand` |
| Once per session | `once?: string`. A module `Set` records the key after mount; a later mount with that key draws the settled mark (and, in wait mode, goes straight to the breathing) | `arrivalKey` in `packages/naturecare-ui/src/Showcase.tsx:35-40` (plan 013) |
| Start in place | `intro?: boolean` (default `true`). With `false`, the settled mark (the image in place when given) is drawn at once, then the wait loop runs | motion map §2 |
| Wait loop | breathe `scale 1 → 1.035`, `duration.breathe` each way, `ease.breathe`, on the **root**, so it is visible with or without an image. Turn **linear**, `logoIntro.turn` (9000), only when there is no image | §3 of the quality standard: «تدور الزهرة ببطء وتتنفس» |
| Gradient ids | `useId` prefix on `petal{i}` and `leaf` | `packages/naturecare-ui/src/Flower.tsx:103` |
| Accessibility | `accessible={!!label}`; with an empty label the logo is hidden from screen readers | — |
| Reduced motion / `active={false}` | unchanged: settled at once, no loop | — |

Kept on purpose:
- `ease.pop` on the bloom and the leaf (a brand moment, rare tier).
- The JS-driven ring and seed draw (`strokeDashoffset` cannot run on the native driver; with `intro={false}` they no longer run at start-up).
- `logoVariantMotion` and the variants.

## Repo conventions to follow

- **Once per session:** a module-level `Set`, decided in a `useState` initialiser and recorded in an effect, as in `packages/naturecare-ui/src/Showcase.tsx` (plan 013).
- **Kit motion:** core `Animated` with `useNativeDriver: native`, tokens from `./motion` (never a literal duration for a named moment).
- **Comments:** full sentences. Keep every existing comment that stays true.

## Steps

### A. Test first

1. Create `apps/marketer/tests/kit-brand-motion.test.ts`:

   ```ts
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
   ```

2. Run `cd apps/marketer && node --experimental-strip-types --test tests/kit-brand-motion.test.ts`. All four tests FAIL.

### B. `packages/naturecare-ui/src/AnimatedLogo.tsx`

3. Header, lines 4-5. Replace

   ```tsx
   // `mode="wait"` keeps a calm loop for long waits: the flower turns slowly and the ring breathes. Static with reduced
   // motion. One component for start-up, sign-in, splash hand-off and general waiting in both apps.
   ```

   with

   ```tsx
   // `mode="wait"` keeps a calm loop for long waits: the whole mark breathes, and the flower turns slowly when it is not
   // handed over to an image. Static with reduced motion. One component for start-up, sign-in, splash hand-off and general
   // waiting in every app (docs/motion-map.ar.md §2). `once` plays the assembly once per place per session; `intro={false}`
   // starts with the settled mark (the app's logo in place), for the screen right after a native or web splash.
   ```

4. Line 9. Replace `import React, { useEffect, useMemo, useRef } from "react";` with

   ```tsx
   import React, { useEffect, useId, useMemo, useRef, useState } from "react";
   ```

5. Directly after line 27 (`export const logoVariantMotion = { … } as const;`), insert:

   ```tsx
   /** The emblem's assembly (ms from the start): the ring draws, the petals bloom one after another (duration.stagger + 25
    *  apart), the seed lines trace and the leaf sprouts. The turn is the wait loop's one revolution. */
   export const logoIntro = { ring: 700, bloomAfter: 180, petal: 420, seedsAfter: 520, seeds: 620, leafAfter: 820, leaf: 420, turn: 9000 } as const;
   const INTRO_END = Math.max(logoIntro.ring, logoIntro.bloomAfter + (PETALS - 1) * (duration.stagger + 25) + logoIntro.petal,
     logoIntro.seedsAfter + logoIntro.seeds, logoIntro.leafAfter + logoIntro.leaf);
   /** The hand-over to the app's logo fits the whole brand moment in duration.brand (1240 + 160 = 1400 ms). */
   export const LOGO_HANDOVER = duration.brand - INTRO_END;
   /** The places (`once` keys) whose assembly already played in this session: the JavaScript module's lifetime. */
   const played = new Set<string>();
   ```

6. In `AnimatedLogoProps`, directly after the line `  onDone?: () => void;` (line 43), insert:

   ```tsx
     /** Assemble when it first shows (default). Off: the settled mark is drawn at once (the app's logo in place when `image`
      *  is given) and "wait" goes straight to its breathing: a native or web splash showed this logo just before. */
     intro?: boolean;
     /** Assemble once per session for this place: a later mount with the same key is drawn settled (and, in "wait",
      *  breathes). */
     once?: string;
   ```

7. Line 46: replace

   ```tsx
   export function AnimatedLogo({ size = 120, mode = "intro", image, active = true, label = "شعار NatureCare", testID, onSettled, variant, onDone: onDoneProp }: AnimatedLogoProps) {
   ```

   with

   ```tsx
   export function AnimatedLogo({ size = 120, mode = "intro", image, active = true, label = "شعار NatureCare", testID, onSettled, variant, onDone: onDoneProp, intro = true, once }: AnimatedLogoProps) {
   ```

8. Directly after line 49 (`  const still = reduced || !active;`), insert:

   ```tsx
     // Each copy's own gradient ids: two logos on one web page must not share url(#petal0).
     const ids = useId().replace(/[^a-zA-Z0-9]/g, "");
     // Decided once per mount: the assembly plays unless it is turned off or this place already played it this session.
     const [assemble] = useState(() => intro && !(once && played.has(once)));
     useEffect(() => { if (once) played.add(once); }, [once]);
     const atRest = still || !assemble;
   ```

9. Replace the four initial values (lines 57-60). Each line is unique:
   - `const ring = useRef(new Animated.Value(still ? 1 : 0)).current;` becomes `const ring = useRef(new Animated.Value(atRest ? 1 : 0)).current;`.
   - Do the same for `seeds` and `leaf`.
   - `const handover = useRef(new Animated.Value(still && image ? 1 : 0)).current;` becomes `const handover = useRef(new Animated.Value(atRest && image ? 1 : 0)).current;`.
   - Line 63: replace `new Animated.Value(still ? 1 : 0)), []); // eslint-disable-line` with `new Animated.Value(atRest ? 1 : 0)), []); // eslint-disable-line`.

10. Inside the effect, directly after line 71 (`    const all = [ring, seeds, leaf, handover, turn, breathe, gather, checkIn, ringFade, ...pulse, ...petals];`), insert:

    ```tsx
        // The calm wait: the whole mark breathes (on the root, so it shows with an image too); the flower also turns, at an
        // even pace, when it is not handed over to an image.
        const waitLoop = () => Animated.parallel([
          ...(image ? [] : [Animated.loop(Animated.timing(turn, { toValue: 1, duration: logoIntro.turn, easing: Easing.linear, useNativeDriver: native }))]),
          Animated.loop(Animated.sequence([
            Animated.timing(breathe, { toValue: 1, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
            Animated.timing(breathe, { toValue: 0, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
          ])),
        ]);
    ```

11. Replace the block at lines 111-116

    ```tsx
        if (still) {
          [ring, seeds, leaf, ...petals].forEach(v => v.setValue(1));
          handover.setValue(image ? 1 : 0); turn.setValue(0); breathe.setValue(0);
          settled.current?.();
          return;
        }
    ```

    with

    ```tsx
        if (still || !assemble) {
          [ring, seeds, leaf, ...petals].forEach(v => v.setValue(1));
          handover.setValue(image ? 1 : 0); turn.setValue(0); breathe.setValue(0);
          settled.current?.();
          if (still || mode !== "wait") return;
          loop = waitLoop();
          loop.start();
          return () => { alive = false; loop?.stop(); all.forEach(v => v.stopAnimation()); };
        }
    ```

12. Replace the intro schedule (the block quoted in Problem 5, lines 118-128) with:

    ```tsx
        const bloom = Animated.stagger(duration.stagger + 25, petals.map(v =>
          Animated.timing(v, { toValue: 1, duration: logoIntro.petal, easing: ease.pop, useNativeDriver: native })));
        const intro = Animated.sequence([
          Animated.parallel([
            Animated.timing(ring, { toValue: 1, duration: logoIntro.ring, easing: ease.inOut, useNativeDriver: false }),
            Animated.sequence([Animated.delay(logoIntro.bloomAfter), bloom]),
            Animated.sequence([Animated.delay(logoIntro.seedsAfter), Animated.timing(seeds, { toValue: 1, duration: logoIntro.seeds, easing: ease.out, useNativeDriver: false })]),
            Animated.sequence([Animated.delay(logoIntro.leafAfter), Animated.timing(leaf, { toValue: 1, duration: logoIntro.leaf, easing: ease.pop, useNativeDriver: native })]),
          ]),
          ...(image ? [Animated.timing(handover, { toValue: 1, duration: LOGO_HANDOVER, easing: ease.out, useNativeDriver: native })] : []),
        ]);
    ```

13. Replace the post-intro loop (lines 133-140)

    ```tsx
          loop = Animated.parallel([
            Animated.loop(Animated.timing(turn, { toValue: 1, duration: 9000, easing: ease.inOut, useNativeDriver: native })),
            Animated.loop(Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
              Animated.timing(breathe, { toValue: 0, duration: duration.breathe, easing: ease.breathe, useNativeDriver: native }),
            ])),
          ]);
    ```

    with `      loop = waitLoop();`. Leave the next line `      loop.start();` as it is.

14. Line 143 (the effect's dependency array): replace `[still, mode, image, variant, m, ring,` with `[still, assemble, mode, image, variant, m, ring,`.

15. Line 153: replace the root opening

    ```tsx
        <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
    ```

    with

    ```tsx
        <Animated.View testID={testID} accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label || undefined}
          importantForAccessibility={label ? "yes" : "no-hide-descendants"} accessibilityElementsHidden={!label}
          style={{ width: size, height: size, transform: [{ scale: breath }] }}>
    ```

    Then replace the root's closing pair at the end of the return (unique as a pair)

    ```tsx
        </View>
      );
    ```

    with

    ```tsx
        </Animated.View>
      );
    ```

16. Line 154: replace `transform: [{ scale: emblemScale }, { scale: breath }] }]}>` with `transform: [{ scale: emblemScale }] }]}>`.
17. The gradient ids (the four lines quoted in Problem 6):
    - Replace `` id={`petal${i}`} `` with `` id={`${ids}petal${i}`} ``.
    - Replace `` fill={`url(#petal${i})`} `` with `` fill={`url(#${ids}petal${i})`} ``.
    - Replace `id="leaf"` with `` id={`${ids}leaf`} ``.
    - Replace `fill="url(#leaf)"` with `` fill={`url(#${ids}leaf)`} ``.

### C. `packages/naturecare-ui/src/Brand.tsx`

18. `StoreButton` is exported but used nowhere in `apps/` today. The owner asked for it on 2 December 2026, so it stays.
    - Guard it so that a future use on a frequent screen does not replay the assembly.
    - Line 33: replace `<AnimatedLogo size={36} image={image} label="" />` with `<AnimatedLogo size={36} image={image} label="" once="store-button" />`.

### D. Check

19. Run the test of step 2: all pass. Then run:
    - `cd apps/marketer && npm test`
    - `cd apps/captain && npm test`
    - `cd apps/customer && npm test`
    - `cd apps/marketer && npx tsc --noEmit -p .`
    - `cd apps/captain && npx tsc --noEmit -p .`

## Boundaries

- Do NOT change the drawing (geometry, colours, ring, seeds, leaf): plan 027 does, after the owner's decision.
- Do NOT change `logoVariantMotion`, the variants' behaviour, or any caller. Plans 029–033 adopt `intro` and `once`.
- Do NOT move the kit to Reanimated. Do NOT add a dependency.
- Behaviour with no new prop is unchanged except for three things: the visible wait, the linear turn, and the 160 ms hand-over.
- If any quoted text does not match, STOP and report.

## Verification

- **Mechanical**:
  - `node --experimental-strip-types --test tests/kit-brand-motion.test.ts` passes (in `apps/marketer`), as do the three apps' `npm test`.
  - Both `tsc --noEmit` runs exit 0.
  - `grep -n "9000\|duration: 360\|id=\"leaf\"" packages/naturecare-ui/src/AnimatedLogo.tsx` prints only the `logoIntro` line.
- **Feel check** (the captain review gallery `apps/captain/src/review/KitGallery.tsx:45-46`, intro and hand-over side by side; or the marketer web build):
  - The hand-over lands in about 1.4 s, the bag or bike fading in quickly over the gathered flower, with no hold.
  - In wait mode with the image, the bag or bike now **breathes** (a slow 3%, about 3.2 s per breath) for as long as the wait lasts, and never freezes.
  - Without an image, the flower turns at an even pace (no slow-down every 9 s).
  - Two logos on one web page (DevTools: two `AnimatedLogo` in the gallery) each draw their own green petals.
  - Reduced motion (system or app): everything settled at once, nothing breathes.
- **Device checks not run here** (report as not tried):
  - Android mid-range: the wait breathe runs on the native driver with no frame drops while the JS thread is busy (open a heavy screen behind it).
  - iPhone: VoiceOver skips an unnamed logo (`label=""`) and reads «شعار NatureCare» for a named one.
- **Done when**: the four tests pass, the wait is visible with an image, and a `once` key plays its assembly a single time per app session.
