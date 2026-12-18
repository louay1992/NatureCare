# 022 — Give the kit one family of curves and name the offers' shared motion moments once

- **Status**: DONE
- **Commit**: 690ad267
- **Severity**: LOW
- **Category**: 7. Cohesion & tokens + 2. Easing & duration
- **Estimated scope**: 19 files, about 130 changed lines, almost all one-line token swaps. One design-doc cell:
  `docs/product-details-redesign.ar.md` (1). Kit:
  `packages/naturecare-ui/src/motion.ts` (~25), `curves.ts` (whole file, 12), `useArrival.ts` (new, 25), `OfferPrice.tsx` (~8),
  `OfferPitch.tsx` (3), `FreeOffer.tsx` (3), `Basket.tsx` (3), `Deals.tsx` (~20, mostly deleted), `BasketGift.tsx` (2),
  `PumpCounter.tsx` (3), `drum.ts` (5), `PlacePicker.tsx` (5), `Showcase.tsx` (~12, deleted), `index.ts` (1). Apps:
  `apps/marketer/src/live/screens/Product.tsx` (5), `apps/customer/src/CartSheet.tsx` (5), `apps/customer/src/form.tsx` (5).
  One new unit test: `apps/marketer/tests/kit-motion-tokens.test.ts`.

## Run order and overlap with other plans

This plan runs **after plans 013–021**. Line numbers below are those of commit `690ad267`. Several earlier plans edit the
same files and shift their lines, so **find every anchor by the quoted text, not by its line number**, and never undo
what an earlier plan changed.

| File | Earlier plans that edit it | What this plan touches there |
| --- | --- | --- |
| `packages/naturecare-ui/src/Showcase.tsx` | **013** rewrites the private `useArrival` (adds `arrives`), adds `arrived` and `useArrives` | Deletes the private `useArrival` **as 013 leaves it**, imports the kit hook. Keeps `arrived`, `useArrives` and every `arrives` argument. |
| `packages/naturecare-ui/src/OfferPitch.tsx` | **013** (OfferBadge `still`, header lines about the badge), **014** (new lines right after `export const offerMotion = …`), **015** (OfferNudgeLine's effect and its header lines), **019** (`useOfferNudge`, a new import line, header lines) | The `./motion` import line, the values inside the `offerMotion` line, and the words "over 220ms" in the badge's header line. |
| `packages/naturecare-ui/src/Deals.tsx` | **019** (DealPanel, a header block, an import line, the `./deals` import list) | Deletes the private `useArrival`, the `dealTiming` values, two call sites, one header phrase, one import line. |
| `apps/marketer/src/live/screens/Product.tsx` | **019** (lines 3, 5, a new `kitHaptic` line, the `DealPanel` call) | The Reanimated import line 7 and the four inline curves (lines 43, 45, 296, 506). |
| `packages/naturecare-ui/src/index.ts` | **019** (the `OfferPitch` and `deals` export lines) | One new line after line 3. |

Plans 014 and 016 cite `OfferPrice.tsx` and plan 018 cites `PumpCounter.tsx` only as exemplars ("not edited"); 015 and 016
leave `CartSheet.tsx` and `PlacePicker.tsx` alone; 020 edits only captain files (it adds `KIT_EASE_OUT` to
`apps/captain/src/ui/easing.ts`, which this plan does not touch). Plan 021 edits `CheckoutScreen.tsx`, `StoreScreen.tsx`,
`ProductScreen.tsx` (customer), the kit's `CountBadge.tsx` and `StateGlyph.tsx`, and `apps/customer/e2e/store.e2e.cjs`:
none of this plan's files. It keeps `CountBadge.tsx`'s `const pop = Easing.bezier(0.34, 1.56, 0.64, 1);`, so
`CountBadge.tsx` is still one of the eight files the Verification grep expects. Plans 023-025 run after this one. If any
line this plan replaces no longer reads as quoted here (beyond the edits named in the table above), STOP and report.

**Precondition:** `packages/naturecare-ui/src/Showcase.tsx` must contain `function useArrives(arrivalKey?: string) {`
(plan 013 has landed). If it does not, STOP and report: run 013 first.

## Problem

Five verified cohesion findings in the shared kit `@naturecare/ui`, all of the same kind: a motion value that exists as a
token is retyped, or a shared moment is redeclared with drifting values.

### CT-1: two ease-out and two ease-in-out curves in one kit

The kit's tokens are in `motion.ts`, for core `Animated`:

```ts
// packages/naturecare-ui/src/motion.ts:20-28 — current
export const ease = {
  /** Arrivals and exits: quick start, soft landing. */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** Two-way state changes. */
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  /** A small overshoot for pops and badges. */
  pop: Easing.bezier(0.34, 1.56, 0.64, 1),
  breathe: Easing.inOut(Easing.sin),
} as const;
```

The kit's Reanimated components read a second, different set:

```ts
// packages/naturecare-ui/src/curves.ts:1-7 — current
// The kit's two Reanimated curves (Emil Kowalski's set), in one place: a strong ease-out for anything entering or
// growing, and an ease-in-out for something that moves or changes while on screen. Worklet-safe (Reanimated's Easing),
// unlike motion.ts, which serves React Native's Animated. Import these rather than retyping the cubic-beziers.
import { Easing } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
```

So a kit component on core `Animated` and one on Reanimated land on different curves: the in-out pair differs a lot
(`0.77, 0, 0.175, 1` is far steeper than `0.65, 0, 0.35, 1`). `OptionPicker.tsx:3` and `:27` even describe its glide as
"the kit's arrival curve" while it imports `EASE_OUT as arrive` from `./curves` (0.23), not `ease.out` (0.16).
Eleven kit files import `./curves`: `StageFigures`, `Disclosure`, `SwipeDeck`, `HeroStage`, `CardGallery`, `SwipeConfirm`,
`OptionPicker`, `PageDots`, `OtpField`, `EmptyCartScene`, `DownloadButton`. No app imports `curves.ts`.

`OfferPrice.tsx` (Reanimated) retypes `motion.ts`'s values by hand instead of importing anything:

```tsx
// packages/naturecare-ui/src/OfferPrice.tsx:13-14 and :19-20 — current
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { duration } from "./motion";
...
const out = Easing.bezier(0.16, 1, 0.3, 1);
const pop = Easing.bezier(0.34, 1.56, 0.64, 1);
```

The marketer's product page retypes the Reanimated set inline four times:

```tsx
// apps/marketer/src/live/screens/Product.tsx:7 — current
import Animated, { Easing, FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
// apps/marketer/src/live/screens/Product.tsx:43 — current
const CART_ENTER = FadeInDown.duration(200).delay(360).easing(Easing.bezier(0.23, 1, 0.32, 1)).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] });
// apps/marketer/src/live/screens/Product.tsx:45 — current
const ACTION_GROW = LinearTransition.duration(220).easing(Easing.bezier(0.77, 0, 0.175, 1));
// apps/marketer/src/live/screens/Product.tsx:296 — current
          <Animated.View key={product.id} entering={pick.changed.current && !reduced ? FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1)) : undefined}>
// apps/marketer/src/live/screens/Product.tsx:506 — current
        <Animated.View key={product.id} entering={pick.changed.current && !reduced ? FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1)) : undefined}>
```

### CT-3: the offer family redeclares its shared moments, and the values drift

The gold wash that lights a reached offer once, and the success pop, are the same two moments in five components, each
with its own literal values:

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:28 — current
export const offerMotion = { pop: 200, shineDelay: 260, shine: 650, nudge: duration.feedback, washIn: 180, washOut: 600, check: 320 } as const;
// packages/naturecare-ui/src/FreeOffer.tsx:35 — current
export const freeLineTiming = { rise: duration.enter, popDelay: 80, pop: 320, washIn: 180, washOut: 720, remove: 200 } as const;
// packages/naturecare-ui/src/Basket.tsx:40 — current
export const basketTiming = { land: 200, hold: goalBarTiming.bar + 320, swell: 140, settle: 220, ring: 560, spark: 520, sparkGap: 40, washIn: 180, washOut: 720, words: 220 } as const;
// packages/naturecare-ui/src/Deals.tsx:34 — current
export const dealTiming = { rise: duration.enter, stagger: duration.stagger, pop: 320 } as const;
// packages/naturecare-ui/src/BasketGift.tsx:31 — current
export const basketGiftTiming = { rise: duration.enter, popAfter: 80, pop: 320, popGap: duration.stagger, swap: duration.feedback } as const;
```

The wash fades over 600ms on the offer nudge (`OfferNudgeLine`: the customer's cart and product page) but 720ms on the
free-gift line (`FreeLine`) and the basket card (`BasketBar`), which the seller's cart and the captain's private sale
show one after the other; the same light has two lengths. The 320ms pop is typed four times and the 80ms "wait for the
card to land" twice.
The headers repeat the drift:

```tsx
// packages/naturecare-ui/src/FreeOffer.tsx:16 — current
//     line once (180ms in, 720ms out). The app plays a «success» haptic through onHaptic.
// packages/naturecare-ui/src/Basket.tsx:17 — current
//     apart), and a soft gold wash lights the card (180ms in, 720ms out). With a higher tier ahead, the fill then sets
```

(`OfferPrice`'s wash, 60ms in and 280ms out, is a different moment: a re-quoted figure flashing briefly, possibly several
times while she edits. It keeps its values; see EO-11 below.)

### CT-8 / EO-9: a digit leaving the pump counter starts slowly

```tsx
// packages/naturecare-ui/src/PumpCounter.tsx:128 — current
    run.current = Animated.timing(presence, { toValue: want, duration: look.pace === "brisk" ? (want ? 220 : 160) : want ? duration.enter : duration.exit, easing: want ? ease.out : ease.inOut, useNativeDriver: false });
```

When the figure loses a digit (10,000 → 9,500 on the customer's savings meter), the leading wheel collapses on
`ease.inOut`, which starts slowly: the row seems to hesitate before narrowing. Exits use `ease.out` in this kit (owner's
decision, 15 December 2026; `motion.ts:2-3`). The brisk 220/160 are bare literals beside `rollTiming` in `drum.ts`.

### CT-9 / EO-10: three sheets hand-type the drawer curve and close on a built-in quad

```tsx
// apps/customer/src/CartSheet.tsx:23 — current
const SHEET = Easing.bezier(0.32, 0.72, 0, 1);
// apps/customer/src/CartSheet.tsx:39 — current
    Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? 300 : 220, easing: open ? SHEET : Easing.out(Easing.quad), useNativeDriver: native })
```

```tsx
// apps/customer/src/form.tsx:31 — current (the sign-in / confirm sheet: "the cart's own motion", form.tsx:2)
const SHEET = Easing.bezier(0.32, 0.72, 0, 1);
// apps/customer/src/form.tsx:44 — current
    Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? 300 : 220, easing: open ? SHEET : Easing.out(Easing.quad), useNativeDriver: native })
```

```tsx
// packages/naturecare-ui/src/PlacePicker.tsx:74-75 — current
export const placeTiming = { plant: 480, close: 220, land: 220, landStagger: 60 } as const;
const drawer = Easing.bezier(0.32, 0.72, 0, 1);
// packages/naturecare-ui/src/PlacePicker.tsx:252 — current (opening)
    const open = { toValue: 1, duration: reduced ? 150 : 320, easing: drawer, useNativeDriver: native };
// packages/naturecare-ui/src/PlacePicker.tsx:282 — current (closing by ✕, the scrim, Back or a pick)
    const away = { toValue: 0, duration: reduced ? 150 : placeTiming.close, easing: drawer, useNativeDriver: native };
```

The same iOS drawer curve is typed three times and is not a token; the customer sheets open in 300ms (the kit's sheet
duration is `duration.screen`, 320) and close in 220ms on `Easing.out(Easing.quad)`, a weak built-in curve, instead of
the kit's exit, `ease.out` over `duration.exit` (200).

### EO-11: OfferPrice's wash comes up linearly

```tsx
// packages/naturecare-ui/src/OfferPrice.tsx:67 — current
    wash.set(withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: duration.enter, easing: out })));
```

`withTiming` without `easing` uses Reanimated's default curve, not the kit's.

### CT-11: two motion maps say something the code does not do

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:10 — current (offerMotion.pop is 200, used at OfferPitch.tsx:47)
//   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a
```

```tsx
// packages/naturecare-ui/src/OfferPrice.tsx:9-10 — current (the code is 60ms in, then 280ms out)
// - A new amount after the first render (a server quote replacing the estimate) lands with a short emphasis: the figure
//   settles from 96% with a small overshoot (180ms, ease.pop) over a gold wash that fades in 280ms. Only with `emphasize`.
```

Plans 013 and 014 keep the "220ms" wording (014 explicitly leaves it to a later plan); this is that plan.

### CT-12: two private copies of the same arrival hook

```tsx
// packages/naturecare-ui/src/Deals.tsx:36-49 — current
/** Arrives once: rises 8px and fades in (in place at once under reduced motion). */
function useArrival(delay = 0) {
  const reduced = useReduceMotion();
  const rise = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { rise.setValue(1); return; }
    const run = Animated.timing(rise, { toValue: 1, duration: dealTiming.rise, delay, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => { run.stop(); rise.setValue(1); };
    // Plays once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
}
```

```tsx
// packages/naturecare-ui/src/Showcase.tsx — as plan 013 leaves it (013 Step 2)
function useArrival(delay: number, rise: number, arrives = true) {
  const reduced = useReduceMotion();
  const still = reduced || !arrives;
  const fade = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) { fade.setValue(1); return; }
    Animated.timing(fade, { toValue: 1, duration: duration.enter, delay, easing: ease.out, useNativeDriver: native }).start();
  }, [fade, delay, still]);
  return { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [still ? 0 : rise, 0] }) }] };
}
```

Same motion (fade in and rise over `duration.enter`, `ease.out`, native driver), different behaviour when interrupted:
the showcase's copy has no cleanup, so a tile unmounted or a reduced-motion switch mid-arrival can leave a value half
way, and a re-render with a new `delay` (a filter re-indexing tiles) restarts the timing; the deals' copy stops and lands
at rest.

## Target

All values come from the kit's tokens. Nothing in the first-visit choreography of any screen changes except the values
named here.

| What | Before | After |
| --- | --- | --- |
| Kit control points | typed in `motion.ts`, `curves.ts`, `OfferPrice.tsx`, `PlacePicker.tsx` | one `curve` table in `motion.ts`: `out [0.16, 1, 0.3, 1]`, `inOut [0.65, 0, 0.35, 1]`, `pop [0.34, 1.56, 0.64, 1]`, `drawer [0.32, 0.72, 0, 1]` |
| `ease` (core Animated) | `out`, `inOut`, `pop`, `breathe` | the same, built from `curve`, plus `ease.drawer` |
| `curves.ts` (Reanimated) | `EASE_OUT (0.23, 1, 0.32, 1)`, `EASE_IN_OUT (0.77, 0, 0.175, 1)` | `EASE_OUT`, `EASE_IN_OUT`, `EASE_POP`, the Reanimated twins of `ease.out`, `ease.inOut`, `ease.pop`, built from `curve`. Same export names, so the 11 importers change no code. |
| Success pop | `320` typed 4× | `duration.pop` = 320 |
| Pop waits for its card | `80` typed 2× | `duration.popAfter` = 80 |
| Gold wash | 180/600 (nudge), 180/720 (gift line, basket card) | `washTiming = { in: 180, out: 600 }` everywhere |
| Pump counter slot | enter `ease.out`, leave `ease.inOut`; brisk `220`/`160` literals | both `ease.out`; brisk `briskSlotTiming = { enter: 220, leave: 160 }` in `drum.ts` |
| Customer cart sheet and form sheet | open 300ms drawer, close 220ms `Easing.out(Easing.quad)`, reduced 120 | open `duration.screen` (320) `ease.drawer`, close `duration.exit` (200) `ease.out`, reduced 120 (unchanged) |
| Place picker sheet | open 320 drawer, close 220 drawer, reduced 150 | open `duration.screen` (320) `ease.drawer`, close `placeTiming.close` = `duration.exit` (200) `ease.out`, reduced 150 (unchanged). The drag-release exit (`sheetExit`) is unchanged. |
| OfferPrice wash | 60ms linear in, 280ms `out` | 60ms `EASE_OUT` in, `duration.enter` (280) `EASE_OUT` out |
| Arrival hook | two private copies | one kit hook `useArrival(delay, rise, arrives = true)` with the deals' stop-and-land-at-1 cleanup and a delay read once per mount |

Kept on purpose (documented decisions): each component's own pop **start scale** (the nudge check and the bundle count
from 0.6, the gift disc from 0.4 then 0.76 on more pieces, the gift pictures from 0.9; the code comments name each one),
`offerMotion.pop` 200 (the badge's own pop, a lighter element than a success pop), GoalBar's 360ms glide, Basket's 200ms
`land`, its `hold: goalBarTiming.bar + 320` (a hold, not a pop), `BasketBlocked`'s 200ms rise, the console offers list
replaying on tab entry (`console-app.js:707-708`, not touched), the captain's springy press idiom (no captain file is
touched), and every reduced-motion path. The marketer app's own Reanimated curves (`apps/marketer/src/design/motion.ts`
`EASE_OUT`, `EASE_IN_OUT`) stay as they are.

Target code, `packages/naturecare-ui/src/motion.ts` lines 8-28 (lines 1-7 and 29-41 unchanged):

```ts
export const duration = {
  press: 120,
  feedback: 180,
  enter: 280,
  exit: 200,
  screen: 320,
  stagger: 45,
  /** A success pop with ease.pop, the one overshoot: a reached offer's check, a free gift's disc, a bundle's count, the
   *  basket gifts' pictures. Each keeps its own start scale. */
  pop: 320,
  /** How long a pop waits for the card or line it sits on to nearly land. */
  popAfter: 80,
  brand: 1400,
  breathe: 1600,
  toast: 3600,
} as const;

/** The offers' gold wash: a soft light that comes up behind what was just reached and fades once (the offer nudge's
 *  strip, the free gift's line, the basket card). Both halves ease out. */
export const washTiming = { in: 180, out: 600 } as const;

/** The kit's cubic-bezier control points, the one source for both animation systems: `ease` below builds the core
 *  Animated curves from them, and ./curves their Reanimated twins (a Reanimated easing must be a worklet, so it cannot
 *  take these functions). Never retype them in a component. */
export const curve = {
  out: [0.16, 1, 0.3, 1],
  inOut: [0.65, 0, 0.35, 1],
  pop: [0.34, 1.56, 0.64, 1],
  drawer: [0.32, 0.72, 0, 1],
} as const;

export const ease = {
  /** Arrivals and exits: quick start, soft landing. */
  out: Easing.bezier(...curve.out),
  /** Two-way state changes. */
  inOut: Easing.bezier(...curve.inOut),
  /** A small overshoot for pops and badges. */
  pop: Easing.bezier(...curve.pop),
  /** A sheet rising into place (the iOS sheet curve): it leaves the edge at once and settles long, over duration.screen.
   *  Opening only: a sheet closes on `out` over duration.exit. */
  drawer: Easing.bezier(...curve.drawer),
  breathe: Easing.inOut(Easing.sin),
} as const;
```

Target code, `packages/naturecare-ui/src/curves.ts` (whole file):

```ts
// The kit's Reanimated curves: the twins of motion.ts's `ease.out`, `ease.inOut` and `ease.pop`, built from the same
// control points (`curve`), so a kit component on Reanimated moves on exactly the curves of one on core Animated.
// Worklet-safe (Reanimated's Easing), unlike motion.ts's functions. Import these rather than retyping the cubic-beziers.
// Until 18 December 2026 this file held a second family (0.23, 1, 0.32, 1 and 0.77, 0, 0.175, 1): the kit had two clocks.
import { Easing } from "react-native-reanimated";
import { curve } from "./motion";

/** ease.out: arrivals and exits, quick start, soft landing. */
export const EASE_OUT = Easing.bezier(...curve.out);
/** ease.inOut: something that moves or changes while on screen. */
export const EASE_IN_OUT = Easing.bezier(...curve.inOut);
/** ease.pop: a small overshoot for pops and badges. */
export const EASE_POP = Easing.bezier(...curve.pop);
```

Target code, `packages/naturecare-ui/src/useArrival.ts` (new file):

```ts
// The kit's one "arrives once" entrance for a card or a section: it rises a few points and fades in over duration.enter
// (280ms, ease.out) after `delay`, on the native driver, transform and opacity only. The showcase (cover, tiles, routines
// and their steps) and the deals (DailyDealCard, ComboCard) share it; until 18 December 2026 each kept its own copy.
//   - Plays once per mount: `delay` is read on the first render, so a re-render with a new index (a filter, a sort)
//     never replays or cuts it.
//   - Interrupted (unmounted, or reduced motion turned on mid-way): it stops and lands at rest (opacity 1, no offset)
//     instead of freezing half way.
//   - `arrives` false (a showcase already seen this session: ./Showcase `arrivalKey`) or reduced motion: in place at once.
import { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { duration, ease, native } from "./motion";
import { useReduceMotion } from "./theme";

export function useArrival(delay: number, rise: number, arrives = true) {
  const reduced = useReduceMotion();
  const still = reduced || !arrives;
  const fade = useRef(new Animated.Value(still ? 1 : 0)).current;
  const wait = useRef(delay).current;
  useEffect(() => {
    if (still) { fade.setValue(1); return; }
    const run = Animated.timing(fade, { toValue: 1, duration: duration.enter, delay: wait, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => { run.stop(); fade.setValue(1); };
  }, [fade, wait, still]);
  return { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [still ? 0 : rise, 0] }) }] };
}
```

## Repo conventions to follow

- Kit motion tokens live in `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `feedback` 180, `enter` 280,
  `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`,
  `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; `pressTo()`; `native = Platform.OS !== "web"`; `useReduceMotion` from
  `./theme`. Exits use `ease.out` too (owner's decision, 15 December 2026); there is no ease-in for UI. (The audit
  playbook's own example curves are `0.23, 1, 0.32, 1` and `0.77, 0, 0.175, 1`; this repo's binding tokens are
  `motion.ts`'s, and the playbook says to match repo conventions.)
- The kit uses core React Native `Animated` with the native driver (transform and opacity only). Never move a kit
  component to Reanimated; kit and app code that already uses Reanimated keeps it.
- Kit Reanimated files import curves from `./curves`. Exemplar: `packages/naturecare-ui/src/OptionPicker.tsx:14`
  `import { EASE_OUT as arrive } from "./curves";`.
- Marketer app files take their Reanimated curves from the app's own `design/motion` (pinned by
  `apps/marketer/tests/apple-money.test.ts:217`: "EASE_OUT and EASE_IN_OUT come from design/motion"). Exemplar:
  `apps/marketer/src/live/screens/Orders.tsx:14` `import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";`.
  So `Product.tsx` imports `EASE_OUT`/`EASE_IN_OUT` from `../../design/motion` (identical values to what it types today:
  no visible change), not from the kit's `curves.ts`, which after this plan carries the kit's family.
- Customer app files import kit tokens by deep path: exemplar `apps/customer/src/CartSheet.tsx:11`
  `import { native } from "@naturecare/ui/src/motion";`.
- Small hook files live beside the components: exemplars `packages/naturecare-ui/src/useDraft.ts`,
  `useOrderConfirmation.ts`.
- `drum.ts` stays pure (no React Native import): `apps/marketer/tests/pump-meter.test.ts` and `product-details.test.ts`
  import it in Node.
- Arabic RTL: rows are mirrored by hand (`rtlRow` = `row-reverse`); the reading start is the right edge. Nothing in this
  plan changes a direction. Reduced motion means gentler, not zero.
- Comments explain decisions in full sentences, and each file's header motion map says what the code does.

## Steps

Re-read each file before editing it. Find each anchor by its quoted text.

1. **Failing test first** (`apps/marketer/tests/` is not Probity-guarded, but write it and run it red first anyway).
   Create `apps/marketer/tests/kit-motion-tokens.test.ts`:

   ```ts
   // The kit's motion tokens in one place (plan 022, 18 December 2026): one family of curves for core Animated and
   // Reanimated, the offers' shared moments (the gold wash, the success pop) named once, the sheets on the kit's clock,
   // and one arrival hook. The components are pinned by their source; drum.ts is pure and imported.
   import assert from "node:assert/strict";
   import test from "node:test";
   import { readFileSync } from "node:fs";
   import { briskSlotTiming } from "../../../packages/naturecare-ui/src/drum.ts";

   const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
   const kit = (file: string) => read(`../../../packages/naturecare-ui/src/${file}`);

   test("the kit has one family of curves: curves.ts builds the Reanimated twins from motion.ts's control points", () => {
     const motion = kit("motion.ts");
     assert.match(motion, /out: \[0\.16, 1, 0\.3, 1\]/);
     assert.match(motion, /inOut: \[0\.65, 0, 0\.35, 1\]/);
     assert.match(motion, /pop: \[0\.34, 1\.56, 0\.64, 1\]/);
     assert.match(motion, /drawer: \[0\.32, 0\.72, 0, 1\]/);
     const curves = kit("curves.ts");
     assert.match(curves, /export const EASE_OUT = Easing\.bezier\(\.\.\.curve\.out\);/);
     assert.match(curves, /export const EASE_IN_OUT = Easing\.bezier\(\.\.\.curve\.inOut\);/);
     assert.match(curves, /export const EASE_POP = Easing\.bezier\(\.\.\.curve\.pop\);/);
     for (const file of ["curves.ts", "OfferPrice.tsx", "PlacePicker.tsx"]) assert.doesNotMatch(kit(file), /Easing\.bezier\(\d/, `${file}: the shared curves, not a copy`);
     assert.doesNotMatch(read("../src/live/screens/Product.tsx"), /Easing\.bezier\(/, "the product page takes design/motion's curves");
     for (const file of ["CartSheet.tsx", "form.tsx"]) {
       const sheet = read(`../../customer/src/${file}`);
       assert.doesNotMatch(sheet, /Easing\.(bezier|out)\(/, `${file}: the kit's drawer and exit`);
       assert.match(sheet, /duration: reduced \? 120 : open \? duration\.screen : duration\.exit, easing: open \? ease\.drawer : ease\.out/);
     }
   });

   test("the offers' gold wash and success pop are named once, in motion.ts", () => {
     const motion = kit("motion.ts");
     assert.match(motion, /\n  pop: 320,\n/);
     assert.match(motion, /\n  popAfter: 80,\n/);
     assert.match(motion, /export const washTiming = \{ in: 180, out: 600 \} as const;/);
     assert.match(kit("OfferPitch.tsx"), /washIn: washTiming\.in, washOut: washTiming\.out, check: duration\.pop \}/);
     assert.match(kit("FreeOffer.tsx"), /popDelay: duration\.popAfter, pop: duration\.pop, washIn: washTiming\.in, washOut: washTiming\.out,/);
     assert.match(kit("Basket.tsx"), /washIn: washTiming\.in, washOut: washTiming\.out, words: 220 \}/);
     assert.match(kit("Deals.tsx"), /export const dealTiming = \{ rise: duration\.enter, stagger: duration\.stagger, pop: duration\.pop \} as const;/);
     assert.match(kit("BasketGift.tsx"), /popAfter: duration\.popAfter, pop: duration\.pop,/);
     for (const file of ["FreeOffer.tsx", "Basket.tsx"]) assert.doesNotMatch(kit(file), /720ms/, `${file}: the motion map says 600ms`);
   });

   test("a digit leaving the pump counter eases out like one arriving; brisk 220/160 is named beside rollTiming", () => {
     assert.deepEqual(briskSlotTiming, { enter: 220, leave: 160 });
     const pump = kit("PumpCounter.tsx");
     assert.doesNotMatch(pump, /ease\.inOut/);
     assert.match(pump, /\(want \? briskSlotTiming\.enter : briskSlotTiming\.leave\)/);
   });

   test("one arrival hook for the showcase and the deals, which lands at rest when it is interrupted", () => {
     const hook = kit("useArrival.ts");
     assert.match(hook, /export function useArrival\(delay: number, rise: number, arrives = true\)/);
     assert.match(hook, /return \(\) => \{ run\.stop\(\); fade\.setValue\(1\); \};/);
     for (const file of ["Showcase.tsx", "Deals.tsx"]) {
       const source = kit(file);
       assert.doesNotMatch(source, /function useArrival\(/, `${file} uses the kit's hook`);
       assert.match(source, /import \{ useArrival \} from "\.\/useArrival";/);
     }
     assert.match(kit("index.ts"), /export \{ useArrival \} from "\.\/useArrival";/);
   });

   test("the motion maps say what the code does", () => {
     assert.match(kit("OfferPitch.tsx"), /it pops from 0\.92 and fades in over 200ms \(ease\.out\)/);
     assert.match(kit("OfferPrice.tsx"), /comes up in 60ms and fades over 280ms/);
     assert.match(kit("OfferPrice.tsx"), /withTiming\(1, \{ duration: 60, easing: EASE_OUT \}\)/);
   });
   ```

   Run `cd apps/marketer && npm test`. It must FAIL (the `briskSlotTiming` import is missing, so the whole file fails).
   If it passes, STOP and report.

2. **`packages/naturecare-ui/src/motion.ts`.** Replace lines 8-28 (from `export const duration = {` through the `ease`
   object's closing `} as const;`, quoted in Problem CT-1 for `ease`) with the target code under **Target**. Lines 1-7
   and the `pressTo` doc comment and function (lines 30-41) stay byte for byte. If `npm run -s typecheck` later rejects
   the spread (`TS2556`), write each call with indexes instead, e.g. `Easing.bezier(curve.out[0], curve.out[1],
   curve.out[2], curve.out[3])`, and do the same in `curves.ts`; then update the three `curves.ts` patterns in the test
   to match, and say so in your report.

3. **`packages/naturecare-ui/src/curves.ts`.** Replace the whole file (lines 1-7, quoted in Problem) with the target
   code under **Target**. Do not edit any of its 11 importers.
   - One design document names the old curve for a kit Reanimated component that now moves on the kit's: the motion map
     of the product-details redesign, `docs/product-details-redesign.ar.md:102` — current:
     `| رمي البطاقة واستقرار التالية | ease-out (0.23, 1, 0.32, 1) | 260 مللي ثانية | 160 مللي ثانية، تلاشٍ |`
     (`SwipeDeck.tsx:29-30`, `SETTLE` with `EASE_OUT` from `./curves`). In that line only, replace
     `ease-out (0.23, 1, 0.32, 1)` with `ease-out (0.16, 1, 0.3, 1)`, so the document says what the deck does. Change
     nothing else in that file, and do not edit `docs/agent-handoff.ar.md` or `docs/handoff/*` (they are dated logs).

4. **`packages/naturecare-ui/src/OfferPrice.tsx`.**
   - Lines 9-10 (quoted in Problem CT-11) become:

     ```tsx
     // - A new amount after the first render (a server quote replacing the estimate) lands with a short emphasis: the figure
     //   settles from 96% with a small overshoot (180ms, ease.pop) over a gold wash that comes up in 60ms and fades over 280ms
     //   (both ease.out). Only with `emphasize`. The curves are ./curves, the Reanimated twins of ./motion's.
     ```

   - Line 13: remove `Easing, ` →
     `import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";`
   - After line 14 `import { duration } from "./motion";` add `import { EASE_OUT, EASE_POP } from "./curves";`.
   - Delete lines 19-20 (`const out = Easing.bezier(0.16, 1, 0.3, 1);` and `const pop = Easing.bezier(0.34, 1.56, 0.64, 1);`).
     Keep line 21 `const drawn = new Set<string>();`.
   - Line 66: `    scale.set(withTiming(1, { duration: duration.feedback, easing: pop }));` →
     `    scale.set(withTiming(1, { duration: duration.feedback, easing: EASE_POP }));`
   - Line 67 (quoted in Problem EO-11) →
     `    wash.set(withSequence(withTiming(1, { duration: 60, easing: EASE_OUT }), withTiming(0, { duration: duration.enter, easing: EASE_OUT })));`
   - Line 108: `    x.set(withDelay(120, withTiming(0, { duration: duration.enter, easing: out })));` →
     `    x.set(withDelay(120, withTiming(0, { duration: duration.enter, easing: EASE_OUT })));`
   - `grep -n "\bout\b\|\bpop\b\|Easing" packages/naturecare-ui/src/OfferPrice.tsx` must now print only comment lines.

5. **`apps/marketer/src/live/screens/Product.tsx`** (019 edits lines 3, 5, ~369 and ~530: leave them).
   - Line 7 → `import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";`
     and directly after it add `import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";`
   - Line 43: replace `.easing(Easing.bezier(0.23, 1, 0.32, 1))` with `.easing(EASE_OUT)`. The line becomes
     `const CART_ENTER = FadeInDown.duration(200).delay(360).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] });`
   - Line 45 → `const ACTION_GROW = LinearTransition.duration(220).easing(EASE_IN_OUT);`
   - Lines 296 and 506: in each, replace `FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1))` with
     `FadeIn.duration(220).easing(EASE_OUT)`. Nothing else on those lines changes.
   - `grep -n "Easing" apps/marketer/src/live/screens/Product.tsx` must print nothing.

6. **The offer family's tables.**
   - `packages/naturecare-ui/src/OfferPitch.tsx`:
     - The import line `import { duration, ease, native } from "./motion";` →
       `import { duration, ease, native, washTiming } from "./motion";`
     - In the line that starts `export const offerMotion = {`, replace `washIn: 180, washOut: 600, check: 320` with
       `washIn: washTiming.in, washOut: washTiming.out, check: duration.pop`. The line becomes
       `export const offerMotion = { pop: 200, shineDelay: 260, shine: 650, nudge: duration.feedback, washIn: washTiming.in, washOut: washTiming.out, check: duration.pop } as const;`
       Leave every line 014 inserted after it, and the two comment lines above it, as they are.
     - In the header line `//   - OfferBadge arriving with its card: after \`delay\`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a`
       replace `over 220ms (ease.out)` with `over 200ms (ease.out)`. Change nothing else in the header (013, 015 and 019
       edited the lines around it).
   - `packages/naturecare-ui/src/FreeOffer.tsx`:
     - Line 26, current `import { duration, ease, native } from "./motion";` →
       `import { duration, ease, native, washTiming } from "./motion";`
     - Line 35 → `export const freeLineTiming = { rise: duration.enter, popDelay: duration.popAfter, pop: duration.pop, washIn: washTiming.in, washOut: washTiming.out, remove: 200 } as const;`
     - Line 16 (quoted in Problem CT-3) →
       `//     line once (180ms in, 600ms out: washTiming, the offer nudge's light). The app plays a «success» haptic through onHaptic.`
   - `packages/naturecare-ui/src/Basket.tsx`:
     - Line 30, current `import { ease, native } from "./motion";` → `import { ease, native, washTiming } from "./motion";`
     - Line 40 → `export const basketTiming = { land: 200, hold: goalBarTiming.bar + 320, swell: 140, settle: 220, ring: 560, spark: 520, sparkGap: 40, washIn: washTiming.in, washOut: washTiming.out, words: 220 } as const;`
     - Line 17 (quoted in Problem CT-3): replace `(180ms in, 720ms out)` with `(180ms in, 600ms out: washTiming)`.
   - `packages/naturecare-ui/src/Deals.tsx` line 34 →
     `export const dealTiming = { rise: duration.enter, stagger: duration.stagger, pop: duration.pop } as const;`
   - `packages/naturecare-ui/src/BasketGift.tsx` line 31 →
     `export const basketGiftTiming = { rise: duration.enter, popAfter: duration.popAfter, pop: duration.pop, popGap: duration.stagger, swap: duration.feedback } as const;`
   - Do not change any start scale (`setValue(0.6)`, the `[0.4, 1]` and `[0.9, 1]` interpolations) or any other value.

7. **Pump counter.**
   - `packages/naturecare-ui/src/drum.ts`: after `rollTiming`'s closing `}` (line 62) and before the blank line and
     `export type DrumSlot = {`, insert one blank line and:

     ```ts
     /** A place that grows in or collapses away when the digit count changes, at the brisk pace: quicker than the kit's
      *  duration.enter (280ms) and duration.exit (200ms) that the default pace uses, so it keeps up with brisk rolls
      *  (220–320ms). Both ways ease out (PumpCounter). */
     export const briskSlotTiming = { enter: 220, leave: 160 } as const;
     ```

   - `packages/naturecare-ui/src/PumpCounter.tsx` line 11: add `briskSlotTiming, ` before `carryLeaving, ` →
     `import { briskSlotTiming, carryLeaving, drumRoll, drumSlots, drumStrip, flightPosition, pumpFigure, rollDirection, rollTiming, type DrumFlight, type DrumSlot, type RollDirection, type RollPace } from "./drum";`
   - Line 128 (quoted in Problem CT-8) becomes these two lines:

     ```tsx
         // Growing in and collapsing away both ease out: a leaving digit starts at once and slows at the end (motion.ts).
         run.current = Animated.timing(presence, { toValue: want, duration: look.pace === "brisk" ? (want ? briskSlotTiming.enter : briskSlotTiming.leave) : want ? duration.enter : duration.exit, easing: ease.out, useNativeDriver: false });
     ```

     (`useNativeDriver: false` stays: the slot's width follows `presence`.)

8. **Sheets.**
   - `packages/naturecare-ui/src/PlacePicker.tsx`:
     - Line 21, current `import { ease, native } from "./motion";` → `import { duration, ease, native } from "./motion";`
     - Line 74 (quoted in Problem CT-9) → `export const placeTiming = { plant: 480, close: duration.exit, land: 220, landStagger: 60 } as const;`
       (`placeTiming.close` also times the fallback `later(finish, (reduced ? 150 : placeTiming.close) + 160);` on line
       281; leave that line as it is: it follows the new 200 by itself.)
     - Delete line 75 `const drawer = Easing.bezier(0.32, 0.72, 0, 1);`. Keep `Easing` in the `react-native` import (line 14):
       line 753 still uses `Easing.linear`.
     - Line 252 → `    const open = { toValue: 1, duration: reduced ? 150 : duration.screen, easing: ease.drawer, useNativeDriver: native };`
     - Line 282 → `    const away = { toValue: 0, duration: reduced ? 150 : placeTiming.close, easing: ease.out, useNativeDriver: native };`
     - Do not touch the `release` branch (lines 271-280, from `    if (release && !reduced) {` through its `return;` and
       closing `}`: `sheetExit` and its local `curve` function, which is not the new `curve` table and is not imported).
   - `apps/customer/src/CartSheet.tsx`:
     - Line 5, current `import { Animated, Easing, Pressable, ScrollView, View, useWindowDimensions } from "react-native";` →
       `import { Animated, Pressable, ScrollView, View, useWindowDimensions } from "react-native";`
     - Line 11, current `import { native } from "@naturecare/ui/src/motion";` →
       `import { duration, ease, native } from "@naturecare/ui/src/motion";`
     - Delete line 23 `const SHEET = Easing.bezier(0.32, 0.72, 0, 1);` and the blank line after it (line 24), so one blank
       line stays between `import { thresholdProgress } from "./threshold";` and `export function CartSheet(`.
     - Line 39 (quoted in Problem CT-9) →
       `    Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? duration.screen : duration.exit, easing: open ? ease.drawer : ease.out, useNativeDriver: native })`
       Line 40 (`.start(…)`) stays.
   - `apps/customer/src/form.tsx`, the same four edits:
     - Line 4, current `import { Animated, Easing, Pressable, TextInput, View, useWindowDimensions, type TextInputProps } from "react-native";` →
       `import { Animated, Pressable, TextInput, View, useWindowDimensions, type TextInputProps } from "react-native";`
     - Line 8, current `import { native } from "@naturecare/ui/src/motion";` →
       `import { duration, ease, native } from "@naturecare/ui/src/motion";`
     - Delete line 31 `const SHEET = Easing.bezier(0.32, 0.72, 0, 1);` and the blank line after it, so one blank line stays
       between `Field`'s closing `}` and `export function Sheet(`.
     - Line 44 → `    Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? duration.screen : duration.exit, easing: open ? ease.drawer : ease.out, useNativeDriver: native })`
   - Confirm neither customer file declares its own `duration` or `ease` (`grep -n "const duration\|const ease" apps/customer/src/CartSheet.tsx apps/customer/src/form.tsx` prints nothing).

9. **One arrival hook.**
   - Create `packages/naturecare-ui/src/useArrival.ts` with the target code under **Target**.
   - `packages/naturecare-ui/src/index.ts`: after line 3 `export { duration, ease } from "./motion";` add
     `export { useArrival } from "./useArrival";`
   - `packages/naturecare-ui/src/Showcase.tsx`:
     - After the line `import { duration, ease, native, pressTo } from "./motion";` add
       `import { useArrival } from "./useArrival";`
     - Delete the whole private `function useArrival(delay: number, rise: number, arrives = true) { … }` (the 10 lines
       quoted in Problem CT-12, as plan 013 left them) and the blank line after it. Keep `const arrived = new Set<string>();`,
       `useArrives` and its doc comment exactly as 013 wrote them. Every call (`useArrival(0, 10, arrives)`,
       `useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 8, arrives)`, `useArrival(0, 8, arrives)`,
       `useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 6, arrives)`) stays as it is.
   - `packages/naturecare-ui/src/Deals.tsx`:
     - After the line `import { duration, ease, native, pressTo } from "./motion";` add
       `import { useArrival } from "./useArrival";`
     - Delete lines 36-49 (the doc comment `/** Arrives once: rises 8px and fades in (in place at once under reduced motion). */`
       through the hook's closing `}`, quoted in Problem CT-12) and the blank line after them.
     - In `DailyDealCard`: `  const arrival = useArrival();` → `  const arrival = useArrival(0, 8);`
     - In `ComboCard`: `  const arrival = useArrival(Math.min(index, 6) * dealTiming.stagger);` →
       `  const arrival = useArrival(Math.min(index, 6) * dealTiming.stagger, 8);`
     - Header line 12 `//   - DailyDealCard and ComboCard arrive once: rise 8px and fade in over duration.enter (280ms, ease.out); a list of`
       and line 13 `//     bundles staggers them by duration.stagger (45ms) through \`index\`.` become:

       ```tsx
       //   - DailyDealCard and ComboCard arrive once (./useArrival, shared with the showcase): rise 8px and fade in over
       //     duration.enter (280ms, ease.out); a list of bundles staggers them by duration.stagger (45ms) through `index`.
       //     Interrupted, an arrival lands at rest.
       ```

     - `dealTiming.rise` is no longer read in this file once the private hook is gone (the kit hook uses
       `duration.enter`, the same 280ms); keep the key in the exported table (the test in Step 1 pins the whole line).
     - `useEffect`, `useRef` and `useState` stay imported (the countdown and `ComboCard` use them). Leave 019's
       `DealPanel` changes, its header block and its import line untouched.

10. Run `cd apps/marketer && npm test`: the new test passes. Then run every mechanical check below.

11. Set this plan's Status line to `DONE`. In `plans/README.md`, if the table has a 022 row, set its status to `DONE`;
    otherwise add, after the highest-numbered row:

    ```markdown
    | 022 | [Give the kit one family of curves and name the offers' shared motion moments once](022-kit-motion-tokens.md) | LOW | DONE |
    ```

## Boundaries

- Do NOT touch `apps/marketer/src/design/motion.ts`, `apps/captain/src/ui/easing.ts` (plan 020's `KIT_EASE_OUT` stays),
  any captain file, the console (`console-app.js`, its CSS), or `GoalBar.tsx`.
- Do NOT touch the other kit files that still type a bezier (`ActionTabBar.tsx:28`, `FilterChips.tsx:23`,
  `CategoryCircles.tsx:31`, `SortableList.tsx:33`, `PromoBanner.tsx:18`, `MetricTile.tsx:13`, `CountBadge.tsx:13`,
  `PeopleRow.tsx:16`) or `OrderOffer.tsx`'s private `useArrival(arriveOnMount, onLand)` (a different hook): they are
  outside these findings. List them in your report as a follow-up.
- Do NOT edit the 11 importers of `curves.ts`; only its values change under them.
- Do NOT change any start scale, `offerMotion.pop` (200), `shineDelay`, `shine`, `nudge`, `freeLineTiming.rise`/`remove`,
  `basketTiming` other than `washIn`/`washOut`, `basketGiftTiming.popGap`/`swap`, `rollTiming`, `placeTiming.plant`/
  `land`/`landStagger`, any reduced-motion duration (cart and form sheets 120, place picker 150), any reduced-motion
  branch, or the place picker's drag-release exit.
- Do NOT move any kit component to Reanimated or any Reanimated code to core `Animated`. Keep `useNativeDriver: native`
  where it is, and `useNativeDriver: false` on the pump counter's width.
- Do NOT undo or re-edit anything plans 013–021 changed; edit only the quoted text named here.
- Do NOT change markup, layout, test IDs or accessibility labels. Do NOT add dependencies.
- If any quoted "current" text is not found (drift since 690ad267 beyond the plans listed above), STOP and report
  instead of improvising.

## Verification

- **Mechanical** (each must exit 0):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test` (includes the new
    `kit-motion-tokens.test.ts`, which failed before Step 2)
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs` (every test passes, including
    plan 013's "the store arrives once a session…" and the cart and checkout journeys).
  - From the repo root: `grep -rn "Easing.bezier(" packages/naturecare-ui/src` prints only the four `...curve.` lines in
    `motion.ts`, the three in `curves.ts`, and the eight files listed in Boundaries;
    `grep -rn "bezier(0.32, 0.72" apps packages --include=*.ts --include=*.tsx | grep -v node_modules` prints nothing;
    `grep -rn "function useArrival(" packages/naturecare-ui/src` prints exactly two lines: `useArrival.ts` (the kit hook,
    `export function useArrival(delay: number, rise: number, arrives = true) {`) and `OrderOffer.tsx` (its own different
    hook, `function useArrival(arriveOnMount: boolean, onLand?: () => void) {`).
- **Feel check** (Arabic RTL, phone width 390 and 320; the customer app on the local export, the marketer app on the web
  preview or a device). For slow motion on the web: Chrome DevTools, Performance panel with Screenshots on and CPU 6x
  slowdown, record the interaction and step through the filmstrip (the native-driver animations run as JS on the web,
  so the Animations panel does not show them).
  - **Customer cart sheet**: open it from the cart button. It rises (phone) or slides in from the left edge (≥ 840px)
    leaving the edge at once and settling long over 320ms. Close it with the scrim and with ✕: it goes in 200ms, starting
    fast, visibly quicker than it came, with no slow tail. Tap the cart button and the scrim alternately 6–8 times
    quickly: each time the sheet turns from wherever it is (no jump back to fully open or closed), and it never stays
    half visible.
  - **Customer sign-in and order-confirm sheet** (`form.tsx`): the same open and close as the cart (it is "the cart's own
    motion").
  - **Place picker** (checkout, «أين يصل الطلب؟»): opens over 320ms on the drawer curve as before. ✕, the scrim and Back
    close it in 200ms, fast start, soft end. Pick an area: the pin plants (480ms), the sheet goes (200ms), the value lands
    in its field; nothing overlaps or waits. Drag the sheet down and let go: it leaves at the finger's speed exactly as
    before.
  - **Pump counter**: on a customer product page with an offer, raise the quantity until the figure of «توفيرك مع العرض»
    gains a digit (or, in the cart, «توفيرك التقديري مع العروض»), then lower it until it loses one. In slow motion the leaving digit starts narrowing on the first frame (no hesitation)
    and slows into its end, mirroring the arriving one; the brisk wheels all land within 220–320ms. Tap +/− rapidly: a
    digit caught mid-collapse turns back from where it is.
  - **Offer moments**: in the seller's cart (marketer, `FreeOfferParts`) or the captain's private-sale cart, reach a 1+1
    so the free-gift line (`FreeLine`) arrives, then add until the basket card (`BasketBar`) reaches a tier; in the
    customer's cart (or on its product page), reach an offer so its nudge (`OfferNudgeLine`) turns to the check. The gold
    light comes up in 180ms and fades over 600ms on all three: the same light, no longer a longer tail on the gift line
    and the basket card. The check, the gift disc, the bundle count and the gift pictures pop over 320ms from their own start
    scales, as before.
  - **OfferPrice**: where a re-quoted figure emphasizes (the checkout total after plan 016), the gold behind the figure
    comes up in 60ms on the ease-out curve and fades over 280ms; the figure still settles from 96% with its small
    overshoot.
  - **Arrivals**: first visit to a customer store: tiles rise 8 points and fade in, right to left, 45ms apart. Back from
    a product and filter chips: everything in place (plan 013). Tap category chips 8–10 times quickly on a first visit:
    no tile is ever left faded or half risen. Marketer «كما يراه الزبون» (the showcase), and the marketer's products home
    (`HomeDeals`: today's deal, `DailyDealCard`, and the bundles, `ComboCard`; the captain's private sale also shows
    `DailyDealCard`): each arrives once, staggered in reading order; leave the screen mid-arrival and come back, every
    card is at rest (never half faded).
  - **Kit Reanimated components on the new in-out**: marketer product page «التفاصيل» (`Disclosure`): toggle it 5 times
    quickly; the chevron turns smoothly both ways and retargets mid-turn. Swipe the picture deck and watch its first-visit
    nudge (`SwipeDeck`), the option picker's glide (`OptionPicker`), the OTP field and the download button: the motion is
    a little softer in the middle than before and nothing overshoots or stutters.
  - **Marketer product page curves** (`Product.tsx`): change the option; the picture fades in over 220ms; add to cart;
    «عرض السلة» rises in after the tick; the action column grows. These look exactly as before (same values, now
    imported).
  - **Reduced motion on** (system setting, or DevTools Rendering → `prefers-reduced-motion: reduce`): sheets fade in and
    out in 120ms (cart, form) and 150ms (place picker) with no rise; arrivals are in place at once; the wash does not
    light, while the words, the check and the haptics remain; pump digits change at once.
  - Say plainly in your report what could not be tried on a real iPhone or Android device.
- **Done when**: the new test failed before the change and passes after it; all three app suites and the customer
  journeys pass; the greps above print what they say; `curves.ts` builds `EASE_OUT`, `EASE_IN_OUT`, `EASE_POP` from
  `motion.ts`'s `curve`; the five offer tables name `duration.pop`, `duration.popAfter` and `washTiming`;
  `docs/product-details-redesign.ar.md:102` names `ease-out (0.16, 1, 0.3, 1)`; and the feel checks hold.
