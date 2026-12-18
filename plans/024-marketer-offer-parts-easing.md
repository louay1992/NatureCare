# 024 — Ease the marketer's offer parts on the kit clock, keep a fade under reduced motion, and pop a bundle when it becomes whole

- **Status**: DONE
- **Commit**: 690ad267
- **Severity**: LOW
- **Category**: 2. Easing & duration + 6. Accessibility + 8. Missed opportunities
- **Estimated scope**: 5 files, about 90 changed lines, all in the marketer app:
  `apps/marketer/src/live/storefront/FreeOfferParts.tsx` (~12), `apps/marketer/src/live/screens/Cart.tsx` (~45),
  `apps/marketer/src/live/showcase/ShowcaseOffers.tsx` (~12), `apps/marketer/src/design/motion.ts` (3), and one new unit test
  `apps/marketer/tests/offer-parts-motion.test.ts` (~45). Plus one row in `plans/README.md`. No kit file, no customer,
  captain or console file.

## Run order and overlap with other plans

This plan runs **after plans 013–023**. Line numbers below are those of commit `690ad267`. Earlier plans shift some of
them, so **find every anchor by its quoted text, not by its line number**, and never undo what an earlier plan changed.

| File | Earlier plans that edit it | What this plan touches there |
| --- | --- | --- |
| `apps/marketer/src/live/screens/Cart.tsx` | **019**: line 15 (the `lucide-react-native` import), lines 48-49 (the long `@naturecare/ui` import: adds `OfferNudgeLine`, `dealReached`) and replaces `CartDealHint` (lines 307-318). 014 only cites `Cart.tsx:352` as an exemplar. | Line 13 (the Reanimated import), line 37 (the `design/motion` import) and one new import line after it, one new line in `CartScreen` after `const textScale = useTextScale();`, three new constants before `function DeleteButton`, the cart line's `Animated.View` (lines 192-193), the `<CartCombos …/>` call (line 233) and `CartCombos` (lines 320-335). It never touches the lines 019 edits. |
| `apps/marketer/src/live/storefront/FreeOfferParts.tsx` | None. 019 only cites lines 45-51 as an exemplar. | Header lines 13-15, the `@naturecare/ui` import (lines 20-23), one new import line, the `fade` constant (lines 32-33), `FreeOfferBlock`'s first hook lines and the free line's wrapper (line 50). |
| `apps/marketer/src/live/showcase/ShowcaseOffers.tsx` | None. | Imports (lines 8, 10, one new line), the `appear` constant (line 27), three components' first lines, three `entering={appear}` props. |
| `apps/marketer/src/design/motion.ts` | None. 022 lists it under "Do NOT touch" for itself and keeps its `EASE_OUT`/`EASE_IN_OUT` as they are. | One re-export line after line 12. |

Plans 013, 014, 015 (kit `OfferPitch.tsx` and friends), 016 (customer checkout), 017 (console), 018 (captain), 020
(captain and kit), 021 (customer and kit) and 023 (kit presses and reduced motion: `Showcase.tsx`, `Toast.tsx`,
`FreeOffer.tsx`, `Deals.tsx`, … only kit files) edit none of these five files. 022 edits
`apps/marketer/src/live/screens/Product.tsx`, which this plan only **cites** (its `CART_ENTER` / `CART_ENTER_QUIET` pair);
it is not edited here. 022 and 023 shift the line numbers of the kit exemplars cited below (`FreeOffer.tsx`, `Deals.tsx`);
they are read, never edited, so find them by their quoted text. Before you start, read `plans/README.md`; if any plan
listed there that ran before this one now edits a file of this plan, re-find this plan's anchors by their quoted text
after it, and if it changed one of the exact lines this plan replaces, STOP and report.

**Preconditions (plan 022 has landed):** both commands must print a line, otherwise STOP and report "run 022 first":

```sh
grep -n "export const EASE_POP" packages/naturecare-ui/src/curves.ts
grep -n "pop: 320" packages/naturecare-ui/src/motion.ts
```

**A correction to the brief this plan was written from:** it said `design/motion.ts` "re-exports the kit/curves values"
and that after 022 its `EASE_OUT` equals the kit's `ease.out`. Neither is true at `690ad267`, and 022 does not change it:
`apps/marketer/src/design/motion.ts:11` is `export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);`, the marketer app's own
Reanimated ease-out, and 022 says "The marketer app's own Reanimated curves (`apps/marketer/src/design/motion.ts`
`EASE_OUT`, `EASE_IN_OUT`) stay as they are." This plan uses that `EASE_OUT` (it is the house curve for marketer Reanimated
code, pinned by `apps/marketer/tests/apple-money.test.ts:217`). Do not change its value here.

## Problem

Three places in the marketer app's offer pieces animate with Reanimated on Reanimated's default curve
(`Easing.inOut(Easing.quad)`, a symmetric curve that starts slowly, wrong for things entering and leaving) and on
hand-typed durations that match none of the kit's tokens; two of them have nothing at all under reduced motion; and one
moment she works toward, a bundle becoming whole in her cart, teleports in.

### EO-3 / CT-5: the free offer's fades (`FreeOfferParts.tsx`)

```tsx
// apps/marketer/src/live/storefront/FreeOfferParts.tsx:32-33 — current
const fade = { entering: FadeIn.duration(180).reduceMotion(ReduceMotion.System), exiting: FadeOut.duration(140).reduceMotion(ReduceMotion.System),
  layout: LinearTransition.duration(200).reduceMotion(ReduceMotion.System) };
```

No `.easing(...)` anywhere, so all three run on Reanimated's default `inOut(quad)`. The exit is 140ms, shorter than any
kit exit (`duration.exit` is 200). It is spread on four wrappers:

```tsx
// apps/marketer/src/live/storefront/FreeOfferParts.tsx:50-53 — current (the free line)
      {free.line && <Animated.View {...fade}>
        <FreeLine name={free.line.name} qty={free.line.qty} message={free.message} arriveOnMount={arrive} icon={giftIcon(17)} onHaptic={haptic}
          note={freeLineNote(free.offer)} testID={`${id}-line`} />
      </Animated.View>}
// :54 — the hint
      {!!free.hint && <Animated.View {...fade}><FreeHint text={free.hint} icon={giftIcon(16)} testID={`${id}-hint`} /></Animated.View>}
// :56 — the removed note
      {free.removed && <Animated.View {...fade}>
// :167 — the cart's basket tiers
    <Animated.View {...fade}>
```

On the free line it also **doubles the entrance**: when `arrive` is set the kit's `FreeLine` plays its own arrival (it rises
8px and fades in over `freeLineTiming.rise` = `duration.enter` 280ms `ease.out`, its disc pops, a gold wash passes,
`packages/naturecare-ui/src/FreeOffer.tsx:135-147,162`), while the wrapper fades the same line in over 180ms on another curve.
Two opacity ramps multiply: the line stays fainter than the kit intends for most of its rise. Under reduced motion the kit
line is still (`FreeOffer.tsx:116` `const still = reduced || !arriveOnMount;`) and `ReduceMotion.System` makes Reanimated
skip the wrapper too, so the hint, the removed note and the line simply pop in and out: no feedback at all, where reduced
motion asks for gentler, not none.

### EO-12 / A11Y-6: a removed cart line (`Cart.tsx`)

```tsx
// apps/marketer/src/live/screens/Cart.tsx:191-193 — current
      {lines.map(({ i, p, preview }) => (
        <Animated.View key={i.product_id} layout={LinearTransition.duration(220).reduceMotion(ReduceMotion.System)}
          exiting={FadeOutRight.duration(220).reduceMotion(ReduceMotion.System)}>
```

220ms on the default `inOut(quad)` curve for both the line that leaves and the lines below that close the gap: the exit
hesitates at the start, exactly when she has just tapped the bin. Under reduced motion `ReduceMotion.System` removes both,
so the line vanishes with no trace of where it went (the «أُزيل المنتج من السلة» banner with «تراجع» is the only cue).
The product page already solves the same pair for «عرض السلة»:

```tsx
// apps/marketer/src/live/screens/Product.tsx:43-44 — current (exemplar, not edited by this plan; plan 022 swaps line 43's bezier for EASE_OUT)
const CART_ENTER = FadeInDown.duration(200).delay(360).easing(Easing.bezier(0.23, 1, 0.32, 1)).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] });
const CART_ENTER_QUIET = FadeIn.duration(160);
// :597
            {!!purchase.saved && <Animated.View entering={reduced ? CART_ENTER_QUIET : CART_ENTER} ref={webUnpin}>
```

### EO-13: the offers sheet's faces (`ShowcaseOffers.tsx`)

```tsx
// apps/marketer/src/live/showcase/ShowcaseOffers.tsx:27 — current
const appear = FadeIn.duration(200).reduceMotion(ReduceMotion.System);
```

Used at `:83` (the list «عروضي»), `:222` (the editor) and `:348` (a chosen product's card). A pure fade on the default curve:
when «عرض جديد» swaps the list for the editor, or «رجوع إلى عروضي» swaps back, the new face just brightens in place, with
no hint that it is a new layer of the same sheet, and the ramp starts slowly. Under reduced motion, nothing.

### Missed opportunity: a bundle that becomes whole in the cart (`Cart.tsx`, `CartCombos`)

```tsx
// apps/marketer/src/live/screens/Cart.tsx:320-335 — current
/** The bundles the cart holds whole, with how many sets; the server prices them at the review. */
function CartCombos({ catalog, cart }: { catalog: Catalog; cart: Item[] }) {
  const held = readCombos(catalog.combos).map((combo) => ({ combo, sets: comboSets(combo, cart) })).filter((entry) => entry.sets > 0);
  if (!held.length) return null;
  return (
    <Card style={{ gap: space.xs }} tone="gold">
      {held.map(({ combo, sets }) => (
        <View key={combo.id} testID={`cart-combo-${combo.id}`} style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          <OfferTag label={sets > 1 ? `باقة ×${sets}` : "باقة"} tone="gold" size="small" />
          <Txt kind="small" style={{ flex: 1 }}>{`«${combo.title}» بسعر ${formatMoney(combo.price)} بدل ${formatMoney(combo.regular_price)}`}</Txt>
        </View>
      ))}
      <Txt kind="caption" tone="faint">تُحسب كل باقة كاملة بسعرها عند مراجعة الطلب.</Txt>
    </Card>
  );
}
```

Called at `Cart.tsx:233` as `<CartCombos catalog={catalog} cart={sales.cart} />`. When her «+» on a cart line completes a
bundle (or a second set), the «باقة» row (or «باقة ×2») just appears. On the home, the kit's `ComboCard` marks the same
moment: its «في السلة» count pops once from 0.6 with `ease.pop` over 320ms when the count grows, never on mount
(`packages/naturecare-ui/src/Deals.tsx:208-216`):

```tsx
// packages/naturecare-ui/src/Deals.tsx:208-216 — current (exemplar, not edited by this plan; 022 renames 320 to duration.pop)
  const pop = useRef(new Animated.Value(1)).current;
  const last = useRef(inCart);
  useEffect(() => {
    if (inCart > last.current) {
      onHaptic?.("success");
      if (!reduced) { pop.setValue(0.6); Animated.timing(pop, { toValue: 1, duration: dealTiming.pop, easing: ease.pop, useNativeDriver: native }).start(); }
    }
    last.current = inCart;
  }, [inCart, onHaptic, pop, reduced]);
```

The cart is where she actually completes the bundle, and it shows nothing.

## Target

All values come from the kit's tokens (`packages/naturecare-ui/src/motion.ts`, after 022: `duration.feedback` 180,
`duration.exit` 200, `duration.pop` 320) and the marketer's Reanimated curves (`apps/marketer/src/design/motion.ts`:
`EASE_OUT` = `Easing.bezier(0.23, 1, 0.32, 1)` for anything entering or leaving, `EASE_IN_OUT` =
`Easing.bezier(0.77, 0, 0.175, 1)` for something that moves while on screen; new re-export `EASE_POP` = the kit's
`curves.ts` twin of `ease.pop`, `bezier(0.34, 1.56, 0.64, 1)`). Exits use ease-out too (owner's decision, 15 December
2026); there is no ease-in. The rows that slide to make room or close a gap are on-screen movement, so they take
`EASE_IN_OUT` (the audit's rule "moving / morphing on screen → ease-in-out", and the house idiom for a layout glide:
`apps/marketer/src/live/storefront/controls.tsx:23`
`const frameTransition = LinearTransition.duration(200).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System);`, also
`DraftSheet.tsx:27` and the product page's `ACTION_GROW`).

| Where | Before | After (motion on) | After (reduced motion) |
| --- | --- | --- | --- |
| Free offer: hint, removed note, tiers enter | `FadeIn` 180ms, default `inOut(quad)` | `FadeIn` `duration.feedback` (180) `EASE_OUT` | the same fade (opacity only, `ReduceMotion.Never`) |
| Free offer: they leave | `FadeOut` 140ms, default curve | `FadeOut` `duration.exit` (200) `EASE_OUT` | the same fade |
| Free offer: neighbours make room | `LinearTransition` 200ms, default curve | `LinearTransition` `duration.exit` (200) `EASE_IN_OUT` | at once (`ReduceMotion.System`) |
| Free line wrapper, `arrive` set | wrapper fade **plus** the kit's arrival | the kit's arrival only (wrapper `entering` undefined) | wrapper fade (the kit line is still) |
| Free line wrapper, `arrive` not set | wrapper fade 180ms default curve | wrapper fade `duration.feedback` `EASE_OUT` | the same fade |
| Cart line removed | `FadeOutRight` 220 + `LinearTransition` 220, default curve | `FadeOutRight` `duration.exit` (200) `EASE_OUT` + `LinearTransition` `duration.exit` (200) `EASE_IN_OUT` | `FadeOut` `duration.exit` (200) `EASE_OUT` (`ReduceMotion.Never`), no layout transition |
| Offers sheet faces, chosen product card | `FadeIn` 200, default curve | `FadeInDown` 200 `EASE_OUT`, rising from `translateY: 6` | `FadeIn` 200 `EASE_OUT` (`ReduceMotion.Never`) |
| Cart bundle becomes whole or gains a set, after her own change | appears at once | its «باقة» tag pops from scale 0.6 to 1 over `duration.pop` (320) `EASE_POP` | the tag fades in from 0 over `duration.feedback` (180) `EASE_OUT` |
| Cart bundles already whole when the cart opens | still | still | still |

Why `FadeInDown` and not `FadeIn` with a transform: Reanimated's `FadeIn` animates opacity only and is typed
`ComplexAnimationBuilder<{ opacity: number }>`
(`apps/marketer/node_modules/react-native-reanimated/src/layoutReanimation/defaultAnimations/Fade.ts:22-57`), so
`FadeIn.withInitialValues({ opacity: 0, transform: [...] })` fails the typecheck and would never move. `FadeInDown`
animates `translateY` to 0; with `withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] })` it rises 6pt into place,
exactly as `CART_ENTER` does on the product page.

Why `ReduceMotion.Never` on the reduced-motion fades: Reanimated's builders default to `ReduceMotion.System`
(`.../animationBuilder/BaseAnimationBuilder.ts:14`), which skips the animation entirely when the system setting is on. The
gentle opacity fade must play there, so it opts out of the skip, as `apps/marketer/src/live/OtpScreen.tsx:239`
(`FadeIn.duration(200).reduceMotion(ReduceMotion.Never)`) does. Movement (the layout transitions, `FadeOutRight`,
`FadeInDown`) keeps `ReduceMotion.System` and is also branched away by the live setting.

RTL: `translateY` and `scale` need no mirroring. `FadeOutRight` keeps its physical direction (unchanged by this plan). The
bundle row is already `row-reverse`, so the tag that pops sits at the right edge, where reading starts.

## Repo conventions to follow

- Marketer files take Reanimated curves from the app's `design/motion`. Exemplar:
  `apps/marketer/src/live/screens/Orders.tsx:14` `import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";`.
  Never retype `Easing.bezier(...)` in a screen (`apps/marketer/tests/apple-money.test.ts:217`). A layout glide takes
  `EASE_IN_OUT`: `apps/marketer/src/live/storefront/controls.tsx:20,23`.
- Kit durations come from the kit. Exemplar: `apps/marketer/src/live/storefront/HomeRailRow.tsx:6`
  `import { duration, offerTagColors, useUITheme } from "@naturecare/ui";`. In `Cart.tsx`, whose long `@naturecare/ui`
  import belongs to plan 019's edits, use the kit's deep path instead, as `design/motion.ts:4` does for `physics`:
  `import { duration } from "@naturecare/ui/src/motion";`.
- Reduced motion in marketer screens: the kit's `useReduceMotion()` (the marketer's `KitBridge.tsx:42-43` feeds it the live
  `useReducedMotionSetting()`). `Cart.tsx` already imports it (line 49); `apps/marketer/src/live/showcase/ShowcaseScreen.tsx:19,662`
  uses it the same way.
  Never import Reanimated's `useReducedMotion` (`apps/marketer/tests/reduced-motion-hook.test.ts`).
- A motion pair branched on reduced motion: `Product.tsx:43-44,597` (`entering={reduced ? CART_ENTER_QUIET : CART_ENTER}`).
- "Only after her own change here": the cart's `touched` state, `Cart.tsx:104-105` and `:212`
  (`<FreeOfferBlock … arrive={touched} …>`).
- Reanimated shared values in this file: `DeleteButton`, `Cart.tsx:74-78` (`useSharedValue`, `.set(...)` to write, `.value`
  inside `useAnimatedStyle`).
- App code that already uses Reanimated keeps it; never move a kit component to Reanimated (no kit file is touched here).

## Steps

1. **Preconditions.** Run the two `grep` commands under "Run order"; both must print a line. Read `plans/README.md`, and
   confirm `git diff 690ad267 -- apps/marketer/src/live/storefront/FreeOfferParts.tsx apps/marketer/src/live/showcase/ShowcaseOffers.tsx apps/marketer/src/design/motion.ts`
   prints nothing and that the only changes to `apps/marketer/src/live/screens/Cart.tsx` since `690ad267` are plan 019's
   (line 15, lines 48-49, `CartDealHint`); otherwise STOP and report.

2. **`apps/marketer/src/design/motion.ts`.** After line 12 `export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);`
   insert:

   ```ts
   // The one overshoot, for a success pop (a bundle that becomes whole in the cart): the kit's ease.pop as a Reanimated
   // curve, taken from the kit rather than retyped.
   export { EASE_POP } from "@naturecare/ui/src/curves";
   ```

   Nothing else in this file changes (`EASE_OUT` and `EASE_IN_OUT` keep their values).

3. **`apps/marketer/src/live/storefront/FreeOfferParts.tsx`.**
   1. Replace header lines 13-15:

      ```ts
      // Motion: the kit's FreeLine arrival (rise, disc pop, gold wash) when the free pieces appear after her own change; the
      // hint and the removed state come and go with a short fade (Reanimated, reduced motion respected). The toggle's
      // haptic is a «selection»; the arrival's a «success».
      ```

      with:

      ```ts
      // Motion: the kit's FreeLine arrival (rise, disc pop, gold wash) when the free pieces appear after her own change, and
      // then it is the line's only entrance; otherwise, and with reduced motion (the kit's line is then still), its wrapper
      // fades it in. The hint, the removed note and the tiers fade in over duration.feedback (180ms) and out over
      // duration.exit (200ms), ease-out, and the rows around them glide to make room on the exit's clock (ease-in-out,
      // they move on screen). With reduced motion the fades stay (opacity only) and the rows move at once. The toggle's
      // haptic is a «selection»; the arrival's a «success».
      ```

   2. In the `@naturecare/ui` import (lines 20-23), change its first list line

      `  BasketBar, BasketBlocked, BasketGiftList, BasketGiftOffer, BasketTiers, FreeHint, FreeLine, basketChosen, basketGiftImage, basketOfferCopy, freeLineNote, freeLinesOf, readBasket, basketNote,`

      to (add `duration` and `useReduceMotion` at the end):

      `  BasketBar, BasketBlocked, BasketGiftList, BasketGiftOffer, BasketTiers, FreeHint, FreeLine, basketChosen, basketGiftImage, basketOfferCopy, freeLineNote, freeLinesOf, readBasket, basketNote, duration, useReduceMotion,`

   3. After line 27 `import { useKitHaptics } from "../../design/Feedback";` add:

      `import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";`

   4. Replace the `fade` constant (lines 32-33, quoted in Problem) with:

      ```tsx
      // Opacity fades play under reduced motion too (gentler, not none); the rows making room (on-screen movement,
      // ease-in-out) do not.
      const fade = {
        entering: FadeIn.duration(duration.feedback).easing(EASE_OUT).reduceMotion(ReduceMotion.Never),
        exiting: FadeOut.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never),
        layout: LinearTransition.duration(duration.exit).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System),
      };
      ```

   5. In `FreeOfferBlock`, after `  const haptic = useKitHaptics();` (the one directly under
      `export function FreeOfferBlock(`, line 45) add:

      ```tsx
        const reduced = useReduceMotion();
      ```

   6. Replace line 50 `      {free.line && <Animated.View {...fade}>` with:

      ```tsx
            {free.line && <Animated.View entering={arrive && !reduced ? undefined : fade.entering} exiting={fade.exiting} layout={fade.layout}>
      ```

      Lines 51-53 (the `FreeLine` and the closing `</Animated.View>}`) stay. Lines 54, 56 and 167 keep `{...fade}`.

4. **`apps/marketer/src/live/screens/Cart.tsx`.** (019 edits lines 15, 48-49 and `CartDealHint`: leave them.)
   1. Replace line 13

      `import Animated, { FadeOutRight, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";`

      with:

      `import Animated, { FadeOut, FadeOutRight, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";`

   2. Replace line 37 `import { timing } from "../../design/motion";` with these two lines:

      ```tsx
      import { EASE_IN_OUT, EASE_OUT, EASE_POP, timing } from "../../design/motion";
      import { duration } from "@naturecare/ui/src/motion";
      ```

   3. Directly above `function DeleteButton({ label, remove }: { label: string; remove: () => void }) {` (line 72) insert,
      followed by one blank line:

      ```tsx
      // A cart line she removes slides right as it fades (duration.exit, 200ms, ease-out), and the lines below glide up to
      // close the gap on the same clock (ease-in-out: they move on screen). With reduced motion it only fades, on the same
      // clock, and the lines below move up at once (the product page's CART_ENTER / CART_ENTER_QUIET pair).
      const LINE_EXIT = FadeOutRight.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
      const LINE_EXIT_QUIET = FadeOut.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
      const LINE_SHIFT = LinearTransition.duration(duration.exit).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System);
      ```

   4. In `CartScreen`, after `  const textScale = useTextScale();` (line 93, the one inside `export function CartScreen(`)
      add:

      ```tsx
        const reduced = useReduceMotion();
      ```

      It must stay above every early `return` of `CartScreen` (the first is `if (view === "pending") return …`, line 147).

   5. Replace lines 192-193 (quoted in Problem, from `        <Animated.View key={i.product_id} layout={LinearTransition…`
      through `          exiting={FadeOutRight.duration(220).reduceMotion(ReduceMotion.System)}>`) with:

      ```tsx
              <Animated.View key={i.product_id} layout={reduced ? undefined : LINE_SHIFT}
                exiting={reduced ? LINE_EXIT_QUIET : LINE_EXIT}>
      ```

   6. Replace line 233 `      <CartCombos catalog={catalog} cart={sales.cart} />` with:

      ```tsx
            <CartCombos catalog={catalog} cart={sales.cart} arrive={touched} />
      ```

   7. Replace the whole `CartCombos` (lines 320-335, quoted in Problem, from its doc comment
      `/** The bundles the cart holds whole, …` through its closing `}`) with:

      ```tsx
      /** The bundles the cart holds whole, with how many sets; the server prices them at the review. `arrive`: she has changed
       *  the cart here, so a bundle that becomes whole (or gains a set) now marks it. */
      function CartCombos({ catalog, cart, arrive }: { catalog: Catalog; cart: Item[]; arrive: boolean }) {
        const held = readCombos(catalog.combos).map((combo) => ({ combo, sets: comboSets(combo, cart) })).filter((entry) => entry.sets > 0);
        if (!held.length) return null;
        return (
          <Card style={{ gap: space.xs }} tone="gold">
            {held.map(({ combo, sets }) => <CartComboRow key={combo.id} combo={combo} sets={sets} arrive={arrive} />)}
            <Txt kind="caption" tone="faint">تُحسب كل باقة كاملة بسعرها عند مراجعة الطلب.</Txt>
          </Card>
        );
      }

      // A bundle that becomes whole, or gains a set, after her own change here pops its tag once from 0.6 with the kit's
      // success pop (duration.pop, 320ms, ease.pop), as the kit's ComboCard pops its «في السلة» count; with reduced motion the
      // tag fades in over duration.feedback (180ms) instead. Bundles already whole when the cart opens stay still.
      function CartComboRow({ combo, sets, arrive }: { combo: ReturnType<typeof readCombos>[number]; sets: number; arrive: boolean }) {
        const reduced = useReduceMotion();
        const last = useRef(arrive ? 0 : sets);
        // A row that mounts because of her change starts at the pop's first frame, so it never shows full size first.
        const scale = useSharedValue(arrive && !reduced ? 0.6 : 1);
        const opacity = useSharedValue(arrive && reduced ? 0 : 1);
        useEffect(() => {
          if (arrive && sets > last.current) {
            if (reduced) {
              opacity.set(0);
              opacity.set(withTiming(1, { duration: duration.feedback, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
            } else {
              scale.set(0.6);
              scale.set(withTiming(1, { duration: duration.pop, easing: EASE_POP, reduceMotion: ReduceMotion.Never }));
            }
          }
          last.current = sets;
        }, [arrive, sets, reduced, scale, opacity]);
        const pop = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
        return (
          <View testID={`cart-combo-${combo.id}`} style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
            <Animated.View style={pop}><OfferTag label={sets > 1 ? `باقة ×${sets}` : "باقة"} tone="gold" size="small" /></Animated.View>
            <Txt kind="small" style={{ flex: 1 }}>{`«${combo.title}» بسعر ${formatMoney(combo.price)} بدل ${formatMoney(combo.regular_price)}`}</Txt>
          </View>
        );
      }
      ```

      `useEffect` and `useRef` are already imported (line 10); `useReduceMotion`, `OfferTag`, `readCombos`, `comboSets` are
      in the `@naturecare/ui` import (lines 48-49). The `testID`, the row's layout and its words are unchanged.

5. **`apps/marketer/src/live/showcase/ShowcaseOffers.tsx`.**
   1. Line 8 `import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";` →
      `import Animated, { FadeIn, FadeInDown, ReduceMotion } from "react-native-reanimated";`
   2. Line 10 `import { MeaningBadge } from "@naturecare/ui";` → `import { MeaningBadge, useReduceMotion } from "@naturecare/ui";`
   3. After line 18 `import { formatDay, formatMoney } from "../../design/format";` add
      `import { EASE_OUT } from "../../design/motion";`
   4. Replace line 27 `const appear = FadeIn.duration(200).reduceMotion(ReduceMotion.System);` with:

      ```tsx
      // Each face of the sheet (the list, the editor) and a chosen product's card rise 6pt as they fade in (200ms, ease-out),
      // the shape of the product page's «عرض السلة»; with reduced motion they only fade.
      const appear = FadeInDown.duration(200).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] }).reduceMotion(ReduceMotion.System);
      const appearQuiet = FadeIn.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
      ```

   5. `OffersList`: after `  const colors = usePalette();` (line 74, directly under `  const styles = useStyles();` in
      `function OffersList(`) add `  const reduced = useReduceMotion();`.
   6. `OfferEditor`: after its first body line `  const styles = useStyles();` (line 159, directly after the signature that
      begins `function OfferEditor({ draft, lines, name, hideAmounts, offer,`) add `  const reduced = useReduceMotion();`.
   7. `ProductPicker`: after its first body line `  const styles = useStyles();` (line 337, directly after the signature that
      begins `function ProductPicker({ label, lines, name, chosen, skip, pick,`) add `  const reduced = useReduceMotion();`.
      It sits above the early `return` at `if (chosen && !picking) {`, as hooks must.
   8. Replace each of the three `entering={appear}` (lines 83, 222, 348) with `entering={reduced ? appearQuiet : appear}`.
      Nothing else on those lines changes. `grep -c "entering={appear}" apps/marketer/src/live/showcase/ShowcaseOffers.tsx`
      must print `0`.

6. **New test `apps/marketer/tests/offer-parts-motion.test.ts`** (apps tests are not Probity-guarded; run it once before
   steps 2-5 if you like, it fails, then passes after them):

   ```ts
   import assert from "node:assert/strict";
   import test from "node:test";
   import { readFileSync } from "node:fs";

   // The marketer's offer pieces on the motion clock (plan 024, 18 December 2026): ease-out on the kit's durations, one
   // entrance for an arriving free line, a gentle fade under reduced motion, and a bundle's pop when it becomes whole.
   const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

   test("the free offer's fades run on the kit's durations with ease-out, and an arriving free line has one entrance", () => {
     const parts = source("live/storefront/FreeOfferParts.tsx");
     assert.match(parts, /entering: FadeIn\.duration\(duration\.feedback\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.Never\)/);
     assert.match(parts, /exiting: FadeOut\.duration\(duration\.exit\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.Never\)/);
     assert.match(parts, /layout: LinearTransition\.duration\(duration\.exit\)\.easing\(EASE_IN_OUT\)\.reduceMotion\(ReduceMotion\.System\)/);
     assert.doesNotMatch(parts, /\.duration\(\d+\)/, "no hand-typed durations");
     assert.match(parts, /entering=\{arrive && !reduced \? undefined : fade\.entering\}/, "the kit's FreeLine arrival plays alone");
   });

   test("a removed cart line eases out on the exit's clock, and only fades with reduced motion", () => {
     const cart = source("live/screens/Cart.tsx");
     assert.match(cart, /const LINE_EXIT = FadeOutRight\.duration\(duration\.exit\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.System\);/);
     assert.match(cart, /const LINE_EXIT_QUIET = FadeOut\.duration\(duration\.exit\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.Never\);/);
     assert.match(cart, /const LINE_SHIFT = LinearTransition\.duration\(duration\.exit\)\.easing\(EASE_IN_OUT\)\.reduceMotion\(ReduceMotion\.System\);/);
     assert.match(cart, /layout=\{reduced \? undefined : LINE_SHIFT\}/);
     assert.match(cart, /exiting=\{reduced \? LINE_EXIT_QUIET : LINE_EXIT\}/);
     assert.doesNotMatch(cart, /\.duration\(220\)/);
   });

   test("a bundle that becomes whole in the cart pops its tag once, as the kit's ComboCard pops its count", () => {
     const cart = source("live/screens/Cart.tsx");
     assert.match(cart, /<CartCombos catalog=\{catalog\} cart=\{sales\.cart\} arrive=\{touched\} \/>/);
     const row = cart.slice(cart.indexOf("function CartComboRow"), cart.indexOf("function QuoteLine"));
     assert.ok(row.length > 0, "CartComboRow sits before QuoteLine");
     assert.match(row, /const last = useRef\(arrive \? 0 : sets\);/, "bundles whole when the cart opens stay still");
     assert.match(row, /scale\.set\(0\.6\);/);
     assert.match(row, /withTiming\(1, \{ duration: duration\.pop, easing: EASE_POP, reduceMotion: ReduceMotion\.Never \}\)/);
     assert.match(row, /withTiming\(1, \{ duration: duration\.feedback, easing: EASE_OUT, reduceMotion: ReduceMotion\.Never \}\)/, "reduced motion: a fade");
     assert.match(source("design/motion.ts"), /export \{ EASE_POP \} from "@naturecare\/ui\/src\/curves";/);
   });

   test("the offers sheet's faces rise 6pt as they fade in, and only fade with reduced motion", () => {
     const offers = source("live/showcase/ShowcaseOffers.tsx");
     assert.match(offers, /const appear = FadeInDown\.duration\(200\)\.easing\(EASE_OUT\)\.withInitialValues\(\{ opacity: 0, transform: \[\{ translateY: 6 \}\] \}\)\.reduceMotion\(ReduceMotion\.System\);/);
     assert.match(offers, /const appearQuiet = FadeIn\.duration\(200\)\.easing\(EASE_OUT\)\.reduceMotion\(ReduceMotion\.Never\);/);
     assert.equal((offers.match(/entering=\{reduced \? appearQuiet : appear\}/g) ?? []).length, 3);
   });
   ```

7. Set this plan's Status line to `DONE`. In `plans/README.md`, if the table has a 024 row, set its status to `DONE`;
   otherwise add, after the highest-numbered row:

   ```markdown
   | 024 | [Ease the marketer's offer parts on the kit clock, keep a fade under reduced motion, and pop a bundle when it becomes whole](024-marketer-offer-parts-easing.md) | LOW | DONE |
   ```

## Boundaries

- Do NOT touch any kit file (`packages/naturecare-ui/**`): `FreeLine`'s own arrival, `ComboCard`, `curves.ts`, `motion.ts`
  stay as 022 leaves them. Never move a kit component to Reanimated.
- Do NOT touch `apps/marketer/src/live/screens/Product.tsx` (022 edits it). Its `CART_ENTER_QUIET` (`FadeIn.duration(160)`,
  default `ReduceMotion.System`) also skips its fade under the system setting; list it in your report as a follow-up, do
  not fix it here.
- Do NOT touch the lines plan 019 edits in `Cart.tsx` (the `lucide-react-native` import, the `@naturecare/ui` import on
  lines 48-49, `CartDealHint`), the `DeleteButton`'s press motion, `QuoteFreeLines`, `QuoteBasket`, `QuoteBasketGift`,
  `CartBasketTiers`'s markup (it only inherits the new `fade`), or any other `Animated` use in these files.
- Do NOT change `EASE_OUT` or `EASE_IN_OUT` in `design/motion.ts`, the direction of `FadeOutRight`, any `testID`, any
  Arabic text, any layout or style other than wrapping the bundle's `OfferTag` in an `Animated.View`.
- Do NOT add a haptic to the bundle's pop (the stepper tap is the feedback for her press; a «success» there is a separate
  decision for the owner). Do NOT add dependencies.
- Do NOT commit the temporary feel-check edits below.
- If a quoted line does not match what you find (drift since `690ad267` beyond what 019, 022 or a 023 changed), STOP and
  report instead of improvising.

## Verification

- **Mechanical** (run once before the change too, so a failure that was already there is not blamed on this plan):
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test` exits 0 with no new warnings; the four tests
    in `tests/offer-parts-motion.test.ts` pass, and `tests/reduced-motion-hook.test.ts` and `tests/apple-money.test.ts`
    still pass.
  - `grep -n "Easing" apps/marketer/src/live/storefront/FreeOfferParts.tsx apps/marketer/src/live/screens/Cart.tsx apps/marketer/src/live/showcase/ShowcaseOffers.tsx`
    prints nothing (all curves come from `design/motion`).
  - Web export and journeys, in `apps/marketer`: `npm run -s export:web`, then each must pass:
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_FREE_OFFERS=1 FREE_OFFERS_PHASE=5 VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 node tests/e2e/web-journey.cjs dist out/shots/free-offers-5`
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_FREE_OFFERS=1 FREE_OFFERS_PHASE=6 DESIGN_THEME=night DESIGN_TEXT_SIZE=larger REDUCED_MOTION=1 VIEWPORT_WIDTH=320 VIEWPORT_HEIGHT=690 node tests/e2e/web-journey.cjs dist out/shots/free-offers-6-still`
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_SHOWCASE=1 VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 node tests/e2e/web-journey.cjs dist out/shots/showcase`
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_OFFERS=1 VIEWPORT_WIDTH=375 VIEWPORT_HEIGHT=812 node tests/e2e/web-journey.cjs dist out/shots/home-offers`
      (the CI group `limited-offers`, `.github/workflows/marketer-check.yml:292`, which walks the cart).
  - No customer, captain or console check is needed: no file they read changes.
- **Feel check** (local web export, synthetic answers; nothing below is committed). On the web these Reanimated animations
  run in JavaScript and the DevTools Animations panel cannot slow them: record video and step through it frame by frame
  (`RECORD_MOTION=1` writes it to `<out>/motion/`; for example
  `ffmpeg -i <video>.webm -vf fps=60 <scratch dir>/frames/%04d.png`, if ffmpeg is installed).
  - Temporary bundle fixture, in `apps/marketer/tests/e2e/review-free-offers.cjs`. The catalogue the app reads is filled
    by the fixture's `install(target)` (`review-products-home.cjs`'s `install` copies only categories, products,
    collections and rankings, so a `combos` field set on `home.full` would never reach the app):
    1. In `createFreeOffersFixture`'s returned object, in `install(target)`, directly after
       `      if (tiers.length) target.basket_offers = tiers;`, add:

       ```js
             if (process.env.FEEL_024 === "1") target.combos = [{ id: "feel-combo", title: "باقة الترطيب والأسنان", description: "", price: 100000, regular_price: 122000, ends_at: null, remaining: null,
               parts: [{ product_id: "h4", name: "كريم الترطيب العميق", image: null, qty: 2, price: 43000, regular_price: 52000 },
                 { product_id: "h7", name: "معجون أسنان بالأعشاب", image: null, qty: 1, price: 14000, regular_price: 18000 }] }];
       ```

       (At the cart step the walk has h4 × 1 and h7 × 2, so the bundle is not yet whole when the cart opens, and h7 caps it
       at two sets.)

    2. In `runFreeOffersReview`, in the phase 5 cart step, directly after `    await shot(name("06-cart")); await fits("cart");`,
       insert:

       ```js
           if (process.env.FEEL_024 === "1") {
             const pause = (ms) => page.waitForTimeout(ms);
             const plus = visible(button("زيادة كريم الترطيب العميق"));
             const minus = visible(button("إنقاص كريم الترطيب العميق"));
             // h4 1 → 2: the bundle becomes whole and its tag pops.
             await pause(1000); await plus.click(); await moment(name("feel-024-combo-pop"), 90); await pause(1000);
             // h4 → 3 (no new set: still), then → 4: «باقة ×2» pops once more.
             await plus.click(); await pause(1000); await plus.click(); await moment(name("feel-024-combo-x2"), 90); await pause(1000);
             // Rapid: 4 → 3 → 4 three times, 60ms apart; each return to two sets restarts the pop from 0.6.
             for (let n = 0; n < 3; n++) { await minus.click(); await pause(60); await plus.click(); await pause(60); }
             await pause(1000);
             // Leave and reopen the cart: the bundle already whole stays still.
             await products(); await openCart(); await visible(testId("cart-combo-feel-combo")).waitFor();
             await moment(name("feel-024-reopened"), 90); await pause(1000);
             // The bin on h4: the line leaves, the cards below close the gap.
             await visible(button("إزالة كريم الترطيب العميق من السلة")).click();
             await moment(name("feel-024-line-exit"), 90); await pause(1000);
             return;
           }
       ```

    3. Run, in `apps/marketer` (after `npm run -s export:web`):
       `FEEL_024=1 RECORD_MOTION=1 BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_FREE_OFFERS=1 FREE_OFFERS_PHASE=5 VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 node tests/e2e/web-journey.cjs dist out/shots/feel-024`,
       then again with `REDUCED_MOTION=1`, and once with `DESIGN_TEXT_SIZE=larger VIEWPORT_WIDTH=320 VIEWPORT_HEIGHT=640`.
       Also run the unflagged phase 5 walk once with `RECORD_MOTION=1` (same command without `FEEL_024=1`, out dir
       `out/shots/feel-024-free`) for the free offer's «إزالة العرض» / «إعادة العرض». If a selector or a count differs
       (h4's per-order limit, the way back to «المنتجات» from the cart), adjust the temporary walk only.
  - What to see, motion on:
    - **Bundle completes** (h4 1 → 2): the gold card «باقة الترطيب والأسنان» appears; its «باقة» tag at the right edge starts
      small (about 0.6), swells just past full size and settles by about 320ms; the sentence beside it is still from the
      first frame. No frame shows the tag at full size before it shrinks to start the pop.
    - **Second set** (h4 → 4): the tag now reads «باقة ×2» and pops once more. The «+» to h4 3 (no new set) leaves it
      still. Rapid «−»/«+»: each return to «باقة ×2» restarts the pop from 0.6 cleanly, never a stuttering or stacked
      swell, and a «−» never pops it.
    - **Reopening the cart** with the bundle already whole: the tag is still.
    - **Removing a line** (the bin): the line starts moving at once (no slow start), slides right as it fades and is gone by
      about 200ms; the cards below glide up on the same 200ms clock, easing in and out (a soft start as the line clears,
      a soft landing), with no overshoot.
    - **Free offer on the cart line** (the unflagged recorded run, steps «إزالة العرض» / «إعادة العرض»): the removed note
      fades in quickly (180ms) and out (200ms), with no slow start; the hint, the toggle and the lines below glide to make
      room over 200ms, easing in and out. On «إعادة العرض» the free line plays the kit's arrival alone: one rise of 8pt with
      the disc pop and the gold wash, and the line reaches full opacity by about 280ms (not dimmer for longer, as two
      stacked fades made it).
    - **Product page** (2+1, «زيادة الكمية» until the free piece arrives): the same single arrival of the free line.
    - **Offers sheet** (`REVIEW_SHOWCASE=1` run with `RECORD_MOTION=1`, «عروضي» → «عرض جديد» → «رجوع إلى عروضي», and choosing
      a product): each new face and the chosen product's card rise about 6pt as they fade in, done by about 200ms, starting
      fast; nothing moves sideways.
  - With `REDUCED_MOTION=1`:
    - The bundle tag fades in over about 180ms on completion and on each new set; it never scales.
    - A removed cart line fades out in about 200ms without sliding; the cards below move up at once.
    - The free offer's note, hint and line fade in and out (no row glides); on «إعادة العرض» the line fades in (the kit
      line itself is still).
    - The offers sheet's faces only fade, with no rise.
  - RTL Arabic: the bundle row keeps its tag at the right with the sentence to its left; long titles wrap and the tag's pop
    never pushes the sentence (it scales in place). At 320px with larger text nothing overflows during any of the above.
- **Done when**: the mechanical commands pass; the three files read their curves from `design/motion` (ease-out for what
  enters and leaves, ease-in-out for the rows that glide) and their durations from the kit (`duration.feedback`,
  `duration.exit`, `duration.pop`), except the offers sheet's existing 200ms `appear`/`appearQuiet`; the free line has one
  entrance when it arrives; every reduced-motion path keeps an opacity fade and drops movement; a cart bundle pops its tag
  once when it becomes whole or gains a set, and is still when the cart opens; the temporary feel-check edits are reverted
  (`git diff --stat` of this plan's change lists only its five files, `plans/README.md` and this plan file).
