# 028 — Screen transitions in the kit: an exit for swapped screens, no replay on a kind change, one curve, and a Back lean

- **Status**: DONE
- **Commit**: —
- **Severity**: HIGH
- **Category**: 3. Physicality (enter and exit) + 4. Interruptibility + 7. Cohesion & tokens
- **Estimated scope**: 4 files.
  - `packages/naturecare-ui/src/ScreenTransition.tsx`: about 15 lines.
  - New `packages/naturecare-ui/src/ScreenSwap.tsx`: about 95 lines.
  - `packages/naturecare-ui/src/index.ts`: 1 line.
  - `apps/marketer/tests/kit-brand-motion.test.ts`: about 30 lines added.
- **Tests first**: yes, in `apps/marketer/tests/`. Probity does not guard it, but write the tests red first.
- **UI only**: yes.

## Run order

- **After 026.** It adds tests to the file 026 creates. It does not touch `AnimatedLogo.tsx`.
- **Before 029 and 032.** 029 adopts `ScreenSwap` and relies on the kind fix. 032 uses `leanBack`.
- No earlier plan (001–025) edits `ScreenTransition.tsx`. Plan 022 lists the kit files it changed, and this is not one.
- 29 files render `<ScreenTransition` at `d6d0f8e6` (`grep -rln "<ScreenTransition" apps packages --include=*.tsx`). This plan changes three things for them:
  - a kind change under the same key no longer replays;
  - the curves are read from `curve`;
  - one new kind is available.
- Nothing else changes for those callers. They are:
  - marketer (25): `apps/marketer/src/live/Shell.tsx`, `apps/marketer/src/live/TabPane.tsx`, `apps/marketer/src/live/invest/InvestRoot.tsx`, `apps/marketer/src/live/storefront/TeamAnnouncement.tsx`, `apps/marketer/src/live/storefront/TeamChat.tsx`, `apps/marketer/src/live/storefront/TeamChatOrders.tsx`, `apps/marketer/src/live/updates/SupervisorUpdateStatus.tsx`, and in `apps/marketer/src/live/supervisor/`: `AccountTab.tsx`, `BandPicker.tsx`, `EarningsScreen.tsx`, `FollowOrder.tsx`, `MemberScreen.tsx`, `MemberTimeline.tsx`, `PricingReview.tsx`, `PricingSheet.tsx`, `PricingTools.tsx`, `StatementScreen.tsx`, `StrategyPicker.tsx`, `SupervisorApp.tsx`, `TeamActions.tsx`, `TeamBoard.tsx`, `TeamPicker.tsx`, `TeamRecords.tsx`, `TransferOrders.tsx`, `tabs.tsx`;
  - captain (2): `apps/captain/src/ui/ShippingSheet.tsx` and the review gallery `apps/captain/src/review/KitGallery.tsx`;
  - customer (1): `apps/customer/App.tsx` (the `Router`, replaced by `ScreenSwap` in 029);
  - kit (1): `packages/naturecare-ui/src/Preferences.tsx`.
- `apps/marketer/src/live/layerMotion.ts` and `apps/marketer/src/live/web/enteringCleanup.ts` name `ScreenTransition` in comments only.

## Problem

All verified at `d6d0f8e6`.

**1. There are no exits.** The file's own header promises them, and the quality standard asks for «الدخول والخروج سلسان ومترابطان» (`docs/design-quality-standard.ar.md` §3).

```tsx
// packages/naturecare-ui/src/ScreenTransition.tsx:1-2 — current
// Screen and section entrances, chosen by destination (development plan §8, owner reference). In right-to-left,
// going forward enters from the left edge and going back from the right. Exits are shorter than entrances.
```

- The component only animates the view that enters.
- Every caller's previous screen unmounts in one frame. On the web, `forward`, `back`, `expand`, `rise` and `pop` start at opacity 0:

```tsx
// ScreenTransition.tsx:27-31 — current
// A fade in the browser starts from 0.3, not 0: the screen it replaces disappears at once (display: none), and from 0
// its first frames were an empty ivory page for 40-80 ms, a flicker instead of a crossfade.
const from: Record<TransitionKind, ViewStyle> = {
  forward: { opacity: 0, transform: [{ translateX: -28 }] },
  back: { opacity: 0, transform: [{ translateX: 28 }] },
```

- In the customer store (web first, `forward`/`back`), each push shows 40–80 ms of empty page before the new screen.

**2. A kind change under the same key replays the entrance on the phone.** `delay` is read but missing from the deps:

```tsx
// ScreenTransition.tsx:90 — current
  }, [transitionKey, kind, reduced, t, ms]); // eslint-disable-line react-hooks/exhaustive-deps
```

- The customer's `Router` (`apps/customer/App.tsx`) keeps `transitionKey="store"` while `direction` flips. After Back, `direction` is `back`, and the first search keystroke makes it `forward` (`apps/customer/App.tsx:57-59`).
- So the whole store slides in again. The same applies to any caller that derives `kind` from state.

**3. The CSS curves are retyped.** `packages/naturecare-ui/src/motion.ts:29-31` says «Never retype them in a component».

```tsx
// ScreenTransition.tsx:60-61 — current
const bezier = (points: readonly number[]) => `cubic-bezier(${points.join(",")})`;
const CSS_EASE = { out: bezier([0.16, 1, 0.3, 1]), pop: bezier([0.34, 1.56, 0.64, 1]) };
```

**4. There is no Back lean.** `leanIn` leans in from the left (forward) and has no mirror.
- The marketer's «تلاشي» Back to a tab therefore plays a plain fade with no direction (`apps/marketer/src/live/layerMotion.ts:79`).
- Meanwhile a Back to a layer leans from the right (`LEAN_IN_BACK`, `apps/marketer/src/live/Shell.tsx:1770`, played for `layerEntrance`'s `leanBack` at line 1795).
- Plan 032 needs the mirror.

## Target

| What | Target | Source |
| --- | --- | --- |
| `ScreenSwap` (new) | Keeps the replaced screen (same instance, by key) drawn **under** the new one for `duration.exit` (200 ms), fading 1 → 0 and stepping aside on `ease.out`, then unmounts. The new screen enters through `ScreenTransition` with `kind` | quality standard §3; motion map §1 |
| Exit shift | `EXIT_SHIFT`: forward **+14** px (toward the reading start, right), back **−14**, slideIn +14, leanIn +6, leanBack −6, others 0 (opacity only) | half the entrance, the other way (RTL hand-mirrored) |
| Leaving screen | `pointerEvents="none"`, hidden from screen readers | — |
| Coming back within the exit (A → B → A in under 200 ms) | A is a **new** layer that plays its entrance (`kind`); the leaving A is dropped and B leaves. Each showing has its own generation key (`A#0`, `B#1`, `A#2`), so the layer that was leaving is never turned back into the shown one (that reused instance would keep its half-faded native exit values and snap with no entrance) | — |
| Reduced motion | an instant swap: no exit layer (as the kit's entrances: shown at once) | captain `tests/browser.cjs:968`; standard §3 |
| Web exit | a CSS animation (compositor-only opacity and transform), `animation-fill-mode: forwards`, curve from `curve.out` | `ScreenTransition` web rule |
| Kind change, same key | no replay; deps `[transitionKey, reduced, t, ms, delay]` | — |
| CSS curves | `bezier(curve.out)`, `bezier(curve.pop)` | `packages/naturecare-ui/src/motion.ts:29-31` |
| `leanBack` | from opacity 0, `translateX +12` → 0 (from the right), `ease.out` | mirror of `leanIn` |

## Repo conventions to follow

- **Web entrances:** `StyleSheet.create` with `animationKeyframes` written through `cssStep` (`packages/naturecare-ui/src/cssStep.ts`, pinned by `apps/marketer/tests/kit-css-step.test.ts`).
- **Derived state during render:** the `last`/`setLast` idiom in `apps/customer/App.tsx:55-60`.
- **RTL:** mirrored by hand; the reading start is the right edge. No `I18nManager`.
- **Kit motion:** core `Animated` with the native driver.

## Steps

### A. Tests first

1. Append to `apps/marketer/tests/kit-brand-motion.test.ts`:

   ```ts
   test("screen entrances: one curve, no replay on a kind change, and a Back lean", () => {
     const st = kit("ScreenTransition.tsx");
     assert.match(st, /const CSS_EASE = \{ out: bezier\(curve\.out\), pop: bezier\(curve\.pop\) \};/);
     assert.match(st, /\}, \[transitionKey, reduced, t, ms, delay\]\); \/\/ eslint-disable-line/);
     assert.match(st, /leanBack: \{ opacity: 0, transform: \[\{ translateX: 12 \}\] \},/);
     assert.match(st, /kind === "leanBack" \? \[\{ translateX: t\.interpolate\(\{ inputRange: \[0, 1\], outputRange: \[12, 0\] \}\) \}\]/);
   });

   test("a swapped screen leaves: it steps half the entrance the other way and fades on the exit token", () => {
     const swap = kit("ScreenSwap.tsx");
     assert.match(swap, /export const EXIT_SHIFT: Record<TransitionKind, number> = \{ forward: 14, back: -14, slideIn: 14, leanIn: 6, leanBack: -6,/);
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
   ```

2. Run `cd apps/marketer && node --experimental-strip-types --test tests/kit-brand-motion.test.ts`. The two new tests FAIL: there is no `curve` import and no `ScreenSwap.tsx`.

### B. `packages/naturecare-ui/src/ScreenTransition.tsx`

3. Header, lines 1-2. Replace them (quoted in Problem 1) with:

   ```tsx
   // Screen and section entrances, chosen by destination (development plan §8, owner reference). In right-to-left,
   // going forward enters from the left edge and going back from the right. Exits are shorter than entrances: a whole
   // screen that is replaced leaves through ScreenSwap (./ScreenSwap), which keeps it under the new one for duration.exit.
   ```

4. Line 9 (inside the header list). Replace

   ```tsx
   //   leanIn / slideIn / riseIn : a screen opened over one that disappears at once: from 30 %, leaning 12 px or sliding
   ```

   with

   ```tsx
   //   leanBack       : Back to a screen that was uncovered: from nothing, leaning 12 px in from the right (leanIn's mirror)
   //   leanIn / slideIn / riseIn : a screen opened over one that disappears at once: from 30 %, leaning 12 px or sliding
   ```

5. Line 21: replace `import { duration, ease, native } from "./motion";` with `import { curve, duration, ease, native } from "./motion";`.
6. Line 24: replace

   ```tsx
   export type TransitionKind = "forward" | "back" | "fade" | "expand" | "rise" | "pop" | "reveal" | "leanIn" | "slideIn" | "riseIn";
   ```

   with

   ```tsx
   export type TransitionKind = "forward" | "back" | "fade" | "expand" | "rise" | "pop" | "reveal" | "leanIn" | "leanBack" | "slideIn" | "riseIn";
   ```

7. In `from`, directly after `  leanIn: { opacity: 0.3, transform: [{ translateX: -12 }] },` insert `  leanBack: { opacity: 0, transform: [{ translateX: 12 }] },`.
8. In `to`, directly after `  leanIn: { opacity: 1, transform: [{ translateX: 0 }] },` insert `  leanBack: { opacity: 1, transform: [{ translateX: 0 }] },`.
9. Line 61: replace `const CSS_EASE = { out: bezier([0.16, 1, 0.3, 1]), pop: bezier([0.34, 1.56, 0.64, 1]) };` with

   ```tsx
   const CSS_EASE = { out: bezier(curve.out), pop: bezier(curve.pop) };
   ```

10. Line 90: replace

    ```tsx
      }, [transitionKey, kind, reduced, t, ms]); // eslint-disable-line react-hooks/exhaustive-deps
    ```

    with

    ```tsx
      // Only a new key (or the reduced setting) replays the entrance: a kind that changes under the same key (a direction
      // worked out again after a filter) must not slide the whole screen in again.
      }, [transitionKey, reduced, t, ms, delay]); // eslint-disable-line react-hooks/exhaustive-deps
    ```

11. In the native transform chain, directly after the line

    ```tsx
        : kind === "leanIn" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }]
    ```

    insert

    ```tsx
        : kind === "leanBack" ? [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }]
    ```

    The opacity line stays as it is: `leanBack` starts from 0, like `reveal`.

### C. New `packages/naturecare-ui/src/ScreenSwap.tsx`

12. Create the file with this content:

```tsx
// A swap of whole screens with an exit (docs/motion-map.ar.md §1): the screen being replaced stays drawn under the new
// one for duration.exit while it fades and steps aside the other way of the entrance, then unmounts. In right-to-left,
// going forward the new screen enters from the left (ScreenTransition) and the old one steps 14 px to the right, toward
// the reading start it came from; going back, the old one steps 14 px to the left. The leaving screen is the same
// instance (kept by its key), so it is drawn exactly as it was, keeps its scroll, takes no touch and is hidden from
// screen readers. On the web the exit is a CSS animation (compositor-only), so a heavy screen mounting at the same
// moment does not stutter it. Reduced motion (system or app): an instant swap with no exit, as the entrances.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { cssStep } from "./cssStep";
import { curve, duration, ease, native } from "./motion";
import { ScreenTransition, type TransitionKind } from "./ScreenTransition";
import { useReduceMotion } from "./theme";

const web = Platform.OS === "web";

/** How far the leaving screen steps aside (px), by the kind of the move that replaces it: half the entrance, the other
 *  way. A kind with no direction only fades. */
export const EXIT_SHIFT: Record<TransitionKind, number> = { forward: 14, back: -14, slideIn: 14, leanIn: 6, leanBack: -6,
  fade: 0, expand: 0, rise: 0, pop: 0, reveal: 0, riseIn: 0 };
// One CSS exit per distance. react-native-web compiles animationKeyframes only through StyleSheet.create.
const webExits = web ? StyleSheet.create(Object.fromEntries([...new Set(Object.values(EXIT_SHIFT))].map((x) => [String(x), {
  animationKeyframes: [{ from: cssStep({ opacity: 1, transform: [{ translateX: 0 }] }), to: cssStep({ opacity: 0, transform: [{ translateX: x }] }) }],
  animationDuration: duration.exit + "ms", animationTimingFunction: `cubic-bezier(${curve.out.join(",")})`, animationFillMode: "forwards",
} as ViewStyle])) as Record<string, ViewStyle>) : null;

type Leaving = { key: string; node: ReactNode; kind: TransitionKind };

export function ScreenSwap({ screenKey, kind = "fade", initial = true, children, style, testID }: {
  /** The screen's identity: a new key swaps screens. */
  screenKey: string;
  /** How the new screen enters (ScreenTransition), and so which way the old one steps aside. Read when the key changes. */
  kind?: TransitionKind;
  /** Play the first screen's entrance when the swap first mounts. Every later screen enters. */
  initial?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const reduced = useReduceMotion();
  // The children as last committed, so the leaving screen is drawn exactly as it was on screen.
  const latest = useRef<ReactNode>(children);
  useEffect(() => { latest.current = children; });
  // Each showing of a screen is a generation (A#0, B#1, A#2…): coming back to A while A is still leaving mounts a new A
  // that enters, instead of reusing the leaving instance, whose native exit values would stay half-faded.
  const first = useRef(`${screenKey}#0`).current;
  const [shown, setShown] = useState({ key: screenKey, gen: 0 });
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  if (shown.key !== screenKey) {
    setShown({ key: screenKey, gen: shown.gen + 1 });
    setLeaving(reduced ? null : { key: `${shown.key}#${shown.gen}`, node: latest.current, kind });
  }
  const id = `${shown.key}#${shown.gen}`;
  const done = useRef((key: string) => setLeaving((l) => (l?.key === key ? null : l))).current;
  // The leaving screen first, so the new one is drawn over it.
  return (
    <Animated.View testID={testID} style={[{ flex: 1 }, style]}>
      {leaving && leaving.key !== id
        ? <Layer key={leaving.key} kind={leaving.kind} leaving={leaving} done={done} initial={leaving.key === first ? initial : true}>{leaving.node}</Layer>
        : null}
      <Layer key={id} kind={kind} initial={id === first ? initial : true}>{children}</Layer>
    </Animated.View>
  );
}

/** One screen: the same element whether it is on screen or leaving, so React keeps the instance when it starts leaving. */
function Layer({ kind, leaving, done, initial, children }: {
  kind: TransitionKind; leaving?: Leaving; done?: (key: string) => void; initial: boolean; children: ReactNode;
}) {
  // The kind it entered with stays, so a layer that starts leaving does not replay its entrance.
  const [enter] = useState(kind);
  const out = useRef(new Animated.Value(0)).current;
  const shift = leaving ? EXIT_SHIFT[leaving.kind] : 0;
  const key = leaving?.key;
  useEffect(() => {
    if (!key) return;
    if (web) { const timer = setTimeout(() => done?.(key), duration.exit + 50); return () => clearTimeout(timer); }
    out.setValue(0);
    const run = Animated.timing(out, { toValue: 1, duration: duration.exit, easing: ease.out, useNativeDriver: native });
    run.start(({ finished }) => { if (finished) done?.(key); });
    return () => run.stop();
  }, [key, out, done]);
  const exit = !leaving ? { flex: 1 }
    : web ? [StyleSheet.absoluteFill, webExits?.[String(shift)]]
    : [StyleSheet.absoluteFill, { opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ translateX: out.interpolate({ inputRange: [0, 1], outputRange: [0, shift] }) }] }];
  return (
    <Animated.View style={exit as StyleProp<ViewStyle>} pointerEvents={leaving ? "none" : "auto"}
      importantForAccessibility={leaving ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!!leaving}>
      <ScreenTransition kind={enter} transitionKey={0} initial={initial}>{children}</ScreenTransition>
    </Animated.View>
  );
}
```

### D. `packages/naturecare-ui/src/index.ts`

13. Directly after line 23 (`export { ScreenTransition } from "./ScreenTransition";`), insert:

    ```tsx
    export { EXIT_SHIFT, ScreenSwap } from "./ScreenSwap";
    ```

### E. Check

14. Run the test of step 2: all pass. Then run:
    - `cd apps/marketer && npm test`
    - `cd apps/marketer && npx tsc --noEmit -p .`
    - `cd apps/captain && npx tsc --noEmit -p .`
    - `cd apps/customer && npx tsc --noEmit -p . && npm test`
15. Marketer browser shell journey, if the browser is available:
    - Run `node apps/marketer/tests/e2e/apple-shell.cjs` with and without `REDUCED_MOTION=1`.
    - The checks at lines 381 and 404 still hold: nothing moves under reduced motion, and the list returns from the right.

## Boundaries

- Do NOT change any caller here: 029 adopts `ScreenSwap` in the customer app and 032 adopts `leanBack` in the marketer app.
- Do NOT change the existing kinds' values, the 0.3 web starts, `initial`, `delay` or the web settle logic.
- Reduced motion stays instant for screens. Do NOT add a fade under reduced motion: `apps/captain/tests/browser.cjs:968` requires opacity 1 and x 0 for every frame.
- No Reanimated in the kit files touched here. No new dependency.
- If a quoted text does not match, STOP and report.

## Verification

- **Mechanical**:
  - The new tests pass, as do the marketer `npm test` and the three `tsc` runs.
  - `grep -n "bezier(\[" packages/naturecare-ui/src/ScreenTransition.tsx` prints nothing.
- **Feel check** (after 029, customer store on the web at 390 px):
  - Open a product. The store fades and steps 14 px right while the product slides in from the left. There is no ivory flash between them.
  - Back: the product fades and steps 14 px left while the store slides in from the right.
  - Rapid taps (open a product, Back, open another within half a second): no doubled screens, no stuck half-faded layer, and the last screen ends fully opaque and touchable.
  - A → B → A inside 200 ms (open a product and press Back at once): the store comes back **with its entrance from the right**, not as a snap to full opacity; the product leaves under it.
  - DevTools Animations at 10%: the exit is 200 ms on `cubic-bezier(0.16,1,0.3,1)`.
  - Reduced motion: the screens swap at once and nothing is left under them.
- **Device checks not run here**:
  - Android mid-range: a push into a heavy product page keeps 60 fps during the 200 ms exit (native driver).
  - iPhone: VoiceOver never focuses the leaving screen.
- **Done when**: the kit has `ScreenSwap` with a 200 ms exit, `leanBack`, the curves come from `curve`, and a kind change under one key no longer replays.
