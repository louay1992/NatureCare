# 001 — Move the FlashFrame highlight off the JS thread

- **Status**: TODO
- **Commit**: 3751c34
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 1 file (`apps/captain/src/ui/motion.tsx`), about 15 lines

## Problem

`FlashFrame` highlights the order card the captain was just taken to (a new order, a due follow-up). It animates
`backgroundColor` for 1400 ms with `useNativeDriver: false`, so every frame is computed on the JS thread. It starts right
after a navigation, the moment JavaScript is busiest (the list mounts, data arrives, `Stagger` rows start), so the
highlight is the first thing to stutter on a mid-range Android phone.

```tsx
// apps/captain/src/ui/motion.tsx:440-454 — current
/** A short highlight for the card the captain was taken to (a new order, a due follow-up); nothing when motion is off. */
export function FlashFrame({ on, children }: { on: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(0);
  useEffect(() => {
    if (!on || !motion) return;
    v.setValue(1);
    Animated.timing(v, { toValue: 0, duration: 1400, delay: 250, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [on, motion, v]);
  return (
    <Animated.View style={{ borderRadius: 22, padding: 2, margin: -2, backgroundColor: v.interpolate({ inputRange: [0, 1], outputRange: ["rgba(0,0,0,0)", colors.accent] }) }}>
      {children}
    </Animated.View>
  );
}
```

Its only caller is `apps/captain/src/ui/CaptainApp.tsx:1508` (`<FlashFrame on={flash === item.id}>`).

## Target

The same look and timing, with only `opacity` animated so the native driver can run it on the UI thread:

- A plain wrapper `View` keeps the layout: `borderRadius: 22, padding: 2, margin: -2`.
- Inside it, first (so it sits behind the card), an absolutely positioned `Animated.View` filling the wrapper, with
  `borderRadius: 22`, `backgroundColor: colors.accent`, `pointerEvents: "none"` in the style (the prop form is deprecated) and `opacity: v`.
- The timing is unchanged: from 1 to 0, `duration: 1400`, `delay: 250`, `easing: Easing.out(Easing.quad)`, now with
  `useNativeDriver: native`. The 1400 ms is deliberate: it is a rare, attention-guiding highlight, not UI feedback.
- With motion off, nothing animates and the overlay stays at opacity 0 (as today).

```tsx
// target
export function FlashFrame({ on, children }: { on: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(0);
  useEffect(() => {
    if (!on || !motion) return;
    v.setValue(1);
    Animated.timing(v, { toValue: 0, duration: 1400, delay: 250, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
  }, [on, motion, v]);
  return (
    <View style={{ borderRadius: 22, padding: 2, margin: -2 }}>
      <Animated.View
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 22, backgroundColor: colors.accent, opacity: v, pointerEvents: "none" }}
      />
      {children}
    </View>
  );
}
```

## Repo conventions to follow

- `native` is already defined at `apps/captain/src/ui/motion.tsx:23` (`const native = Platform.OS !== "web";`); use it,
  do not add another.
- `View` and `Animated` are already imported from `react-native` at the top of `motion.tsx`.
- Exemplar of an opacity layer on the native driver in the same file: the pulse ring in the update banner
  (`motion.tsx`, the `Animated.View` with `backgroundColor: colors.accent` and `opacity: pulse.interpolate(...)`, around
  line 410).

## Steps

1. In `apps/captain/src/ui/motion.tsx`, replace the body of `FlashFrame` (lines 441-454) with the target code above.
   Keep the doc comment on line 440 as it is.
2. Change only `useNativeDriver: false` → `useNativeDriver: native`; keep `duration`, `delay` and `easing` exactly.

## Boundaries

- Do NOT touch `CaptainApp.tsx` or any other caller.
- Do NOT change the duration, delay, easing or colour.
- Do NOT add dependencies or convert this component to Reanimated.
- If the code at `motion.tsx:441-454` does not match the excerpt above (drift since 3751c34), STOP and report.

## Verification

- **Mechanical** (from `apps/captain`): `npm run typecheck` and `npm run lint` pass with no new warnings;
  `npm test` passes (143 tests at the time of writing); `npm run export:web` succeeds, then
  `node tests/browser.cjs` passes.
- **Feel check**: open an order from a new-order notification (or any path that sets `flash` to an order id) and confirm:
  - a 2 px accent ring appears around the card and fades out over about 1.4 s, as before;
  - the card's own background covers the accent everywhere except the 2 px ring (no tinted card face);
  - taps on the card work during the fade (the overlay must not catch touches);
  - on a mid-range Android release build, scroll the list while the ring fades: the fade must not stall.
  - With system "Remove animations" on, no ring appears.
- **Done when**: `FlashFrame` animates `opacity` only with `useNativeDriver: native`, and the checks above pass.
