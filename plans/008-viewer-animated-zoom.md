# 008 — Animate the viewer's zoom: double tap to the tapped point, rubber-band pinch

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: MEDIUM
- **Category**: Easing & duration / physicality (teleporting state)
- **Estimated scope**: 1 file (`apps/marketer/src/live/storefront/Gallery.tsx`, `Zoomable`), rewrite ~90 lines

## Problem

`Zoomable` (`Gallery.tsx:75`) drives zoom with `setState` on every PanResponder move, and a double tap jumps to 2.5×
around the centre in one frame; a pinch stops dead at 1× and 4×:

```tsx
// Gallery.tsx:84 — current
function update(scale: number, x = 0, y = 0) {
  const zoom = clamp(scale, 1, 4);
  ...
  setView(next);
}
// Gallery.tsx:122 — current
update(camera.current.scale === 1 ? 2.5 : 1);
```

## Target

- Shared values `scale`, `x`, `y` on the UI thread; one `GestureDetector` with: a pinch (zoom about its focal point),
  a pan (moves the zoomed picture; at 1× it hands over to paging, plan 007, or to the dismiss drag, plan 006, by axis),
  and a double tap — composed `useSimultaneousGestures(pinch, pan)` raced with the tap.
- Double tap: to 2.5× toward the tapped point (`x = -px * 1.5`, `y = -py * 1.5`, `p` measured from the centre, then
  clamped to the bounds), or back to 1× and centred; `withTiming(…, { duration: 240, easing: Easing.bezier(0.23, 1, 0.32, 1) })`.
- Pinch beyond the range rubber-bands: below 1× `1 - (1 - s) * 0.4`, above 4× `4 + (s - 4) * 0.4`; release springs to the
  range and into bounds: `withSpring(target, { duration: 400, dampingRatio: 1 })`.
- A zoomed picture panned past its edge resists (`overflow * 0.35`) and springs back on release.
- Reduced motion: the double tap and the release land at once (no timing, no spring); the pinch still follows.

## Repo conventions to follow

- Gesture Handler 3.3 hooks (`usePinchGesture`, `usePanGesture`, `useTapGesture({ numberOfTaps: 2 })`,
  `useSimultaneousGestures`, `useExclusiveGestures`, `GestureDetector`); callbacks start with `"worklet"`.
- The picture keeps `pointerEvents="none"` on the image itself (a pressed `<img>` starts the browser's image drag).

## Steps

1. Replace the `PanResponder`, `view` state and `update()` in `Zoomable` with shared values and the composed gesture.
2. Bounds: `boundX = (scale - 1) * width / 2`, `boundY = (scale - 1) * height / 2` (from `onLayout`, kept in a shared value).
3. At 1×, a pan whose `|translationX| > |translationY|` writes the viewer's `page` (plan 007); otherwise it writes `lift` (plan 006).
4. Animated style on the picture: `[{ translateX: x }, { translateY: y }, { scale }]`.

## Boundaries

- Do NOT change `Picture` (loading, error, retry) or the panorama and 360° components.
- If the code no longer matches, STOP and report.

## Verification

- **Mechanical**: typecheck, lint, unit tests and the product-details web journey pass.
- **Feel check** (device): double tap a detail — it grows toward that spot in a quarter second; double tap again —
  it eases back; pinch past 1× — it resists and springs back to 1×; pan a zoomed picture past its edge — it resists and
  returns. Reduce Motion: zoom lands at once.
- **Done when**: no zoom change happens in a single frame (except under Reduce Motion) and nothing calls `setState` per move.

## Implementation notes

- The 1× drag's axis is read from the first `onUpdate` that moves, not from `onActivate`: in a browser the activation
  event carries no translation, so every drag was read as vertical.
- The worklets capture `EASE_OUT`/`EASE_IN_OUT` when the module loads, so those constants sit at the top of
  `Gallery.tsx` (declared below them, the web bundle failed with a temporal-dead-zone error at start).
- `Zoomable` also serves the shipping receipt (`ShippingParts.tsx`) with no viewer around it: there `motion` is omitted
  and the picture only zooms (no paging, no drag-to-close); its `Modal` got its own `GestureHandlerRootView`.
- The zoom buttons sit on a dark pill: a zoomed picture fills the screen behind them and is often light.
