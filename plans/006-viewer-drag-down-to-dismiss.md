# 006 — Let her drag the full-screen viewer down to close it

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: MEDIUM
- **Category**: Missed opportunities (gesture seam)
- **Estimated scope**: 1 file (`apps/marketer/src/live/storefront/Gallery.tsx`), ~80 lines

## Problem

The product's full-screen viewer (`MediaViewer`, `apps/marketer/src/live/storefront/Gallery.tsx:472`) grows out of
the picture she tapped (260 ms) and shrinks back on close (200 ms), but it only closes from «إغلاق المعاينة» or
Android's Back. Every photo viewer she knows closes with a downward drag; here the picture does not move under her
finger at all:

```tsx
// Gallery.tsx:472 — current
<Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={close}>
```

## Target

- A vertical drag on the picture (at zoom 1×), the video or the 360° view moves the media with the finger:
  `translateY = drag` (downward 1:1, upward `drag * 0.3`, rubber-band), `scale = 1 - min(0.15, |drag| / screenHeight * 0.5)`.
- The backdrop and the chrome fade with it: backdrop opacity `progress * (1 - min(0.6, |drag| / 400))`.
- Release closes when `drag > 120` or `velocityY > 800` (points/s): the viewer's existing `close()` runs (shrink to the
  card in 200 ms, `Easing.bezier(0.77, 0, 0.175, 1)`) while the drag offset animates to 0 in the same 200 ms, so the
  picture lands exactly on the card. A light haptic fires at that moment.
- Otherwise it springs back: `withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: velocityY })`.
- The panorama sphere keeps its own drag (it looks around in every direction) and closes from ✕ only.
- Reduced motion: the drag still follows the finger (it is her own movement); the close is the existing reduced fade
  (120 ms) and the spring back is `withTiming(0, { duration: 160, easing: Easing.bezier(0.23, 1, 0.32, 1) })`.

## Repo conventions to follow

- Gestures: `react-native-gesture-handler` 3.3 hooks (`usePanGesture`, `GestureDetector`) with Reanimated shared values;
  callbacks are worklets (`"worklet"` first line); JS work goes through `scheduleOnRN` from `react-native-worklets`.
- A React Native `Modal` is its own window: wrap its content in `GestureHandlerRootView style={{ flex: 1 }}`.
- Curves: `EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)`, `EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1)` (already at the
  top of `Gallery.tsx`). Haptics: `useKitHaptics()` from `apps/marketer/src/design/Feedback`.
- Exemplar of the open/close transform: `body` in `MediaViewer` (`useAnimatedStyle` over `progress`).

## Steps

1. In `MediaViewer`, add `const lift = useSharedValue(0)` and pass it to the media (`Viewing`) as `lift`.
2. Add `lift` to the `body` style: `translateY: base + lift.get()` and multiply the scale by
   `1 - Math.min(0.15, Math.abs(lift.get()) / screen.height * 0.5)`; fade the backdrop and the chrome by
   `1 - Math.min(0.6, Math.abs(lift.get()) / 400)`.
3. In `close()`, animate `lift` to 0 with the same 200 ms `EASE_IN_OUT` as `progress`.
4. Build a vertical pan (see plan 008 for the picture, which composes it with zoom and paging): `activeOffsetY [-12, 12]`,
   `failOffsetX [-12, 12]` for video and 360°; `onUpdate` writes `lift`; `onDeactivate` decides close or spring back.
5. Wrap the `Modal` content in `GestureHandlerRootView`.

## Boundaries

- Do NOT change the open/close durations or the viewer's layout.
- Do NOT add the drag to the panorama sphere.
- Do NOT add new dependencies (Gesture Handler is already installed).
- If the code no longer matches the excerpt, STOP and report.

## Verification

- **Mechanical**: `cd apps/marketer && npx tsc --noEmit -p . && npm run lint && npm test` pass;
  `REVIEW_PRODUCT_DETAILS=1 node tests/e2e/web-journey.cjs out/web <dir>` passes.
- **Feel check** (real device, release build): drag a picture down slowly — it follows 1:1 and shrinks a little; let go
  short of the threshold — it springs back without a jump; flick it down — it closes from where it is and lands on the
  card; drag up — it resists. With Reduce Motion on, the close is a fade.
- **Done when**: a downward drag past 120 or a flick closes the viewer onto the same card; anything less returns.
