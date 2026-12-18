# 021 — Draw the order-placed check, roll its saving in, and pop the customer's cart count

- **Status**: DONE
- **Commit**: 690ad267
- **Severity**: LOW
- **Category**: 8. Missed opportunities
- **Estimated scope**: 6 files, about 95 changed lines. `apps/customer/src/screens/CheckoutScreen.tsx` (~45),
  `apps/customer/src/screens/StoreScreen.tsx` (~30), `apps/customer/src/screens/ProductScreen.tsx` (~5),
  `packages/naturecare-ui/src/CountBadge.tsx` (~8), `packages/naturecare-ui/src/StateGlyph.tsx` (~4),
  `apps/customer/e2e/store.e2e.cjs` (1 line). No migration, no new dependency.

## Run order and overlap with other plans

- **Run this plan after plans 013, 014 and 016.** They are TODO at the time of writing and edit the same files:
  - `plans/013-store-arrival-once-per-session.md` edits `apps/customer/src/screens/StoreScreen.tsx` (adds
    `const arrivalKey = …` after the `const hours = …` line, and `arrivalKey={arrivalKey}` on `ShowcaseTile`,
    `ShowcaseCover` and `ShowcaseRoutine`) and adds one test to `apps/customer/e2e/store.e2e.cjs` after the
    "a deep link reloads…" test. This plan touches none of those lines.
  - `plans/014-product-page-offer-strike-once.md` edits `apps/customer/src/screens/ProductScreen.tsx` inside
    `ProductBody` (`const offerKey = …`, `shineKey={offerKey}`, `drawKey={offerKey} emphasize=…`). This plan only edits
    the imports and the header of `ProductScreen` (above `ProductBody`).
  - `plans/016-checkout-quote-waiting-and-total-settle.md` edits `apps/customer/src/screens/CheckoutScreen.tsx`: its
    imports (it already adds `Animated`, `useReduceMotion` and `import { duration, ease, native } from "@naturecare/ui/src/motion";`,
    plus `OfferPrice` and `Skeleton` imports), `const shownQuote = …`, `Row`, `Summary`. This plan edits the imports,
    the `if (placed) return (…)` block, and adds a component right above `function Section(`. It never touches `Row`,
    `Summary`, `shownQuote` or `ChangedPanel`.
- Line numbers below are from commit 690ad267, **before** those plans. After them, lines shift. **Find every anchor by
  its quoted text, not by its line number.** Never undo or re-edit anything plans 013, 014 or 016 wrote.
- Plans 015, 017, 018, 019 and 020 edit none of these files (019 edits `OfferPitch.tsx`, which this plan only cites).
- Plans 022 and 023 run **after** this one and do not change any line this plan edits:
  `plans/022-kit-motion-tokens.md` leaves `CountBadge.tsx` alone (its Boundaries list `CountBadge.tsx:13`, the `pop`
  bezier, as out of scope) and edits neither `StateGlyph.tsx` nor the three customer screens;
  `plans/023-kit-press-and-reduced-motion.md` edits only `MediaPager`'s `choose` in `ProductScreen.tsx`. Plans 024
  and 025 edit none of this plan's files. If a plan numbered 026 or above exists when you start, read it; if it edits a
  file this plan edits, run them one after the other (lower number first) and re-find this plan's anchors by their quoted text.
- A dry run of exactly the edits below, applied to commit 690ad267 in memory, typechecked with 0 diagnostics
  (`apps/customer` tsconfig, which includes the kit) and passed `eslint` (customer config) on the three app files.

## Problem

Two rare or meaningful moments in the customer app teleport.

### (a) The order-placed screen is a static page

`apps/customer/src/screens/CheckoutScreen.tsx:156-168` — current. The moment her order goes through (once per order, the
rarest and happiest screen in the app) is a static lucide icon and text that appear in one frame. What her offers saved
her is mounted at its final amount, so the kit meter's roll (`PumpCounter`) never plays:

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:156-168 — current
  if (placed) return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 + insets.bottom }} testID="checkout-done">
      <Column style={{ maxWidth: 560, gap: 16, paddingTop: 32, alignItems: "center" }}>
        <CircleCheck size={64} color={theme.success} />
        <T size={22} bold center accessibilityRole="header">وصل طلبك</T>
        <T size={16} center>رقم الطلب {String(placed.order.order_no)} · {money(placed.order.total)}</T>
        {saved > 0 && <OfferSavingsMeter amount={saved} label="وفّرت بالعروض في هذا الطلب" numerals="arabic" testID="checkout-done-saving" />}
        <T size={14} center color={theme.inkSoft}>تتابع {store.store.display_name} طلبك، ويتصل بك مسؤول التوصيل قبل الوصول. الدفع عند الاستلام.</T>
        {testOrders() && <T size={13} bold center color={theme.goldInk}>هذا طلب تجريبي على بيانات المعاينة، ولن يُسلَّم.</T>}
        <PrimaryButton label="العودة إلى المعرض" onPress={back} testID="checkout-done-back" />
      </Column>
    </ScrollView>
  );
```

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:7, 9 and 13-14 — current imports this plan changes
import { ScrollView, View } from "react-native";
import { ArrowRight, CircleCheck, MapPin, TriangleAlert } from "lucide-react-native";
import { Segmented } from "@naturecare/ui/src/Segmented";
import { useUITheme } from "@naturecare/ui/src/theme";
```

The kit already has the animated check, `StateGlyph`, used across the kit (`Badge.tsx`, `SlideToConfirm.tsx`,
`Preferences.tsx`, `ChannelLink.tsx`, `AnimatedLogo.tsx`). Its ring draws in 260ms, then its mark in 220ms, both
`ease.out`; under reduced motion (or `play={false}`) it is drawn and still. Its `done` ink is `theme.success`
(`packages/naturecare-ui/src/theme.tsx:79`: `done: { ink: theme.success, fill: theme.successSoft }`), the same colour the
lucide icon uses today:

```tsx
// packages/naturecare-ui/src/StateGlyph.tsx:19-34 — current
/** `color` draws the glyph in another ink (a check on a filled brand thumb); the meaning's own ink otherwise. */
export function StateGlyph({ meaning, size = 24, play = true, color }: { meaning: Meaning; size?: number; play?: boolean; color?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const ring = useRef(new Animated.Value(reduced || !play ? 1 : 0)).current;
  const mark = useRef(new Animated.Value(reduced || !play ? 1 : 0)).current;
  useEffect(() => {
    if (reduced || !play) { ring.setValue(1); mark.setValue(1); return; }
    ring.setValue(0); mark.setValue(0);
    const run = Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: 260, easing: ease.out, useNativeDriver: false }),
      Animated.timing(mark, { toValue: 1, duration: 220, easing: ease.out, useNativeDriver: false }),
    ]);
    run.start();
    return () => run.stop();
  }, [meaning, play, reduced, ring, mark]);
```

The 260 and 220 are bare numbers inside the kit, so a screen that must wait for the check to land would have to
hand-type 480. This plan names them (`glyphDraw`) without changing them.

The kit meter already rolls when its amount changes, and with `reserve` it keeps its line's place while the amount is 0
(opacity 0, hidden from screen readers), then fades in and lifts 4pt over `duration.feedback` (180ms) when there is first
something saved; under reduced motion it shows at once:

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:142-163 — current (not edited)
export function OfferSavingsMeter({ amount, label = "توفيرك مع العرض", numerals = "latin", currency = "ل.س", reserve = false, testID, style }: {
  amount: number; label?: string; numerals?: "latin" | "arabic"; currency?: string; reserve?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const fade = useRef(new Animated.Value(amount > 0 ? 1 : 0)).current;
  const shown = amount > 0;
  useEffect(() => {
    Animated.timing(fade, { toValue: shown ? 1 : 0, duration: reduced ? 0 : duration.feedback, easing: ease.out, useNativeDriver: native }).start();
  }, [fade, shown, reduced]);
  if (!shown && !reserve) return null;
  return (
    <Animated.View testID={testID ?? "offer-savings"} accessible={shown} accessibilityRole="text"
      accessibilityLabel={shown ? `${label}، ${pumpSpoken(amount, numerals, currency)}` : undefined}
      accessibilityElementsHidden={!shown} importantForAccessibility={shown ? "yes" : "no-hide-descendants"}
      style={[{ ...rtlRow, gap: 8, alignItems: "center", flexWrap: "wrap", opacity: fade,
        transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 4, 0] }) }] }, style]}>
      <T size={13} bold color={theme.success} style={{ flexShrink: 1, minWidth: 0 }} aria-hidden>{label}</T>
      <PumpCounter value={amount} color={theme.success} size={18} currency={currency} pace="brisk" numerals={numerals} accessible={false} />
    </Animated.View>
  );
}
```

### (b) The cart count changes in one frame, and the cart bar pops in

On the product page the count on the bag is hand-drawn and swaps its figure with no motion when she adds, in Latin
digits while the rest of the customer app writes Arabic-Indic ones (`apps/customer/src/format.ts:1`: "Arabic digits as
the other apps write them"; `money` and `piecesText` use `ar-SY`):

```tsx
// apps/customer/src/screens/ProductScreen.tsx:34-42 — current
        <IconButton label={count ? `السلة، ${count} قطع` : "السلة فارغة"} onPress={openCart} testID="product-cart">
          <View>
            <ShoppingBag size={22} color={theme.ink} />
            {count > 0 && <View style={{ position: "absolute", top: -8, left: -10, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: theme.brand,
              alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
              <T size={11} bold fixed color={theme.onBrand}>{String(count)}</T>
            </View>}
          </View>
        </IconButton>
```

On the store, the cart bar appears in one frame when the cart gets its first piece (for example «أضف الروتين إلى السلة»):

```tsx
// apps/customer/src/screens/StoreScreen.tsx:137 — current
      {count > 0 && <CartBar count={count} total={orderableTotal(cart.cart, cart.soldOut)} onPress={openCart} />}
```

```tsx
// apps/customer/src/screens/StoreScreen.tsx:171-191 — current
/** At the bottom, within thumb reach, once the cart has something in it. */
export function CartBar({ count, total, onPress }: { count: number; total: number; onPress: () => void }) {
  const theme = useUITheme();
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: 16 }}>
      <Column>
        <Press onPress={onPress} label={`السلة، ${count} قطع، نحو ${money(total)}`} hint="يفتح السلة" testID="cart-bar"
          style={{ minHeight: 60, borderRadius: 999, backgroundColor: theme.brand, paddingHorizontal: 18, boxShadow: "0 8px 24px rgba(8,52,29,0.28)" } as never}>
          <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]}>
            <View style={[rtlRow, { gap: 10 }]}>
              <ShoppingBag size={22} color={theme.onBrand} />
              <T size={16} bold color={theme.onBrand}>السلة</T>
              <MeaningBadge label={String(count)} meaning="done" />
            </View>
            <T size={15} bold color={theme.goldSoft} testID="cart-bar-total">نحو {money(total)}</T>
          </View>
        </Press>
      </Column>
    </View>
  );
}
```

Note why the bar must **not** animate every time it mounts: `ScreenTransition` swaps the product and store screens by
route (`apps/customer/App.tsx:107-113`), so `StoreScreen` mounts again on every Back from a product. A bar that rose on
every mount would replay tens of times a session (plan 013 removes exactly that kind of replay for the store's arrival).
It rises only when the cart goes from empty to not empty **while the store is on screen**.

The kit already has the count badge for this, with the motion decided in its header (pop from 60% with `ease.pop` over
180ms when the count changes, never on mount, leaves at once at zero, reduced motion just shows it), but it draws Latin
figures only:

```tsx
// packages/naturecare-ui/src/CountBadge.tsx:1-41 — current
// A small count on the corner of an icon button (the filters on in «طلباتي»). Hidden at zero. It is drawn for the eye
// only: the button's own name says the count to screen readers.
//
// Motion map: when the count appears or changes it pops from 60% with a small overshoot (180ms, ease.pop), once; it
// leaves at once. Reduced motion (the app's or the system's): it simply shows the new count.
import React, { useEffect, useRef } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, digits } from "./internal";

const pop = Easing.bezier(0.34, 1.56, 0.64, 1);

/** `tone` "gold" sits on a filled brand surface (a count on the main button), where a brand badge would vanish. */
export function CountBadge({ count, style, testID, tone = "brand" }: { count: number; style?: StyleProp<ViewStyle>; testID?: string; tone?: "brand" | "gold" }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const scale = useSharedValue(1);
  const shown = useRef(count);
  useEffect(() => {
    if (shown.current === count) return;
    shown.current = count;
    if (reduced || count <= 0) { scale.set(1); return; }
    scale.set(0.6);
    scale.set(withTiming(1, { duration: duration.feedback, easing: pop }));
  }, [count, reduced, scale]);
  const style2 = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  if (count <= 0) return null;
  const fill = tone === "gold" ? theme.gold : theme.brandFill ?? theme.brand;
  const ink = tone === "gold" ? theme.onGold ?? "#14301f" : theme.onBrand;
  return (
    <Animated.View testID={testID} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: "absolute", minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center",
        backgroundColor: fill, borderWidth: 1.5, borderColor: theme.surface }, style, style2]}>
      <View>
        <T bold fixed size={11} center color={ink} style={{ lineHeight: 14 }}>{digits(count)}</T>
      </View>
    </Animated.View>
  );
}
```

```tsx
// packages/naturecare-ui/src/internal.tsx:9-10 — current (the documented reason the kit maps digits itself)
// Counts read in the same digits as the apps' tab badges on every engine (locale digits differ between Hermes and web).
export const digits = (n: number) => String(n);
```

The kit's existing convention for the customer app's figures is a `numerals?: "latin" | "arabic"` prop that maps digit
by digit (engine-independent), e.g. `packages/naturecare-ui/src/PumpCounter.tsx:21-25` (`const ARABIC = "٠١٢٣٤٥٦٧٨٩";`)
and its prop doc "The figures' script: Latin (the default) or the customer app's Arabic-Indic." `CountBadge` gets the
same prop; Latin stays the default, so the marketer, the captain and `ActionTabBar` are unchanged.

The e2e journey reads the bag's figure as a Latin "1", which must follow the new digits:

```js
// apps/customer/e2e/store.e2e.cjs:63 — current
  await id(page, "product-cart").getByText("1").waitFor();
```

## Target

### (a) Order placed (once per order: delight is allowed)

| Time from the screen's first frame | What moves | Values |
| --- | --- | --- |
| 0–260ms | The check's ring draws | Kit `StateGlyph meaning="done" size={64}`: `glyphDraw.ring` = 260ms, `ease.out` = `bezier(0.16, 1, 0.3, 1)` (SVG stroke, JS driver, as the kit does) |
| 260–480ms | The check's mark draws | `glyphDraw.mark` = 220ms, `ease.out` |
| 120–400ms | Title «وصل طلبك», order number line, the saving's (reserved) line, the note and the test-order line rise as **one** group | `opacity` 0→1 and `translateY` 8→0, `duration.enter` = 280ms, `ease.out`, native driver, after a 120ms beat (`PLACED_BEAT`) |
| 480–660ms | The saving's line fades in and lifts | `OfferSavingsMeter` (unchanged): opacity 0→1, translateY 4→0, `duration.feedback` = 180ms, `ease.out` |
| from 480ms | The saved figure rolls up from 0 | `PumpCounter` `pace="brisk"` (unchanged; `rollTiming` in `packages/naturecare-ui/src/drum.ts:58-60`): each wheel lands within 220–320ms (`Math.min(320, 220 + steps * 11)`), units first, each higher place 20ms later |
| 0ms | «العودة إلى المعرض» | In place, tappable from the first frame. No motion. |

- At most two things move at once (ring + group, then mark + group), then the saving alone.
- An order with no saving (`saved === 0`, e.g. the rose): no meter at all, exactly as today.
- Reduced motion (the system's setting; the customer app passes no setting of its own, `apps/customer/App.tsx:37`):
  the check is drawn and still (kit), the group only fades in (opacity 0→1 over `duration.enter` 280ms, `ease.out`, no
  delay, no translate), and the saving shows its final figure at once (the meter is given the final amount from the
  start; its own fade and the counter are instant under reduced motion).

### (b) Cart count

| Moment | What she sees | Values |
| --- | --- | --- |
| The product page opens | The bag's count is in place, in Arabic-Indic figures («١», «٢»…) | Kit `CountBadge` never animates on mount |
| She adds (count changes) | The count pops once | Kit `CountBadge` (unchanged values): scale 0.6→1, `duration.feedback` 180ms, `ease.pop` = `bezier(0.34, 1.56, 0.64, 1)` |
| Count reaches 0 | The count leaves at once | `CountBadge` returns `null` |
| On the store, the cart goes from empty to not empty (a routine added, her saved cart read back) | The cart bar rises from below by its own height and fades in | `translateY` own measured height→0 and `opacity` 0→1, `duration.enter` 280ms, `ease.out`, native driver, started from `onLayout` once the height is known |
| The store opens (or she comes Back) with something already in the cart | The bar is in place from the first frame | no motion |
| The cart empties | The bar leaves at once | unmounted, as today |
| The count on the bar changes | Its pill pops (existing `MeaningBadge`: 0.86→1, 180ms, `ease.pop`) | unchanged; its figure is now Arabic-Indic too |
| Reduced motion | Bag count simply changes; the bar only fades in (280ms, no translate) | kit + `if (!reduced)` on the lift |

The bag's count takes the kit badge's look with its motion: the same fill (`theme.brandFill ?? theme.brand`; the
customer theme sets no `brandFill`, so it stays `theme.brand`), `theme.onBrand` figures at size 11, plus the kit's
1.5pt `theme.surface` ring that separates it from the bag. Its place and size stay those of today's badge (`top: -8,
left: -10, minWidth: 20, height: 20, borderRadius: 10`, passed as `style`).

What does not change: the bag button's spoken name stays `السلة، ${count} قطع` / «السلة فارغة»; the bar's spoken label
stays `السلة، ${count} قطع، نحو ${money(total)}`; every test ID stays on its element. The only new test ID is
`product-cart-count` on the bag's badge.

## Repo conventions to follow

- Motion values come from `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `feedback` 180, `enter` 280,
  `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`,
  `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; `native = Platform.OS !== "web"`. Exits use `ease.out` too (owner's
  decision, 15 December 2026); there is no ease-in for UI. Never hand-type a bezier in the app.
- The kit uses core React Native `Animated` with the native driver (transform and opacity only). `StateGlyph` stays on
  core `Animated` (its SVG strokes need the JS driver, as today). `CountBadge` already uses Reanimated; leave it on
  Reanimated (do not convert either component). Screen motion in the customer app is core `Animated`.
- Customer app exemplars:
  - An `Animated.Value` is held with `useState(() => new Animated.Value(…))`, never `useRef(…).current` (the app's lint
    runs `react-hooks/refs`): `apps/customer/src/CartSheet.tsx:34`, `apps/customer/src/ui.tsx:116`.
  - Start motion from an event handler with `Animated.timing(…, { …, useNativeDriver: native }).start()`, reduced motion
    branching in place: `Picture` in `apps/customer/src/ui.tsx:116-125`
    (`onLoad={() => (reduced ? fade.setValue(1) : Animated.timing(fade, { … }).start())}`).
  - Adjusting state during render on a condition (the app's lint forbids synchronous `setState` in an effect):
    `apps/customer/src/CartSheet.tsx:37` (`if (open && !mounted) setMounted(true);`).
- Kit exemplar for "decide at mount, start once the size is known": `Struck` in `packages/naturecare-ui/src/OfferPrice.tsx`
  (decided once in `useState`, started from `onLayout` with a pending flag).
- The kit's group-entrance idiom is `opacity` plus a small `translateY` from the same value, branching the offset to 0
  under reduced motion: `OfferSavingsMeter` above (`outputRange: [reduced ? 0 : 4, 0]`).
- The customer app imports the kit by deep path (`@naturecare/ui/src/<File>`), never the `@naturecare/ui` barrel.
- Arabic RTL is laid out by hand (`rtlRow` = `row-reverse`, no `I18nManager`). The badge keeps its place on the bag
  (`left: -10`), the bar slides vertically (no direction to mirror), and `StateGlyph`'s strokes are drawn as the kit
  draws them everywhere; do not mirror them.
- Comments explain the decision in full sentences; keep every existing comment, add only the ones shown below.

## Steps

### Kit

1. `packages/naturecare-ui/src/StateGlyph.tsx`. After the `marks` object (the line `  info: { d: "M12 11 L12 16.6 M12 7.6 L12 8", length: 12 },`
   followed by `};`), add:

   ```tsx
   /** How long the glyph takes to draw: the ring, then the mark. A screen that waits for the glyph to land reads it here. */
   export const glyphDraw = { ring: 260, mark: 220 } as const;
   ```

   Then in the sequence replace `Animated.timing(ring, { toValue: 1, duration: 260,` with
   `Animated.timing(ring, { toValue: 1, duration: glyphDraw.ring,` and `Animated.timing(mark, { toValue: 1, duration: 220,`
   with `Animated.timing(mark, { toValue: 1, duration: glyphDraw.mark,`. Nothing else in the file changes (same values,
   same `ease.out`, same `useNativeDriver: false`).

2. `packages/naturecare-ui/src/CountBadge.tsx`:
   - After the header line `// leaves at once. Reduced motion (the app's or the system's): it simply shows the new count.` add:

     ```tsx
     // `numerals` "arabic" draws the customer app's Arabic-Indic figures, mapped digit by digit, so every engine shows the same.
     ```

   - After `const pop = Easing.bezier(0.34, 1.56, 0.64, 1);` add `const ARABIC = "٠١٢٣٤٥٦٧٨٩";` (leave `pop` itself as it is).
   - Replace the signature line

     ```tsx
     export function CountBadge({ count, style, testID, tone = "brand" }: { count: number; style?: StyleProp<ViewStyle>; testID?: string; tone?: "brand" | "gold" }) {
     ```

     with

     ```tsx
     export function CountBadge({ count, style, testID, tone = "brand", numerals = "latin" }: {
       count: number; style?: StyleProp<ViewStyle>; testID?: string; tone?: "brand" | "gold";
       /** The figures' script: Latin (the default) or the customer app's Arabic-Indic. */
       numerals?: "latin" | "arabic";
     }) {
     ```

   - After `  const ink = tone === "gold" ? theme.onGold ?? "#14301f" : theme.onBrand;` add:

     ```tsx
       const figure = numerals === "arabic" ? digits(count).replace(/[0-9]/g, (d) => ARABIC[Number(d)]) : digits(count);
     ```

   - In the render, replace `{digits(count)}</T>` with `{figure}</T>`. The effect, the scale values, the style and the
     accessibility props stay byte for byte.

### Product page bag

3. `apps/customer/src/screens/ProductScreen.tsx`, imports: right before
   `import { CountStepper } from "@naturecare/ui/src/CountStepper";` add
   `import { CountBadge } from "@naturecare/ui/src/CountBadge";`.

4. Same file, inside the `product-cart` `IconButton`: replace these four lines

   ```tsx
               {count > 0 && <View style={{ position: "absolute", top: -8, left: -10, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: theme.brand,
                 alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
                 <T size={11} bold fixed color={theme.onBrand}>{String(count)}</T>
               </View>}
   ```

   with

   ```tsx
               {/* The count pops from 60% when it changes (an add), never on arrival; it leaves at once at zero. Its button
                   says the count to screen readers. */}
               <CountBadge count={count} numerals="arabic" testID="product-cart-count" style={{ top: -8, left: -10, minWidth: 20, height: 20, borderRadius: 10 }} />
   ```

   The `IconButton` line (its `label` and `testID="product-cart"`), the wrapping `<View>` and `<ShoppingBag … />` stay
   exactly as they are. `T` and `theme` are still used elsewhere in the file; keep their imports.

### Store cart bar

5. `apps/customer/src/screens/StoreScreen.tsx`, imports:
   - `import { ScrollView, View } from "react-native";` → `import { Animated, ScrollView, View, type LayoutChangeEvent } from "react-native";`
   - `import { useUITheme } from "@naturecare/ui/src/theme";` → `import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";`
     and add right after it `import { duration, ease, native } from "@naturecare/ui/src/motion";`
   - `import { money, productsText } from "../format";` → `import { arDigits, money, productsText } from "../format";`
   - `React, { useMemo, useState }` already includes `useState`; leave that line.

6. Same file, right after `  const count = cartCount(cart.cart);` (in `StoreScreen`) add:

   ```tsx
     // The cart bar rises into place only when the cart gets its first piece while her store is on screen (a routine added,
     // her saved cart read back). A store opened with something already in the cart shows the bar where it rests: that is
     // not news. The last count is kept in state, so the render that mounts the bar already knows it is arriving.
     const [lastCount, setLastCount] = useState(count);
     const [barRises, setBarRises] = useState(false);
     if (lastCount !== count) { setLastCount(count); setBarRises(lastCount === 0 && count > 0); }
   ```

   (Both `setState` calls run in the same conditional render pass, so the re-render that mounts `CartBar` already sees
   `barRises === true`. Do not move this into a `useEffect`: the app's lint forbids it, and the bar would mount with
   the old value.)

7. Same file, replace

   ```tsx
         {count > 0 && <CartBar count={count} total={orderableTotal(cart.cart, cart.soldOut)} onPress={openCart} />}
   ```

   with

   ```tsx
         {count > 0 && <CartBar count={count} total={orderableTotal(cart.cart, cart.soldOut)} rise={barRises} onPress={openCart} />}
   ```

8. Same file, replace the head of `CartBar` (its doc comment through the opening outer `<View …>`):

   ```tsx
   /** At the bottom, within thumb reach, once the cart has something in it. */
   export function CartBar({ count, total, onPress }: { count: number; total: number; onPress: () => void }) {
     const theme = useUITheme();
     return (
       <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: 16 }}>
   ```

   with

   ```tsx
   /** At the bottom, within thumb reach, once the cart has something in it. With `rise` (read once, when the bar mounts:
    *  the cart has just got its first piece here) it rises from below by its own height and fades in, over duration.enter
    *  (280ms) with ease.out, starting once its height is known; otherwise it is in place from the first frame. An empty cart
    *  takes it away at once (the store unmounts it). Reduced motion: the fade only. */
   export function CartBar({ count, total, rise = false, onPress }: { count: number; total: number; rise?: boolean; onPress: () => void }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const [fade] = useState(() => new Animated.Value(rise ? 0 : 1));
     const [lift] = useState(() => new Animated.Value(0));
     const [waiting, setWaiting] = useState(rise);
     const arrive = (event: LayoutChangeEvent) => {
       if (!waiting) return;
       setWaiting(false);
       if (!reduced) lift.setValue(event.nativeEvent.layout.height);
       Animated.parallel([
         Animated.timing(fade, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }),
         Animated.timing(lift, { toValue: 0, duration: duration.enter, easing: ease.out, useNativeDriver: native }),
       ]).start();
     };
     return (
       <Animated.View pointerEvents="box-none" onLayout={arrive}
         style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: 16, opacity: fade, transform: [{ translateY: lift }] }}>
   ```

   and replace the matching closing tag at the end of `CartBar`

   ```tsx
         </Column>
       </View>
     );
   }
   ```

   with

   ```tsx
         </Column>
       </Animated.View>
     );
   }
   ```

   (This is the last `</Column>` / `</View>` pair in the file, the one that closes `CartBar`; `PinCard` above ends with
   `</Press>` and `</View>`, not `</Column>`.)

9. Same file, inside `CartBar`, replace `<MeaningBadge label={String(count)} meaning="done" />` with
   `<MeaningBadge label={arDigits(String(count))} meaning="done" />`. The `Press` (its `label`, `hint`, `testID`, style),
   the icon, «السلة» and `cart-bar-total` stay byte for byte.

### Order-placed screen

10. `apps/customer/src/screens/CheckoutScreen.tsx`, imports. Make them contain exactly these, adding only what is
    missing (plan 016 already adds the `Animated`, `useReduceMotion` and `motion` parts; do not duplicate them):
    - `import { Animated, ScrollView, View } from "react-native";` (at 690ad267 it reads `import { ScrollView, View } from "react-native";`)
    - `import { ArrowRight, CircleCheck, MapPin, TriangleAlert } from "lucide-react-native";` → `import { ArrowRight, MapPin, TriangleAlert } from "lucide-react-native";`
      (`CircleCheck` is used only on the placed screen.)
    - Add `import { StateGlyph, glyphDraw } from "@naturecare/ui/src/StateGlyph";` right after
      `import { Segmented } from "@naturecare/ui/src/Segmented";`, or, if plan 016 added
      `import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";` after it, right after that Skeleton line.
    - `import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";` (at 690ad267 it reads `import { useUITheme } from "@naturecare/ui/src/theme";`)
    - `import { duration, ease, native } from "@naturecare/ui/src/motion";` right after the theme line (only if missing).

11. Same file, in `CheckoutScreen`, replace the whole `if (placed) return ( … );` block quoted in **Problem (a)** (from
    `  if (placed) return (` through its closing `  );`, 13 lines) with the single line:

    ```tsx
      if (placed) return <Placed placed={placed} saved={saved} seller={store.store.display_name} back={back} />;
    ```

    `insets` and `theme` stay declared in `CheckoutScreen` (both are still used by the bottom bar and the header).

12. Same file, immediately above `function Section({ title, icon, children }` (the line after `CheckoutScreen`'s closing
    `}` and its blank line), insert:

    ```tsx
    // The words of the order-placed screen wait one beat after the check starts drawing, the same 120ms beat the kit's strike
    // line waits before it draws (OfferPrice's `withDelay(120, …)`), so the check leads.
    const PLACED_BEAT = 120;

    /** Her order is in. The check draws itself (the kit's StateGlyph: its ring, then its mark); a beat after it starts, the
     *  words rise into place as one group; once the check has landed, what her offers saved rolls up from zero. This happens
     *  once per order, so it may take its time; the way back is in place from the first frame. Reduced motion: the check is
     *  drawn and still, the words only fade in, and the saving shows its figure at once. */
    function Placed({ placed, saved, seller, back }: { placed: Extract<SubmitReply, { status: "ok" }>; saved: number; seller: string; back: () => void }) {
      const theme = useUITheme();
      const insets = useSafeAreaInsets();
      const reduced = useReduceMotion();
      const [group] = useState(() => new Animated.Value(0));
      const [landed, setLanded] = useState(false);
      useEffect(() => {
        const rise = Animated.timing(group, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
        const run = reduced ? rise : Animated.sequence([Animated.delay(PLACED_BEAT), rise]);
        run.start();
        const timer = setTimeout(() => setLanded(true), glyphDraw.ring + glyphDraw.mark);
        return () => { run.stop(); clearTimeout(timer); };
      }, [group, reduced]);
      return (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 + insets.bottom }} testID="checkout-done">
          <Column style={{ maxWidth: 560, gap: 16, paddingTop: 32, alignItems: "center" }}>
            <StateGlyph meaning="done" size={64} />
            <Animated.View style={{ alignSelf: "stretch", alignItems: "center", gap: 16, opacity: group,
              transform: [{ translateY: group.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 8, 0] }) }] }}>
              <T size={22} bold center accessibilityRole="header">وصل طلبك</T>
              <T size={16} center>رقم الطلب {String(placed.order.order_no)} · {money(placed.order.total)}</T>
              {saved > 0 && <OfferSavingsMeter amount={reduced || landed ? saved : 0} reserve label="وفّرت بالعروض في هذا الطلب" numerals="arabic" testID="checkout-done-saving" />}
              <T size={14} center color={theme.inkSoft}>تتابع {seller} طلبك، ويتصل بك مسؤول التوصيل قبل الوصول. الدفع عند الاستلام.</T>
              {testOrders() && <T size={13} bold center color={theme.goldInk}>هذا طلب تجريبي على بيانات المعاينة، ولن يُسلَّم.</T>}
            </Animated.View>
            <PrimaryButton label="العودة إلى المعرض" onPress={back} testID="checkout-done-back" />
          </Column>
        </ScrollView>
      );
    }

    ```

    Every word, size, colour and test ID is copied from the current block; only the icon, the wrapper and the meter's
    `amount`/`reserve` change. `setLanded` is called from a timer, never synchronously in the effect (the app's lint).
    `reduced || landed ? saved : 0` is derived in render, so if the system's reduced-motion setting is read after the
    first frame, the figure simply jumps to its final value.

### e2e

13. `apps/customer/e2e/store.e2e.cjs`, the first test: replace
    `  await id(page, "product-cart").getByText("1").waitFor();` with
    `  await id(page, "product-cart").getByText("١", { exact: true }).waitFor();`
    (the badge now draws Arabic-Indic figures by an engine-independent mapping, so it is always «١»). This file is not
    under `tests/**`, so Probity does not guard it. No other line of the file changes; leave plan 013's test as it is.

## Boundaries

- Do NOT change any timing or curve value: `StateGlyph`'s 260/220 only get a name; `CountBadge`'s 0.6, `duration.feedback`
  and its `pop` bezier stay; `OfferSavingsMeter`, `PumpCounter`, `MeaningBadge` and `OfferPitch.tsx` are not edited.
- Do NOT move `StateGlyph` to Reanimated or `CountBadge` off Reanimated; do NOT use Reanimated in the customer app files.
- Do NOT change `CountBadge`'s default (`numerals = "latin"`); the marketer, the captain and `ActionTabBar` must render
  exactly as before.
- Do NOT animate «العودة إلى المعرض», the cart bar's contents, or the bar on a mount where the cart was already not empty.
- Do NOT touch `Row`, `Summary`, `shownQuote`, `ChangedPanel` or the confirm button in `CheckoutScreen.tsx` (plan 016),
  `ProductBody` in `ProductScreen.tsx` (plan 014), or the `arrivalKey` lines in `StoreScreen.tsx` (plan 013).
- Do NOT change any Arabic copy, any accessibility label (the bag's `السلة، ${count} قطع` and the bar's label stay as
  they are), or any existing test ID. The only new test ID is `product-cart-count`.
- Do NOT add or change tests under `tests/**` (Probity-guarded); this plan needs none. Do NOT add dependencies.
- If any quoted "current" code does not match what you find (beyond the plan 013/014/016 edits described above), STOP
  and report instead of improvising.

## Verification

- **Mechanical** (each must exit 0 with no new warnings):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test` (kit `CountBadge` and `StateGlyph` changed)
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs` — all tests pass, in
    particular the first one (the bag reads «١» after the add) and "A01, A12, A24 …", which waits for `checkout-done`,
    reads «تجريبي» in its `innerText` (opacity does not hide text from `innerText`) and taps `checkout-done-back`.
  - No journey asserts `checkout-done-saving` today, and this plan adds none. If one is added later, do not read the
    meter's `innerText` (the counter's wheels hold every figure) and do not assert straight after `checkout-done`
    appears: the amount is set about 480ms later. Wait for the spoken label, which carries the final figure as soon as it
    is set: `await page.locator('[data-testid="checkout-done-saving"][aria-label]').waitFor();` then
    `assert.match(await id(page, "checkout-done-saving").getAttribute("aria-label"), /وفّرت بالعروض في هذا الطلب، /);`.
  - The console browser tests do not cover these screens and need not run.
- **Feel check** (stop this server before running the journeys again; they start their own on port 8787): after the
  export, run `node scripts/customer-store-local.cjs --port 8787` from the repo root and take `stores.sara` from its
  `{"ready":true,…}` line. Use Chromium at 390px width, in Arabic.
  - Bag count: open `http://127.0.0.1:8787/s/<sara>/p/00000000-0000-4000-8000-000000000001` (the rose) with an empty
    cart: no count on the bag. Tap «أضف إلى السلة»: «١» pops onto the bag's top-left corner with one small overshoot.
    Add again: «٢» pops. Tap add 5 times in a second: each change restarts the pop from 60% without a jump and the
    figure always ends on the right count. Go Back and open the rose again: the count is there in place (no pop).
  - Cart bar: open the store with an empty cart (a new private window), tap «أضف الروتين إلى السلة»: the bar rises from
    below the screen edge and fades in over about a quarter second, ending exactly where it rests; its pill reads «٢».
    Open a product and come Back: the bar is in place, no rise. Open the cart, remove every line, close it: the bar is
    gone at once; add the routine again: it rises again. On a reload with a saved cart the bar may be in place or rise
    once as the cart is read back; both are correct; it must never rise on Back.
  - Order placed with a saving: add the oil (`00000000-0000-4000-8000-000000000004`, Sara's discount), open the cart,
    go to checkout, sign in with the demo code shown on the sign-in sheet (any phone such as `+963 944 400 002`; enter a
    name if asked), choose Damascus → Mazza, fill «العنوان», confirm. Then: the check's ring draws, then its mark; the
    words rise into place as one block shortly after the ring starts (they never move line by line); after the check
    lands, «وفّرت بالعروض في هذا الطلب» fades in and its figure rolls up from ٠ to the same saving the invoice showed
    (`checkout-saving`). «العودة إلى المعرض» is there and tappable from the first frame: tap it at once and the store
    opens with no error.
  - Order placed without a saving (the rose, as in the journey): check and words as above, no saving line, no gap where
    it would be.
  - Slow motion: these run in JavaScript on the web, so the DevTools Animations panel does not slow them. Record the
    placed screen with DevTools Performance (Screenshots on) and step through frames: the ring is done by about 260ms,
    the mark by about 480ms; the words start moving at about 120ms and are still by about 400ms; the saving's figure
    starts rolling at about 480ms. Record the routine add: the bar travels its full height and lands at about 280ms with
    no overshoot.
  - Reduced motion: DevTools Rendering → `prefers-reduced-motion: reduce`, reload. The check is drawn and still, the
    words fade in without moving, the saving shows its final figure at once, the bag's count changes with no pop, and
    the bar fades in without moving. Nothing is missing: text, colours, figures and the check are all there.
  - RTL: the badge stays at the bag's top-left as today; figures are Arabic-Indic on the bag, the bar's pill and the
    saving; the saving's label is on the right and its figure on the left, as before.
  - If an Android or iPhone build is at hand, repeat the bag, bar and placed checks there (native driver for the group,
    the bar and the badge); otherwise report that the native feel was not checked on a device.
- **Done when**: the placed screen draws the kit check, raises its words as one group (120ms beat, 280ms, `ease.out`)
  and rolls the saving up from zero after the check lands (reduced motion: still check, fade only, figure at once); the
  bag's count is the kit `CountBadge` in Arabic-Indic figures that pops on change and never on mount; the cart bar rises
  by its own height only when the cart goes from empty to not empty on the store screen (reduced motion: fade only);
  all test IDs and spoken labels are unchanged; and every mechanical command above passes.
