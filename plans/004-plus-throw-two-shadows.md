# 004 — Give the Plus flower two shadows: one under her hand, one on the floor

- **Status**: DONE
- **Commit**: 029b84f (written against 8c6ef6c on main)
- **Severity**: LOW
- **Category**: Physicality (a jarring change)
- **Estimated scope**: 1 file (`PlusPortal.tsx`), about 35 changed lines

## Problem

The floating Plus flower has one ground shadow view that switches between two meanings: the shadow under the flower
while her finger holds it (`lift`), and the shadow on the floor during a scene or a throw (`airborne`, placed by the
ground `v.gy`). One view does both:

```tsx
// apps/marketer/src/live/plus/portal/PlusPortal.tsx:953-966 — current
const shadowStyle = useAnimatedStyle(() => {
  const height = Math.max(0, v.gy.get() - v.y.get());
  const far = Math.min(1, height / 80);
  return {
    opacity: shown.get() * Math.max(lift.get() * 0.9, airborne.get() * (1 - far * 0.6)),
    transform: [
      { translateX: bx.get() + v.x.get() - SHADOW_W / 2 },
      { translateY: by.get() + v.gy.get() + LOGO / 2 - 5 + lift.get() * 3 },
      { scaleX: (1 - far * 0.45) * (1 + lift.get() * 0.2) * (2 - v.scaleY.get()) },
    ],
  };
});
```

```tsx
// PlusPortal.tsx:1039-1043 — current
{/* A soft ground shadow: a wide faint ellipse and a narrow darker core (no blur on Android, so two layers). */}
<Animated.View pointerEvents="none" style={[styles.shadow, shadowStyle]}>
  <View style={[styles.shadowOuter, { backgroundColor: SHADOW_INK }]} />
  <View style={[styles.shadowCore, { backgroundColor: SHADOW_INK }]} />
</Animated.View>
```

This causes two visible jumps:

- **At the release of a throw.** The first flight frame sets the ground to the floor (`v.gy.set(co[4] - fo[1])`,
  `PlusPortal.tsx:314`). `lift` is still about 1, because the put-down fades it over 160 ms. So the dark shadow under
  her finger (about 0.9 opacity) teleports down to the floor, which can be hundreds of dp away.
- **At a catch.** `haltToss` animates the ground back to 0 while the floor shadow is still fading
  (`v.gy.set(fade(0, 160))` and `airborne.set(fade(0, 200))`, `PlusPortal.tsx:525-528`). Together with the lift, the
  shadow sweeps up from the floor through the air to her hand.

## Target

Two shadow views with the same look (`styles.shadow`, `shadowOuter`, `shadowCore`, `SHADOW_INK`), each with one meaning:

- **Hand shadow:** follows the flower itself (`by + v.y`, never `v.gy`). Opacity is `shown × lift × 0.9`, so it fades
  where the flower is when she puts it down or throws it.
- **Floor shadow:** stays on the ground (`by + v.gy`). Opacity is `shown × airborne × (1 − far × 0.6)`, so it fades in
  and out on the floor.
- **At a catch,** the floor shadow keeps its ground until it has faded (200 ms), then the ground resets to 0 instantly.
  It never moves while visible.
- **Unchanged:** a normal long-press/drag looks exactly as today (only the hand shadow, same values), and so does a
  scene (only the floor shadow, same values). Both views overlap only where one fades out and the other fades in.

## Repo conventions to follow

- An animated style reads its shared values itself, never through a helper; `apps/marketer/tests/worklets.test.ts`
  guards this ("an animated style reads its shared values itself").
- Timing configs in this file use `EASE_OUT` and `reduceMotion: NEVER` for throw motion (`const NEVER = ReduceMotion.Never;`,
  `PlusPortal.tsx:73`). Exemplar: `airborne.set(withTiming(1, { duration: 120, easing: EASE_OUT, reduceMotion: NEVER }));`
  in `startToss`.
- The shadow is a pair of plain `View`s (no blur, no animated elevation). Keep that.

## Steps

1. **Replace the style.** Replace the whole `shadowStyle` block (`PlusPortal.tsx:950-966`, including the three comment
   lines above it) with:

   ```tsx
   // Two shadows, each with one meaning (audit, 6 December 2026), so neither ever jumps or sweeps through the air:
   // - the one under her hand follows the flower and fades where it is when she puts it down or throws it;
   // - the floor shadow stays on the ground (the step a tour lands on, the floor of a throw), shrinks and fades as the
   //   flower rises, and is darkest as it lands.
   // Each is a soft dark ellipse whose opacity and scale move (never an animated elevation).
   const handShadowStyle = useAnimatedStyle(() => ({
     opacity: shown.get() * lift.get() * 0.9,
     transform: [
       { translateX: bx.get() + v.x.get() - SHADOW_W / 2 },
       { translateY: by.get() + v.y.get() + LOGO / 2 - 5 + lift.get() * 3 },
       { scaleX: (1 + lift.get() * 0.2) * (2 - v.scaleY.get()) },
     ],
   }));
   const floorShadowStyle = useAnimatedStyle(() => {
     const height = Math.max(0, v.gy.get() - v.y.get());
     const far = Math.min(1, height / 80);
     return {
       opacity: shown.get() * airborne.get() * (1 - far * 0.6),
       transform: [
         { translateX: bx.get() + v.x.get() - SHADOW_W / 2 },
         { translateY: by.get() + v.gy.get() + LOGO / 2 - 5 },
         { scaleX: (1 - far * 0.45) * (2 - v.scaleY.get()) },
       ],
     };
   });
   ```

2. **Replace the view.** Replace the single shadow view (`PlusPortal.tsx:1039-1043`) with two views. The floor shadow
   comes first, so it is drawn under the hand shadow:

   ```tsx
   {/* Two soft shadows, each a wide faint ellipse and a narrow darker core (no blur on Android): the floor's, then the
       one under her hand. */}
   <Animated.View pointerEvents="none" style={[styles.shadow, floorShadowStyle]}>
     <View style={[styles.shadowOuter, { backgroundColor: SHADOW_INK }]} />
     <View style={[styles.shadowCore, { backgroundColor: SHADOW_INK }]} />
   </Animated.View>
   <Animated.View pointerEvents="none" style={[styles.shadow, handShadowStyle]}>
     <View style={[styles.shadowOuter, { backgroundColor: SHADOW_INK }]} />
     <View style={[styles.shadowCore, { backgroundColor: SHADOW_INK }]} />
   </Animated.View>
   ```

3. **Keep the floor shadow on the floor at a catch.** In `haltToss`, inside its `scheduleOnUI` worklet
   (`PlusPortal.tsx:525`), the line is:

   ```tsx
   v.scaleX.set(fade(1, 140)); v.scaleY.set(fade(1, 140)); v.gy.set(fade(0, 160));
   ```

   Change it to:

   ```tsx
   // The floor shadow fades where it lies (airborne, 200 ms), and only then does its ground come back under the flower.
   v.scaleX.set(fade(1, 140)); v.scaleY.set(fade(1, 140)); v.gy.set(instant ? 0 : withDelay(200, withTiming(0, { duration: 0, reduceMotion: NEVER })));
   ```

   Then add `withDelay` to the `react-native-reanimated` import (`PlusPortal.tsx:37-40`), keeping the list's order:
   `… withDelay, withSequence, withTiming, …`.

4. **Update the comment** on `airborne` (`PlusPortal.tsx:228`) from
   `/** 1 while a scene plays: the ground shadow exists only then (and while she lifts it). */` to
   `/** 1 while a scene or a throw plays: the floor shadow exists only then (the hand shadow follows \`lift\`). */`.

5. **Check for other uses.** Run `grep -n "shadowStyle" apps/marketer/src`. No match may remain outside the two new
   names.

## Boundaries

- Do NOT change `styles.shadow`, `styles.shadowOuter`, `styles.shadowCore`, `SHADOW_W` or `SHADOW_INK`.
- Do NOT change how `airborne`, `lift` or `v.gy` are animated anywhere else: scenes, `startToss`, `tossDone`,
  `stopToss`, `liftUp` and `putDown` stay as they are. The only timing change is step 3.
- Do NOT add a blur, an elevation or a new dependency.
- If a quoted line does not match what you find (drift since 8c6ef6c), STOP and report instead of improvising.
- If plan 003 has already been applied, the line numbers in `step` and `haltToss` have moved, but the quoted lines are
  unchanged. Match on the quoted text.

## Verification

- **Mechanical** (in `apps/marketer`):
  - `npm test`: all pass, including `worklets.test.ts` and `portal-touch.test.ts`.
  - `npx tsc --noEmit`: exit 0.
  - `npx eslint src`: 0 errors.
- **Web journey:**
  - `REVIEW_PORTAL=1 VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 BROWSER_BINARY=/opt/pw-browsers/chromium node tests/e2e/web-journey.cjs dist out/shots/review-portal`
    passes.
  - So does the `PORTAL_TOUR=toss` variant, which writes a frame-by-frame screencast of a throw and then a catch.
- **Feel check** (step through the `PORTAL_TOUR=toss` frames, then a phone):
  - **At the release:** the shadow under the flower travels with the flying flower and fades within about 160 ms. A
    separate shadow fades in on the floor under it (about 120 ms). No frame shows a dark shadow jumping from the hand
    to the floor.
  - **At a catch mid-air:** the floor shadow fades where it lies (200 ms) while a new shadow grows under the held
    flower. No frame shows a shadow moving upward through the air.
  - **A plain long-press and drag** looks identical to before: one shadow under the flower, the same darkness and width.
  - **A scene hop** (for example, play «قفزة» from the preview tools) looks identical to before.
- **Done when**: the checks pass, and the two screencast moments above show no shadow travelling between the hand and
  the floor.
