# 016 — Give the checkout invoice a shaped wait, a soft dim while re-quoting, and a total that settles

- **Status**: DONE
- **Commit**: dc48f0a8
- **Severity**: MEDIUM
- **Category**: 8. Missed opportunities (waiting state)
- **Estimated scope**: 1 file (`apps/customer/src/screens/CheckoutScreen.tsx`), about 35 changed lines. No kit file changes.

## Problem

The invoice («الفاتورة») on the customer's checkout screen is the one place where she reads the number she is about to
confirm. Every way it waits or changes is a jump today.

**(a) The first quote waits behind a bare line of text, then the whole invoice appears at once.** Between choosing her
area and the server's answer (a 350ms debounce plus the network), the section shows one grey sentence; then 6 to 12 rows
replace it in a single frame.

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:309-314 — current
function Summary({ quote, quoting, error, needArea, needDoor }: { quote: QuoteReply | null; quoting: boolean; error: string | null; needArea: boolean; needDoor: boolean }) {
  const theme = useUITheme();
  if (needArea) return <T size={14} color={theme.inkSoft}>اختر المنطقة لنحسب الأجرة والإجمالي.</T>;
  if (needDoor) return <T size={14} color={theme.inkSoft}>أكمل عنوان باب البيت (الشارع والبناء والطابق) لنحسب الإجمالي.</T>;
  if (error) return <Message tone="danger" text={error} />;
  if (!quote) return <T size={14} color={theme.inkSoft}>{quoting ? "نحسب السعر…" : "…"}</T>;
```

**(b) The "busy" dim on the invoice never shows, and a re-quote blanks the invoice instead.** The summary asks for a dim
while a new quote is on its way:

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:321 — current
    <View style={{ gap: 10, opacity: quoting ? 0.6 : 1 }} testID="checkout-summary">
```

but that branch is unreachable. `quote` is the reply for the *current* request only, and `quoting` is true exactly when
there is no such reply, so whenever `quoting` is true `quote` is `null` and `Summary` has already returned the bare text
at line 314:

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:57-58 and 86-93 — current
  // The quote of one request (cart, area, delivery): a different request has none until the server answers it.
  const [priced, setPriced] = useState<{ key: string; reply: QuoteReply | null; error: string | null } | null>(null);
…
  // A quote for exactly this cart, area and delivery: again whenever one of them changes (not when a name is typed).
  const eligible = linked && !!area && !!province && items.length > 0 && !!areaInfo?.served && doorReady;
  const request = eligible ? JSON.stringify([province, area, itemsKey, doorOn, doorKey]) : "";
  const current = priced && priced.key === request ? priced : null;
  const quote = current?.reply ?? null;
  const quoteError = current?.error ?? null;
  const quoting = eligible && !current;
  const changed = changedFor && changedFor.key === request ? changedFor.reply : null;
```

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:244-246 — current
            <Section title="الفاتورة">
              <Summary quote={quote} quoting={quoting} error={quoteError} needArea={!area} needDoor={doorOn && !doorReady} />
            </Section>
```

So every re-quote (switching «في الشارع» / «إلى باب البيت», editing the door address, another area) unmounts the
whole invoice, shows «نحسب السعر…», and mounts it again: the section collapses and re-grows, her eye loses its place,
and nothing says which number changed.

**(c) The total swaps with no sign that it changed.** The «الإجمالي» row is a plain text swap, and because the invoice
is remounted on every re-quote it could not settle even if it were animated:

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:296-307 — current
function Row({ label, value, strong, strike, testID }: { label: string; value: string; strong?: boolean; strike?: string; testID?: string }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]} testID={testID}>
      <T size={strong ? 16 : 14} bold={strong} style={{ flex: 1 }}>{label}</T>
      <View style={[rtlRow, { gap: 6 }]}>
        {!!strike && <T size={12} color={theme.inkSoft} style={{ textDecorationLine: "line-through" }}>{strike}</T>}
        <T size={strong ? 18 : 14} bold={strong} color={strong ? theme.brand : theme.ink}>{value}</T>
      </View>
    </View>
  );
}
```

```tsx
// apps/customer/src/screens/CheckoutScreen.tsx:337 — current
      <Row label="الإجمالي" value={money(quote.total)} strong testID="checkout-total" />
```

The kit already has the answer for (a) and (c), and the customer app does not use either here:

```tsx
// packages/naturecare-ui/src/Skeleton.tsx:19 and 46-48 — the kit's placeholder API (not edited)
export function SkeletonBlock({ width = "100%", height = 14, radius, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
…
export function SkeletonRegion({ label, announce = true, active, children, style, testID }: {
  label: string; announce?: boolean; active?: boolean; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string;
}) {
```

```tsx
// packages/naturecare-ui/src/OfferPrice.tsx:58-68 — the kit's existing emphasize path (not edited)
  const scale = useSharedValue(1);
  const wash = useSharedValue(0);
  const last = useRef(amount);
  useEffect(() => {
    if (last.current === amount) return;
    last.current = amount;
    if (!emphasize || reduced) return;
    scale.set(0.96);
    scale.set(withTiming(1, { duration: duration.feedback, easing: pop }));
    wash.set(withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: duration.enter, easing: out })));
  }, [amount, emphasize, reduced, scale, wash]);
```

## Target

| Moment | What she sees | Values |
| --- | --- | --- |
| First quote on its way (no earlier invoice) | Four placeholder bars in the invoice, aligned to the right edge (the reading start): three rows height 14 at widths 100%, 80%, 60%, and one height 18 at width 40% for the total. A soft light sweeps each bar right to left. | Kit `SkeletonRegion` + `SkeletonBlock`. Sweep from the kit's shared clock: 1400ms linear across, 350ms rest, `translateX` only. A screen reader hears «نحسب السعر» once (`SkeletonRegion` announces). |
| First quote lands | The invoice replaces the bars and lifts from 0.6 to 1 opacity. | `Animated.Value` 0.6→1, `duration.feedback` = 180ms, `ease.inOut` = `bezier(0.65, 0, 0.35, 1)`, native driver. (The dim value is already at 0.6 because `quoting` was true; this is the same lift as (b), not a separate animation.) |
| A re-quote starts (door mode once the door address is complete, door address, area, cart) | The invoice she was reading **stays in place** and dims to 0.6. The confirm button disables and drops the amount from its label, exactly as today. (Choosing «إلى باب البيت» while الشارع / البناء / الطابق are still incomplete is not a re-quote: `needDoor` shows «أكمل عنوان باب البيت…» as today, and the dimmed earlier invoice comes back once the address is complete.) | `Animated.Value` 1→0.6, 180ms, `ease.inOut`, native driver, interruptible (a new `Animated.timing` on the same value starts from wherever it is). |
| The re-quote lands | The invoice lifts back to 1; if the total's text changed, the figure settles once: scale 0.96→1 with a small overshoot over a gold wash. Rows whose text did not change do not move. | Lift: 0.6→1, 180ms, `ease.inOut`. Settle: kit `OfferPrice` `emphasize`: scale 0.96→1 over `duration.feedback` = 180ms with `ease.pop` = `bezier(0.34, 1.56, 0.64, 1)`; wash `withAlpha(theme.gold, 0.32)` rises in 60ms and fades over `duration.enter` = 280ms with `ease.out` = `bezier(0.16, 1, 0.3, 1)`. |
| She accepts a changed price («أوافق على السعر الجديد») | The total settles the same way (the same mounted row gets a new amount). | Same `emphasize` path. |
| Reduced motion (the system's setting; the customer app passes no setting of its own to `NatureCareUIProvider`, `apps/customer/App.tsx:37`) | Bars are shown still (no sweep). The dim steps to 0.6 and back at once, so the busy state still shows. The total swaps at once, no scale, no wash. | `SkeletonBlock`: `moving = !reduced && …` (kit). Dim: `stopAnimation()` + `setValue`. `OfferPrice`: `if (!emphasize \|\| reduced) return;` (kit). |

What does **not** change:

- `quote`, `ok`, `quoting`, `quoteError`, `changed` and everything that reads them (the confirm button's `disabled`, its
  label, `checkout-validity`, the `short` block, `confirm`, `acceptChange`). The documented rule "a different request
  has none until the server answers it" (line 57) stays true: the earlier invoice is only *shown*, dimmed, and is never
  what she confirms.
- The confirm button label stays static (no animation on `checkout-confirm`).
- All test IDs keep their element and text: `checkout-summary`, `checkout-total` (its `innerText` still contains the
  total, e.g. `١٢٢` / `122`), `checkout-items-total`, `checkout-area-fee`, `checkout-door-fee`,
  `checkout-delivery-discount`, `checkout-discount`, `checkout-saving`, `checkout-threshold-next`, `checkout-confirm`.

Target code, `apps/customer/src/screens/CheckoutScreen.tsx`:

```tsx
// target — imports (lines 7 and 10-14)
import { Animated, ScrollView, View } from "react-native";
…
import { KeyboardRoom } from "@naturecare/ui/src/KeyboardRoom";
import { OfferSavingsMeter } from "@naturecare/ui/src/OfferPitch";
import { OfferPrice } from "@naturecare/ui/src/OfferPrice";
import { PlacePicker } from "@naturecare/ui/src/PlacePicker";
import { Segmented } from "@naturecare/ui/src/Segmented";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
```

```tsx
// target — right after line 93 (`const changed = …`)
  // While a new quote is on its way, the invoice she was reading stays in place, dimmed (Summary), so her eye keeps its
  // place and the total settles when the answer lands. It is only shown: `ok` and the confirm button read `quote`.
  const shownQuote = quote ?? (quoting && priced?.reply?.status === "ok" ? priced.reply : null);
```

```tsx
// target — line 245
              <Summary quote={shownQuote} quoting={quoting} error={quoteError} needArea={!area} needDoor={doorOn && !doorReady} />
```

```tsx
// target — Row (replaces lines 296-307)
/** One line of the invoice. `settle` (the total) draws its amount with the kit's OfferPrice, which settles a changed amount
 *  once; the row then speaks label and amount as one element, so the price inside stays silent. */
function Row({ label, value, strong, strike, settle, testID }: { label: string; value: string; strong?: boolean; strike?: string; settle?: boolean; testID?: string }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]} testID={testID}
      accessible={settle} accessibilityLabel={settle ? `${label} ${value}` : undefined}>
      <T size={strong ? 16 : 14} bold={strong} style={{ flex: 1 }}>{label}</T>
      <View style={[rtlRow, { gap: 6 }]}>
        {!!strike && <T size={12} color={theme.inkSoft} style={{ textDecorationLine: "line-through" }}>{strike}</T>}
        {settle ? <OfferPrice amount={value} size="regular" emphasize accessible={false} />
          : <T size={strong ? 18 : 14} bold={strong} color={strong ? theme.brand : theme.ink}>{value}</T>}
      </View>
    </View>
  );
}
```

```tsx
// target — Summary, lines 309-314 (hooks first, then the early returns; the last one becomes the skeleton)
function Summary({ quote, quoting, error, needArea, needDoor }: { quote: QuoteReply | null; quoting: boolean; error: string | null; needArea: boolean; needDoor: boolean }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // A new quote on its way dims the invoice she is reading (1 → 0.6) and the answer lifts it back, over 180ms with
  // ease.inOut (a two-way state change), opacity only. Under reduced motion it steps at once: the busy state still shows.
  const [dim] = useState(() => new Animated.Value(quoting ? 0.6 : 1));
  useEffect(() => {
    const to = quoting ? 0.6 : 1;
    if (reduced) { dim.stopAnimation(); dim.setValue(to); return; }
    Animated.timing(dim, { toValue: to, duration: duration.feedback, easing: ease.inOut, useNativeDriver: native }).start();
  }, [quoting, reduced, dim]);
  if (needArea) return <T size={14} color={theme.inkSoft}>اختر المنطقة لنحسب الأجرة والإجمالي.</T>;
  if (needDoor) return <T size={14} color={theme.inkSoft}>أكمل عنوان باب البيت (الشارع والبناء والطابق) لنحسب الإجمالي.</T>;
  if (error) return <Message tone="danger" text={error} />;
  // The first quote waits in the invoice's own shape: three rows and the total, from the right edge (the reading start).
  if (!quote) return quoting ? (
    <SkeletonRegion label="نحسب السعر" style={{ gap: 10, alignItems: "flex-end" }} testID="checkout-summary-loading">
      <SkeletonBlock height={14} width="100%" />
      <SkeletonBlock height={14} width="80%" />
      <SkeletonBlock height={14} width="60%" />
      <SkeletonBlock height={18} width="40%" />
    </SkeletonRegion>
  ) : <T size={14} color={theme.inkSoft}>…</T>;
```

```tsx
// target — line 321 and its closing tag at line 345
    <Animated.View style={{ gap: 10, opacity: dim }} accessibilityState={{ busy: quoting }} aria-busy={quoting} testID="checkout-summary">
…
    </Animated.View>
```

```tsx
// target — line 337
      <Row label="الإجمالي" value={money(quote.total)} strong settle testID="checkout-total" />
```

## Repo conventions to follow

- Motion values come from `packages/naturecare-ui/src/motion.ts`: `duration.press` 120, `feedback` 180, `enter` 280,
  `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`,
  `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; `native = Platform.OS !== "web"`. Exits use `ease.out` too (owner's decision,
  15 December 2026); there is no ease-in curve for UI. Never hand-type a bezier or a duration in the app.
- Screen motion in the customer app is core React Native `Animated` on the native driver, transform and opacity only.
  Exemplar to imitate for the dim: `apps/customer/src/screens/ProductScreen.tsx:172-183` (`MediaPager`):
  `const [fade] = useState(() => new Animated.Value(1));` … `if (reduced) { setAt(i); return; }` …
  `Animated.timing(fade, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start();`
  and its render `<Animated.View style={{ opacity: fade, … }}>`. Do not use Reanimated in the app file; `OfferPrice`
  uses Reanimated inside the kit and is used as it is.
- Reduced motion is gentler, not zero (`pressTo` doc comment, `motion.ts:30-37`): keep the opacity cue, drop movement.
  `dim.stopAnimation(); dim.setValue(to);` is the same instant step `pressTo` uses.
- The customer app imports the kit by deep path (`@naturecare/ui/src/<File>`), never the `@naturecare/ui` barrel; see the
  imports at the top of `CheckoutScreen.tsx` and `ProductScreen.tsx:6-13`.
- Skeleton exemplar: `apps/marketer/src/live/exchanges/ExchangeRoute.web.tsx:23-27`
  (`<SkeletonRegion label="تحميل التبديلات" style={{ gap: 12 }}><SkeletonBlock width="42%" height={22} />…`). The
  region announces its label once and hides its bars from screen readers; the sweep, its right-to-left direction, the
  theme's sheen and the reduced-motion stop are all inside the kit.
- `OfferPrice accessible={false}` inside a row that speaks for it: `apps/marketer/src/live/storefront/cards.tsx:225` and
  `apps/captain/src/ui/PrivateSale.tsx:213`. The kit's prop doc says "False when a larger row already says the price."
- A busy state is given twice, `accessibilityState={{ busy }}` for the native screen readers and `aria-busy={busy}`
  for the web (react-native-web 0.21 drops `accessibilityState`): `packages/naturecare-ui/src/BasketGift.tsx:75` and
  `packages/naturecare-ui/src/Celebration.tsx:203`.
- Arabic RTL is laid out by hand (`rtlRow` = `row-reverse`, no `I18nManager`), so in a column `alignItems: "flex-end"`
  is the right edge, the reading start (as `SkeletonCard` does with `alignSelf: "flex-end"`, `Skeleton.tsx:81`).
- Comments explain the decision in full sentences; keep every existing comment, add only the ones shown above.

## Steps

1. `apps/customer/src/screens/CheckoutScreen.tsx:7` — replace `import { ScrollView, View } from "react-native";` with
   `import { Animated, ScrollView, View } from "react-native";`.
2. Same file, lines 10-14 — make the kit imports exactly the eight lines of the **Target** imports block: add
   `import { OfferPrice } from "@naturecare/ui/src/OfferPrice";` after the `OfferPitch` line, add
   `import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";` after the `Segmented` line, change
   `import { useUITheme } from "@naturecare/ui/src/theme";` to `import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";`,
   and add `import { duration, ease, native } from "@naturecare/ui/src/motion";` after it. Leave line 15 onward as is.
   (`useEffect` and `useState` are already imported from React on line 6.)
3. Same file, after line 93 (`  const changed = changedFor && changedFor.key === request ? changedFor.reply : null;`) —
   insert the two comment lines and `const shownQuote = …` exactly as in **Target**. Do not touch lines 86-92 or the
   `useEffect` at 94-105.
4. Same file, line 245 — change `<Summary quote={quote}` to `<Summary quote={shownQuote}`. Nothing else on the line
   changes; `quote` and `ok` elsewhere stay as they are.
5. Same file, lines 296-307 — replace the `Row` function with the **Target** `Row` (doc comment, new optional `settle`
   prop, `accessible`/`accessibilityLabel` on the outer `View`, and the `settle ? <OfferPrice … /> : <T …>` value). The
   label `T`, the strike `T` and both `rtlRow` views stay byte for byte.
6. Same file, lines 309-314 — replace with the **Target** `Summary` head: `useReduceMotion`, the `dim` value and its
   `useEffect` go *before* the first early return (hooks must run on every render), then the three early returns
   unchanged, then the skeleton return replacing line 314.
7. Same file, line 321 — replace `<View style={{ gap: 10, opacity: quoting ? 0.6 : 1 }} testID="checkout-summary">` with
   `<Animated.View style={{ gap: 10, opacity: dim }} accessibilityState={{ busy: quoting }} aria-busy={quoting} testID="checkout-summary">`,
   and its matching closing `</View>` at line 345 (the one right before `  );` and `}` that end `Summary`) with
   `</Animated.View>`. The inner `<View key=…>` rows and the 1px divider `View` stay `View`.
8. Same file, line 337 — add `settle` to the total row: `<Row label="الإجمالي" value={money(quote.total)} strong settle testID="checkout-total" />`.
   No other `Row` gets `settle`.

## Boundaries

- Do NOT edit any file under `packages/naturecare-ui/` (`Skeleton.tsx`, `skeletonClock.ts`, `OfferPrice.tsx`,
  `motion.ts`): their values, the sweep, the emphasize path and their reduced-motion branches are used as they are.
- Do NOT change `quote`, `ok`, `quoting`, `quoteError`, `changed`, `request`, the quote `useEffect` (lines 94-105),
  `confirm`, `acceptChange`, the confirm button (`checkout-confirm`: its `disabled` and its label), `checkout-validity`
  or the `short` block. Only `Summary` receives `shownQuote`.
- Do NOT animate the confirm button label or any row other than the total; do NOT add an entrance, stagger or height
  animation to the invoice.
- Do NOT move this screen's motion to Reanimated; do NOT hand-type a duration or bezier.
- Do NOT rename or move any test ID. The only new one is `checkout-summary-loading` on the skeleton region.
- Do NOT change any Arabic copy other than the skeleton region's spoken label «نحسب السعر» (it replaces the visible
  «نحسب السعر…»; no test reads that text). The `"…"` fallback for a request that is not eligible stays.
- Do NOT touch `ChangedPanel`, `Message`, `Section`, the marketer or captain apps, or the console.
- Do NOT add dependencies. Do NOT add or change tests under `tests/**` (Probity-guarded); this plan needs none.
- If any quoted "current" code does not match what you find (drift since `dc48f0a8`), STOP and report instead of
  improvising.
- If `packages/naturecare-ui/src/Skeleton.tsx` no longer exports `SkeletonRegion` and `SkeletonBlock` with the
  signatures quoted in **Problem**, STOP and report that the kit skeleton is missing. The fallback, only if the reviewer
  approves it, is steps 1-5, 7 and 8 plus the `dim` hooks of step 6, leaving line 314's text as it is (no skeleton
  import): the opacity fade and the `OfferPrice emphasize` total only.

## Verification

- **Mechanical** (each must exit 0 with no new warnings):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs` — all tests pass, in
    particular "A01, A12, A24: sign in from her link …", which waits for `checkout-summary`, asserts `checkout-total`
    reads `١٢٢|122` and that `checkout-confirm` names the amount, then double-taps to place one order. (That journey
    reaches its first quote with no earlier invoice, so `shownQuote` never shows a stale one there.)
  - No kit file changes, so the marketer and captain suites and the console browser tests need not run.
- **Feel check**: after the export above, run `node scripts/customer-store-local.cjs --port 8787` from the repo root,
  take `stores.sara` from its `{"ready":true,…}` line, open `http://127.0.0.1:8787/s/<sara>/p/00000000-0000-4000-8000-000000000001`
  (the rose) in Chromium at 360×740 in Arabic, add it, open the cart, go to checkout, and sign in with the demo code
  shown on the sign-in sheet (any phone such as `+963 944 400 002`; enter a name if the sheet asks for one). In DevTools
  Network, set throttling to "Slow 3G" so each quote takes a visible moment. Then confirm:
  - Choose Damascus → Mazza: four bars appear in «الفاتورة», right-aligned, the last one taller and shorter; a light
    passes across them right to left, all bars in step. Then the invoice replaces them and lifts from a dim to full in
    a fraction of a second. The total reads 122.
  - Choose «إلى باب البيت +…» (the door fee follows the plus): with the door address still empty the invoice gives way to «أكمل عنوان باب البيت…»
    exactly as today (not a re-quote). Fill الشارع (3 letters or more), البناء and الطابق: the street invoice comes back
    dimmed (not the four bars), and when the door answer lands it lifts back and the total figure gives one small
    settle with a brief gold wash as it changes to the door total. The rows whose text did not change do not move. The
    confirm button shows «أكّد الطلب» with no amount while dimmed, then the amount again — no motion on the button.
  - Now, with the door address complete, tap «في الشارع» / «إلى باب البيت» back and forth rapidly (5 taps in two
    seconds): the section never collapses to «نحسب السعر» or the bars. A tap to the delivery whose answer is not in yet
    dims the invoice; a tap back to the delivery whose answer is already in lifts it (that invoice is the real answer,
    and the button may show its amount). Every change starts from the opacity it is at, never jumping to 1 or 0.6
    first. The total settles only when an answer with a different total is shown (never once per tap), the wash never
    stacks into a solid block, and the confirm button is never enabled while the invoice is dimmed.
  - Turn throttling off and type one digit in «الشقة (اختياري)» (it is part of the door request but not of the
    price): the invoice dims and lifts, and the total does **not** settle (its text did not change). (Do not use
    retyping the floor for this: clearing it makes the address incomplete, and retyping the same value returns to the
    request already answered, so nothing is re-quoted.)
  - Slow motion: these run in JavaScript on the web, so the DevTools Animations panel does not slow them. Record a
    re-quote with DevTools Performance (Screenshots on) and step through frames: the dim reaches 0.6 within about 180ms,
    the lift back to 1 takes about 180ms, and the total's settle (scale from 96% with a slight overshoot past 100%) ends
    within about 180ms of the new number appearing while the gold fades over about 280ms after it.
  - Reduced motion: in DevTools Rendering set `prefers-reduced-motion: reduce` (the customer app has no reduce-motion
    setting of its own; it follows the system) and reload: the four bars are still (no light), the invoice still dims while re-quoting and returns at once
    (no fade), and the total swaps with no scale and no wash. Nothing is missing: text, colours and the dim are all there.
  - RTL: bars start at the right edge; the sweep travels right to left; in the total row the label stays on the right
    and the amount on the left, at the same size (18, bold, brand green) as before.
  - Screen reader (VoiceOver/TalkBack if a device build is at hand): the wait is announced once as «نحسب السعر»; the
    total row is read as one element «الإجمالي ١٢٢ …» and the amount is not read a second time.
  - If an Android or iPhone build is at hand, repeat the first-quote and re-quote checks there (native driver for the
    dim); otherwise report that the native feel was not checked on a device.
- **Done when**: the first quote waits in a right-aligned four-bar skeleton that is still under reduced motion; a
  re-quote keeps the earlier invoice in place at 0.6 opacity (eased over 180ms, stepped under reduced motion) and never
  lets it be confirmed; a changed total settles once via `OfferPrice emphasize`; the e2e journey and all mechanical
  commands above pass.
