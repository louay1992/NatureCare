# 018 — Time the captain's add-to-cart flight on the kit clock, make its cart pulse interruptible, and keep card press feedback under reduced motion

- **Status**: DONE
- **Commit**: dc48f0a8
- **Severity**: MEDIUM
- **Category**: 2. Easing & duration + 6. Accessibility + 4. Interruptibility
- **Estimated scope**: 1 file (`apps/captain/src/ui/PrivateSale.tsx`), about 40 changed lines. No kit file changes, no
  change to `apps/captain/src/ui/CaptainApp.tsx`.

## Problem

The captain's private sale («بيع خاص») is used occasionally: he taps a product card in the gallery, a thumbnail flies
from the card to the floating cart, and the cart icon pulses. Four things in that journey are wrong.

**(a) EO-5: the flight is long, hand-timed, and ends in a hard cut.** The thumbnail flies for 500ms on React Native's
built-in `Easing.inOut(Easing.cubic)` (not a kit token), shrinks to 30% and is then unmounted at full opacity, so a
small opaque square vanishes in one frame next to the cart icon.

```tsx
// apps/captain/src/ui/PrivateSale.tsx:287-293 — current
/** A thumbnail flies along an arc from where it was tapped to a target, then disappears (500 ms, scale to 0.3). */
export function Flight({ from, to, image, label, onEnd }: { from: Rect; to: Rect; image?: string | null; label: string; onEnd: () => void }) {
  const { colors } = useTheme();
  const t = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }).start(() => onEnd());
  }, [t, onEnd]);
```

```tsx
// apps/captain/src/ui/PrivateSale.tsx:301-319 — current
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: size,
        height: size,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: colors.soft,
        zIndex: 1000,
        elevation: 12,
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [sx, ex] }) },
          { translateY: t.interpolate({ inputRange: [0, 0.45, 1], outputRange: [sy, Math.min(sy, ey) - lift, ey] }) },
          { scale: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [1, 1.05, 0.3] }) },
        ],
      }}
    >
```

The flight is also not interruptible. `onEnd` is a new arrow on every render of the parent
(`apps/captain/src/ui/CaptainApp.tsx:3223` — `onEnd={() => setFlight(null)}`), and it is a dependency of the effect, so
any re-render of `CaptainApp` while the thumbnail is in the air re-runs the effect. Starting a new `Animated.timing` on
`t` stops the running one (`react-native/Libraries/Animated/nodes/AnimatedValue.js:261-263`), and the stopped run's
callback `() => onEnd()` ignores `finished`, so it calls `setFlight(null)` and the thumbnail disappears mid-air. The
same happens on a quick second tap: `CaptainApp` remounts `Flight` with a new `key`
(`CaptainApp.tsx:1482`, `key: Date.now()`), unmounting the old one detaches `t`, which stops its timing
(`AnimatedValue.js:114-120`), and the old callback then clears the *new* flight.

**(b) INT-2: the cart pulse is timed for the old flight and stacks on rapid adds.** It waits 480ms (the old 500ms
flight) inside the timing's `delay`, and each count increase starts another sequence with nothing stopping the last:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:253-264 — current
  const { colors, s } = useTheme();
  const pulse = useAnimatedValue(1);
  const motion = useMotion();
  const last = useRef(count);
  useEffect(() => {
    if (count > last.current && motion)
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.18, duration: 120, delay: 480, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        Animated.spring(pulse, { toValue: 1, useNativeDriver: native, speed: 18, bounciness: 10 }),
      ]).start();
    last.current = count;
  }, [count, motion, pulse]);
```

Once the flight is 320ms, a 480ms wait makes the cart swell 160ms after the thumbnail has gone. Moving the wait into
`Animated.delay` (so the delay is a separate step of the sequence) needs the running sequence kept and stopped:
`Animated.delay` runs on its own internal value, so starting a new sequence on `pulse` no longer stops an old one that
is still waiting, and two sequences would then fight over the icon.

**(c) A11Y-3: a product card gives no press feedback at all under reduced motion.** The dip is skipped when motion is
off, and the release is a bouncy spring:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:184-185 — current
        onPressIn={() => motion && Animated.spring(press, { toValue: 0.95, useNativeDriver: native, speed: 40, bounciness: 0 }).start()}
        onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: native, speed: 20, bounciness: 8 }).start()}
```

The kit's `pressTo` exists for exactly this; its doc comment records the decision:

```ts
// packages/naturecare-ui/src/motion.ts:30-41 — the kit helper (not edited)
/**
 * The kit's press dip on an Animated.Value (a scale): eased toward `toValue` over `ms` on the native driver, or, under
 * Reduce Motion, set at once. Reduce Motion asks for no movement, not for no answer: the controls that once skipped
 * their dip when it was on (`if (!reduced) Animated.timing(...)`) showed nothing at all under the finger, so a marketer
 * with it on could not tell that the copy button, a +/- or a payment card had taken her touch (review, 7 December
 * 2026). The instant step is the same press state as a `pressed ? 0.96 : 1` style, the house idiom elsewhere in the
 * kit, and the release lands the same way.
 */
export function pressTo(value: Animated.Value, toValue: number, ms: number, reduced: boolean) {
  if (reduced) { value.stopAnimation(); value.setValue(toValue); return; }
  Animated.timing(value, { toValue, duration: ms, easing: ease.out, useNativeDriver: native }).start();
}
```

**(d) A11Y-7: removing a delivered order animates the list layout even with reduced motion.** `PrivateCard` already
skips its exit under reduced motion (`PrivateSale.tsx:679-682` calls `onGone()` at once), but `drop` then schedules a
300ms layout animation regardless, so the cards below slide up into the gap:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:579-582 — current
  const drop = (id: string) => {
    if (Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.create(300, "easeInEaseOut", "opacity"));
    setRows((current) => current.filter((r) => r.o.id !== id));
  };
```

(`motion` is already in scope there: `PrivateSale.tsx:556` — `const motion = useMotion();`.)

The file header documents the old timing and must follow the change:

```tsx
// apps/captain/src/ui/PrivateSale.tsx:1-4 — current
// Captain private sales: the "+" gallery, the cart, the "my private orders" section and "my private profits".
// Motion follows the references: add-to-cart arc 500 ms with a badge pulse (Motion UI 6 / Opus Motion), the order
// jumping from the cart into the new section (arc + spring settle), and a 400 ms exit when it is delivered
// (Motion UI 3/7B); everything is instant with reduced motion.
```

## Target

| Moment | What he sees | Values |
| --- | --- | --- |
| Finger down on a product card | The card dips to 95%. | `pressTo(press, 0.95, duration.press, !motion)`: 120ms, `ease.out` = `bezier(0.16, 1, 0.3, 1)`, native driver. |
| Finger up | The card returns to 100%. | `pressTo(press, 1, duration.feedback, !motion)`: 180ms, `ease.out` (presses go down in 120ms and come back in 180ms, as plan 023 settles for the kit). |
| Press under reduced motion | The card is at 95% while the finger is down and 100% after, with no tween. | `pressTo(..., true)`: `stopAnimation()` + `setValue`. |
| Add to cart | The thumbnail flies the same arc as today (lift peak at 45% of the way, scale 1 → 1.05 at 20% → 0.3 at the end) and fades out over the last 30% of the flight, so it melts into the cart icon instead of cutting off. | `Animated.timing(t, { toValue: 1, duration: duration.screen /* 320 */, easing: ease.inOut /* bezier(0.65, 0, 0.35, 1) */, useNativeDriver: native })`; opacity `t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] })`. |
| The thumbnail reaches the cart | The cart icon swells to 118% and springs back with the captain app's bounce (unchanged spring). | `Animated.sequence([Animated.delay(FLIGHT_MS /* 320 */), Animated.timing(pulse, { toValue: 1.18, duration: duration.press /* 120 */, easing: ease.out, useNativeDriver: native }), Animated.spring(pulse, { toValue: 1, useNativeDriver: native, speed: 18, bounciness: 10 })])`. The delay counts from the count increase, which happens one or two frames before the flight starts (`CaptainApp.tsx:1471-1482` measures twice first), so the swell starts as the thumbnail finishes fading, as the old 480/500 pairing did. |
| Rapid adds (several taps in a second) | The newest thumbnail always completes its flight; a parent re-render never cuts a flight short. The icon never jitters between two pulses: each add stops the running pulse where it is and starts a fresh one, so during a burst the icon may hold slightly enlarged and swells once more after the last landing. | `Flight` starts once on mount, removes itself only on `finished`, and stops its run on unmount. `CartButton` keeps its sequence in a ref and calls `.stop()` before starting the next one and on unmount. |
| A delivered order leaves (reduced motion) | The card is gone and the gap closes at once. | `if (motion && Platform.OS !== "web") LayoutAnimation.configureNext(...)`. With motion on, the 300ms `easeInEaseOut` layout close is unchanged. |
| Reduced motion, add to cart | No flight and no pulse (both already gated: `CaptainApp.tsx:1477` `if (!motion \|\| !from) return;` and the `&& motion` in `CartButton`). The count on the card's badge and «السلة · N قطعة» on the cart still change. | Unchanged. |

What does **not** change: the captain app's springy house idiom. The cart's spring back (`speed: 18, bounciness: 10`),
the order's landing settle (`PrivateSale.tsx:671`, `bounciness: 12`), `PlusTab`'s springs (`PrivateSale.tsx:825` and
`835-836`) and every spring elsewhere in `apps/captain/src/ui` stay as they are. Only the card's press, which the
finding names, moves to the kit's `pressTo`.

Target code, `apps/captain/src/ui/PrivateSale.tsx`:

```tsx
// target — lines 1-4 (file header)
// Captain private sales: the "+" gallery, the cart, the "my private orders" section and "my private profits".
// Motion follows the references: add-to-cart arc with a badge pulse (Motion UI 6 / Opus Motion), timed on the kit's
// duration.screen (320 ms, ease.inOut) with the thumbnail fading into the cart, the order jumping from the cart into
// the new section (arc + spring settle), and a 400 ms exit when it is delivered (Motion UI 3/7B). With reduced motion
// nothing moves, and a pressed card still dips at once.
```

```tsx
// target — new line right after line 27 (the end of the "@naturecare/ui" import)
import { duration, pressTo } from "@naturecare/ui/src/motion";
```

```tsx
// target — right after line 37 (`const native = Platform.OS !== "web";`)
// The add-to-cart flight and the cart's pulse share one clock: the thumbnail lands after duration.screen and the cart
// icon swells as it arrives.
const FLIGHT_MS = duration.screen;
```

```tsx
// target — lines 184-185
        onPressIn={() => pressTo(press, 0.95, duration.press, !motion)}
        onPressOut={() => pressTo(press, 1, duration.press, !motion)}
```

```tsx
// target — lines 253-264
  const { colors, s } = useTheme();
  const pulse = useAnimatedValue(1);
  const motion = useMotion();
  const last = useRef(count);
  // One pulse per landing. Animated.delay runs on its own value, so starting the next sequence would not stop one that
  // is still waiting: keep the running one and stop it first, so rapid adds never stack two pulses on the icon.
  const run = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    if (count > last.current && motion) {
      run.current?.stop();
      run.current = Animated.sequence([
        Animated.delay(FLIGHT_MS),
        Animated.timing(pulse, { toValue: 1.18, duration: duration.press, easing: ease.out, useNativeDriver: native }),
        Animated.spring(pulse, { toValue: 1, useNativeDriver: native, speed: 18, bounciness: 10 }),
      ]);
      run.current.start();
    }
    last.current = count;
  }, [count, motion, pulse]);
  useEffect(() => () => run.current?.stop(), []);
```

```tsx
// target — lines 287-293
/** A thumbnail flies along an arc from where it was tapped to a target, shrinking to 0.3 and fading out over the last
 *  30% so it melts into the target (duration.screen, ease.inOut: a move on screen), then removes itself. */
export function Flight({ from, to, image, label, onEnd }: { from: Rect; to: Rect; image?: string | null; label: string; onEnd: () => void }) {
  const { colors } = useTheme();
  const t = useAnimatedValue(0);
  // The parent passes a new onEnd on every render: keep the latest in a ref and start the flight once, on mount. A
  // re-render must neither restart the flight nor end it, and only a flight that lands removes itself, so one stopped
  // because a newer flight replaced it never removes the newer one.
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; }, [onEnd]);
  useEffect(() => {
    const flight = Animated.timing(t, { toValue: 1, duration: FLIGHT_MS, easing: ease.inOut, useNativeDriver: native });
    flight.start(({ finished }) => { if (finished) end.current(); });
    return () => flight.stop();
  }, [t]);
```

```tsx
// target — lines 312-318 (one new line, `opacity`, between `elevation: 12,` and `transform: [`)
        zIndex: 1000,
        elevation: 12,
        opacity: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [sx, ex] }) },
          { translateY: t.interpolate({ inputRange: [0, 0.45, 1], outputRange: [sy, Math.min(sy, ey) - lift, ey] }) },
          { scale: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [1, 1.05, 0.3] }) },
        ],
```

```tsx
// target — line 580
    if (motion && Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.create(300, "easeInEaseOut", "opacity"));
```

## Repo conventions to follow

- Motion values come from `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `feedback` 180, `enter` 280,
  `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`,
  `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; `pressTo()`; `native = Platform.OS !== "web"`. Exits use `ease.out` too
  (owner's decision, 15 December 2026); there is no ease-in curve for UI. Do not hand-type a new bezier or duration.
- In this file `ease` is already the kit's: it is imported from the `@naturecare/ui` barrel on line 26 (`… basketGiftImage,
  basketOfferCopy, discountSpoken, ease,`), and `packages/naturecare-ui/src/index.ts:3` re-exports it from `./motion`.
  `pressTo` is not in the barrel, so import it (with `duration`) by deep path, as the captain app already does for kit
  files: `apps/captain/src/ui/OrderCard.tsx:21` — `import { SwipeActions } from "@naturecare/ui/src/SwipeActions";`. Do
  not import `native` from the kit; the file's own `const native` on line 37 stays.
- Kit components use core React Native `Animated` on the native driver, transform and opacity only. Do not move any of
  this to Reanimated (the captain's `apps/captain/src/ui/easing.ts` Reanimated curves are not used here).
- `pressTo` exemplar: `packages/naturecare-ui/src/Deals.tsx:251` —
  `onPressIn={() => pressTo(press, 0.97, duration.press, reduced)} onPressOut={() => pressTo(press, 1, duration.press, reduced)}`.
  The captain's reduced flag is the inverse: `useMotion()` returns `true` when motion is allowed, so pass `!motion`.
- Stoppable-run exemplar (a `CompositeAnimation` kept in a ref, stopped before the next start and on unmount):
  `packages/naturecare-ui/src/PumpCounter.tsx:113-134` —
  `const run = useRef<Animated.CompositeAnimation | null>(null);` … `run.current?.stop();` …
  `run.current.start(({ finished }) => { if (!finished) return; … });` … `useEffect(() => () => run.current?.stop(), []);`.
- Latest-callback-in-a-ref exemplar: `apps/captain/src/ui/BasketBubble.tsx:125` —
  `useEffect(() => { seen.current = onHintSeen; }, [onHintSeen]);`.
- The captain app's motion personality is springy (bouncy `Animated.spring` across `apps/captain/src/ui`); keep every
  existing spring except the card press named in this plan.
- Arabic RTL is laid out by hand (`row-reverse`), and the flight's path is computed from measured screen rectangles
  (`measureInWindow`), so it already flies the right way in RTL; nothing in this plan mirrors anything.
- Comments explain the decision in full sentences; keep every existing comment except the two this plan rewrites (the
  file header and `Flight`'s doc comment).

## Steps

Do the edits **from the bottom of the file to the top**, in this order, so the line numbers quoted here stay correct
until each edit is made.

1. `apps/captain/src/ui/PrivateSale.tsx:580` — in `drop`, change `if (Platform.OS !== "web") LayoutAnimation…` to
   `if (motion && Platform.OS !== "web") LayoutAnimation…`. The `LayoutAnimation.create(300, "easeInEaseOut", "opacity")`
   arguments and line 581 stay as they are.
2. Same file, lines 312-313 — insert the new line
   `        opacity: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),` between `        elevation: 12,`
   and `        transform: [`. The three transform entries (lines 315-317) stay byte for byte.
3. Same file, lines 287-293 — replace the `Flight` doc comment, its first lines and its `useEffect` with the **Target**
   block for lines 287-293: new two-line doc comment, the unchanged signature line, `const { colors } = useTheme();`,
   `const t = useAnimatedValue(0);`, the three-line comment, `const end = useRef(onEnd);`, the `end.current = onEnd`
   effect, and the mount-only flight effect (deps `[t]`, `({ finished })` check, `return () => flight.stop();`). Lines
   294-299 (`const size = 56;` … `const lift = …`) stay as they are.
4. Same file, lines 257-264 — replace the `useEffect` of `CartButton` with the **Target** block: the two comment lines,
   `const run = useRef<Animated.CompositeAnimation | null>(null);`, the effect with `run.current?.stop();`, the
   three-step `Animated.sequence` (`Animated.delay(FLIGHT_MS)`, the 1.18 timing on `duration.press` and `ease.out`, the
   unchanged spring), `run.current.start();`, and the unmount effect `useEffect(() => () => run.current?.stop(), []);`.
   Lines 253-256 stay as they are.
5. Same file, lines 184-185 — replace the two press handlers with
   `onPressIn={() => pressTo(press, 0.95, duration.press, !motion)}` and
   `onPressOut={() => pressTo(press, 1, duration.feedback, !motion)}`. `press` (line 173), `motion` (line 174) and the
   `Animated.View` with `transform: [{ scale: press }]` (line 177) stay.
6. Same file, after line 37 (`const native = Platform.OS !== "web";`) — insert the two comment lines and
   `const FLIGHT_MS = duration.screen;` exactly as in **Target**.
7. Same file, after line 27 (the line ending `type BasketChoice, type BasketTier, type OrderTier } from "@naturecare/ui";`)
   — insert `import { duration, pressTo } from "@naturecare/ui/src/motion";`.
8. Same file, lines 1-4 — replace the file header with the five-line **Target** header.
9. Leave the `Easing` import on line 8 in place: it is still used at lines 572 and 667-670 (`PrivateSection` and
   `PrivateCard`, out of scope). Run lint; if it reports nothing about `Easing`, nothing else is needed.

## Boundaries

- Do NOT edit any file other than `apps/captain/src/ui/PrivateSale.tsx`. In particular do NOT touch
  `apps/captain/src/ui/CaptainApp.tsx` (the single `flight` state, its `key: Date.now()`, `addToCart`, `measure`) or
  anything under `packages/naturecare-ui/` (`motion.ts` and its `pressTo` are used as they are).
- Do NOT touch `PrivateSection`'s entrance (line 572), `PrivateCard`'s landing and leaving animations (lines 650-688),
  `PlusTab` (lines 816-870), `SaleGallery`, the rest of `GalleryCard`, the cart form, or any spring other than the card
  press at lines 184-185. Do NOT flatten the cart pulse's spring back (`speed: 18, bounciness: 10`).
- Do NOT change the flight's arc (translateX/translateY interpolations), its size (56), its scale curve
  `[1, 1.05, 0.3]`, its `pointerEvents="none"`, `zIndex` or `elevation`; the only style addition is `opacity`.
- Do NOT add a flight or a pulse under reduced motion; do NOT change any `testID`, accessibility label or hint, or any
  Arabic copy.
- Do NOT move any of this to Reanimated; do NOT add dependencies; do NOT add or change tests under `tests/**`
  (Probity-guarded) — this plan needs none.
- If any quoted "current" code does not match what you find (drift since `dc48f0a8`), STOP and report instead of
  improvising. If `packages/naturecare-ui/src/motion.ts` no longer exports `pressTo` and `duration` with the values
  quoted above, STOP and report.

## Verification

- **Mechanical** (each must exit 0 with no new errors or warnings):
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Optional, the web journey that taps a product card twice in a row, opens the cart and delivers the private order
    (it runs with `reducedMotion: "reduce"`, so it exercises the reduced press path of step 5 and the gated flight and
    pulse; step 1 changes nothing on the web, where `drop` already skips `LayoutAnimation`, so its reduced path is
    checked only on a device):
    `cd apps/captain && npm run export:web && PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium npm run test:browser`
    — the whole suite passes, in particular the steps around `sale-product-p1`, `sale-cart` and `private-section`
    (`apps/captain/tests/browser.cjs:2103-2123`). The suite is long; if it cannot run here, say so.
  - No kit file changes, so the customer and marketer suites and the console browser tests need not run.
- **Feel check**: run the captain app (an Android dev build with `npm run android` if one is at hand, otherwise
  `npm run web` in `apps/captain`), sign in to a test captain with private sale, open the «بيع خاص» tab in Arabic, and
  confirm:
  - Tap one product card: the card dips and returns quickly with no bounce; the thumbnail rises along the same arc as
    before, shrinks, and fades into the cart icon in about a third of a second, with no opaque square left for a frame
    beside the cart. The cart icon swells as the thumbnail disappears (not before it has left the card, not a beat
    after it is gone) and springs back with its small bounce.
  - Rapid taps: tap the same card (or two cards) five times within about a second. Every tap adds a piece (badge and
    «السلة · N قطعة» count up). The newest thumbnail always completes its flight and fades into the cart; none vanishes
    in the middle of the screen. (An older thumbnail is replaced when a newer one starts; that is `CaptainApp`'s single
    flight slot and out of scope.) The cart icon never jitters between two sizes: it may hold slightly enlarged during
    the burst, then swells once and settles after the last landing.
  - Slow motion: core `Animated` on the native driver is not slowed by Android's "Animator duration scale", and on the
    web it runs in JavaScript, so the DevTools Animations panel does not slow it either. Record the screen at 60fps (or
    on the web, a DevTools Performance recording with Screenshots on) and step through frames: the flight takes about
    320ms (about 19 frames); the thumbnail is fully opaque for the first ~70% (about 13 frames) and reaches 0 opacity
    exactly as it reaches the icon; the swell to 118% starts within a frame or two of the thumbnail's last visible
    frame and peaks about 120ms (about 7 frames) later. For a closer look you may temporarily set
    `const FLIGHT_MS = duration.screen * 10;` locally to watch the arc, fade and swell in slow motion — revert it before
    committing.
  - Reduced motion: turn on the app's own reduce-motion setting (or the system's Remove animations / Reduce Motion).
    Press and hold a product card: it sits at 95% under the finger and is back at 100% on release, with no tween — the
    press is still visible. Tapping adds a piece with no flight and no pulse; the badge and cart count still update.
    Deliver a private order: the card is gone and the orders below close the gap at once, with no slide.
  - RTL: the gallery's first card is on the right; a flight from a right-hand card and one from a left-hand card both
    arc up and land on the cart icon (which sits on the right of the cart bar, the reading start); the fade does not
    shift where it lands.
  - If no Android or iPhone build is at hand, report that the native-driver feel (flight, fade and pulse on device) was
    not checked on a device.
- **Done when**: `Flight` runs once per mount for `duration.screen` on `ease.inOut`, fades from opacity 1 to 0 over
  `t` 0.7 → 1, and calls `onEnd` only when `finished`; `CartButton`'s pulse is
  `Animated.sequence([Animated.delay(FLIGHT_MS), …timing 1.18 on duration.press/ease.out, the unchanged spring])` kept
  in a ref and stopped before each new start and on unmount; the card press uses `pressTo(press, 0.95 | 1,
  duration.press, !motion)`; `drop`'s `LayoutAnimation` is gated by `motion && Platform.OS !== "web"`; no other spring
  changed; and the captain typecheck, lint and tests pass.
