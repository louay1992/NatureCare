# 002 — Use the kit's ease-out curve instead of the built-in cubic

- **Status**: TODO
- **Commit**: 3751c34
- **Severity**: LOW
- **Category**: Cohesion & tokens
- **Estimated scope**: 2 files, 3 one-line edits plus imports

## Problem

Three captain-app animations use React Native's built-in `Easing.out(Easing.cubic)`. The rest of the app uses the
shared kit's arrival curve `ease.out` = `Easing.bezier(0.16, 1, 0.3, 1)` from `@naturecare/ui`
(`packages/naturecare-ui/src/motion.ts:21`). The built-in cubic starts slower and lands flatter, so these three feel
slightly softer than everything around them.

```tsx
// apps/captain/src/ui/motion.tsx:189 — Stagger (first rows of a list rise in)
Animated.timing(v, { toValue: 1, duration: 220, delay: index * 70, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();

// apps/captain/src/ui/motion.tsx:242 — LongPressMenu (the held card lifts as the menu opens)
Animated.timing(lift, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();

// apps/captain/src/ui/OrderCard.tsx:56 — Turn (the order card's expand chevron)
if (motion) Animated.timing(v, { toValue: open ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
```

## Target

The same three lines with `easing: ease.out`. Durations, delays and drivers stay exactly as they are.

```tsx
easing: ease.out,
```

## Repo conventions to follow

- The kit is imported by name: `import { duration, ease } from "@naturecare/ui";` — exemplar
  `apps/captain/src/ui/ShippingSection.tsx:10` (`import { ease } from "@naturecare/ui";`).
- `ease.out` is a ready easing function (`Easing.bezier(0.16, 1, 0.3, 1)`); pass it as is, do not call it.

## Steps

1. `apps/captain/src/ui/motion.tsx`: add `import { ease } from "@naturecare/ui";` after the existing imports.
2. `apps/captain/src/ui/motion.tsx:189`: replace `easing: Easing.out(Easing.cubic)` with `easing: ease.out`.
3. `apps/captain/src/ui/motion.tsx:242`: replace `easing: Easing.out(Easing.cubic)` with `easing: ease.out`.
4. Keep the `Easing` import in `motion.tsx`: lines 61, 258, 367, 368 and 448 still use it.
5. `apps/captain/src/ui/OrderCard.tsx`: add `import { ease } from "@naturecare/ui";` with the other imports.
6. `apps/captain/src/ui/OrderCard.tsx:56`: replace `easing: Easing.out(Easing.cubic)` with `easing: ease.out`.
7. In `OrderCard.tsx`, search for any other `Easing.` use. If none remains, remove `Easing` from the `react-native`
   import (line 8); otherwise keep it.

## Boundaries

- Do NOT change any other easing in these files: `Easing.linear` (the spinner), `Easing.out(Easing.quad)` (the
  400 ms long-press dip and FlashFrame) and `Easing.inOut(Easing.quad)` (the update pulse) are out of scope.
- Do NOT change durations, delays or `useNativeDriver`.
- Do NOT add dependencies.
- If a cited line does not match the excerpt (drift since 3751c34), STOP and report.

## Verification

- **Mechanical** (from `apps/captain`): `npm run typecheck` and `npm run lint` pass; `npm test` passes;
  `grep -n "Easing.out(Easing.cubic)" src/ui/motion.tsx src/ui/OrderCard.tsx` prints nothing.
- **Feel check** on a device or the web export:
  - open the orders list for the first time in a session: the first rows rise in quickly and settle softly, with no
    visible change in rhythm (still 70 ms apart);
  - tap an order card's chevron repeatedly: it turns crisply both ways and never restarts from zero mid-turn;
  - long-press a card: after the 400 ms dip, the lift into the menu starts fast and lands softly.
- **Done when**: the three lines use `ease.out`, the grep above is empty and the checks pass.
