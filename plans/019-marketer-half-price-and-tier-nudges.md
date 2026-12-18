# 019 — Light the seller's half-price and balance-tier sentences when she reaches them

- **Status**: DONE
- **Commit**: 690ad267
- **Severity**: MEDIUM
- **Category**: 8. Missed opportunities
- **Estimated scope**: 8 files, about 110 changed lines: the kit (`packages/naturecare-ui/src/OfferPitch.tsx` ~35,
  `packages/naturecare-ui/src/Deals.tsx` ~25, `packages/naturecare-ui/src/deals.ts` ~6, `packages/naturecare-ui/src/index.ts` 2),
  the marketer app (`apps/marketer/src/live/screens/Cart.tsx` ~20, `apps/marketer/src/live/screens/Product.tsx` ~5,
  `apps/marketer/src/live/screens/PersonalOffers.tsx` ~25) and one unit test (`apps/marketer/tests/deals.test.ts` ~12).

## Runs after plans 013–018

This plan runs **after** plans 013–018 and depends on **015**:

- **013, 014 and 015 edit `packages/naturecare-ui/src/OfferPitch.tsx`**, the file this plan edits too. 013 and 014 change
  `OfferBadge`, the header lines about it and add lines near `offerMotion`; 015 rewrites `OfferNudgeLine`'s effect and its
  motion-map lines. Line numbers below are those of commit `690ad267` and **will have shifted**: find every quoted block by
  its text. This plan extracts the motion **as 015 leaves it** into a hook; it never undoes 013, 014 or 015.
- If `OfferNudgeLine` still contains `const last = useRef({ text, reached });` (015 has not landed), STOP and report: run
  015 first.
- 016 (customer checkout), 017 (console) and 018 (captain private sale) touch none of this plan's files. 018 only cites
  `packages/naturecare-ui/src/Deals.tsx:251` as an exemplar; this plan shifts that line, which does not matter to 018.
- No other plan edits `Deals.tsx`, `deals.ts`, `index.ts`, the marketer's `Cart.tsx`, `Product.tsx` or `PersonalOffers.tsx`.

## Problem

The seller app tells her what is missing for an offer in three places, and all three are plain text swaps. Reaching the
offer, the moment she has worked toward, looks exactly like any other tap. The customer app already marks that moment
with the kit's `OfferNudgeLine` (the strip lights once and its check pops). The seller app has the same kit but does not
use it here.

**(a) The product page's half-price sentence.** `DealPanel` (kit) writes `dealHint` as a bare line with a polite live
region:

```tsx
// packages/naturecare-ui/src/Deals.tsx:65-87 — current
/** The product page's block for the half-price piece. `qty`: the quantity in the cart, for what it takes now. */
export function DealPanel({ offer, qty = 0, voice = "her", notes = [], icons, onEnd, testID = "deal-panel", style }: {
  offer: DealOffer; qty?: number; voice?: Voice; notes?: string[];
  icons?: { tag?: ReactNode; clock?: (color: string) => ReactNode }; onEnd?: () => void; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const pad = theme.density === "compact" ? 10 : 14;
  const hint = dealHint(offer, qty, voice);
  return (
    <View testID={testID} style={[{ borderRadius: theme.radius.md, borderWidth: 1, borderColor: withAlpha(theme.gold, 0.55),
      backgroundColor: withAlpha(theme.gold, 0.1), padding: pad, gap: 8 }, style]}>
      <View style={{ ...rtlRow, gap: 8, alignItems: "flex-start" }}>
        <DealTag offer={offer} icon={icons?.tag} />
        <T size={15} bold style={{ flex: 1, minWidth: 0 }} accessibilityRole="header">{offer.title}</T>
      </View>
      <T size={14} bold color={theme.goldInk}>{dealTerms(offer)}</T>
      {!!offer.description && <T size={13} color={theme.inkSoft}>{offer.description}</T>}
      {!!hint && <T size={13} bold color={theme.brand} accessibilityLiveRegion="polite" testID={`${testID}-hint`}>{hint}</T>}
      <OfferCountdown endsAt={offer.ends_at} size={13} icon={icons?.clock} onEnd={onEnd} color={theme.ink} />
      {notes.map((n) => <T key={n} size={12.5} color={theme.inkSoft}>{n}</T>)}
    </View>
  );
}
```

It is used only by the marketer's product page (the stepper is `Stepper label="الكمية"`, `Product.tsx:239`):

```tsx
// apps/marketer/src/live/screens/Product.tsx:530-532 — current
        {!!half && <DealPanel offer={half} qty={purchase.qty} voice="her" icons={{ tag: <Tags size={13} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />, clock: offerIcons.clock }}
          notes={["القطعة المخفّضة بلا نقاط، وربحك فيها من سعرها المخفّض."]}
          onEnd={() => setEnded(`انتهى عرض «${half.title}»؛ تُحسب كل القطع بسعرها عند مراجعة الطلب.`)} />}
```

(Do not confuse it with the unrelated local `function DealPanel` in `apps/marketer/src/live/storefront/StagePanels.tsx:578`,
which this plan does not touch.)

**(b) The cart line's half-price sentence.** Each cart line renders the same words with the tag beside them:

```tsx
// apps/marketer/src/live/screens/Cart.tsx:214 — current (unchanged by this plan; the line's Stepper is at :208)
              {!preview?.free && i.offer !== false && <CartDealHint product={p} qty={i.qty} />}
```

```tsx
// apps/marketer/src/live/screens/Cart.tsx:307-318 — current
/** The half-price piece under a cart line: its tag and what this quantity takes, or how many more pieces it needs. */
function CartDealHint({ product, qty }: { product: Product; qty: number }) {
  const offer = productHalf(product);
  if (!offer) return null;
  const hint = dealHint(offer, qty, "her");
  return (
    <View testID={`cart-deal-${product.id}`} style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.sm }}>
      <DealTag offer={offer} size="small" />
      <Txt kind="small" tone="brand" accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>{hint || dealTerms(offer)}</Txt>
    </View>
  );
}
```

The words come from `dealHint` (`packages/naturecare-ui/src/deals.ts:97-105`). For a «2+1» offer they are: 1 piece
«أضيفي قطعتين لتأخذ الثالثة بنصف السعر», 2 «أضيفي قطعة واحدة لتأخذ الثالثة بنصف السعر», 3 «قطعة واحدة بنصف السعر في هذا
الطلب» (reached), 4 and 5 back to «أضيفي …», 6 «قطعتان بنصف السعر في هذا الطلب» (reached again, a second reduced piece).
"Reached" is exactly when `dealHint` takes its last branch:

```ts
// packages/naturecare-ui/src/deals.ts:96-105 — current (unchanged by this plan)
/** Under the stepper: what the line already takes reduced, else what closes the group. */
export function dealHint(o: DealOffer, qty: number, voice: Voice = "her") {
  const next = dealNext(o, qty), now = dealPieces(o, qty);
  if (next) {
    const add = voice === "her" ? "أضيفي" : "أضف";
    const what = o.get_qty === 1 && o.buy_qty + 1 < ordinals.length ? ordinals[o.buy_qty + 1] : piecesAcc(next.gain);
    return `${add} ${next.missing === 1 ? "قطعة واحدة" : piecesAcc(next.missing)} لتأخذ ${what} ${halfWords(o)}`;
  }
  return now > 0 ? `${piecesNom(now)} ${halfWords(o)} في هذا الطلب` : "";
}
```

**(c) The balance shop's tier sentence.** `OffersCard` («عروض التسوق من الرصيد», shown live in `PersonalShop`'s shop view
above the product steppers, `PersonalShop.tsx:479`, and in the cart's checkout steps, `Cart.tsx:897` and `:931`) swaps «اشتري
من رصيدك …» for «حصلتِ على عرض: …» when the basket reaches a tier, with no motion:

```tsx
// apps/marketer/src/live/screens/PersonalOffers.tsx:1-8 — current (imports)
import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { ArrowLeft, BadgePercent, CircleCheck, Package } from "lucide-react-native";
import { Card, Empty, Txt } from "../../design/kit";
import { radius, space, touch } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { isProductOffer, nextOffer, offerBenefit, offerCondition, sameTier, type AppliedOffer, type Offer } from "../balance";
```

```tsx
// apps/marketer/src/live/screens/PersonalOffers.tsx:15-33 — current
export function OffersCard({ offers, items, applied, hidden = false }: { offers?: Offer[]; items: number; applied?: AppliedOffer[]; hidden?: boolean }) {
  const color = usePalette();
  if (!offers?.length) return null;
  const reached = applied ?? [];
  const next = nextOffer(offers, items);
  const saving = reached.reduce((n, a) => n + a.discount + a.deliveryDiscount, 0);
  return (
    <Card tone="gold" style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        <BadgePercent size={20} color={color.gold} />
        <Txt style={{ fontFamily: "ArabicBold" }} accessibilityRole="header">عروض التسوق من الرصيد</Txt>
      </View>
      {reached.length ? (
        <Txt tone="success" accessibilityLiveRegion="polite">
          حصلتِ على {reached.length > 1 ? "عروض" : "عرض"}: {reached.map((a) => offerBenefit(a.offer)).join(" · ")}{saving > 0 && !hidden ? ` · توفّرين ${formatMoney(saving)}` : ""}.
        </Txt>
      ) : (
        <Txt tone="soft">اشتري من رصيدك لتحصلي على خصم أو توصيل مجاني.</Txt>
      )}
```

**What the customer app already has.** After plan 015, the kit's `OfferNudgeLine` moves only when the offer is reached.
This is the code this plan extracts (as 015 leaves it; the block sits under the doc comment
`/** Under the quantity: what is missing for the offer, then, once reached, what comes with the order. */`):

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx (OfferNudgeLine, after plan 015) — current
export function OfferNudgeLine({ text, reached, icon, doneIcon, testID, style }: {
  text: string; reached: boolean; icon?: ReactNode; doneIcon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const enter = useRef(new Animated.Value(1)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(reached ? 1 : 0)).current;
  // Only reaching the offer moves the line. A new sentence on its own (each +/- turns «أضف قطعتين…» into «أضف قطعة واحدة…»)
  // swaps its words in place: the stepper's tick and the savings meter's roll already answer that tap, and a line that
  // blinked from nothing on every tap was a third motion that rapid taps restarted from zero (motion review, 18 December
  // 2026). The live region still reads each new sentence.
  const wasReached = useRef(reached);
  useEffect(() => {
    if (wasReached.current === reached) return;
    wasReached.current = reached;
    if (reduced) { check.setValue(reached ? 1 : 0); return; }
    if (reached) {
      enter.setValue(0);
      Animated.timing(enter, { toValue: 1, duration: offerMotion.nudge, easing: ease.out, useNativeDriver: native }).start();
      check.setValue(0.6);
      Animated.timing(check, { toValue: 1, duration: offerMotion.check, easing: ease.pop, useNativeDriver: native }).start();
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: offerMotion.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: offerMotion.washOut, easing: ease.out, useNativeDriver: native }),
      ]).start();
    } else {
      // Falling back below the offer is a plain swap: whatever was still moving from the reached moment lands at rest.
      // setValue stops a running animation on the value, the wash's sequence included.
      enter.setValue(1);
      wash.setValue(0);
      check.setValue(0);
    }
  }, [reached, reduced, enter, wash, check]);
  const ink = reached ? theme.success : theme.goldInk;
```

The rest of `OfferNudgeLine` stays as it is: the outer `View` with `accessibilityLiveRegion="polite"` and
`accessibilityLabel={text}`, the gold wash overlay `withAlpha(theme.gold, 0.35)` with `opacity: wash`, the row's
`opacity: enter` with a `translateY` from `reduced ? 0 : 6` to 0, and the check's `scale: check`. Its values come from
`offerMotion` (`OfferPitch.tsx:28`: `nudge: duration.feedback` = 180, `washIn: 180, washOut: 600, check: 320`).

**Why it matters.** Reaching the deal (the third piece at half price, a balance tier) is the payoff of the nudge. It
happens a few times a session, so by the audit's frequency table ("Occasional … standard animation") it may carry a
short, purposeful motion. The quantity taps that only change the count happen tens of times, and they must stay still,
as plan 015 decided for the customer. Today the seller gets neither the payoff nor the same language as her customer's
app.

## Target

One motion, the kit's offer nudge as plan 015 leaves it, in all three places:

| Change | What the sentence does |
| --- | --- |
| Mount | Nothing moves (whatever the state). |
| Text changes, reached state unchanged (each +/- tap below or above the offer) | The words swap in place: no rise, no fade, no light. The live region announces the new words. |
| Reached flips false → true | The sentence rises 6pt and fades in over `offerMotion.nudge` = `duration.feedback` = 180ms with `ease.out` = `bezier(0.16, 1, 0.3, 1)`. The gold behind it lights once: opacity 0 → 1 over `offerMotion.washIn` = 180ms, then 1 → 0 over `offerMotion.washOut` = 600ms, both `ease.out`, colour `withAlpha(gold, 0.35)`. The check pops from scale 0.6 to 1 over `offerMotion.check` = 320ms with `ease.pop` = `bezier(0.34, 1.56, 0.64, 1)` (the documented one overshoot). The app plays its «success» haptic once. Core `Animated`, native driver, transform and opacity only. |
| Reached flips true → false (she steps back below the offer) | Swap in place: anything still moving lands at rest (`enter` 1, `wash` 0, `check` 0). No haptic. |
| Balance tiers only: still reached, but at a higher tier level | Plays the reached moment again (a higher tier is a new reach). A lower or equal level swaps in place. |
| Reduced motion (the app's own setting or the system's) | Words swap; no rise, no light; the check is set to its value at once (`check.setValue(reached ? 1 : 0)`); the «success» haptic still plays; the live region still announces. |

Where each one gets it:

- **Cart line (`CartDealHint`)**: renders the kit's `OfferNudgeLine` under the deal's tag. Plus mark (`CirclePlus` 16, gold
  ink) while a piece is missing, check (`CircleCheck` 18, success) once reached, the same marks as the customer's
  `NudgeMarks` (`apps/customer/src/offerView.tsx:19-21`).
- **Product page (`DealPanel`)**: the panel is already the offer's gold block (gold 0.1 fill, gold border). A gold strip
  inside it would be gold inside gold, so it keeps its own layout and drives **its hint line** with the same motion
  through a new exported kit hook, `useOfferNudge`. The light sits behind the sentence only. The sentence turns
  `theme.success` when reached, with the check before it, as the customer strip does.
- **Balance offers card (`OffersCard`)**: it is a `Card tone="gold"` (`goldSoft` fill), so it takes the same approach as
  `DealPanel`: the hook drives the «حصلتِ على …» / «اشتري من رصيدك …» line, with a light behind it and a check that pops
  before «حصلتِ على …».
- `reached` for the half-price piece is a new pure helper, `dealReached(o, qty) = dealNext(o, qty) == null &&
  dealPieces(o, qty) > 0`, which is exactly when `dealHint` says «… في هذا الطلب». The words stay `dealHint`'s, in the
  feminine voice (`"her"`: «أضيفي»).

The hook (added to `packages/naturecare-ui/src/OfferPitch.tsx`; `OfferNudgeLine` becomes its first caller, with
unchanged behaviour):

```tsx
/** The offer nudge's motion, shared by OfferNudgeLine and by a line that already sits on the offer's gold (the seller
 *  app's DealPanel and balance offers card), where a second gold strip would be gold inside gold. Only reaching the offer
 *  moves: the sentence rises 6pt and fades in over offerMotion.nudge (180ms), the gold behind it lights once (washIn 180ms,
 *  washOut 600ms, ease.out) and the check pops from 0.6 over offerMotion.check (320ms, ease.pop). A new sentence on its own
 *  swaps in place, falling back below the offer lands everything at rest, and nothing plays on mount. `level` (default 1
 *  when reached, else 0): while reached, a higher level is a new reach (a higher balance tier) and plays again; a lower one
 *  swaps in place. `onHaptic` plays «success» on each reach, under reduced motion too (as FreeLine does). */
export function useOfferNudge(reached: boolean, { level = reached ? 1 : 0, onHaptic }: { level?: number; onHaptic?: HapticHandler } = {}) {
  const reduced = useReduceMotion();
  const enter = useRef(new Animated.Value(1)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(reached ? 1 : 0)).current;
  // Only reaching the offer moves the line. A new sentence on its own (each +/- turns «أضف قطعتين…» into «أضف قطعة واحدة…»)
  // swaps its words in place: the stepper's tick and the savings meter's roll already answer that tap, and a line that
  // blinked from nothing on every tap was a third motion that rapid taps restarted from zero (motion review, 18 December
  // 2026). The live region still reads each new sentence.
  const was = useRef({ reached, level });
  useEffect(() => {
    const before = was.current;
    was.current = { reached, level };
    const reach = reached && (!before.reached || level > before.level);
    if (!reach && before.reached === reached) return;
    if (reach) onHaptic?.("success");
    if (reduced) { check.setValue(reached ? 1 : 0); return; }
    if (reach) {
      enter.setValue(0);
      Animated.timing(enter, { toValue: 1, duration: offerMotion.nudge, easing: ease.out, useNativeDriver: native }).start();
      check.setValue(0.6);
      Animated.timing(check, { toValue: 1, duration: offerMotion.check, easing: ease.pop, useNativeDriver: native }).start();
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: offerMotion.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: offerMotion.washOut, easing: ease.out, useNativeDriver: native }),
      ]).start();
    } else {
      // Falling back below the offer is a plain swap: whatever was still moving from the reached moment lands at rest.
      // setValue stops a running animation on the value, the wash's sequence included.
      enter.setValue(1);
      wash.setValue(0);
      check.setValue(0);
    }
  }, [reached, level, reduced, onHaptic, enter, wash, check]);
  return { reduced, enter, wash, check };
}
```

With the default `level`, this is exactly plan 015's behaviour: a true → true re-render has `level` 1 → 1, so it
returns early, as `wasReached.current === reached` did. The customer's two `OfferNudgeLine` callers keep their props and
their motion.

Interruptibility (unchanged from 015): a reach cannot replay without first falling back (which lands every value at
rest), or, for tiers only, without a strictly higher level. Rapid taps across the threshold therefore alternate between
"set at rest" and "one reached moment". Starting the wash's new sequence stops the old one, so it never stacks.

## Repo conventions to follow

- Kit motion values come from `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `feedback` 180, `enter` 280,
  `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`,
  `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; `pressTo()`; `native = Platform.OS !== "web"`; `useReduceMotion`. Exits use
  `ease.out` too (owner's decision, 15 December 2026); there is no ease-in for UI. The nudge's own values are
  `offerMotion` in `OfferPitch.tsx`. Do not hand-type a duration or a bezier anywhere in this plan.
- The kit uses core React Native `Animated` with the native driver (transform and opacity only). Never move a kit
  component to Reanimated. `Cart.tsx` already imports Reanimated's default `Animated` for its own list; `CartDealHint`
  needs no `Animated` at all (it renders `OfferNudgeLine`). `PersonalOffers.tsx` has no Reanimated: it imports core
  `Animated` from `react-native` for the hook's values.
- Respect the documented decisions: the check's pop from 0.6 with `ease.pop` (the one overshoot), the wash 180 in / 600
  out, and plan 015's "only reaching moves". Reduced motion means gentler, not zero: the check and the words remain.
- Haptic exemplar, a «success» on the reach, under reduced motion too:
  `packages/naturecare-ui/src/FreeOffer.tsx:131-137` (`if (!(first ? arriveOnMount : grew)) return;` /
  `onHaptic?.("success");` / `if (reduced) { … return; }`). The marketer app passes the kit its haptics through
  `useKitHaptics()` from `apps/marketer/src/design/Feedback.tsx:40`, as
  `apps/marketer/src/live/storefront/FreeOfferParts.tsx:45-51` does (`const haptic = useKitHaptics();` …
  `onHaptic={haptic}`). The callback honours the user's haptics preference.
- "Light behind a line inside a gold block" exemplar: `OfferNudgeLine`'s own overlay, an `Animated.View` placed **first**
  inside a `View` with `overflow: "hidden"` and a radius, `position: "absolute", top: 0, bottom: 0, left: 0, right: 0`,
  `backgroundColor: withAlpha(theme.gold, 0.35)`, `opacity: wash`, `aria-hidden`, `pointerEvents="none"`. Being first, it
  paints under the text.
- Arabic RTL is laid out by hand (`rtlRow` = `flexDirection: "row-reverse"` in the kit; the marketer app writes
  `flexDirection: "row-reverse"`). The reading start is the right edge, so in a row the check comes first and sits at the
  right of the sentence. The kit's `T` and the marketer's `Txt` already set `textAlign: "right"` and `writingDirection: "rtl"`.
- Marketer voice is feminine («أضيفي», «حصلتِ», «اشتري»): no sentence in this plan changes.
- Comments explain decisions in full sentences, and each file's header motion map is updated with its behaviour.

## Steps

Do them in this order. Re-read each file before editing it: plans 013–015 have shifted line numbers in `OfferPitch.tsx`.

1. **Failing test first** (`apps/marketer/tests/` is not Probity-guarded, but write and run it red first anyway).
   In `apps/marketer/tests/deals.test.ts`:
   - In the import block at lines 8-11, add `dealReached` after `dealPieces`. The line
     `  clearanceLeftText, comboItems, comboPartsText, comboSavingRate, comboSets, dailyClock, dailyNextText, dealHint, dealLabel, dealLineTag, dealNext, dealPieces,`
     becomes
     `  clearanceLeftText, comboItems, comboPartsText, comboSavingRate, comboSets, dailyClock, dailyNextText, dealHint, dealLabel, dealLineTag, dealNext, dealPieces, dealReached,`
   - Insert this test right after the test that ends with
     `  assert.equal(dealHint(d, 6, "her"), "قطعتان بنصف السعر في هذا الطلب");` / `});` (lines 51-52), with one blank line on
     each side:

     ```ts
     test("the half-price line is reached when its quantity closes a group and takes a reduced piece, exactly when the hint says «في هذا الطلب»", () => {
       const d = readDealOffer(deal())!;
       assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((q) => dealReached(d, q)), [false, false, false, true, false, false, true]);
       const capped = readDealOffer(deal({ max_per_order: 1 }))!;
       assert.equal(dealReached(capped, 4), true, "at the per-order limit the line stays reached");
       assert.equal(dealReached(readDealOffer(deal({ remaining: 0 }))!, 6), false, "nothing left reduces nothing");
       for (const o of [d, capped, readDealOffer(deal({ buy_qty: 1 }))!, readDealOffer(deal({ buy_qty: 3, get_qty: 2 }))!])
         for (let q = 0; q <= 12; q++) assert.equal(dealReached(o, q), dealHint(o, q, "her").endsWith("في هذا الطلب"), `qty ${q}`);
     });
     ```

   - Run `cd apps/marketer && npm test` and confirm it fails (the import of `dealReached` is missing).

2. `packages/naturecare-ui/src/deals.ts`: right after `dealHint` (after its closing `}` at line 105, before the blank
   line and `// ---- Lines ---…` at line 107), insert one blank line and:

   ```ts
   /** The line has reached the offer: its quantity closes a whole group (or more pieces would add nothing) and takes at
    *  least one reduced piece, exactly when dealHint says «… في هذا الطلب». The seller's nudge lights once when it turns true. */
   export function dealReached(o: DealOffer, qty: number) {
     return dealNext(o, qty) == null && dealPieces(o, qty) > 0;
   }
   ```

   Run `cd apps/marketer && npm test`: the new test passes.

3. `packages/naturecare-ui/src/index.ts`:
   - Line 173: `export { OfferBadge, OfferNudgeLine, OfferSavingsMeter, OfferTerms, offerInk, offerMotion } from "./OfferPitch";`
     → add `useOfferNudge` to the end of the list:
     `export { OfferBadge, OfferNudgeLine, OfferSavingsMeter, OfferTerms, offerInk, offerMotion, useOfferNudge } from "./OfferPitch";`
     (if 013/014 already added a name to this line, keep it and append `useOfferNudge`).
   - Line 199: in `export { readDealOffer, halfWords, dealLabel, dealTerms, dealPieces, dealNext, dealHint, dealLineTag, …`
     insert `dealReached, ` right after `dealHint, `.

4. `packages/naturecare-ui/src/OfferPitch.tsx` (find everything by text):
   - Imports: after the line `import { withAlpha } from "./color";` add `import type { HapticHandler } from "./haptics";`.
   - Motion map: after 015's four `OfferNudgeLine` lines (the last of which ends `Falling back below the offer swaps in place
     too.`), insert:

     ```tsx
     //     useOfferNudge carries the same motion for a line that already sits on the offer's gold (the seller app's
     //     DealPanel and balance offers card): the light is behind the sentence there, never a second gold strip. A
     //     caller's onHaptic plays «success» on each reach.
     ```

   - Insert the whole `useOfferNudge` function from **Target**, followed by one blank line, directly above the doc comment
     `/** Under the quantity: what is missing for the offer, then, once reached, what comes with the order. */`.
   - Replace `OfferNudgeLine`'s head, from `export function OfferNudgeLine({ text, reached, icon, doneIcon, testID, style }: {`
     through `  }, [reached, reduced, enter, wash, check]);` (the block quoted in **Problem**, "after plan 015"), with:

     ```tsx
     export function OfferNudgeLine({ text, reached, icon, doneIcon, onHaptic, testID, style }: {
       text: string; reached: boolean; icon?: ReactNode; doneIcon?: ReactNode; onHaptic?: HapticHandler; testID?: string; style?: StyleProp<ViewStyle>;
     }) {
       const theme = useUITheme();
       const { reduced, enter, wash, check } = useOfferNudge(reached, { onHaptic });
     ```

     The next line, `  const ink = reached ? theme.success : theme.goldInk;`, and everything after it in `OfferNudgeLine` stay
     byte for byte. `useReduceMotion`, `useRef` and `useEffect` stay imported (`OfferBadge`, `OfferSavingsMeter` and the hook use them).

5. `packages/naturecare-ui/src/Deals.tsx`:
   - Header motion map: between line 18 (`//   - ClearanceNote's meter is drawn at its value (no fill animation: it is a count, not progress she makes).`)
     and line 19 (`// Reduced motion: everything is in place at once; the press state, the haptic and the words remain.`) insert:

     ```tsx
     //   - DealPanel's sentence under the terms («أضيفي قطعة واحدة لتأخذ الثالثة بنصف السعر») swaps its words in place on each
     //     +/- tap. When the quantity takes its reduced piece (dealReached), it moves like the kit's offer nudge
     //     (useOfferNudge in ./OfferPitch): it rises 6pt and fades in over 180ms, the gold behind it lights once (180ms in,
     //     600ms out), the check pops from 0.6 (320ms, ease.pop) and the app plays «success» through onHaptic. The panel is
     //     gold already, so the light is behind the sentence only, never a second gold strip.
     ```

     Line 19 stays as it is (still true: the check, the haptic and the words remain under reduced motion).
   - Imports: after line 23 `import { DiscountTag, OfferCountdown } from "./Offer";` add
     `import { useOfferNudge } from "./OfferPitch";`. In line 30, insert `dealReached, ` right after `dealLineTag, `:
     `  clearanceLeftText, comboPartsText, comboSavingRate, dailyClock, dailyNextText, dealHint, dealLabel, dealLineTag, dealReached, dealTerms, deliveryLabel,`
   - Replace `DealPanel`'s head (lines 65-72, from its doc comment through `  const hint = dealHint(offer, qty, voice);`;
     line 73 `  return (` stays) with:

     ```tsx
     /** The product page's block for the half-price piece. `qty`: the quantity in the cart, for what it takes now.
      *  `icons.done`: the check before the sentence once this quantity takes its reduced piece. */
     export function DealPanel({ offer, qty = 0, voice = "her", notes = [], icons, onEnd, onHaptic, testID = "deal-panel", style }: {
       offer: DealOffer; qty?: number; voice?: Voice; notes?: string[];
       icons?: { tag?: ReactNode; clock?: (color: string) => ReactNode; done?: ReactNode }; onEnd?: () => void; onHaptic?: HapticHandler;
       testID?: string; style?: StyleProp<ViewStyle>;
     }) {
       const theme = useUITheme();
       const pad = theme.density === "compact" ? 10 : 14;
       const hint = dealHint(offer, qty, voice);
       const reached = dealReached(offer, qty);
       const { reduced, enter, wash, check } = useOfferNudge(reached, { onHaptic });
     ```

   - In the same function, replace line 82
     `      {!!hint && <T size={13} bold color={theme.brand} accessibilityLiveRegion="polite" testID={`${testID}-hint`}>{hint}</T>}`
     with:

     ```tsx
           {/* The panel is the offer's gold already, so the light is behind the sentence only (no gold strip inside the gold).
               The negative margin gives the light room without moving the sentence off the panel's other lines. */}
           {!!hint && <View style={{ borderRadius: theme.radius.sm, overflow: "hidden", marginVertical: -4, marginHorizontal: -6 }}>
             <Animated.View aria-hidden pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
               backgroundColor: withAlpha(theme.gold, 0.35), opacity: wash }} />
             <Animated.View style={{ ...rtlRow, gap: 6, alignItems: "center", paddingVertical: 4, paddingHorizontal: 6, opacity: enter,
               transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] }) }] }}>
               {reached && !!icons?.done && <Animated.View style={{ transform: [{ scale: check }] }}>{icons.done}</Animated.View>}
               <T size={13} bold color={reached ? theme.success : theme.brand} accessibilityLiveRegion="polite" testID={`${testID}-hint`}
                 style={{ flex: 1, minWidth: 0 }}>{hint}</T>
             </Animated.View>
           </View>}
     ```

     Lines 73-81 and 83-87 of `DealPanel` (`return (`, the panel `View`, the tag and title row, the terms, the description, the
     countdown, the notes) stay byte for byte. `Animated`, `HapticHandler`, `withAlpha`, `rtlRow` and `ReactNode` are already
     imported in this file.

6. `apps/marketer/src/live/screens/Product.tsx`:
   - Line 3: add `CircleCheck` after `BookmarkX, `:
     `import { BookmarkPlus, BookmarkX, CircleCheck, Gift, Heart, PackageCheck, PackageMinus, RefreshCw, Palette, Share2, Tags, Timer, Truck, type LucideIcon } from "lucide-react-native";`
   - After line 5 `import { Disclosure } from "@naturecare/ui/src/Disclosure";` add
     `import { useKitHaptics } from "../../design/Feedback";`.
   - At lines 369-370, after
     `  const half = productHalf(product, now);` / `  const theme = useUITheme();` (this pair is unique; there is another
     `const theme = useUITheme();` at line 285, which is not the one), add the line `  const kitHaptic = useKitHaptics();`.
   - Replace the first line of the `DealPanel` call (line 530) with:

     ```tsx
             {!!half && <DealPanel offer={half} qty={purchase.qty} voice="her" onHaptic={kitHaptic} icons={{ tag: <Tags size={13} color={offerTagColors(theme, "deal").ink} strokeWidth={2.2} aria-hidden />, clock: offerIcons.clock,
               done: <CircleCheck size={16} color={theme.success} strokeWidth={2.4} aria-hidden /> }}
     ```

     Lines 531-532 (`notes=…`, `onEnd=…`) stay as they are.

7. `apps/marketer/src/live/screens/Cart.tsx`:
   - Line 15 → `import { ArrowLeft, CircleCheck, CirclePlus, Gift, Package, Pencil, Plus, Trash2 } from "lucide-react-native";`
   - Line 48: insert `OfferNudgeLine, ` after `OfferLineTag, `. Line 49: insert `dealReached, ` after `dealHint, `.
     `useKitHaptics` (line 59) and `useUITheme` (line 49) are already imported.
   - Replace `CartDealHint` (lines 307-318, from its doc comment `/** The half-price piece under a cart line: …` through its
     closing `}`; leave the stray doc comment at lines 305-306, which belongs to an older function, untouched) with:

     ```tsx
     /** The half-price piece under a cart line: its tag, then the kit's offer nudge with what this quantity takes or how many
      *  more pieces it needs (the customer's cart strip). When the line takes its reduced piece the strip lights once and its
      *  check pops; a sentence that only changes its count swaps in place. Without a sentence (nothing left to reduce), the
      *  terms. */
     function CartDealHint({ product, qty }: { product: Product; qty: number }) {
       const theme = useUITheme();
       const haptic = useKitHaptics();
       const offer = productHalf(product);
       if (!offer) return null;
       const hint = dealHint(offer, qty, "her");
       return (
         <View testID={`cart-deal-${product.id}`} style={{ gap: space.xs }}>
           <View style={{ flexDirection: "row-reverse" }}><DealTag offer={offer} size="small" /></View>
           {hint
             ? <OfferNudgeLine text={hint} reached={dealReached(offer, qty)} onHaptic={haptic} testID={`cart-deal-${product.id}-hint`}
                 icon={<CirclePlus size={16} color={theme.goldInk} strokeWidth={2.2} aria-hidden />}
                 doneIcon={<CircleCheck size={18} color={theme.success} strokeWidth={2.4} aria-hidden />} />
             : <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">{dealTerms(offer)}</Txt>}
         </View>
       );
     }
     ```

     Both hooks are called before the early `return null` (rules of hooks). The call site at line 214 does not change.
     The tag now sits on its own row at the right, above the strip, so the line no longer reflows from one row to two as
     the sentence grows and shrinks.

8. `apps/marketer/src/live/screens/PersonalOffers.tsx`:
   - Imports: line 2 → `import { Animated, Pressable, ScrollView, View } from "react-native";`. After line 3 (the
     `lucide-react-native` import) add `import { useOfferNudge, withAlpha } from "@naturecare/ui";`. After line 6
     (`import { usePalette } from "../../design/Theme";`) add `import { useKitHaptics } from "../../design/Feedback";`.
   - In `OffersCard`, replace lines 16-18:
     `  const color = usePalette();` / `  if (!offers?.length) return null;` / `  const reached = applied ?? [];` with:

     ```tsx
       const color = usePalette();
       const haptic = useKitHaptics();
       const reached = applied ?? [];
       const got = reached.length > 0;
       // How far the basket has come: each order tier it passes (by its minimum) and each product offer it takes. A higher
       // level while an offer is already reached is a new reach (a higher tier) and lights the line again; a lower one (the
       // engine trading the order tier for a product offer, or a removed piece) swaps the words in place.
       const level = (offers ?? []).filter((offer) => !isProductOffer(offer) && Number(offer.min) <= items).length
         + reached.filter((a) => isProductOffer(a.offer)).length;
       const { reduced, enter, wash, check } = useOfferNudge(got, { level, onHaptic: haptic });
       if (!offers?.length) return null;
     ```

     (The hooks move above the early return; `reached` is computed before it as well.)
   - Replace lines 27-33, from `      {reached.length ? (` through `      )}` (the line before `      {next && (`), with:

     ```tsx
           {/* The card is the offers' gold already, so when the basket reaches a tier the light is behind this sentence, not a
               second gold strip (the kit's offer nudge, useOfferNudge); the negative margin keeps the words in line. */}
           <View style={{ borderRadius: radius.sm, overflow: "hidden", marginVertical: -4, marginHorizontal: -6 }}>
             <Animated.View aria-hidden pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
               backgroundColor: withAlpha(color.gold, 0.35), opacity: wash }} />
             <Animated.View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, paddingVertical: 4, paddingHorizontal: 6, opacity: enter,
               transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] }) }] }}>
               {got && <Animated.View style={{ transform: [{ scale: check }] }}><CircleCheck size={16} color={color.success} aria-hidden /></Animated.View>}
               {got ? (
                 <Txt tone="success" accessibilityLiveRegion="polite" style={{ flex: 1, minWidth: 0 }}>
                   حصلتِ على {reached.length > 1 ? "عروض" : "عرض"}: {reached.map((a) => offerBenefit(a.offer)).join(" · ")}{saving > 0 && !hidden ? ` · توفّرين ${formatMoney(saving)}` : ""}.
                 </Txt>
               ) : (
                 <Txt tone="soft" style={{ flex: 1, minWidth: 0 }}>اشتري من رصيدك لتحصلي على خصم أو توصيل مجاني.</Txt>
               )}
             </Animated.View>
           </View>
     ```

     The two sentences keep their exact words (the balance browser test reads «حصلتِ على عرض: خصم 5,000 ل.س» as one text).
     The `next` line «أضيفي … لتصلي إلى …» (lines 34-38), the tier list with its static `CircleCheck` rows, and
     `OffersEntry`/`OffersScreen` stay byte for byte: the `next` line is a count that changes with every piece, so it keeps
     swapping in place.

## Boundaries

- Do NOT change any value in `offerMotion`, `motion.ts`, the 6pt rise, the wash colour `withAlpha(gold, 0.35)`, the
  check's 0.6 start or `ease.pop`. Do NOT add a crossfade, blur, width or height animation for text-only changes: the
  target for them is no motion.
- Do NOT change `OfferNudgeLine`'s render (the outer `View`, its live region and label, the wash overlay, the row, the
  check), `OfferBadge`, `OfferTerms`, `OfferSavingsMeter`, or anything plans 013, 014 and 015 wrote. Never restore
  `const last = useRef({ text, reached });` or a `text` dependency.
- Do NOT edit the customer app (`apps/customer/**`) or the captain app: the customer's `OfferNudgeLine` callers keep their
  props and get identical motion.
- Do NOT touch `apps/marketer/src/live/storefront/StagePanels.tsx` (its local `DealPanel` is a different component),
  `dealHint`'s words, `dealNext`, `dealPieces`, the tier list in `OffersCard`, `OffersEntry` or `OffersScreen`.
- Do NOT move anything to Reanimated, and do NOT use Reanimated's `Animated` for the hook's values (`Cart.tsx`'s default
  `Animated` import is Reanimated's; `CartDealHint` does not need `Animated`).
- Do NOT change test IDs: `deal-panel`, `deal-panel-hint` and `cart-deal-<id>` keep their names; `cart-deal-<id>-hint`
  is new.
- Do NOT add dependencies (`lucide-react-native` already has `CircleCheck` and `CirclePlus`). Do NOT edit `tests/**`
  (Probity) or any workflow file. Do NOT edit `plans/README.md` unless asked.
- If any quoted "current" code does not match what you find (drift since `690ad267`, beyond the shifts plans 013–015
  explain), STOP and report instead of improvising.

## Verification

- **Mechanical** (each must exit 0 with no new warnings; run them before the change once too, so a failure that was
  already there is not blamed on this plan):
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test`. The new `dealReached` test passes, and
    the lint finds no hook after an early return.
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test` (the kit's `OfferNudgeLine` changed).
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`.
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs`. All pass, including the cart
    test that reads `[data-testid^="cart-offer-"]`.
  - Marketer offers journeys (the first two runs of the CI group `limited-offers`, `.github/workflows/marketer-check.yml:289-296`,
    and the `OFFERS_HOME_STATE=additional` run of the group `limited-offer-expiry`, `:297-301`, the only fixture with a
    half-price deal, on h6): `cd apps/marketer && npm run -s export:web`, then in `apps/marketer`:
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_OFFERS=1 VIEWPORT_WIDTH=375 VIEWPORT_HEIGHT=812 node tests/e2e/web-journey.cjs dist out/shots/home-offers`
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_OFFERS=1 DESIGN_THEME=night DESIGN_TEXT_SIZE=larger REDUCED_MOTION=1 VIEWPORT_WIDTH=320 VIEWPORT_HEIGHT=690 node tests/e2e/web-journey.cjs dist out/shots/home-offers-night`
    - `BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_OFFERS=1 OFFERS_HOME_STATE=additional VIEWPORT_WIDTH=375 VIEWPORT_HEIGHT=812 node tests/e2e/web-journey.cjs dist out/shots/home-offers-additional`
  - Balance offers card: from the repo root, `BROWSER_BINARY=/opt/pw-browsers/chromium node tests/balance-checkout-browser.cjs`
    (it serves `apps/marketer/dist` and reads «حصلتِ على عرض: خصم 5,000 ل.س»; it is not in CI, so compare with its
    result before the change).
- **Feel check** (the local web export with synthetic answers; nothing below is committed):
  - Temporary fixture and walk, in `apps/marketer/tests/e2e/review-offers.cjs`:
    1. At line 84, change the half-price deal to «2+1» lasting 30 minutes and give it to h8 too (h6 carries a discount
       with 2 pieces left, which caps its stepper at 2):
       `half.deal_offer = { id: "half", kind: "multibuy", title: "نصف السعر", buy_qty: 2, get_qty: 1, discount_value: 50, ends_at: at(30) };`
       and on the next line `delivery.deal_offer = { ...half.deal_offer, id: "half-8" };`
    2. In the `if (fixture.limitedState === "additional") {` branch, right before `    await page.clock.fastForward(140_000);`, insert:

       ```js
           if (process.env.FEEL_019 === "1") {
             const pause = (ms) => page.waitForTimeout(ms), snap = (n) => page.screenshot({ path: path.join(out, `feel-019-${n}.png`) });
             await visible(productsRail.getByTestId("shop-card-h8").getByRole("button")).click();
             await testId("deal-panel-hint").waitFor();
             const plus = visible(button("زيادة الكمية")), minus = visible(button("إنقاص الكمية"));
             await pause(1000); await snap("1");
             await plus.click(); await pause(1000); await snap("2");
             await plus.click(); await pause(1500); await snap("3-reached");
             await plus.click(); await pause(1000); await snap("4");
             await plus.click(); await plus.click(); await pause(1500); await snap("6-reached");
             for (let i = 0; i < 3; i++) await minus.click();
             await pause(800);
             for (let i = 0; i < 5; i++) { await minus.click(); await pause(100); await plus.click(); await pause(100); }
             await pause(1500); await snap("rapid");
             await minus.click(); await minus.click(); await pause(500);
             await visible(button("أضيفي إلى السلة")).click();
             await visible(page.getByRole("button", { name: /^السلة، \d+ قطعة$/ })).click();
             await testId("cart-deal-h8-hint").waitFor();
             const cartPlus = visible(page.getByRole("button", { name: /^زيادة / }));
             await pause(1000); await cartPlus.click(); await pause(1000); await cartPlus.click(); await pause(1500); await snap("cart-reached");
             return;
           }
       ```

    3. Run it with video: `cd apps/marketer && FEEL_019=1 RECORD_MOTION=1 BROWSER_BINARY=/opt/pw-browsers/chromium REVIEW_OFFERS=1 OFFERS_HOME_STATE=additional VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 node tests/e2e/web-journey.cjs dist out/shots/feel-019`
       (the video lands in `out/shots/feel-019/motion/`), then again with `REDUCED_MOTION=1`, and once more with
       `DESIGN_TEXT_SIZE=larger VIEWPORT_WIDTH=320 VIEWPORT_HEIGHT=640`. If a selector differs, adjust the temporary walk
       only. Step through the video frame by frame (for example
       `ffmpeg -i <video>.webm -vf fps=60 <scratch dir>/frames/%04d.png`, if ffmpeg is installed). On the web these
       animations run in JavaScript, so the DevTools Animations panel cannot slow them.
  - What to see on the product page («نصف السعر» panel):
    - Mount at 1 piece: «أضيفي قطعتين لتأخذ الثالثة بنصف السعر» in brand ink, still.
    - 1 → 2: the words become «أضيفي قطعة واحدة لتأخذ الثالثة بنصف السعر» in place. No frame shows the line faded, offset
      or lit.
    - 2 → 3: «قطعة واحدة بنصف السعر في هذا الطلب» turns green and rises into place by about 180ms. The gold behind the
      sentence (not the whole panel) lights and is gone by about 780ms. The check at the right of the sentence pops with a
      small overshoot, done by about 320ms. The gold panel itself, its title, terms and countdown do not move.
    - 3 → 4: back to «أضيفي قطعتين …» in brand ink at once, with no check and no motion.
    - 4 → 6: «قطعتان بنصف السعر في هذا الطلب» plays the reached moment once more (a second reduced piece is a new reach).
    - Rapid − / + across 2 ↔ 3: the sentence never disappears or jitters. Each arrival at 3 plays one reached moment, each
      return to 2 lands still, and the gold never builds into a solid block.
  - Cart line: the deal tag sits on its own row at the right, the strip under it, edge on the right. 1 → 2 swaps in
    place. 2 → 3 turns the strip green, lights it once and pops the check, exactly like the customer's cart strip.
  - Reduced motion run: every change is an in-place swap. At 3 the check is there at once, with no rise and no light.
    Back at 2 it is gone at once.
  - RTL and long text (the 320px, larger-text run): the check is at the right of the sentence, the sentence wraps right
    to left without clipping (look at the descenders during the 6pt rise, which happens inside the clipped row), and the
    hint's text stays aligned with the panel's other lines (the −6/−4 margins cancel the light's padding).
  - Balance offers card: the card changes live only in `PersonalShop`'s shop view, above the product steppers
    (`PersonalShop.tsx:479`). Its Account entry «طلب لنفسي» (`apps/marketer/src/live/screens/Account.tsx:214`) shows
    only while `personalCartAccess` is false (`Shell.tsx:1428`), i.e. not for a marketer who pays from her balance in the
    cart: `tests/balance-checkout-browser.cjs` asserts the entry is absent for its `role:'marketer'` account (lines
    42-44). In that fixture the product costs 100,000, the tiers are 100,000 (خصم 5,000) and 500,000 («عرض كبير»: 10%
    and free delivery), plus a product offer on the same product from 3 pieces. Try a scratch copy of the script in the
    scratchpad (never commit it): `reducedMotion:'no-preference'`, `recordVideo:{dir:…}` on its context, the
    `personal_order_context` answer's `role:'marketer'` changed to `role:'supervisor'` so the entry appears, run from
    the repo root with `NODE_PATH=/home/user/NatureCare/node_modules`. If the entry still does not appear, use a preview
    or device build with balance offers, and if neither route is at hand, say so in the report. Check:
    - 0 → 1 piece: «اشتري من رصيدك …» becomes «حصلتِ على عرض: خصم 5,000 ل.س …» with the rise, the light behind it and the
      check pop.
    - 1 → 2 pieces: only the figures change, in place.
    - 3 pieces: the product offer replaces the order tier (the engine's stacking rule: the line no longer counts toward
      a tier). Level 1 → 1, so the words swap in place.
    - A higher tier: this fixture never reaches 500,000 counted (its only product takes the product offer from 3
      pieces). For this check only, drop the `scope:'product'` offer from the scratch copy: 4 → 5 pieces then reaches
      500,000 (level 1 → 2) and the reached moment plays again; 5 → 4 swaps back in place.
    - In the checkout steps (`Cart.tsx:897`, `:931`) the card mounts with its state and stays still.
  - Haptics: on a device build or preview with haptics on in the app, reaching plays one «success» tap. Text-only taps
    play none of it. Reduced motion keeps the tap.
  - Screen reader (VoiceOver/TalkBack if available): each new sentence is announced politely, as before.
  - Revert: `git checkout -- apps/marketer/tests/e2e/review-offers.cjs`, delete `apps/marketer/out/shots/feel-019`, and
    confirm `git status` lists only the 8 files of this plan.
  - Native: if an Android or iPhone build is at hand, repeat the 2 → 3 tap there (native driver). Otherwise report that
    the native feel and the haptic were not checked on a device.
- **Done when**: on the seller's product page and cart line, and on the balance offers card, a tap that only changes the
  sentence produces no motion. Reaching the offer plays the 180ms rise, the 180/600ms light behind the sentence and the
  320ms check pop, with one «success» haptic. Falling back is instant. Reduced motion keeps the check, the words and the
  haptic with no movement. The customer app's nudge behaves exactly as after plan 015. The motion maps in `OfferPitch.tsx`
  and `Deals.tsx` describe this. All mechanical checks above pass, and `git diff --stat` touches only the 8 files listed
  in **Estimated scope**.
