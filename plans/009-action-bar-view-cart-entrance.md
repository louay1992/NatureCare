# 009 — Bring «عرض السلة» into the action bar instead of popping it in

- **Status**: DONE (implemented in this branch; native feel not yet checked on a device)
- **Commit**: 2a82548
- **Severity**: LOW
- **Category**: Missed opportunities (preventing a jarring change)
- **Estimated scope**: 1 file (`apps/marketer/src/live/screens/Product.tsx`), ~10 lines

## Problem

After «أضيفي إلى السلة», the picture flies to the cart (420 ms, `CartFly.tsx`) and «عرض السلة» appears in the action bar
in one frame, pushing the bar taller under her thumb:

```tsx
// Product.tsx:544 — current
{!!purchase.saved && <Button title="عرض السلة" variant="secondary" onPress={openCart} />}
```

## Target

- The secondary button enters with `FadeInDown.duration(200).delay(360).easing(Easing.bezier(0.23, 1, 0.32, 1))`
  starting at `translateY: 6, opacity: 0` (it lands as the flight reaches the cart).
- The action bar's growth is laid out with `LinearTransition.duration(220).easing(Easing.bezier(0.77, 0, 0.175, 1))`.
- Reduced motion: `FadeIn.duration(160)` with no delay and no movement; no layout transition.
- The same for the quick-add sheet's footer button (`Product.tsx:270`) is out of scope (the sheet closes after a save).

## Repo conventions to follow

- Reanimated layout animations with the app's `useReduceMotion()` (already imported in `Product.tsx`); exemplar:
  the option picture's `FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1))` at `Product.tsx:468`.

## Steps

1. Wrap the «عرض السلة» button in `<Animated.View entering={…}>`.
2. Turn the bar's button column into an `Animated.View` with `layout={reduced ? undefined : LinearTransition…}`.

## Boundaries

- Do NOT change the button's words, order or the flight.

## Verification

- **Mechanical**: typecheck, lint, unit tests and the product-details web journey pass.
- **Feel check**: add to cart — the picture flies, and as it lands «عرض السلة» rises 6 dp into place while the bar grows
  smoothly; nothing jumps. Reduce Motion: a short fade.
- **Done when**: the bar never changes height in a single frame after an add.
