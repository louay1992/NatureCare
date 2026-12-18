# 013 — Play the store's arrival once per session

- **Status**: DONE
- **Commit**: dc48f0a8
- **Severity**: HIGH
- **Category**: 1. Purpose & frequency
- **Estimated scope**: 4 files (`packages/naturecare-ui/src/Showcase.tsx` ~30 lines, `packages/naturecare-ui/src/OfferPitch.tsx` ~8 lines, `apps/customer/src/screens/StoreScreen.tsx` ~4 lines, `apps/customer/e2e/store.e2e.cjs` ~20 lines), plus one row in `plans/README.md`

## Problem

Finding PF-1 (verified). In the customer app the store is a browse loop: store → product → Back → another product,
a category chip, a search. That loop runs tens of times a day, and every pass replays the store's whole first-visit
arrival, which is a "first time" piece of delight, not feedback.

Why it replays: `ScreenTransition` swaps the product screen and the store screen by route, so `StoreScreen` unmounts
when a product opens and mounts again on every Back:

```tsx
// apps/customer/App.tsx:107-113 — current
      <ScreenTransition kind={direction} transitionKey={route.kind === "product" ? `p:${route.id}` : route.kind}>
        {route.kind === "product"
          ? <ProductScreen store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} />
          : route.kind === "checkout"
          ? <CheckoutScreen store={read} cart={cart} account={account} back={backToStore} openCart={openCart} openSignIn={() => setSigningIn(true)}
              goToStore={(code) => go({ kind: "store", code, view: {} })} />
          : <StoreScreen store={read} view={storeView} setView={setView} openProduct={openProduct} openCart={openCart} cart={cart} />}
```

Inside the store, a category chip, a sort or a search swaps the `filtering` branch, so a new set of tiles (or, when the
filter is cleared, every section and routine again) mounts:

```tsx
// apps/customer/src/screens/StoreScreen.tsx:82-85 — current
          {filtering ? (
            <View style={{ gap: 12 }} testID="store-results">
              <ShowcaseSectionHeader title={view.q ? `نتائج «${view.q}»` : "المنتجات"} count={results.length} />
              {results.length ? grid(results.map((p) => p.id)) : (
```

Each mount replays, from the kit:

```tsx
// packages/naturecare-ui/src/Showcase.tsx:23-36 — current
const STAGGER_CAP = 5;
// The offer tags that also shine as the grid arrives: the first two cards, so no more than a third of what is on screen
// moves at once (the motion-design 1/3 rule); the others pop in quietly.
const SHINES = 2;

function useArrival(delay: number, rise: number) {
  const reduced = useReduceMotion();
  const fade = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { fade.setValue(1); return; }
    Animated.timing(fade, { toValue: 1, duration: duration.enter, delay, easing: ease.out, useNativeDriver: native }).start();
  }, [fade, delay, reduced]);
  return { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : rise, 0] }) }] };
}
```

- The cover rises 10 points over `duration.enter` (280ms) and its flower turns from -18deg over `duration.screen * 2`
  (640ms):

  ```tsx
  // packages/naturecare-ui/src/Showcase.tsx:47 and :52-56 — current
    const arrival = useArrival(0, 10);
  ...
    const turn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
    useEffect(() => {
      if (reduced) return;
      Animated.timing(turn, { toValue: 1, duration: duration.screen * 2, easing: ease.out, useNativeDriver: native }).start();
    }, [turn, reduced]);
  ```

- Every tile staggers in, `Math.min(index, STAGGER_CAP) * duration.stagger` (45ms steps, capped at 225ms) and then
  280ms, and its offer tag pops after the tile lands; the first two cards of every grid also shine:

  ```tsx
  // packages/naturecare-ui/src/Showcase.tsx:125 — current
    const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 8);
  ```

  ```tsx
  // packages/naturecare-ui/src/Showcase.tsx:137-139 — current
            {offer && !dimmed && <OfferBadge label={offer.label} spoken={offer.spoken} icon={offer.icon} tone={offer.tone}
              delay={Math.min(index, STAGGER_CAP) * duration.stagger + duration.enter} shine={index < SHINES}
              testID={testID ? `offer-of-${testID}` : undefined} />}
  ```

- The routine card and each of its steps arrive the same way (`Showcase.tsx:202` `const arrival = useArrival(0, 8);`
  and `Showcase.tsx:257` `const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 6);`).

- The badge's pop (200ms) and shine (260ms beat, then 650ms) from `OfferPitch.tsx`:

  ```tsx
  // packages/naturecare-ui/src/OfferPitch.tsx:28 — current
  export const offerMotion = { pop: 200, shineDelay: 260, shine: 650, nudge: duration.feedback, washIn: 180, washOut: 600, check: 320 } as const;
  ```

The second card's tag (index 1) lands its shine at 45 + 280 (delay) + 200 (pop) + 260 + 650 = **1435ms after Back**,
while the cover's flower is still turning (640ms) and the screen itself slides in (320ms). On a loop seen tens of times
a day this reads as the store loading again, and it re-announces offers she has already seen. CT-7 (folded in): on a
later visit the tag also waits for its tile to land (`+ duration.enter`), although the tile is already in place.

## Target

The store's arrival (cover rise and flower turn, tile stagger and rise, routine card and steps, offer-tag pop and
shine) plays **once per session per store**: the first time that store's showcase is drawn. Every later mount in the
same session (Back from a product or the checkout, a category chip, a sort, a search, clearing a filter) draws the
cover, tiles, routines and tags **in place**: opacity 1, no translate, no turn, no stagger, no pop, no pop delay, no
shine. The first visit's choreography is unchanged, value for value.

- "Session" = the JavaScript module's lifetime, exactly like OfferPrice's `drawn` set: a page reload or an app restart
  is a new session; another store (another code) has its own first visit.
- The decision is made once per component mount, on its first render (`useState` initialiser), and the key is recorded
  in an effect after the commit. So every piece mounted in the first commit (cover, all tiles, routines) arrives together
  as today, and anything mounted in a later commit is still.
- The kit stays opt-in: without `arrivalKey` (the marketer app's «كما يراه الزبون» and «تحرير», which mount these
  components today) nothing changes.
- Reduced motion: unchanged from today (everything already in place at once; the marketer cover's colour cross-fade
  keeps its 120ms opacity step; tile press feedback still goes through `pressTo`).
- Values stay the kit tokens: `duration.enter` 280, `duration.screen` 320 (×2 for the turn), `duration.stagger` 45,
  `ease.out` `bezier(0.16, 1, 0.3, 1)`, `offerMotion.pop` 200, `shineDelay` 260, `shine` 650 with `ease.inOut`
  `(0.65, 0, 0.35, 1)`. Core `react-native` `Animated` with `useNativeDriver: native`, transform and opacity only.

## Repo conventions to follow

- The exemplar for "once per session" is OfferPrice's strike line, a module-level `Set` and a decision taken once on
  the first render:

  ```tsx
  // packages/naturecare-ui/src/OfferPrice.tsx:21 — exemplar
  const drawn = new Set<string>();
  ```

  ```tsx
  // packages/naturecare-ui/src/OfferPrice.tsx:94-96 — exemplar
    // Decided once, on the first render: a cell recycled for the same price never draws twice.
    const [draw] = useState(() => !reduced && !!drawKey && !drawn.has(drawKey));
    useEffect(() => { if (drawKey) drawn.add(drawKey); }, [drawKey]);
  ```

  Copy the pattern only. OfferPrice uses Reanimated; the Showcase and OfferPitch components use core `Animated` with the
  native driver and must stay on it (never move kit components to Reanimated).
- OfferBadge already freezes its mount-time inputs in `first` (`OfferPitch.tsx:40-41`): "The arrival plays once per
  mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it." The new `still` input goes
  into that same ref.
- Arabic RTL: rows are mirrored by hand (`rtlRow` = `row-reverse`); the grid is `flexDirection: "row-reverse"`, so tile
  index 0 is at the right edge (the reading start). Nothing here changes direction; the first-visit stagger and the
  shine keep reading right to left.
- Motion maps live in the file's header comment; update them with the behaviour (Steps 1 and 7).

## Steps

Do them in this order. Step 0 is the failing test; run it red before touching the kit.

0. **Write the failing journey first.** In `apps/customer/e2e/store.e2e.cjs`, insert this test right after the test
   that starts at line 87 and ends at line 112 (`"a deep link reloads where it was, and back from it returns to the
   store"`, whose last lines 110-112 are `  assert.deepEqual(errors, []);` / `  await context.close();` / `});`), after
   the blank line 113 and before line 114 (`test("Arabic search forgives the spelling, and the routine adds its steps",
   async () => {`). Keep one blank line between the tests on both sides:

   ```js
   test("the store arrives once a session: back from a product and a search show tiles and tags in place", async () => {
     const { context, page, errors } = await phone();
     const opacity = (locator) => locator.evaluate((el) => getComputedStyle(el).opacity);
     await page.goto(`${BASE}/s/${stores.sara}`);
     await id(page, "store-cover").waitFor();
     await page.waitForTimeout(1600); // the first arrival (stagger, pop and shine, 1435 ms at most) has ended
     await id(page, `tile-${ROSE}`).first().click();
     await id(page, "product-name").waitFor();
     await id(page, "product-back").click();
     await id(page, "store-cover").waitFor();
     // Read at once: a replayed arrival would still be fading here (the tile takes 280 ms; its tag waits those 280 ms, then pops in 200).
     assert.equal(await opacity(id(page, `tile-${OIL}`).first()), "1", "a tile does not arrive again on Back");
     assert.equal(await opacity(id(page, `offer-of-tile-${OIL}`).first()), "1", "nor does its offer tag pop again");
     await id(page, "store-search").fill("الارغان");
     await id(page, "store-results").waitFor();
     assert.equal(await opacity(id(page, "store-results").locator('[data-testid^="tile-"]').first()), "1", "search results appear in place");
     assert.deepEqual(errors, []);
     await context.close();
   });
   ```

   (In Sara's local store, `OIL` is one of her picks, in a collection and in a routine, and carries her discount, so a
   tile of it and its tag `offer-of-tile-${OIL}` are on the store front; `scripts/customer-store-local.cjs` lines 70-78.
   `.first()` takes whichever of its tiles comes first; any of them is a later mount on Back.)

   Run it (commands in Verification). It must FAIL on the tile or the tag `assert.equal` (opacity `"0"` or a fraction).
   If it passes before any change, STOP and report: the premise no longer holds.

1. **Showcase.tsx header comment.** In `packages/naturecare-ui/src/Showcase.tsx`, replace line 11:

   ```tsx
   // Reduced motion: no rise, no turn, no stagger; the cross-fade stays (opacity only) at 120ms.
   ```

   with:

   ```tsx
   //   - With an `arrivalKey` (the customer store passes its code) all of the above plays once per session, the first time
   //     the key is drawn: Back from a product, a filter or a search mounts a showcase she has already seen, so its cover,
   //     tiles, routines and offer tags appear in place (no rise, no turn, no stagger, no pop, no shine). Without a key, on
   //     every mount (the seller's own screens).
   // Reduced motion: no rise, no turn, no stagger; the cross-fade stays (opacity only) at 120ms.
   ```

2. **The session set, the decision hook, and a still `useArrival`.** Replace lines 28-36 (the whole current
   `function useArrival(delay: number, rise: number) { … }`, quoted in Problem) with:

   ```tsx
   // The showcases whose arrival has played this session, by `arrivalKey` (as OfferPrice keeps its `drawn` lines).
   const arrived = new Set<string>();

   /** Whether this mount plays its arrival: always without a key; with one, only in the first commit that draws it.
    *  Decided once, on the first render, so everything in that first commit arrives together and later mounts are still. */
   function useArrives(arrivalKey?: string) {
     const [arrives] = useState(() => !arrivalKey || !arrived.has(arrivalKey));
     useEffect(() => { if (arrivalKey) arrived.add(arrivalKey); }, [arrivalKey]);
     return arrives;
   }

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

   `useState` is already imported on line 12 (`import React, { useEffect, useRef, useState, type ReactNode } from "react";`).
   Do not export `arrived` or `useArrives`.

3. **ShowcaseCover.** Current lines 41-56:

   ```tsx
   export function ShowcaseCover({ name, bio, welcome, cover, status, photo, avatar, children, testID }: {
     name: string; bio?: string; welcome?: string; cover: CoverKey; status?: { label: string; meaning: Meaning };
     photo?: string | null; avatar?: string | null; children?: ReactNode; testID?: string;
   }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const arrival = useArrival(0, 10);
     const palette = SHOWCASE_COVERS[cover] ?? SHOWCASE_COVERS.leaf;
     // The cover she just left stays under the new one while it fades in.
     const [under, setUnder] = useState(palette);
     const fresh = useRef(new Animated.Value(1)).current;
     const turn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
     useEffect(() => {
       if (reduced) return;
       Animated.timing(turn, { toValue: 1, duration: duration.screen * 2, easing: ease.out, useNativeDriver: native }).start();
     }, [turn, reduced]);
   ```

   Target:

   ```tsx
   export function ShowcaseCover({ name, bio, welcome, cover, status, photo, avatar, children, arrivalKey, testID }: {
     name: string; bio?: string; welcome?: string; cover: CoverKey; status?: { label: string; meaning: Meaning };
     photo?: string | null; avatar?: string | null; children?: ReactNode; testID?: string;
     /** Arrive once per session for this key (the customer store's code); without it, on every mount. */
     arrivalKey?: string;
   }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const arrives = useArrives(arrivalKey);
     const arrival = useArrival(0, 10, arrives);
     const palette = SHOWCASE_COVERS[cover] ?? SHOWCASE_COVERS.leaf;
     // The cover she just left stays under the new one while it fades in.
     const [under, setUnder] = useState(palette);
     const fresh = useRef(new Animated.Value(1)).current;
     const turn = useRef(new Animated.Value(reduced || !arrives ? 1 : 0)).current;
     useEffect(() => {
       if (reduced || !arrives) return;
       Animated.timing(turn, { toValue: 1, duration: duration.screen * 2, easing: ease.out, useNativeDriver: native }).start();
     }, [turn, reduced, arrives]);
   ```

   Leave the colour cross-fade effect (lines 57-62) exactly as it is.

4. **ShowcaseTile.** Current lines 116-125:

   ```tsx
   export function ShowcaseTile({ name, image, price, was, badge, offer, dimmed = false, index = 0, width, onPress, footer, accessibilityHint, testID }: {
     name: string; image?: string; price?: string | null; was?: string | null; badge?: { label: string; meaning: Meaning };
     /** Her offer or NatureCare's: it pops in with the card and sweeps once, and its terms say what she gets. */
     offer?: TileOffer;
     dimmed?: boolean; index?: number; width: number; onPress?: () => void; footer?: ReactNode; accessibilityHint?: string; testID?: string;
   }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const { px } = useType();
     const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 8);
   ```

   Target:

   ```tsx
   export function ShowcaseTile({ name, image, price, was, badge, offer, dimmed = false, index = 0, width, onPress, footer, accessibilityHint, arrivalKey, testID }: {
     name: string; image?: string; price?: string | null; was?: string | null; badge?: { label: string; meaning: Meaning };
     /** Her offer or NatureCare's: it pops in with the card and sweeps once, and its terms say what she gets. */
     offer?: TileOffer;
     dimmed?: boolean; index?: number; width: number; onPress?: () => void; footer?: ReactNode; accessibilityHint?: string; testID?: string;
     /** Arrive (and pop and shine the offer tag) once per session for this key; later mounts are in place. */
     arrivalKey?: string;
   }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const { px } = useType();
     const arrives = useArrives(arrivalKey);
     const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 8, arrives);
   ```

   Then replace lines 137-139 (quoted in Problem) with:

   ```tsx
             {offer && !dimmed && <OfferBadge label={offer.label} spoken={offer.spoken} icon={offer.icon} tone={offer.tone}
               delay={Math.min(index, STAGGER_CAP) * duration.stagger + duration.enter} shine={arrives && index < SHINES} still={!arrives}
               testID={testID ? `offer-of-${testID}` : undefined} />}
   ```

   (`still` removes the pop delay, the pop and the shine on later visits: this is CT-7.)

5. **ShowcaseRoutine and RoutineStep.** Current lines 190-202:

   ```tsx
   /** «روتيني»: a routine of hers as numbered steps down a rail, what the whole costs, what its offers save, and the one
    *  button that adds it all. The customer app draws the same card; her «تحرير» puts her action (`edit`) in its header.
    *  Motion: the card arrives as a tile does; its steps follow in reading order, 45ms apart (capped at the sixth), each
    *  rising 6 points; the add button presses to 0.97. Reduced motion: no rise, no stagger. */
   export function ShowcaseRoutine({ title, count, note, steps, total, was, saving, add, edit, testID }: {
     title: string; count?: string; note?: string; steps: RoutineStepCard[];
     total?: string | null; was?: string | null; saving?: string | null;
     add?: { label: string; onPress: () => void; hint?: string; done?: boolean; testID?: string };
     edit?: ReactNode; testID?: string;
   }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const arrival = useArrival(0, 8);
   ```

   Target:

   ```tsx
   /** «روتيني»: a routine of hers as numbered steps down a rail, what the whole costs, what its offers save, and the one
    *  button that adds it all. The customer app draws the same card; her «تحرير» puts her action (`edit`) in its header.
    *  Motion: the card arrives as a tile does; its steps follow in reading order, 45ms apart (capped at the sixth), each
    *  rising 6 points; the add button presses to 0.97. With `arrivalKey`, once per session (as a tile). Reduced motion:
    *  no rise, no stagger. */
   export function ShowcaseRoutine({ title, count, note, steps, total, was, saving, add, edit, arrivalKey, testID }: {
     title: string; count?: string; note?: string; steps: RoutineStepCard[];
     total?: string | null; was?: string | null; saving?: string | null;
     add?: { label: string; onPress: () => void; hint?: string; done?: boolean; testID?: string };
     edit?: ReactNode; testID?: string;
     /** Arrive once per session for this key; later mounts are in place. */
     arrivalKey?: string;
   }) {
     const theme = useUITheme();
     const reduced = useReduceMotion();
     const arrives = useArrives(arrivalKey);
     const arrival = useArrival(0, 8, arrives);
   ```

   Line 220, current:

   ```tsx
           {steps.map((step, index) => <RoutineStep key={step.key} step={step} index={index} last={index === steps.length - 1} />)}
   ```

   Target:

   ```tsx
           {steps.map((step, index) => <RoutineStep key={step.key} step={step} index={index} last={index === steps.length - 1} arrives={arrives} />)}
   ```

   Line 246, current:

   ```tsx
   function RoutineStep({ step, index, last }: { step: RoutineStepCard; index: number; last: boolean }) {
   ```

   Target:

   ```tsx
   function RoutineStep({ step, index, last, arrives = true }: { step: RoutineStepCard; index: number; last: boolean; arrives?: boolean }) {
   ```

   Line 257, current:

   ```tsx
     const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 6);
   ```

   Target:

   ```tsx
     const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 6, arrives);
   ```

6. **OfferBadge `still`.** In `packages/naturecare-ui/src/OfferPitch.tsx`, current lines 30-44:

   ```tsx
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
   ```

   Target:

   ```tsx
   /** The offer's tag over a product's picture: it pops in with its card, then (`shine`) a light sweeps across it once.
    *  A grid passes `shine` to its first cards only: no more than a third of what is on screen moves at once (the 1/3 rule).
    *  `still`: a card already seen this session (./Showcase `arrivalKey`): the tag is in place at once, no pop, no shine. */
   export function OfferBadge({ label, spoken, icon, tone = "deal", size = "small", delay = 0, shine = true, still = false, testID, style }: {
     label: string; spoken?: string; icon?: ReactNode; tone?: "deal" | "brand"; size?: OfferTagSize; delay?: number; shine?: boolean;
     still?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
   }) {
     const reduced = useReduceMotion();
     const pop = useRef(new Animated.Value(reduced || still ? 1 : 0)).current;
     const sweep = useRef(new Animated.Value(0)).current;
     const [width, setWidth] = useState(0);
     // The arrival plays once per mount: a re-render with a new index or delay (a filter, a sort) never replays or cuts it.
     const first = useRef({ delay, shine, still });
     useEffect(() => {
       if (reduced || first.current.still) { pop.setValue(1); return; }
       const { delay: wait, shine: sweeps } = first.current;
   ```

   Line 60, current:

   ```tsx
         {!reduced && first.current.shine && width > 0 && <Animated.View aria-hidden pointerEvents="none" style={{
   ```

   Target:

   ```tsx
         {!reduced && !first.current.still && first.current.shine && width > 0 && <Animated.View aria-hidden pointerEvents="none" style={{
   ```

7. **OfferPitch header comment.** Replace lines 10-12:

   ```tsx
   //   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a
   //     light band sweeps across it once, start to end (the reading direction, right to left), over 650ms (ease.inOut). It
   //     never repeats: a grid of shining tags would be noise, and the card is read once as it arrives.
   ```

   with:

   ```tsx
   //   - OfferBadge arriving with its card: after `delay`, it pops from 0.92 and fades in over 220ms (ease.out); 260ms later a
   //     light band sweeps across it once, start to end (the reading direction, right to left), over 650ms (ease.inOut). It
   //     never repeats: a grid of shining tags would be noise, and the card is read once as it arrives. A card already seen
   //     this session (`still`, the customer store on Back, a filter or a search) shows its tag in place, with no pop.
   ```

   Change only the comment; leave `offerMotion` (line 28) as it is.

8. **StoreScreen passes the store's key.** In `apps/customer/src/screens/StoreScreen.tsx`:

   - After line 38 (`  const hours = replyHoursText(store.store.reply_hours);`) add:

     ```tsx
       // Her store arrives once a session (the cover, tiles, routines and offer tags); Back, a filter or a search shows it in place.
       const arrivalKey = `store:${store.store.code}`;
     ```

   - Line 44, current:

     ```tsx
         return <ShowcaseTile key={product.id} testID={`tile-${product.id}`} name={product.name} image={pictureOf(product)} width={w} index={index}
     ```

     Target:

     ```tsx
         return <ShowcaseTile key={product.id} testID={`tile-${product.id}`} name={product.name} image={pictureOf(product)} width={w} index={index} arrivalKey={arrivalKey}
     ```

   - Line 57, current:

     ```tsx
             <ShowcaseCover testID="store-cover" name={store.store.display_name} bio={store.store.bio ?? undefined} welcome={store.store.welcome ?? undefined}
     ```

     Target:

     ```tsx
             <ShowcaseCover testID="store-cover" arrivalKey={arrivalKey} name={store.store.display_name} bio={store.store.bio ?? undefined} welcome={store.store.welcome ?? undefined}
     ```

   - Line 110, current:

     ```tsx
                       <ShowcaseRoutine testID={`routine-${section.routine.id}`} title={section.title} note={section.routine.note}
     ```

     Target:

     ```tsx
                       <ShowcaseRoutine testID={`routine-${section.routine.id}`} arrivalKey={arrivalKey} title={section.title} note={section.routine.note}
     ```

9. Run the journey from Step 0 again: it must now PASS. Then run every mechanical check below.

10. Set this plan's Status line to `DONE`, and add a row to the table in `plans/README.md` after the 012 row:

    ```markdown
    | 013 | [Play the store's arrival once per session](013-store-arrival-once-per-session.md) | HIGH | DONE |
    ```

## Boundaries

- Do NOT touch `packages/naturecare-ui/src/OfferPrice.tsx` (it is only the exemplar; it uses Reanimated and is out of
  scope), `packages/naturecare-ui/src/ScreenTransition.tsx`, `apps/customer/App.tsx`, or
  `apps/customer/src/screens/ProductScreen.tsx` (its `OfferBadge` at line 105 keeps its pop and shine: one tag, one
  product page).
- Do NOT touch the marketer or captain apps. They pass no `arrivalKey`, so their showcases keep arriving on every mount.
- Do NOT move any kit component to Reanimated; keep core `Animated` with `useNativeDriver: native`, transform and opacity
  only.
- Do NOT change any duration, curve, stagger, cap, `SHINES`, rise distance or `offerMotion` value. The first visit must
  be identical to today.
- Do NOT change the reduced-motion paths, the cover's colour cross-fade, or the tile and routine press feedback
  (`pressTo`).
- Do NOT persist the set (no `localStorage`, AsyncStorage or URL): a session is the module's lifetime, like `drawn`.
- Do NOT change markup, layout, test IDs or accessibility labels. The only new props are `arrivalKey` (ShowcaseCover,
  ShowcaseTile, ShowcaseRoutine), `arrives` (RoutineStep, internal) and `still` (OfferBadge), all optional.
- Do NOT add dependencies.
- If any quoted "current" code does not match what you find (drift since dc48f0a8), STOP and report instead of
  improvising.

## Verification

- **Mechanical** (all must exit 0; kit changes are covered by the app suites):
  - `cd apps/customer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/marketer && npm run -s typecheck && npm run -s lint && npm test`
  - `cd apps/captain && npm run -s typecheck && npm run -s lint && npm test`
  - Customer journeys: `cd apps/customer && ./scripts/export-local.sh`, then from the repo root
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test apps/customer/e2e/store.e2e.cjs`. Every test passes,
    including the new "the store arrives once a session…" test (which failed before Step 1) and the existing
    "every width from 320 to a wide desktop, larger text and reduced motion" test.
- **Feel check** (customer store, local export or the dev server, Arabic RTL, phone width 390 and a 320 width):
  - First visit to a store: unchanged. The cover rises and its flower turns; tiles arrive right to left (the rightmost
    card first), 45ms apart; each offer tag pops after its card lands; the first two cards of each grid shine once,
    sweeping right to left.
  - Open a product, press Back: the screen slides in, and the cover, every tile, the routine card and every tag are
    already there. Nothing rises, turns, pops or shines. Repeat it five times quickly: never a flicker, never a late tag.
  - Tap a category chip, then «الكل», then another chip, rapidly (8–10 taps): each grid appears in place; no tile
    rises, no tag pops, nothing shines. Type in the search letter by letter and clear it: the results and the restored
    sections are in place.
  - Reload the page (a new session): the first-visit arrival plays again, once. Open another store (another code) in
    the same session: its first visit arrives.
  - Slow motion: in Chrome DevTools, Performance panel with "Screenshots" on and CPU 6x slowdown, record a Back from a
    product and step through the filmstrip: the tiles and tags are at full opacity in the first frame the store
    paints, while the screen's own slide (320ms) still plays. Record a first visit too: the stagger and the 1.4s shine
    tail are still there.
  - Reduced motion on (system setting, or DevTools Rendering → `prefers-reduced-motion: reduce`): first visit and Back
    both show everything at once as today; pressing a tile still gives its press feedback.
  - Marketer app «كما يراه الزبون» (its ShowcaseScreen): the cover and routines still arrive on every open, as before.
  - Native: on an Android device or emulator (if available), the same Back and chip checks hold; say plainly if this
    could not be tried on a real device.
- **Done when**: the new journey test passes and failed before the change; all three app suites and the customer
  journeys pass; on Back, a filter or a search in the same session no store tile, tag, routine or cover animates its
  arrival, while the first visit of each store in a session is unchanged.
