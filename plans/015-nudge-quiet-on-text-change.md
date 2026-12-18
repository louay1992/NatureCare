# 015 — Keep the offer nudge still when only its sentence changes

- **Status**: DONE
- **Commit**: dc48f0a8
- **Severity**: MEDIUM
- **Category**: 1. Purpose & frequency + 4. Interruptibility
- **Estimated scope**: 1 file (`packages/naturecare-ui/src/OfferPitch.tsx`), about 20 changed lines in `OfferNudgeLine` and the
  file's header motion map

## Problem

`OfferNudgeLine` (kit, `packages/naturecare-ui/src/OfferPitch.tsx:95-136`) is the strip under the quantity that says what is
missing for an offer («أضف قطعتين وخذ الثالثة مجاناً») and, once reached, what comes with the order. The customer app shows it
in two places, both driven by a `CountStepper` the customer taps over and over:

```tsx
// apps/customer/src/screens/ProductScreen.tsx:128 — current (the stepper)
          <CountStepper testID="product-qty" value={qty} min={1} max={max} onChange={(v) => { setQty(v); setTouched(true); }} label="عدد القطع" unit="قطعة" />
```

```tsx
// apps/customer/src/screens/ProductScreen.tsx:132-134 — current (the nudge and the meter right under it)
      {available && !!progress.nudge && <OfferNudgeLine text={progress.nudge.text} reached={progress.nudge.reached}
        icon={marks.icon} doneIcon={marks.doneIcon} testID="product-offer-nudge" />}
      {available && <OfferSavingsMeter amount={progress.saving} numerals="arabic" label="توفيرك مع العرض" reserve={offers.length > 0} testID="product-offer-saving" />}
```

```tsx
// apps/customer/src/CartSheet.tsx:129-131 — current (each cart line: the nudge, then the line's stepper)
                  {!!said && <OfferNudgeLine text={said.text} reached={said.reached} icon={marks.icon} doneIcon={marks.doneIcon} testID={`cart-offer-${key}`} />}
                  <View style={[rtlRow, { gap: 8, paddingTop: 4 }]}>
                    {!soldOut && <CountStepper value={line.qty} min={1} max={product ? maxQty(product) : 20} label={`عدد ${line.name}`} unit="قطعة"
```

The nudge's effect replays its entrance on **every** change of `text`, not only when the offer is reached:

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:100-119 — current
  const enter = useRef(new Animated.Value(1)).current;
  const wash = useRef(new Animated.Value(0)).current;
  const check = useRef(new Animated.Value(reached ? 1 : 0)).current;
  const last = useRef({ text, reached });
  useEffect(() => {
    const was = last.current;
    last.current = { text, reached };
    if (was.text === text && was.reached === reached) return;
    if (reduced) { check.setValue(reached ? 1 : 0); return; }
    enter.setValue(0);
    Animated.timing(enter, { toValue: 1, duration: offerMotion.nudge, easing: ease.out, useNativeDriver: native }).start();
    if (reached && !was.reached) {
      check.setValue(0.6);
      Animated.timing(check, { toValue: 1, duration: offerMotion.check, easing: ease.pop, useNativeDriver: native }).start();
      Animated.sequence([
        Animated.timing(wash, { toValue: 1, duration: offerMotion.washIn, easing: ease.out, useNativeDriver: native }),
        Animated.timing(wash, { toValue: 0, duration: offerMotion.washOut, easing: ease.out, useNativeDriver: native }),
      ]).start();
    } else if (!reached) check.setValue(0);
  }, [text, reached, reduced, enter, wash, check]);
```

`enter` drives the sentence row's opacity and a 6pt rise:

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:127-128 — current (unchanged by this plan)
      <Animated.View style={{ ...rtlRow, gap: 8, alignItems: "center", paddingVertical: 8, paddingHorizontal: 10, opacity: enter,
        transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 6, 0] }) }] }}>
```

The sentence is built from the quantity (`packages/naturecare-ui/src/offerPitch.ts:58`, `offerNudge(offer, qty)`), so almost
every +/- tap changes it: «أضف قطعتين وخذ الثالثة مجاناً» → «أضف قطعة واحدة وخذ الثالثة مجاناً» (`missingWord(1)` is «قطعة واحدة», `offerPitch.ts:47`), and once reached «تصلك قطعة مجانية مع
طلبك» → «تصلك قطعتان مجانيتان مع طلبك». Two consequences:

1. **Purpose & frequency.** The quantity is changed tens of times a session. On each tap the whole strip's text drops to
   opacity 0 and rises 6pt over `offerMotion.nudge` = `duration.feedback` = 180ms with `ease.out`, while the same tap is
   already answered twice: `CountStepper` ticks its figure 7pt over `duration.press` = 120ms
   (`packages/naturecare-ui/src/CountStepper.tsx:44-47`), and `OfferSavingsMeter` rolls its amount (`PumpCounter`,
   `pace="brisk"`, 220–320ms). A third simultaneous motion on a tens-per-day action is noise, and a blink to nothing reads as
   the line flickering rather than as new words (the audit's rule for this frequency: "Remove or drastically reduce").
2. **Interruptibility.** `enter.setValue(0)` restarts the entrance from zero on every change, so rapid taps (3–5 a second)
   keep the sentence near-invisible and jittering at the bottom of its 6pt rise until the taps stop.

The header motion map documents the current behaviour and must change with it:

```tsx
// packages/naturecare-ui/src/OfferPitch.tsx:13-14 — current
//   - OfferNudgeLine: a new sentence rises 6pt and fades in over duration.feedback (180ms). When the offer is reached, the
//     strip's gold lights once (180ms in, 600ms out) and the check pops from 0.6 with ease.pop (320ms, the one overshoot).
```

## Target

| Change | What the strip does |
| --- | --- |
| Mount (first sentence) | Nothing moves: `enter` starts at 1, as today. |
| Text changes, `reached` unchanged (each +/- tap below the offer, or above it) | The words swap in place: no rise, no fade, no blink. Nothing animates. |
| `reached` flips `false` → `true` (the offer is reached) | Unchanged from today: the sentence rises 6pt and fades in over `offerMotion.nudge` = 180ms (`ease.out` = `bezier(0.16, 1, 0.3, 1)`); the gold wash rises over `offerMotion.washIn` = 180ms and fades over `offerMotion.washOut` = 600ms, both `ease.out`; the check pops from scale 0.6 to 1 over `offerMotion.check` = 320ms with `ease.pop` = `bezier(0.34, 1.56, 0.64, 1)` (the one overshoot, its documented decision). All native driver, transform and opacity only. |
| `reached` flips `true` → `false` (she steps back below the offer) | Swap in place: the plus mark and gold colours return at once; anything still moving from the reached moment (rise, wash, check) is stopped and set to rest (`enter` 1, `wash` 0, `check` 0). |
| Reduced motion | Unchanged: no rise, no wash; the check is set to 1 or 0 at once (`check.setValue(reached ? 1 : 0)`). Words and colours change as above. |
| Screen readers | Unchanged: the outer `View` keeps `accessibilityLiveRegion="polite"` and `accessibilityLabel={text}`, so every new sentence is still announced. |

Interruptibility: the only remaining entrance (`reached` → true) cannot replay without first passing through `reached` →
false, which now lands every value at rest; rapid taps across the threshold (2 → 3 → 2 → 3) therefore alternate between "set
at rest" and "one reached moment", never a stack of restarted fades.

Target code (replaces `packages/naturecare-ui/src/OfferPitch.tsx:100-119`):

```tsx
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
```

Target motion map (replaces `packages/naturecare-ui/src/OfferPitch.tsx:13-14`):

```tsx
//   - OfferNudgeLine: a new sentence on its own (each +/- tap) swaps its words in place, with no rise and no fade: the
//     stepper's tick and the savings meter already answer the tap. When the offer is reached, the sentence rises 6pt and
//     fades in over duration.feedback (180ms), the strip's gold lights once (180ms in, 600ms out) and the check pops from
//     0.6 with ease.pop (320ms, the one overshoot). Falling back below the offer swaps in place too.
```

## Repo conventions to follow

- The kit animates with core React Native `Animated` on the native driver (`useNativeDriver: native`, where
  `native = Platform.OS !== "web"`), transform and opacity only, and takes every value from
  `packages/naturecare-ui/src/motion.ts` (`duration.press` 120, `feedback` 180, `enter` 280, `exit` 200, `screen` 320,
  `stagger` 45; `ease.out` `bezier(0.16, 1, 0.3, 1)`, `ease.inOut` `bezier(0.65, 0, 0.35, 1)`, `ease.pop`
  `bezier(0.34, 1.56, 0.64, 1)`; exits use `ease.out` too, owner's decision of 15 December 2026) and from the file's own
  `offerMotion` (line 28: `nudge: duration.feedback, washIn: 180, washOut: 600, check: 320`). Do not move `OfferNudgeLine`, or
  any kit component, to Reanimated.
- Reduced motion means gentler, not zero: keep the colour change and the check, drop movement. The existing early return
  `if (reduced) { check.setValue(reached ? 1 : 0); return; }` already does this and stays as it is.
- Exemplar for "react only to the state change that matters, not to every re-render": `CountStepper`
  (`packages/naturecare-ui/src/CountStepper.tsx:39-48`) keeps the previous value in a ref (`const shown = useRef(value);`),
  compares, and returns early when nothing it animates for has changed. The target's `wasReached` ref follows the same shape.
- Arabic RTL is laid out by hand (`rtlRow` = `row-reverse`); the strip's start edge is the right (`borderRightWidth: 3`).
  Nothing in this plan changes direction or layout.
- Comments in this repo explain the decision in full sentences and keep the owner's documented decisions. Keep every other
  comment in the file as it is.

## Steps

1. `packages/naturecare-ui/src/OfferPitch.tsx`, lines 13-14: replace the two current motion-map lines quoted in **Problem**
   with the four target lines in **Target** (same `//   - ` / `//     ` indentation). Lines 9-12 and 15-16 stay byte for
   byte, including line 16 («Reduced motion: everything is in place at once; a reached offer keeps its words and its check,
   without the light.»).
2. Same file, lines 100-119 (from `  const enter = useRef(new Animated.Value(1)).current;` through
   `  }, [text, reached, reduced, enter, wash, check]);`): replace the whole block with the target code in **Target**. In
   short: `last` (an object of `text` and `reached`) becomes `wasReached` (a boolean); the effect returns early unless
   `reached` changed; the `enter` rise moves inside `if (reached)` next to the check and the wash; the `else` branch sets
   `enter` 1, `wash` 0, `check` 0; `text` leaves the dependency array (it is no longer read in the effect).
3. Leave lines 120-136 (the colours, the outer `View` with `accessibilityLiveRegion="polite"` and
   `accessibilityLabel={text}`, the wash overlay, the `Animated.View` driven by `enter`, the check's `scale`) exactly as they
   are. `enter` still drives the row; at rest it is 1, so a text-only change renders the new words fully visible in place.

## Boundaries

- Do NOT change any value in `offerMotion` (line 28) or its comment (lines 26-27), any duration, curve, the 6pt rise, the
  wash colour `withAlpha(theme.gold, 0.35)` or the check's 0.6 start.
- Do NOT add an animation for the text swap (no crossfade, no blur, no width/height animation): the target is no motion.
- Do NOT touch `OfferBadge`, `OfferTerms`, `OfferSavingsMeter`, `CountStepper.tsx`, `PumpCounter.tsx`, `offerPitch.ts` or
  `index.ts`. Plans 013 and 014 edit `OfferBadge` and the header lines 10-12 of this same file; leave those to them (if
  either has already landed, lines shift by its additions: find the quoted code by content, and STOP if it differs).
- Do NOT edit `apps/customer/src/CartSheet.tsx` or `apps/customer/src/screens/ProductScreen.tsx`: the fix is entirely in
  the kit; both callers keep their props.
- Do NOT change markup, layout, test IDs (`offer-nudge`, `product-offer-nudge`, `cart-offer-<key>`) or accessibility props;
  the e2e journey reads `[data-testid^="cart-offer-"]`.
- Do NOT move the component to Reanimated and do NOT add dependencies.
- Do NOT add or change tests under `tests/**` (Probity guards them, and none covers this component).
- If any quoted "current" code does not match what you find (drift since `dc48f0a8`), STOP and report instead of
  improvising.

## Verification

- **Mechanical** (each must exit 0 with no new warnings; the kit change is covered by the app suites):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs` — all tests pass, in particular
    the cart test that reads `[data-testid^="cart-offer-"]` as `/خصم[\s\S]*توصيل مجاني/`.
  - The console browser tests do not cover this component and need not run.
- **Feel check** (needs an offer whose sentence changes with the quantity; the local store has none, so add one for the
  check only and revert it afterwards — never commit it):
  - After the mechanical checks, temporarily add to `scripts/customer-store-local.cjs`, right after the
    `admin_save_offer` call for «توصيل مجاني مع الزيت» (lines 84-85):

    ```js
      await c.call("admin", "select admin_save_offer($1,$2::jsonb)", [null, JSON.stringify({ title: "اشترِ 2 وخذ الثالثة", kind: "bundle",
        scope: "products", product_ids: [ROSE], buy_qty: 2, get_qty: 1, starts_at: new Date(Date.now() - 60000).toISOString(), active: true })]);
    ```

    Run `node scripts/customer-store-local.cjs --port 8787` from the repo root (it serves the `apps/customer/dist` that
    `export-local.sh` built; seeding the in-memory database takes a few minutes, so wait for the ready line), take Sara's
    store code from its `{"ready":true,…,"stores":{…}}` line (`stores.sara`), and open
    `http://127.0.0.1:8787/s/<sara>/p/00000000-0000-4000-8000-000000000001` (the rose) in Chromium at 390px width, in
    Arabic. With quantity 1 the strip reads «أضف قطعتين وخذ الثالثة مجاناً».
  - Tap + once (quantity 2): the words become «أضف قطعة واحدة وخذ الثالثة مجاناً» in place. The strip does not blink, fade or
    move; only the stepper's figure ticks and the meter rolls.
  - Tap + again (quantity 3, reached): the strip turns green, the sentence rises into place, the gold lights once and fades,
    and the check pops with its small overshoot — exactly as before this change.
  - Tap + three more times (quantity 6): the sentence changes to «تصلك قطعتان مجانيتان مع طلبك» in place, with no new wash,
    no check pop and no rise.
  - Tap − back to 2 (below the offer): the plus mark and gold return at once with no motion.
  - Rapid taps: tap + and − alternately across the threshold (2 ↔ 3) about five times a second, then 5 rapid + taps from 1:
    the text never disappears or jitters; each crossing to 3 plays one reached moment and each crossing back lands still;
    the wash never stacks into a solid gold block.
  - Cart: add the rose (quantity 2) and open the cart sheet; use the line's stepper. The cart line's strip
    (`cart-offer-…`) behaves the same: in-place swaps, one reached moment when the line reaches 3.
  - Slow motion: on the web these animations run in JavaScript, so the DevTools Animations panel does not slow them. Record
    the taps with DevTools Performance (Screenshots on) and step through frames: on a text-only tap no frame shows the
    sentence faded or offset; on the reaching tap the rise ends by about 180ms, the check by about 320ms and the wash by
    about 780ms.
  - Reduced motion: in DevTools Rendering set `prefers-reduced-motion: reduce` (the customer app has no reduce-motion
    setting of its own; the kit reads the system preference through `AccessibilityInfo`, `packages/naturecare-ui/src/theme.tsx:55`) and reload: every sentence change is in place, reaching the offer turns the strip green with the check shown
    at once and no wash, and falling back removes the check at once.
  - RTL: the strip's coloured edge stays on the right, the mark sits at the right of the sentence, and the Arabic sentence
    reads right to left with no clipping as it lengthens and shortens.
  - Screen reader (if available, e.g. VoiceOver on macOS Safari or TalkBack on a device build): each tap's new sentence is
    announced politely, as before.
  - Revert the fixture: `git checkout -- scripts/customer-store-local.cjs`, and confirm `git status` shows only
    `packages/naturecare-ui/src/OfferPitch.tsx` changed.
  - If an Android or iPhone build is at hand, repeat the reaching tap there (native driver); otherwise report that the
    native feel was not checked on a device.
- **Done when**: a +/- tap that only changes the sentence produces no motion in the strip on the product page and in the
  cart; reaching the offer still plays the rise, the wash (180ms in, 600ms out) and the 320ms check pop; falling back is
  instant; reduced motion is unchanged; the motion map at the top of `OfferPitch.tsx` describes this; `git diff` touches only
  `packages/naturecare-ui/src/OfferPitch.tsx`; and all mechanical commands above pass.
