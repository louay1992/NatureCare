# 014 — Draw the product page's offer strike once and shine its tag once per session

- **Status**: TODO
- **Commit**: dc48f0a8
- **Severity**: MEDIUM
- **Category**: 8. Missed opportunities + 1. Purpose & frequency
- **Estimated scope**: 2 files (`packages/naturecare-ui/src/OfferPitch.tsx`, `apps/customer/src/screens/ProductScreen.tsx`), about 15 changed lines

## Problem

The customer's product page (`apps/customer/src/screens/ProductScreen.tsx`) shows the offer with two kit pieces whose motion
is set up wrongly for a page she opens often:

**(a) The strike line that explains the offer never moves.** The kit's `OfferPrice` draws the line across the regular price
only when it gets a `drawKey`; without one, `Struck` decides `draw = false` and the line is simply there. The customer app
never passes `drawKey` (only the marketer's `storefront/cards.tsx`, `screens/Product.tsx`, `screens/Cart.tsx` and the
captain's `EditItems.tsx`/`PrivateSale.tsx` do), so the one motion that says "this was the price before" is lost exactly
where the customer decides to buy.

```tsx
// apps/customer/src/screens/ProductScreen.tsx:110-111 — current
      {priceNow != null && <OfferPrice testID="product-price" size="large" amount={money(priceNow)}
        regular={before != null && before > priceNow ? money(before) : card.was != null && !offer ? money(card.was) : null} />}
```

```tsx
// packages/naturecare-ui/src/OfferPrice.tsx:91-109 — current (the reason nothing draws without drawKey)
function Struck({ text, size, drawKey }: { text: string; size: number; drawKey?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // Decided once, on the first render: a cell recycled for the same price never draws twice.
  const [draw] = useState(() => !reduced && !!drawKey && !drawn.has(drawKey));
  useEffect(() => { if (drawKey) drawn.add(drawKey); }, [drawKey]);
  const x = useSharedValue(0);
  const shown = useSharedValue(draw ? 0 : 1);
  const pending = useRef(draw);
  const onLayout = (event: LayoutChangeEvent) => {
    if (!pending.current) return;
    const width = event.nativeEvent.layout.width;
    if (!width) return;
    pending.current = false;
    // The line starts beyond the price's right edge and travels to its place: it grows from the right.
    x.set(width);
    shown.set(1);
    x.set(withDelay(120, withTiming(0, { duration: duration.enter, easing: out })));
  };
```

**(b) The tag's light sweep replays on every product page.** `OfferBadge` defaults to `shine = true`, so the 650ms band
(`offerMotion.shine`, `ease.inOut`, after a 260ms `offerMotion.shineDelay`) sweeps across the tag every time any product
page with an offer opens. A customer comparing products opens the page tens of times a session; at that frequency a
decorative sweep is noise (Purpose & frequency: "Tens of times/day … Remove or drastically reduce"). The kit's own comment
says the sweep "never repeats", but that holds per mount only.

```tsx
// apps/customer/src/screens/ProductScreen.tsx:105-106 — current
        {!!offers[0] && <OfferBadge label={offers[0].label} spoken={offers[0].spoken} tone={offers[0].tone} size="regular" style={{ alignSelf: "flex-end" }}
          icon={<OfferMark icon={offers[0].icon} size={13} color={offerInk(theme, offers[0].tone)} />} testID="product-offer-badge" />}
```

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:30-53 — current
/** The offer's tag over a product's picture: it pops in with its card, then (`shine`) a light sweeps across it once.
 *  A grid passes `shine` to its first cards only: no more than a third of what is on screen moves at once (the 1/3 rule). */
export function OfferBadge({ label, spoken, icon, tone = "deal", size = "small", delay = 0, shine = true, testID, style }: {
  label: string; spoken?: string; icon?: ReactNode; tone?: "deal" | "brand"; size?: OfferTagSize; delay?: number; shine?: boolean;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReduceMotion();
  const pop = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  // The arrival plays once per mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it.
  const first = useRef({ delay, shine });
  useEffect(() => {
    if (reduced) { pop.setValue(1); return; }
    const { delay: wait, shine: sweeps } = first.current;
    const run = Animated.sequence([
      Animated.delay(wait),
      Animated.timing(pop, { toValue: 1, duration: offerMotion.pop, easing: ease.out, useNativeDriver: native }),
      ...(sweeps ? [Animated.delay(offerMotion.shineDelay),
        Animated.timing(sweep, { toValue: 1, duration: offerMotion.shine, easing: ease.inOut, useNativeDriver: native })] : []),
    ]);
    run.start();
    return () => run.stop();
  }, [pop, sweep, reduced]);
```

**(c) Changing an option teleports the large price.** Choosing another option (`OptionPicker` → `setOptionId`) changes
`priceNow`, and the 24pt figure swaps with no motion at all, so a new price under an offer reads as a flicker rather than a
change she caused. `OfferPrice` already has the answer behind `emphasize` (default `false`), which this page does not pass:

```tsx
// packages/naturecare-ui/src/OfferPrice.tsx:58-69 — current (the existing emphasize path)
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

On the customer's product page, once per app session for each product and its first offer:

| Time from the page's first frame | What moves | Values (all existing) |
| --- | --- | --- |
| 0–200ms | Tag pops in | `OfferBadge`: scale 0.92→1 + opacity 0→1, `offerMotion.pop` = 200ms, `ease.out` = `bezier(0.16, 1, 0.3, 1)`, native driver |
| 120–400ms | Strike line draws across the regular price, from its right edge (the reading start in Arabic) to its left | `Struck`: `translateX` width→0, 120ms beat (`withDelay(120, …)`), `duration.enter` = 280ms, `out` = `bezier(0.16, 1, 0.3, 1)` |
| 460–1110ms | Light band sweeps the tag once, right to left | `OfferBadge`: `offerMotion.shineDelay` 260ms after the pop, `offerMotion.shine` = 650ms, `ease.inOut` = `bezier(0.65, 0, 0.35, 1)` |

- The same product opened again in the session (same product and same first offer): the tag still pops in (0–200ms, it is
  the tag's arrival, not decoration), the strike line is already drawn, and the band does not sweep.
- Choosing another option while the product has an offer: the price figure settles from scale 0.96 to 1 over
  `duration.feedback` = 180ms with `ease.pop` = `bezier(0.34, 1.56, 0.64, 1)` (the one small overshoot), over a gold wash
  that rises in 60ms and fades over `duration.enter` = 280ms with `ease.out`. This is the existing `emphasize` path;
  nothing in `OfferPrice.tsx` changes.
- A product with no offer: no strike, no tag, and an option change swaps the figure at once (unchanged; the gold wash is
  the deal's colour and belongs only where an offer is in play).
- Reduced motion (the app's setting or the system's): the strike line is drawn and still, the tag is in place at once with
  no band, and an option change swaps the figure at once. All three come from early returns that already exist
  (`Struck`: `!reduced && …`; `OfferBadge`: `if (reduced) { pop.setValue(1); return; }` and `!reduced && first.current.shine`;
  `OfferPrice`: `if (!emphasize || reduced) return;`). Nothing is added for reduced motion.

The new kit prop, in `packages/naturecare-ui/src/OfferPitch.tsx`:

```tsx
// target — module level, right after `export const offerMotion = …` (line 28)
// The tags that have already shone this session, by `shineKey`: a page opened again shows its tag without the light, as
// OfferPrice keeps a strike it has drawn (`drawn` in ./OfferPrice).
const shone = new Set<string>();
```

```tsx
// target — OfferBadge's doc comment, props and the `first` ref
/** The offer's tag over a product's picture: it pops in with its card, then (`shine`) a light sweeps across it once.
 *  A grid passes `shine` to its first cards only: no more than a third of what is on screen moves at once (the 1/3 rule).
 *  With `shineKey` (a page opened often, e.g. product and offer) the light sweeps only the first time that key is seen in
 *  the session; seen again, the tag only pops in. */
export function OfferBadge({ label, spoken, icon, tone = "deal", size = "small", delay = 0, shine = true, shineKey, testID, style }: {
  label: string; spoken?: string; icon?: ReactNode; tone?: "deal" | "brand"; size?: OfferTagSize; delay?: number; shine?: boolean;
  /** Sweep the light once per session for this key. */
  shineKey?: string;
  testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReduceMotion();
  const pop = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  // The arrival plays once per mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it.
  // A key that has already shone this session keeps its pop and drops the light.
  const first = useRef({ delay, shine: shine && !(shineKey && shone.has(shineKey)) });
  useEffect(() => { if (shineKey && first.current.shine) shone.add(shineKey); }, [shineKey]);
```

The product page, in `apps/customer/src/screens/ProductScreen.tsx`:

```tsx
// target — one key for the page's offer motion, after `const offers = productOffers(store, product);` (line 70)
  // The offer explains itself the first time this product and its first offer are seen in the session: the strike draws
  // and the tag's light sweeps once; opened again, the line is drawn and the tag only pops in.
  const offerKey = `${product.id}:${offers[0]?.key ?? "price"}`;
```

```tsx
// target — lines 105-106
        {!!offers[0] && <OfferBadge label={offers[0].label} spoken={offers[0].spoken} tone={offers[0].tone} size="regular" style={{ alignSelf: "flex-end" }}
          icon={<OfferMark icon={offers[0].icon} size={13} color={offerInk(theme, offers[0].tone)} />} shineKey={offerKey} testID="product-offer-badge" />}
```

```tsx
// target — lines 110-111
      {priceNow != null && <OfferPrice testID="product-price" size="large" amount={money(priceNow)} drawKey={offerKey} emphasize={offers.length > 0}
        regular={before != null && before > priceNow ? money(before) : card.was != null && !offer ? money(card.was) : null} />}
```

## Repo conventions to follow

- The kit animates with core React Native `Animated` on the native driver (`useNativeDriver: native`, transform and
  opacity only) and takes every value from `packages/naturecare-ui/src/motion.ts` (`duration.press` 120, `feedback` 180,
  `enter` 280, `exit` 200, `screen` 320, `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut`
  `bezier(0.65, 0, 0.35, 1)`, `ease.pop` `bezier(0.34, 1.56, 0.64, 1)`; exits use `ease.out` too, owner's decision of
  15 December 2026). `OfferBadge` stays on core `Animated`; do not move it, or any kit component, to Reanimated.
  (`OfferPrice.tsx` already uses Reanimated; it is not edited by this plan.)
- The exemplar for "once per session for a key" is `OfferPrice.tsx` itself: a module-level `const drawn = new Set<string>();`
  (line 21), the decision taken once on the first render (`useState(() => … !drawn.has(drawKey))`, line 95) and the key
  recorded in an effect (`useEffect(() => { if (drawKey) drawn.add(drawKey); }, [drawKey]);`, line 96). `shineKey` mirrors
  it exactly, with the `first` ref that `OfferBadge` already uses for its once-per-mount decision.
- The marketer's product page is the exemplar for the key shape: `drawKey={`${product.id}:${deal.offer.id}`}`
  (`apps/marketer/src/live/screens/Product.tsx:303`, `apps/marketer/src/live/storefront/cards.tsx:217`). In the customer
  app the offer's identity is `ProductOffer.key` (`apps/customer/src/model.ts:100`: `"own"`, `"company"` or a deal id).
- Arabic RTL is laid out by hand (`rtlRow` = `row-reverse`), so the reading start is the right edge: the strike grows from
  the right and the band sweeps right to left. Both directions already exist; do not change them.
- Comments in this repo explain the decision in full sentences and keep the owner's documented decisions; keep the
  existing comments in both files and only add the lines shown above.

## Steps

1. `packages/naturecare-ui/src/OfferPitch.tsx`, after line 28 (`export const offerMotion = { pop: 200, shineDelay: 260, shine: 650, nudge: duration.feedback, washIn: 180, washOut: 600, check: 320 } as const;`),
   add a blank line and the three lines of the `shone` set exactly as in **Target**.
2. Same file, lines 30-35 at `dc48f0a8` (lines 34-39 after step 1 added four lines): replace the doc comment and the
   `OfferBadge` signature with the target version (new
   `shineKey` in the destructuring between `shine = true,` and `testID,`, and the `shineKey?: string;` prop with its
   one-line doc comment between the `shine?: boolean;` line and the `testID?: string; style?: …` line).
3. Same file, lines 40-41 at `dc48f0a8` (lines 48-49 after steps 1 and 2 added four lines each): replace

   ```tsx
     // The arrival plays once per mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it.
     const first = useRef({ delay, shine });
   ```

   with

   ```tsx
     // The arrival plays once per mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it.
     // A key that has already shone this session keeps its pop and drops the light.
     const first = useRef({ delay, shine: shine && !(shineKey && shone.has(shineKey)) });
     useEffect(() => { if (shineKey && first.current.shine) shone.add(shineKey); }, [shineKey]);
   ```

   Leave the existing `useEffect` that runs the sequence (lines 42-53 at `dc48f0a8`) and the band's render condition
   (`!reduced && first.current.shine && width > 0`, line 60 at `dc48f0a8`) exactly as they are: they already read
   `first.current.shine`.
4. Same file, header motion map, lines 10-12: replace

   ```tsx
   //   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a
   //     light band sweeps across it once, start to end (the reading direction, right to left), over 650ms (ease.inOut). It
   //     never repeats: a grid of shining tags would be noise, and the card is read once as it arrives.
   ```

   with

   ```tsx
   //   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a
   //     light band sweeps across it once, start to end (the reading direction, right to left), over 650ms (ease.inOut). It
   //     never repeats: a grid of shining tags would be noise, and the card is read once as it arrives. With `shineKey` (the
   //     product page, opened again and again) the light sweeps once per session for that key; seen again, the tag only pops.
   ```

   (Do not "fix" the existing "220ms" wording to 200: comment wording outside this finding is out of scope.)
5. `apps/customer/src/screens/ProductScreen.tsx`, after line 70 (`  const offers = productOffers(store, product);`): add
   the two comment lines and `const offerKey = …` exactly as in **Target**.
6. Same file, lines 105-106 (now 108-109 after step 5): add `shineKey={offerKey}` to `<OfferBadge … />` immediately before
   `testID="product-offer-badge"`, as in **Target**. Nothing else on those lines changes.
7. Same file, lines 110-111 (now 113-114): add `drawKey={offerKey} emphasize={offers.length > 0}` after
   `amount={money(priceNow)}` on the first line, as in **Target**. The `regular={…}` expression stays byte for byte.

## Boundaries

- Do NOT edit `packages/naturecare-ui/src/OfferPrice.tsx`: the strike, its 120ms beat, `duration.enter`, the
  `emphasize` path and its reduced-motion early returns are used as they are.
- Do NOT change any duration, curve or `offerMotion` value, the band's geometry or direction, or the strike's direction.
- Do NOT move `OfferBadge` (or anything else in the kit) to Reanimated; it stays on core `Animated` with the native driver.
- Do NOT change the default `shine = true`: grids and the seller's «كما يراه الزبون» pass `shine` by their own rules; only a
  caller that passes `shineKey` changes behaviour.
- Do NOT pass `emphasize` when the product has no offer, and do NOT add motion to the reduced-motion paths.
- Do NOT touch `OfferTerms`, `OfferNudgeLine`, `OfferSavingsMeter`, `MediaPager`, the marketer or captain apps, or
  `packages/naturecare-ui/src/Showcase.tsx`.
- Do NOT change markup, layout, test IDs or accessibility labels; the e2e journey reads `product-price` and
  `product-offer-badge`.
- Do NOT add dependencies.
- If any quoted "current" code does not match what you find (drift since `dc48f0a8`), STOP and report instead of
  improvising.

## Verification

- **Mechanical** (each must exit 0 with no new warnings):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test` (the kit change is covered by the app suites)
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs` — all tests pass, in particular
    the ones asserting `product-price` reads `١١٥|115` and `٦٣|63`.
  - No test under `tests/**` is added or changed (they are TDD-guarded by Probity); the console browser tests do not cover
    this screen and need not run.
- **Feel check** (after the mechanical checks; stop this server before running the journeys again, they start their own on
  port 8787): after the export above, run `node scripts/customer-store-local.cjs --port 8787` from the repo root, take
  the store code from its `{"ready":true,…,"stores":{…}}` line (`stores.sara`), and open
  `http://127.0.0.1:8787/s/<sara>/p/00000000-0000-4000-8000-000000000004` (the oil, with Sara's own discount: a struck
  regular price, a tag and NatureCare's delivery deal) in Chromium at 390px width, in Arabic. Then confirm:
  - First open: the tag pops in, the strike line grows across the regular price starting at its right edge and stops at
    its left edge, and only after that does the light band cross the tag, right to left, once.
  - Back to the store, open the oil again: the tag pops in, the line is already drawn (it does not grow), and no band
    crosses the tag. (The local seed has only one product with an offer, the oil, so a second offer key cannot be seen
    here; do not add seed data for it.)
  - Reload the page (a new session): the first-open sequence plays again.
  - Open the rose (`00000000-0000-4000-8000-000000000001`, options «أحمر»/«وردي», no offer): no tag, no strike line, no
    band. Tap between its options, then rapidly (5 taps in a second): the figure swaps at once each time with no settle
    and no gold wash.
  - The settle under an offer (a product with both options and an offer) is not in the local seed: no seeded product has
    both. Do not add seed data or edit `scripts/` for it. If a preview store at hand has such a product, check there that
    each option change settles the figure with a small overshoot under a brief gold wash, that rapid taps restart the
    settle from 0.96 without a jump and never stack the wash into a solid block, and that the strike line does not redraw;
    otherwise report that this part was not seen in a browser (the path itself is the existing `emphasize` one, already
    used by `apps/marketer/src/live/screens/Cart.tsx:352`).
  - Slow motion: these animations run in JavaScript on the web, so the DevTools Animations panel does not slow them.
    Record the first open with DevTools Performance (Screenshots on) and step through frames: the strike starts about
    120ms after the price appears and is done by about 400ms; the band starts about 460ms after the tag appears and ends
    by about 1110ms; at no frame do the strike and the band move at the same time.
  - Reduced motion: the customer app has no reduce-motion setting of its own (`apps/customer/App.tsx:37` wraps it in
    `NatureCareUIProvider` without `reduceMotion`), so use the system setting: in DevTools Rendering, set
    `prefers-reduced-motion: reduce` and reload the oil's page: the tag is in place at once with no band, and the strike
    line is drawn and still. Text, colours and the line itself are all present. (The kit reads the system setting
    asynchronously; if the line still grows on a cold reload, report it rather than fixing it here: it is outside this plan.)
  - RTL: everything reads right to left; the strike line grows from the right (the start of the regular price in Arabic)
    and the band travels right to left, the same direction as the reading.
  - If an Android or iPhone build is at hand, repeat the first-open and second-open checks there (native driver for the
    tag); otherwise report that the native feel was not checked on a device.
- **Done when**: on the customer product page the strike draws and the tag shines exactly once per session per product and
  first offer, the tag still pops in on every open, `emphasize={offers.length > 0}` is passed so an option change under an
  offer settles the figure (seen in a browser, or reported unchecked when no product with options and an offer was at
  hand), an option change without an offer swaps at once, reduced motion
  shows everything in place with no movement, and all mechanical commands above pass.
