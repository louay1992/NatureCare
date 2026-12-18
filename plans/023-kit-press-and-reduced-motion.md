# 023 — Release kit presses in 180ms, answer every press, fade gently under reduced motion, and let the cover fade and gift disc land cleanly

- **Status**: DONE
- **Commit**: 690ad267
- **Severity**: LOW
- **Category**: 6. Accessibility + 4. Interruptibility + 3. Physicality
- **Estimated scope**: 11 files, about 80 changed lines. Kit: `packages/naturecare-ui/src/Showcase.tsx` (~25),
  `packages/naturecare-ui/src/Deals.tsx` (~4), `packages/naturecare-ui/src/Toast.tsx` (~8),
  `packages/naturecare-ui/src/FreeOffer.tsx` (~6), `packages/naturecare-ui/src/ChangesBar.tsx` (2),
  `packages/naturecare-ui/src/Preferences.tsx` (1), `packages/naturecare-ui/src/Choice.tsx` (2),
  `packages/naturecare-ui/src/CategoryCircles.tsx` (~5). Customer app: `apps/customer/src/CartSheet.tsx` (~10),
  `apps/customer/src/screens/ProductScreen.tsx` (~4), `apps/customer/src/ui.tsx` (2). No migration, no new dependency,
  no new test file.

## Run order and overlap with other plans

- **Run this plan after plans 013 to 022.** Line numbers below are from commit 690ad267, **before** those plans.
  **Find every anchor by its quoted text, not by its line number**, and never undo or re-edit what an earlier plan wrote.
- `plans/022-kit-motion-tokens.md` edits four of this plan's files. None of its lines is one this plan replaces, with
  one exception handled in Step 16:
  - `Showcase.tsx`: 022 adds `import { useArrival } from "./useArrival";` after the `./motion` import and deletes the
    private `function useArrival(…)`. Every `useArrival(…)` call stays, so Step 7's anchor line is unchanged.
  - `Deals.tsx`: 022 rewrites header lines 12-13 (the arrival of `DailyDealCard` and `ComboCard`), the `dealTiming`
    line, deletes the private `useArrival`, adds an import line and changes the two `useArrival(` calls. It does not
    touch the `«أضف الباقة»` header lines or `ComboCard`'s `onPressOut`.
  - `FreeOffer.tsx`: 022 changes the import line, the `freeLineTiming` line and header line 16, which after 022 reads
    `//     line once (180ms in, 600ms out: washTiming, the offer nudge's light). The app plays a «success» haptic through onHaptic.`
    Step 16 therefore replaces only header line 15 and leaves line 16 exactly as 022 left it.
  - `apps/customer/src/CartSheet.tsx`: 022 drops `Easing` from the `react-native` import (line 5), changes the
    `@naturecare/ui/src/motion` import (line 11), deletes `const SHEET = …` and changes the sheet's `Animated.timing`
    line. This plan edits the `./ui` import line and the two `Pressable`s at current lines 88-90 and 121-123 only;
    `Pressable` stays in the `react-native` import after 022.
- `plans/013-store-arrival-once-per-session.md` edits `packages/naturecare-ui/src/Showcase.tsx`: it inserts four
  comment lines before the header line `// Reduced motion: no rise, no turn, no stagger; the cross-fade stays (opacity only) at 120ms.`,
  rewrites `useArrival`, adds `arrivalKey`/`arrives` to `ShowcaseCover`, `ShowcaseTile`, `ShowcaseRoutine` and
  `RoutineStep` (so after it, `RoutineStep`'s first line reads
  `function RoutineStep({ step, index, last, arrives = true }: { step: RoutineStepCard; index: number; last: boolean; arrives?: boolean }) {`
  and its arrival line ends `* duration.stagger, 6, arrives);`), and keeps `ShowcaseCover`'s colour cross-fade effect
  exactly as it is. This plan touches none of 013's lines: it edits the header lines about the cover and the tile press,
  the import line, the cross-fade (the `under`/`fresh` lines and the effect after the `turn` effect), the two
  `onPressOut` props, and the `Pressable` inside `RoutineStep`.
- `plans/019-marketer-half-price-and-tier-nudges.md` edits `packages/naturecare-ui/src/Deals.tsx` (a header insert after
  the `ClearanceNote` line, imports, `DealPanel`). This plan edits only the `«أضف الباقة»` header lines and the
  `ComboCard` button's `onPressOut`, which 019 leaves as they are. 018 cites `Deals.tsx:251` only as an exemplar.
- Plans 014 and 021 edit `apps/customer/src/screens/ProductScreen.tsx` (imports, the header of `ProductScreen`,
  `ProductBody`). This plan edits only `MediaPager`'s `choose`, which none of them touch (014 says so explicitly).
- Plan 015 does not edit `apps/customer/src/CartSheet.tsx`; 021 only cites it. Plan 020 does not edit `FreeOffer.tsx`
  (it says so); 019 only cites it. No other plan edits `Toast.tsx`, `ChangesBar.tsx`, `Preferences.tsx`, `Choice.tsx`,
  `CategoryCircles.tsx` (022 lists its bezier at line 31 as out of its scope; this plan does not touch that line) or
  `apps/customer/src/ui.tsx` (020 and 021 only cite it).
- Plans 024 and 025 run **after** this one and edit none of its files (024: marketer app files only; 025: the console).
  If a plan numbered 026 or above exists when you start, read it; if it edits a file of this plan, run the lower number
  first and re-find this plan's anchors by their quoted text. If a quoted "current" text is then gone (beyond the 013,
  019 and 022 edits described above), STOP and report.

## Problem

Seven small verified findings, all in the shared kit's or the customer app's motion, where a press, a fade or an
interruption lands wrong, plus the rest of this round's press decision (every kit press releases in 180ms).

**INT-6: three kit presses come back as fast as they go down.** The kit's own `CountStepper` presses in
`duration.press` (120ms) and releases in `duration.feedback` (180ms), so the press is quick and the release settles. The
decision for this round: press-in 120ms, release 180ms. These three still release in 120ms:

```tsx
// packages/naturecare-ui/src/Showcase.tsx:158 — current (ShowcaseTile)
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.press, reduced)}
// packages/naturecare-ui/src/Showcase.tsx:235 — current (ShowcaseRoutine's add button)
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.press, reduced)}>
// packages/naturecare-ui/src/Deals.tsx:251 — current (ComboCard's «أضف الباقة»)
              onPressIn={() => pressTo(press, 0.97, duration.press, reduced)} onPressOut={() => pressTo(press, 1, duration.press, reduced)} onPress={onAdd}
```

Their motion maps say so:

```tsx
// packages/naturecare-ui/src/Showcase.tsx:10 — current
//   - A tile presses to 0.97 in 120ms and comes back in 120ms (pressTo: instant under reduced motion, still visible).
// packages/naturecare-ui/src/Deals.tsx:16-17 — current
//   - «أضف الباقة» dips to 0.97 under the finger (pressTo, instant under reduced motion); once added, the count beside it
//     pops from 0.6 with ease.pop (320ms) and the app plays its «success» haptic through onHaptic.
```

The round's decision also moves every other kit press that releases in 120ms to 180ms. A search of
`packages/naturecare-ui/src` for `onPressOut` finds four more (every other kit press already releases in
`duration.feedback`, except `MetricTile.tsx:69` at 160ms, which is not a 120ms release and stays):

```tsx
// packages/naturecare-ui/src/ChangesBar.tsx:47 — current (the «N تغييرات» bar's Press)
      onPressOut={() => { setPressed(false); pressTo(scale, 1, duration.press, reduced); }}>
// packages/naturecare-ui/src/ChangesBar.tsx:10 — current (its motion map)
//   - Buttons, the row undo included, press to 0.97 over 120ms and come back in 120ms.
// packages/naturecare-ui/src/Preferences.tsx:358 — current (BarButton: «اعتماد والخروج» and its pair)
      onPressOut={() => pressTo(scale, 1, duration.press, reduced)}
// packages/naturecare-ui/src/Choice.tsx:48 and :56 — current (ChoiceCard: one helper for both ways)
  const sink = (to: number) => pressTo(press, to, duration.press, reduced);
        onPressIn={() => sink(0.98)} onPressOut={() => sink(1)} onPress={onPress}>
// packages/naturecare-ui/src/CategoryCircles.tsx:28-29, :60 and :71 — current (Reanimated; one duration for both ways)
/** `press`: the dip on touch down and its return on release (the kit's press feedback); `ring`: the chosen ring's draw. */
export const circleTiming = { press: duration.press, ring: 180 } as const;
  const sink = (to: number) => dip.set(reduced ? to : withTiming(to, { duration: circleTiming.press, easing: arrive }));
      onPressIn={() => sink(0.96)} onPressOut={() => sink(1)} onPress={onPress} style={{ flex: 1, minWidth: 48, minHeight: 48, alignItems: "center", gap: 3 }}>
// packages/naturecare-ui/src/CategoryCircles.tsx:3 — current (its motion map)
// the finger lands and lets it back on release (120ms each, the kit's press feedback). Choosing one: a ring in the focus
```

The customer app's own `Press` (the one the cart controls below adopt) wraps the kit's `pressTo` with the same 120ms
release, so the customer store would answer with two different releases side by side (kit tiles at 180ms, its own
buttons at 120ms):

```tsx
// apps/customer/src/ui.tsx:25 and :34 — current
/** A pressable that answers the finger at once (0.97 in 120ms) and keeps a 44-point target. */
      onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.press, reduced)}>
```

**CT-13: a routine step answers with a different press than its card.** In the same «روتيني» card, the add button dips
to 0.97 (`pressTo`), but each step only dims to 0.75 opacity, so the card's two kinds of pressable feel like two
products:

```tsx
// packages/naturecare-ui/src/Showcase.tsx:285-288 — current (RoutineStep)
      {step.onPress ? (
        <Pressable onPress={step.onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={step.hint}
          style={({ pressed }) => [{ flex: 1, minHeight: 52 }, pressed && { opacity: 0.75 }]}>{body}</Pressable>
      ) : <View accessible accessibilityLabel={label} style={{ flex: 1 }}>{body}</View>}
```

**EO-16: two cart controls show nothing under the finger.** In the customer's cart sheet, the line's picture (it closes
the sheet and opens the product) and the «فهمت» button of the "what changed" panel are bare `Pressable`s with no press
state. On a slow phone the tap shows nothing until the sheet moves or the panel goes:

```tsx
// apps/customer/src/CartSheet.tsx:88-90 — current
            <Pressable onPress={cart.dismissChanges} accessibilityRole="button" style={{ alignSelf: "flex-start", minHeight: 36, justifyContent: "center" }}>
              <T size={13} bold color={theme.info}>فهمت</T>
            </Pressable>
// apps/customer/src/CartSheet.tsx:121-123 — current
                <Pressable onPress={() => { close(); openProduct(line.product_id); }} accessibilityRole="button" accessibilityLabel={`فتح ${line.name}`}>
                  <Picture uri={line.image} style={{ width: 64, height: 64, borderRadius: theme.radius.sm }} />
                </Pressable>
```

**A11Y-4: under reduced motion a toast blinks in and vanishes.** Reduce Motion asks for no movement, not for no
transition. The toast starts at full opacity when `reduced` is on, and `leave` removes it at once:

```tsx
// packages/naturecare-ui/src/Toast.tsx:111 — current
  const enter = useRef(new Animated.Value(reduced || clock.entered ? 1 : 0)).current;
// packages/naturecare-ui/src/Toast.tsx:119-120 — current (inside leave)
    if (reduced) { onDone(); return; }
    Animated.timing(enter, { toValue: 0, duration: duration.exit, easing: ease.out, useNativeDriver: native }).start(() => onDone());
// packages/naturecare-ui/src/Toast.tsx:126 — current (inside the mount effect)
    if (!reduced && !clock.entered) Animated.timing(enter, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
// packages/naturecare-ui/src/Toast.tsx:133-135 — current
      opacity: enter,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
```

**A11Y-5: under reduced motion the product picture swaps with no fade.** `MediaPager.choose` returns before the
opacity fade when `reduced` is on, so a thumbnail tap hard-cuts the large picture. The fade is opacity only (no
movement), exactly what reduced motion keeps:

```tsx
// apps/customer/src/screens/ProductScreen.tsx:177-184 — current
  const choose = (i: number) => {
    if (i === at) return;
    setPlaying(false);
    if (reduced) { setAt(i); return; }
    fade.setValue(0.25);
    setAt(i);
    Animated.timing(fade, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start();
  };
```

**INT-5: a second cover pick inside the 180ms cross-fade flashes back to the cover before.** `ShowcaseCover` draws
`under` and fades the new `palette` over it:

```tsx
// packages/naturecare-ui/src/Showcase.tsx:49-51 — current
  // The cover she just left stays under the new one while it fades in.
  const [under, setUnder] = useState(palette);
  const fresh = useRef(new Animated.Value(1)).current;
// packages/naturecare-ui/src/Showcase.tsx:57-62 — current
  useEffect(() => {
    if (under === palette) return;
    fresh.setValue(0);
    Animated.timing(fresh, { toValue: 1, duration: reduced ? 120 : duration.feedback, easing: ease.out, useNativeDriver: native })
      .start(({ finished }) => { if (finished) setUnder(palette); });
  }, [palette, under, fresh, reduced]);
```

She picks cover B over A, then C within 180ms: `setValue(0)` stops B's fade (`finished` is false, so `under` stays A),
and the top layer, now C, restarts from 0 over A. B, the cover she was looking at, vanishes in one frame and A flashes
back before C fades in. Also, because this is a `useEffect` (after paint), every pick first paints the new cover at full
strength for one frame (the top layer already reads the new `palette` while `fresh` is still 1), then drops to `under`
and fades in.

**EO-7: the gift disc waits on screen as a small dot before it pops.** When a `FreeLine` arrives, the whole line fades in
(`opacity: rise`, 280ms ease-out, already well over half visible by 80ms), but the disc's pop is delayed 80ms and the
disc has no opacity of its own, so for those 80ms a 0.4-size disc sits still on a visible line, then pops:

```tsx
// packages/naturecare-ui/src/FreeOffer.tsx:130 — current
  const dim = gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] });
// packages/naturecare-ui/src/FreeOffer.tsx:168-169 — current
        <Animated.View aria-hidden style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: theme.brandSoft, opacity: dim,
          alignItems: "center", justifyContent: "center", transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
```

**What EO-7 does NOT change, because the file documents it as deliberate.** `FreeOffer.tsx`'s motion map (lines 13-17)
states both scale values as the design:

```tsx
// packages/naturecare-ui/src/FreeOffer.tsx:13-18 — current
//   - FreeLine arriving (it appears after her own change, or a quote brings it): the line rises 8px and fades in over
//     duration.enter (280ms, ease.out); 80ms later the gift disc pops from 0.4 to 1 with ease.pop (320ms, the one
//     overshoot); the message slides 10px in from the start edge (the right) with the line; a soft gold wash lights the
//     line once (180ms in, 720ms out). The app plays a «success» haptic through onHaptic.
//   - More free pieces while it is on screen: the disc pops again from 0.76 and the wash lights once; the message's new
//     words are announced (polite live region). Fewer pieces change nothing but the words.
```

So the pop from 0.4 (with `ease.pop`, the one overshoot, 320ms, 80ms after the line) and the re-pop "again from 0.76"
(`pop.setValue(0.6)` at line 138, which the 0.4→1 interpolation maps to 0.76) both stay. The re-pop snapping down to
pop again is also the kit's idiom for a count that changes: `CountBadge` pops from 60%, `ComboCard`'s in-cart count from
0.6 (`Deals.tsx:16-17`), the offer nudge's check from 0.6 (`OfferPitch.tsx:14`). The audit's "start from 0.9" and "pop
from the current visible scale, never setValue below it" would contradict that documented map, so this plan does not do
them. What the map does not cover is the disc's own opacity: it never says the disc should be seen at 0.4 before its
pop. That is the only EO-7 change: the disc fades in over the first part of its own first pop.

## Target

- **Presses (INT-6, CT-13).** Every press in this plan: in `duration.press` (120ms) to its scale, back in
  `duration.feedback` (180ms), both `ease.out` through `pressTo` (instant under reduced motion, still visible). Scales:
  tile 0.97, routine add button 0.97, routine step 0.97 (as the tile and the add button beside it), «أضف الباقة» 0.97.
  The routine step loses its 0.75 opacity dim. The other kit presses keep their press-in scale and duration and release
  in `duration.feedback`: `ChangesBar`'s `Press` (0.97), `Preferences`' `BarButton` (0.97), `ChoiceCard` (0.98),
  `CategoryCircles` (0.96; Reanimated, so `withTiming` with its existing `arrive` curve, which equals `ease.out`; the
  release duration becomes `circleTiming.release` = `duration.feedback`). The customer app's `Press` releases in
  `duration.feedback` too.
- **Cart controls (EO-16).** Both use the customer app's own `Press` (`apps/customer/src/ui.tsx:25-38`: 0.97 in 120ms
  through `pressTo`, back in 180ms after Step 23, `hitSlop={4}`, role button). «فهمت» keeps its 36pt height (with
  `hitSlop` 4 the target is 44pt) and its place at the row's flex-start edge, and its touch area stays the size of the
  word, not the panel's width.
- **Toast (A11Y-4).** Without reduced motion: unchanged (drop 24pt and scale 0.96→1 with a fade over `duration.enter`
  280ms; leave over `duration.exit` 200ms; both `ease.out`). With reduced motion: no drop and no scale (both
  interpolations output their resting value), and the opacity still runs: in 0→1 over `duration.feedback` (180ms), out
  1→0 over `duration.press` (120ms), `ease.out`, native driver. Exits stay faster than entrances (motion.ts header).
  A card that changed host (`clock.entered`) still arrives in place with no fade.
- **Product picture (A11Y-5).** The fade 0.25→1 runs in both modes: `duration.feedback` (180ms) normally,
  `duration.press` (120ms) under reduced motion; opacity only, `ease.out`.
- **Cover cross-fade (INT-5).** Runs before paint (`useLayoutEffect`). When a new cover comes while a fade runs, the
  cover that was fading in becomes `under`, and the new one fades in over it from 0 in `duration.feedback` (180ms;
  `duration.press`, 120ms, under reduced motion; same values as today). After a finished fade nothing changes.
- **Gift disc (EO-7).** On the line's first arrival the disc's opacity follows its own pop: 0 at pop 0, 1 at pop 0.35
  (clamped), multiplied by the existing removal dim. Scale values, timings and `ease.pop` unchanged. On a re-pop (pop
  starts at 0.6) and under reduced motion or on a line that did not arrive (pop is 1), the disc is fully opaque, so only
  the first appearance changes.

## Repo conventions to follow

- Kit motion tokens, `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `duration.feedback` 180,
  `duration.enter` 280, `duration.exit` 200, `duration.screen` 320, `duration.stagger` 45; `ease.out`
  `Easing.bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `(0.65, 0, 0.35, 1)`, `ease.pop` `(0.34, 1.56, 0.64, 1)`;
  `pressTo(value, toValue, ms, reduced)`; `native = Platform.OS !== "web"`; `useReduceMotion` from `./theme`. Exits use
  `ease.out` too (owner's decision, 15 December 2026); there is no ease-in for UI. Do not hand-type a duration or a
  bezier anywhere in this plan.
- The kit uses core React Native `Animated` with the native driver, transform and opacity only. Never move a kit
  component to Reanimated.
- Press exemplar (the pair this round adopts), `packages/naturecare-ui/src/CountStepper.tsx:92-93`:

  ```tsx
        onPressIn={() => pressTo(press, 0.95, duration.press, reduced)}
        onPressOut={() => pressTo(press, 1, duration.feedback, reduced)}>
  ```

  The scale lives on an `Animated.View` inside the `Pressable` (`transform: [{ scale: press }]`), as `ShowcaseTile` does
  at `Showcase.tsx:160` (`<Animated.View style={{ transform: [{ scale }] }}>{body}</Animated.View>`).
- Reduced motion means gentler, not zero: keep opacity, drop movement. Kit exemplar: `Showcase.tsx:35`, a translate
  whose output range collapses to 0 under reduced motion
  (`outputRange: [reduced ? 0 : rise, 0]`), and the cover cross-fade itself, which keeps its fade at 120ms under reduced
  motion.
- Motion maps live in each file's header comment; update them with the behaviour (steps below say where).
- Arabic RTL is laid out by hand: `rtlRow` = `flexDirection: "row-reverse"`; the reading start is the right edge. Nothing
  in this plan moves sideways, so no mirroring is needed; do not change any `rtlRow`, `alignSelf` or margin.
- Customer app code imports the kit by deep path (`@naturecare/ui/src/motion`) and its own pieces from `./ui`.

## Steps

### A. `packages/naturecare-ui/src/Showcase.tsx`

1. **Release in 180ms (INT-6).** The text
   `onPressOut={() => pressTo(scale, 1, duration.press, reduced)}` occurs exactly twice in the file (the tile and the
   routine add button, current lines 158 and 235). Replace both occurrences with
   `onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}`. Leave the `onPressIn` beside each unchanged. If
   you find a different number of occurrences, STOP and report.

2. **Header: the presses.** Replace the line

   ```tsx
   //   - A tile presses to 0.97 in 120ms and comes back in 120ms (pressTo: instant under reduced motion, still visible).
   ```

   with:

   ```tsx
   //   - A tile, a routine step and the routine's add button press to 0.97 in 120ms and come back in 180ms (pressTo:
   //     instant under reduced motion, still visible).
   ```

3. **Header: the cover.** Replace the two lines

   ```tsx
   //   - The cover arrives with the screen: fades in and rises 10 points over `enter` (280ms). A new cover colour cross-fades
   //     over the old one in `feedback` (180ms) instead of snapping, so choosing among the five reads as a preview.
   ```

   with:

   ```tsx
   //   - The cover arrives with the screen: fades in and rises 10 points over `enter` (280ms). A new cover colour cross-fades
   //     over the old one in `feedback` (180ms) instead of snapping, so choosing among the five reads as a preview. A second
   //     pick inside that fade fades over the cover that was fading in (the one on screen), never back over the one before.
   ```

   Do not touch the `// Reduced motion: …` line or the lines plan 013 inserted above it.

4. **Import.** Replace

   ```tsx
   import React, { useEffect, useRef, useState, type ReactNode } from "react";
   ```

   with:

   ```tsx
   import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
   ```

5. **The cover's state (INT-5).** In `ShowcaseCover`, replace the three lines

   ```tsx
     // The cover she just left stays under the new one while it fades in.
     const [under, setUnder] = useState(palette);
     const fresh = useRef(new Animated.Value(1)).current;
   ```

   with:

   ```tsx
     // The cover she just left stays under the new one while it fades in.
     const [under, setUnder] = useState(palette);
     // The cover drawn on top: the one fading in, or the one settled.
     const top = useRef(palette);
     const fresh = useRef(new Animated.Value(1)).current;
   ```

6. **The cross-fade effect (INT-5).** In `ShowcaseCover`, replace the whole effect (current lines 57-62; it is the
   effect right after the `turn` effect, which plan 013 changes and you leave alone):

   ```tsx
     useEffect(() => {
       if (under === palette) return;
       fresh.setValue(0);
       Animated.timing(fresh, { toValue: 1, duration: reduced ? 120 : duration.feedback, easing: ease.out, useNativeDriver: native })
         .start(({ finished }) => { if (finished) setUnder(palette); });
     }, [palette, under, fresh, reduced]);
   ```

   with:

   ```tsx
     // Before paint, so the new cover never shows at full strength for a frame before its fade starts. A second pick inside
     // the 180ms fade lays the cover that was fading in (the one on screen) under the new one, instead of dropping back to
     // the cover before it; after a finished fade that cover is already `under`, so this changes nothing.
     useLayoutEffect(() => {
       if (top.current === palette) return;
       setUnder(top.current);
       top.current = palette;
       fresh.setValue(0);
       Animated.timing(fresh, { toValue: 1, duration: reduced ? duration.press : duration.feedback, easing: ease.out, useNativeDriver: native })
         .start(({ finished }) => { if (finished) setUnder(palette); });
     }, [palette, fresh, reduced]);
   ```

   (`duration.press` is 120, the same value as the literal it replaces.) The two `GradientFill` layers in the JSX stay
   exactly as they are: `under` below, `palette` on top with `opacity: fresh`. `palette` objects come from the constant
   `SHOWCASE_COVERS`, so comparing them by identity is correct.

7. **RoutineStep press values (CT-13).** In `function RoutineStep`, right before the line

   ```tsx
     const number = String(index + 1);
   ```

   insert:

   ```tsx
     const reduced = useReduceMotion();
     const scale = useRef(new Animated.Value(1)).current;
   ```

   (`useReduceMotion`, `useRef`, `Animated` and `pressTo` are already imported in this file. After plan 013 the line
   above the insertion point is `  const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 6, arrives);`.)

8. **RoutineStep press (CT-13).** In `RoutineStep`, replace

   ```tsx
           <Pressable onPress={step.onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={step.hint}
             style={({ pressed }) => [{ flex: 1, minHeight: 52 }, pressed && { opacity: 0.75 }]}>{body}</Pressable>
   ```

   with:

   ```tsx
           <Pressable onPress={step.onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={step.hint}
             onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}
             style={{ flex: 1, minHeight: 52 }}>
             <Animated.View style={{ flex: 1, transform: [{ scale }] }}>{body}</Animated.View>
           </Pressable>
   ```

   The `{step.onPress ? (` line before it and the `) : <View accessible …>{body}</View>}` line after it stay as they are.

### B. `packages/naturecare-ui/src/Deals.tsx`

9. **Release in 180ms (INT-6).** In `ComboCard`, replace

   ```tsx
                 onPressIn={() => pressTo(press, 0.97, duration.press, reduced)} onPressOut={() => pressTo(press, 1, duration.press, reduced)} onPress={onAdd}
   ```

   with:

   ```tsx
                 onPressIn={() => pressTo(press, 0.97, duration.press, reduced)} onPressOut={() => pressTo(press, 1, duration.feedback, reduced)} onPress={onAdd}
   ```

10. **Header.** Replace

    ```tsx
    //   - «أضف الباقة» dips to 0.97 under the finger (pressTo, instant under reduced motion); once added, the count beside it
    //     pops from 0.6 with ease.pop (320ms) and the app plays its «success» haptic through onHaptic.
    ```

    with:

    ```tsx
    //   - «أضف الباقة» dips to 0.97 under the finger in 120ms and comes back in 180ms (pressTo, instant under reduced motion);
    //     once added, the count beside it pops from 0.6 with ease.pop (320ms) and the app plays its «success» haptic
    //     through onHaptic.
    ```

    Leave every other header line (and any lines plan 019 inserted) as they are.

### C. `packages/naturecare-ui/src/Toast.tsx`

11. **Header.** After the line

    ```tsx
    // Tap to dismiss; screen readers hear them politely. Problems stay until dismissed when they carry an action.
    ```

    insert:

    ```tsx
    // Reduce Motion: no drop and no scale; a card fades in over 180ms (duration.feedback) and out over 120ms
    // (duration.press), so it never blinks in or vanishes under the finger.
    ```

12. **Start value.** Replace

    ```tsx
      const enter = useRef(new Animated.Value(reduced || clock.entered ? 1 : 0)).current;
    ```

    with:

    ```tsx
      const enter = useRef(new Animated.Value(clock.entered ? 1 : 0)).current;
    ```

13. **Leave.** Inside `leave`, replace the two lines

    ```tsx
        if (reduced) { onDone(); return; }
        Animated.timing(enter, { toValue: 0, duration: duration.exit, easing: ease.out, useNativeDriver: native }).start(() => onDone());
    ```

    with:

    ```tsx
        Animated.timing(enter, { toValue: 0, duration: reduced ? duration.press : duration.exit, easing: ease.out, useNativeDriver: native }).start(() => onDone());
    ```

    Keep the `useCallback` dependency list `[enter, onDone, reduced, marks, item.id]` as it is (`reduced` is still read).

14. **Enter.** Inside the mount effect, replace

    ```tsx
        if (!reduced && !clock.entered) Animated.timing(enter, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
    ```

    with:

    ```tsx
        if (!clock.entered) Animated.timing(enter, { toValue: 1, duration: reduced ? duration.feedback : duration.enter, easing: ease.out, useNativeDriver: native }).start();
    ```

    Keep the effect's dependency list as it is.

15. **Flatten the movement.** Replace

    ```tsx
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
            { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
    ```

    with:

    ```tsx
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : -24, 0] }) },
            { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 1 : 0.96, 1] }) }],
    ```

    `opacity: enter,` above it stays.

### D. `packages/naturecare-ui/src/FreeOffer.tsx`

16. **Header.** Replace only the one line (current line 15)

    ```tsx
    //     overshoot); the message slides 10px in from the start edge (the right) with the line; a soft gold wash lights the
    ```

    with these two lines:

    ```tsx
    //     overshoot; the disc also fades in over the pop's first ~30ms, so it never waits on screen as a small dot); the
    //     message slides 10px in from the start edge (the right) with the line; a soft gold wash lights the
    ```

    The line before it (`//     duration.enter (280ms, ease.out); 80ms later the gift disc pops from 0.4 to 1 with ease.pop (320ms, the one`)
    and the line after it (`//     line once (180ms in, …`, which plan 022 rewrites to say `600ms out: washTiming, …`)
    stay exactly as they are; do not restore `720ms`. (The ~30ms: `ease.pop` reaches 0.35 of its way about 9% into its
    320ms.)

17. **The disc's opacity.** Right after the line

    ```tsx
      const dim = gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] });
    ```

    insert:

    ```tsx
      // The disc fades in with the first part of its own pop, so on the line's arrival it is never seen sitting at 0.4
      // through the 80ms before its pop. A later pop starts at 0.6 (scale 0.76) and a still line is at 1: both opaque.
      const discOpacity = Animated.multiply(dim, pop.interpolate({ inputRange: [0, 0.35], outputRange: [0, 1], extrapolate: "clamp" }));
    ```

18. **Use it.** In the disc's `Animated.View`, replace

    ```tsx
            <Animated.View aria-hidden style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: theme.brandSoft, opacity: dim,
    ```

    with:

    ```tsx
            <Animated.View aria-hidden style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: theme.brandSoft, opacity: discOpacity,
    ```

    The next line (the `scale` interpolation `outputRange: [0.4, 1]`) stays byte for byte, and so does the effect at
    lines 131-155 (`pop.setValue(0.6)`, `freeLineTiming`, `ease.pop`).

### E. `apps/customer/src/CartSheet.tsx`

19. **Import.** Replace

    ```tsx
    import { IconButton, Picture, PrimaryButton, T, rtlRow } from "./ui";
    ```

    with:

    ```tsx
    import { IconButton, Picture, Press, PrimaryButton, T, rtlRow } from "./ui";
    ```

    `Pressable` stays imported (the scrim at line 71 still uses it).

20. **«فهمت» (EO-16).** Replace

    ```tsx
                <Pressable onPress={cart.dismissChanges} accessibilityRole="button" style={{ alignSelf: "flex-start", minHeight: 36, justifyContent: "center" }}>
                  <T size={13} bold color={theme.info}>فهمت</T>
                </Pressable>
    ```

    with:

    ```tsx
                {/* The wrapper keeps the touch area the size of the word: the panel's column would stretch a bare Press. */}
                <View style={{ alignSelf: "flex-start" }}>
                  <Press onPress={cart.dismissChanges} label="فهمت" style={{ minHeight: 36 }}>
                    <T size={13} bold color={theme.info}>فهمت</T>
                  </Press>
                </View>
    ```

    (`Press` already sets `justifyContent: "center"`, the button role and `hitSlop={4}`; `minHeight: 36` overrides its
    default 44 so the panel keeps its height.)

21. **The line's picture (EO-16).** Replace

    ```tsx
                    <Pressable onPress={() => { close(); openProduct(line.product_id); }} accessibilityRole="button" accessibilityLabel={`فتح ${line.name}`}>
                      <Picture uri={line.image} style={{ width: 64, height: 64, borderRadius: theme.radius.sm }} />
                    </Pressable>
    ```

    with:

    ```tsx
                    <Press onPress={() => { close(); openProduct(line.product_id); }} label={`فتح ${line.name}`}>
                      <Picture uri={line.image} style={{ width: 64, height: 64, borderRadius: theme.radius.sm }} />
                    </Press>
    ```

### F. `apps/customer/src/screens/ProductScreen.tsx`

22. **Keep the fade under reduced motion (A11Y-5).** In `MediaPager`, replace

    ```tsx
        if (reduced) { setAt(i); return; }
        fade.setValue(0.25);
        setAt(i);
        Animated.timing(fade, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start();
    ```

    with:

    ```tsx
        // Opacity only, so it stays under reduced motion, a little shorter.
        fade.setValue(0.25);
        setAt(i);
        Animated.timing(fade, { toValue: 1, duration: reduced ? duration.press : duration.feedback, easing: ease.out, useNativeDriver: native }).start();
    ```

    `const reduced = useReduceMotion();` in `MediaPager` stays (it is still read).

### G. `apps/customer/src/ui.tsx` (the customer app's `Press`)

23. **Release in 180ms.** In `Press`, replace

    ```tsx
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.press, reduced)}>
    ```

    with:

    ```tsx
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}>
    ```

24. **Its doc comment.** Replace

    ```tsx
    /** A pressable that answers the finger at once (0.97 in 120ms) and keeps a 44-point target. */
    ```

    with:

    ```tsx
    /** A pressable that answers the finger at once (0.97 in 120ms, back in 180ms, as the kit's presses) and keeps a
     *  44-point target. */
    ```

### H. The other kit presses that release in 120ms

25. **`packages/naturecare-ui/src/ChangesBar.tsx`.** In `Press`, replace

    ```tsx
          onPressOut={() => { setPressed(false); pressTo(scale, 1, duration.press, reduced); }}>
    ```

    with:

    ```tsx
          onPressOut={() => { setPressed(false); pressTo(scale, 1, duration.feedback, reduced); }}>
    ```

    and in the header replace
    `//   - Buttons, the row undo included, press to 0.97 over 120ms and come back in 120ms.` with
    `//   - Buttons, the row undo included, press to 0.97 over 120ms and come back in 180ms.`

26. **`packages/naturecare-ui/src/Preferences.tsx`.** In `BarButton`, replace the line (it occurs once in the file)

    ```tsx
          onPressOut={() => pressTo(scale, 1, duration.press, reduced)}
    ```

    with:

    ```tsx
          onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}
    ```

    The `onPressIn` line above it stays.

27. **`packages/naturecare-ui/src/Choice.tsx`.** In `ChoiceCard`, replace

    ```tsx
      const sink = (to: number) => pressTo(press, to, duration.press, reduced);
    ```

    with:

    ```tsx
      const sink = (to: number, ms: number) => pressTo(press, to, ms, reduced);
    ```

    and replace

    ```tsx
            onPressIn={() => sink(0.98)} onPressOut={() => sink(1)} onPress={onPress}>
    ```

    with:

    ```tsx
            onPressIn={() => sink(0.98, duration.press)} onPressOut={() => sink(1, duration.feedback)} onPress={onPress}>
    ```

28. **`packages/naturecare-ui/src/CategoryCircles.tsx`** (Reanimated already; keep it on Reanimated and keep `arrive`).
    Replace the two lines

    ```tsx
    /** `press`: the dip on touch down and its return on release (the kit's press feedback); `ring`: the chosen ring's draw. */
    export const circleTiming = { press: duration.press, ring: 180 } as const;
    ```

    with:

    ```tsx
    /** `press`: the dip on touch down; `release`: its return when the finger lifts, a little softer (the kit's press pair);
     *  `ring`: the chosen ring's draw. */
    export const circleTiming = { press: duration.press, release: duration.feedback, ring: 180 } as const;
    ```

    Replace

    ```tsx
      const sink = (to: number) => dip.set(reduced ? to : withTiming(to, { duration: circleTiming.press, easing: arrive }));
    ```

    with:

    ```tsx
      const sink = (to: number, ms: number) => dip.set(reduced ? to : withTiming(to, { duration: ms, easing: arrive }));
    ```

    In the `Pressable` line that starts `      onPressIn={() => sink(0.96)} onPressOut={() => sink(1)} onPress={onPress}`, replace
    `onPressIn={() => sink(0.96)} onPressOut={() => sink(1)}` with
    `onPressIn={() => sink(0.96, circleTiming.press)} onPressOut={() => sink(1, circleTiming.release)}`; the rest of the
    line stays. In the header, replace `(120ms each, the kit's press feedback)` with
    `(in 120ms, back in 180ms: the kit's press)`. `circleTiming` is exported from `index.ts`; adding a key changes no
    importer (no app reads it).

## Boundaries

- Do NOT change any value this plan does not name: `FreeLine`'s 0.4 start, its re-pop from 0.76 (`pop.setValue(0.6)`),
  `freeLineTiming`, `ease.pop`; the toast's 24pt drop, 0.96 scale, `duration.enter`/`duration.exit`; the cover's
  `turn`; every `onPressIn` scale and duration. They are documented decisions (see Problem).
- Do NOT change any press-in (scale or duration), `MetricTile.tsx`'s 160ms release, `CategoryCircles`' `arrive` curve
  or ring, or any press in the marketer, captain or console code (the captain's springy press idiom is its own
  documented decision). Only the releases named in Steps 1, 8, 9, 23 and 25-28 change.
- Do NOT edit `GoalBar`, `Basket`, `OfferPitch.tsx`, `CountStepper.tsx`, `CountBadge.tsx` or `motion.ts`; do NOT move
  any kit component to Reanimated or `CategoryCircles` off it; do NOT add dependencies.
- Do NOT change Arabic copy, accessibility labels (the picture keeps `فتح ${line.name}`; «فهمت» is read as «فهمت» as
  before), test IDs, `rtlRow`s or layout values beyond the wrapper `View` and the `Animated.View` the steps add.
- Do NOT touch the lines plans 013, 014, 019, 021 and 022 own (listed in "Run order"). Do NOT edit `plans/README.md` unless
  asked.
- Do NOT add or change tests under `tests/**` (Probity-guarded); this plan needs none. Do NOT edit
  `apps/marketer/tests/press-feedback.test.ts`: the routine step now passes it through `pressTo`'s reduced branch.
- If a quoted "current" text does not match what you find (beyond the plan 013-022 edits described above), STOP and
  report instead of improvising.

## Verification

- **Mechanical** (all must exit 0; the kit is typechecked and gated through the three apps):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test` (includes `tests/press-feedback.test.ts`,
    which walks every kit `Pressable`, and `tests/toast-inset.test.ts`, which reads `Toast.tsx`)
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs`. Every test passes,
    including the cart line test (`cart-line-…`) and the "reduced motion" width test.
  - `git diff --stat` lists only the eleven files in "Estimated scope".
  - From the repo root, `grep -rn "pressTo([a-z]*, 1, duration.press" packages/naturecare-ui/src apps/customer/src`
    prints nothing (no kit or customer press releases in 120ms any more).
- **Feel check** (Arabic RTL, phone width 390 and 320; for the customer store run
  `node scripts/customer-store-local.cjs --dist apps/customer/dist` after the export and open the printed URL; on the
  web, slow motion = Chrome DevTools Performance with Screenshots on and CPU 6x slowdown, then step the filmstrip):
  - Tile and routine add button (customer store, and the marketer's «كما يراه الزبون»): press and hold, then release.
    The dip is quick; the release visibly settles back, a little slower than the dip. Tap a tile 8 times fast: it never
    jumps back to full size before dipping again (pressTo retargets from where it is).
  - Routine step: in a «روتيني» card, press a step. The whole row dips to 0.97 like the tile and the add button; it no
    longer dims. The rail number beside it does not move. Under reduced motion it still dips, at once.
  - «أضف الباقة» (marketer home deals, `ComboCard`): dip quick, release settles in 180ms; the in-cart count still pops
    from 0.6 after adding.
  - The other presses, each held and released, then tapped 8 times fast: the customer store's own buttons (`Press`:
    the cart bar, the cart's «فهمت»); the «N تغييرات» bar's «تجاهل»/«مراجعة» and, when leaving with changes,
    «اعتماد والخروج» (marketer or captain preferences); a `ChoiceCards` card (captain payment sheet); the category
    circles (marketer products home). Each dips as before and comes back a little slower than it went down; none ever
    jumps to full size mid-dip. Under reduced motion each still dips and comes back at once.
  - Cart sheet: open it with an item whose price changed (the "تغيّر في السلة" panel). Press «فهمت»: it dips under the
    finger; tapping the empty part of the panel to its right does nothing. Press a line's picture: it dips, then the sheet
    closes and the product opens. Both answer under reduced motion too (instantly).
  - Toast, reduced motion on (DevTools Rendering → `prefers-reduced-motion: reduce`, or the device setting): trigger a
    toast (any action that confirms with a toast in the marketer or captain app). It fades in over about 180ms in place: no drop from
    above, no growth. Tap it: it fades out over about 120ms, never disappears in one frame. Fire three in a row: each
    fades; the stack never jumps. With reduced motion off: the drop-and-fade and the 200ms exit are exactly as before.
  - Product page, reduced motion on: tap the thumbnails one after another, quickly. Each new picture comes in from a
    dim 0.25 to full in about 120ms (no cut, no movement). Reduced motion off: 180ms, as before.
  - Cover cross-fade (marketer «معرض الزبائن» → «تحرير», the «غلاف المعرض» swatches, `showcase-cover-…`): in slow motion,
    tap one swatch, then another within the fade. The first new cover stays under the second as it fades in; the cover
    you started from never reappears. A single tap never shows the new colour at full strength for a frame before it
    fades. Under reduced motion the fade is 120ms and the same holds.
  - Gift disc (marketer cart with a 1+1 product, or the captain's private sale): add the piece that brings the free line.
    In slow motion, the disc is not visible as a small still dot while the line fades in; it appears as it pops from 0.4
    with its overshoot. Add one more piece: the disc pops again from 0.76, fully opaque, as before. Reduced motion on:
    the line and disc are in place at once, fully opaque; the haptic still plays. A line marked «تُزال» (captain) still
    dims its disc to 0.5.
  - Native: on an Android device or emulator, if one is available, repeat the toast, routine step and gift-disc checks;
    say plainly if this could not be tried on a real device or an iPhone.
- **Done when**: the three app suites and the customer journeys pass; every press in Steps 1, 8, 9, 23 and 25-28
  releases with `duration.feedback` (the grep above prints nothing); the routine step dips instead of dimming; the two cart controls dip under the finger; under
  reduced motion the toast fades in and out (no movement) and the product picture fades; a second cover pick never
  flashes the cover before it; the gift disc is never seen at 0.4 before its first pop; and no documented value
  (FreeLine's 0.4 and 0.76, the toast's drop and scale) changed.
