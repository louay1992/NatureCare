# 029 — The customer store's navigation: direction from the history, exits, a cross-fade for data, and Back to the same place

- **Status**: TODO
- **Commit**: —
- **Severity**: HIGH
- **Category**: 3. Physicality + 1. Purpose & frequency + 4. Interruptibility
- **Estimated scope**: 6 files.
  - `apps/customer/src/route.ts`: 6 lines.
  - `apps/customer/src/history.ts`: about 25 lines.
  - `apps/customer/App.tsx`: about 45 lines.
  - `apps/customer/src/screens/StoreScreen.tsx`: about 15 lines.
  - `apps/customer/tests/route.test.ts`: 8 lines.
  - New `apps/customer/tests/screen-motion.test.ts`: about 30 lines.
- **Tests first**: yes, in `apps/customer/tests/`. Probity does not guard it, but write the tests red first.
- **UI only**: yes. The customer store reaches the preview by a web deploy.

## Run order

- **After 026 and 028.** This plan imports `ScreenSwap` from 028 and relies on its kind fix.
- **Before 030**, which edits `App.tsx`, `HomeScreen.tsx` and `StateScreens.tsx` around the code this plan writes.
- Earlier plans that touched these files:
  - 013 added `arrivalKey` to `StoreScreen.tsx:47`.
  - 016 and 021 edited `CheckoutScreen.tsx`, which this plan does not touch.
- Find every anchor by its quoted text. If a quote does not match, STOP and report.

## Problem

All verified at `d6d0f8e6`.

**1. Direction comes from depth, recomputed on every route change, and the key stays `store` across filters.**

```tsx
// apps/customer/App.tsx:52-68 — current
function Router() {
  const { route, go, back } = useRoute();
  // Deeper enters from the left (in right-to-left), back from the right: decided when the route changes.
  const [last, setLast] = React.useState(route);
  const [direction, setDirection] = React.useState<"forward" | "back">("forward");
  if (last !== route) {
    setDirection(depthOf(route) >= depthOf(last) ? "forward" : "back");
    setLast(route);
  }
  if (route.kind === "store" || route.kind === "product" || route.kind === "checkout") {
    return <StoreRoute key={route.code} route={route} go={go} back={back} direction={direction} />;
  }
  if (route.kind === "prepared") {
    return <HomeScreen openStore={(code) => go({ kind: "store", code, view: {} })} unknown />;
  }
  return <HomeScreen openStore={(code) => go({ kind: "store", code, view: {} })} unknown={route.kind === "unknown"} />;
}
```

- **The front door and a store swap with a hard cut, in both directions.**
- **«عدّل السلة» slides the wrong way.** It is a push from the checkout to `store?cart` (depth 2 → 1), yet it slides as `back`, and the browser Back from there slides `forward`.
- **A direct link to `/s/CODE/p/ID` slides forward** on first paint, as if pushed from a store that was never shown. `useState("forward")`.

**2. Data arriving reads as navigation.** The skeleton and the state panels return with no transition. When the store becomes ready, the skeleton unmounts in one frame and the screen slides in with `kind={direction}`:

```tsx
// apps/customer/App.tsx:99-114 — current
  if (state.phase === "loading") return <StoreSkeleton slow={state.slow} />;
  if (state.phase === "failed") return <Offline kind={state.kind} retry={retry} />;
  const read = state.read;
  if (read.status === "not_found") return <NotFound home={home} />;
  if (read.status === "closed") return <Closed home={home} />;
  if (read.status === "paused") return <Paused name={read.store.display_name} />;
  return (
    <View style={{ flex: 1 }}>
      <ScreenTransition kind={direction} transitionKey={route.kind === "product" ? `p:${route.id}` : route.kind}>
        {route.kind === "product"
          ? <ProductScreen store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} />
          : route.kind === "checkout"
          ? <CheckoutScreen store={read} cart={cart} account={account} back={backToStore} openCart={openCart} openSignIn={() => setSigningIn(true)}
              goToStore={(code) => go({ kind: "store", code, view: {} })} />
          : <StoreScreen store={read} view={storeView} setView={setView} openProduct={openProduct} openCart={openCart} cart={cart} />}
      </ScreenTransition>
```

**3. There is no exit.** The previous screen vanishes in one frame. On the web, `forward` and `back` start from opacity 0 (`ScreenTransition.tsx:30-31`), so 40–80 ms of empty page shows on every push and Back.

**4. Back loses the list position.** The store is a fresh `ScrollView` on every mount, and nothing anywhere in `apps/customer/src` remembers the scroll offset:

```tsx
// apps/customer/src/screens/StoreScreen.tsx:64 — current
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: count ? 112 : 40 }} testID="store">
```

The owner's brief asks that «الرجوع يعيد إلى السجل نفسه والفلاتر وموضع القائمة».

## Target

| What | Target | Source |
| --- | --- | --- |
| Step | `stepOf(from, to)` → `"forward" \| "back" \| "none"`: push = forward; the browser's Back/Forward = by the history entry's `depth`; replace = by `depthOf` | motion map §1 |
| Kind | forward → `forward`, back → `back`, none → `fade` | `ScreenTransition` kinds |
| Front door ↔ store | `ScreenSwap` keyed `home` / `store:CODE`, kind from the step, first mount `initial={false}` | 028 |
| Store states | `ScreenSwap` keyed by phase (`loading`, `failed`, `not_found`, `closed`, `paused`, `open`), kind `fade`, `initial={false}`: a cross-fade, never a slide | quality standard §3 «Skeleton … يحل المحتوى محل الأشكال» |
| Store ↔ product ↔ checkout | `ScreenSwap` keyed `store` / `p:ID` / `checkout`, kind from the step, `initial={false}` (no slide when data first arrives) | — |
| Exit | 028: 200 ms, `ease.out`, ±14 px | `duration.exit` |
| Back to the store | the same scroll offset, per store and view (`code`, `q`, `cat`, `sort`), kept for the session, restored only on a Back | owner's brief |
| Reduced motion | instant swaps (kit) | — |

## Repo conventions to follow

- `apps/customer/src/route.ts`: pure functions with no React import, pinned by `apps/customer/tests/route.test.ts`.
- Kit imports by deep path: `@naturecare/ui/src/ScreenSwap`, as `App.tsx:9` imports `@naturecare/ui/src/ScreenTransition`.
- Session memory is module-level, as `useStore.ts:12` (`const cache = new Map<string, StoreRead>();`) and 013's `arrivalKey`.

## Steps

### A. Tests first

1. `apps/customer/tests/route.test.ts`:
   - Line 3: replace `import { depthOf, parseRoute, routePath, safeReturn } from "../src/route.ts";` with
     `import { depthOf, parseRoute, routePath, safeReturn, stepOf } from "../src/route.ts";`.
   - Directly after the test `"depth tells a step in from a step back"` (ends line 31), insert:

     ```ts

     test("a move's direction: a step in, a step back, or the same screen", () => {
       assert.equal(stepOf(1, 2), "forward");
       assert.equal(stepOf(2, 1), "back");
       assert.equal(stepOf(1, 1), "none");
       // The browser's Back and Forward compare the history entries' depths the same way.
       assert.equal(stepOf(3, 0), "back");
     });
     ```

2. Create `apps/customer/tests/screen-motion.test.ts`:

   ```ts
   // The store's screens move with the history (plan 029, docs/motion-map.ar.md §3): a push goes forward, the browser's
   // Back and Forward go the way their entry lies, data arriving cross-fades, a swapped screen leaves, and Back returns
   // to the same place in the store. Pinned by source, as tests/sheet-motion.test.ts pins the sheets.
   import { test } from "node:test";
   import assert from "node:assert/strict";
   import { readFileSync } from "node:fs";

   const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

   test("the history tells the direction, not the depth alone", () => {
     const history = read("src/history.ts");
     assert.match(history, /step: how === "push" \? "forward" : stepOf\(depthOf\(s\.route\), depthOf\(next\)\)/);
     assert.match(history, /const step = stepOf\(here\.current, depth\);/);
     assert.doesNotMatch(read("App.tsx"), /setDirection\(depthOf/);
   });

   test("screens swap with an exit, and data arriving cross-fades", () => {
     const app = read("App.tsx");
     assert.match(app, /<ScreenSwap screenKey=\{page\} kind=\{kind\} initial=\{false\}>/);
     assert.match(app, /<ScreenSwap screenKey=\{phase\} kind="fade" initial=\{false\}>/);
     assert.match(app, /<ScreenSwap screenKey=\{screen\} kind=\{kind\} initial=\{false\}>/);
     assert.doesNotMatch(app, /<ScreenTransition/);
   });

   test("Back returns to the same place in her store", () => {
     const store = read("src/screens/StoreScreen.tsx");
     assert.match(store, /const scrolls = new Map<string, number>\(\);/);
     assert.match(store, /onScroll=\{\(e\) => scrolls\.set\(scrollKey, e\.nativeEvent\.contentOffset\.y\)\}/);
     assert.match(store, /restoreScroll \? scrolls\.get\(scrollKey\) \?\? 0 : 0/);
   });
   ```

3. Run `cd apps/customer && npm test`. The new tests FAIL: `stepOf` is not exported, and there is no `ScreenSwap` or scroll memory yet.

### B. `apps/customer/src/route.ts`

4. Directly after the `depthOf` function (it ends with the line `  return route.kind === "product" || route.kind === "checkout" ? 2 : route.kind === "store" || route.kind === "prepared" ? 1 : 0;` and its closing `}`), insert:

   ```ts

   /** Which way a move went, from where it started to where it landed (depths of routes, or of history entries). */
   export type Step = "forward" | "back" | "none";
   export function stepOf(from: number, to: number): Step {
     return to > from ? "forward" : to < from ? "back" : "none";
   }
   ```

### C. `apps/customer/src/history.ts`

5. Line 4: replace `import { useCallback, useEffect, useState } from "react";` with `import { useCallback, useEffect, useRef, useState } from "react";`.
6. Line 6: replace `import { parseRoute, routePath, type Route } from "./route";` with `import { depthOf, parseRoute, routePath, stepOf, type Route, type Step } from "./route";`.
7. Replace lines 16-34 (from `export function useRoute(): { route: Route; go: Navigate; back: (fallback: Route) => void } {` through the `go` callback's closing `}, []);`) with:

   ```ts
   /** The route, and which way the last move went: a push goes forward; the browser's Back and Forward go the way their
    *  history entry lies (its depth); a replace compares the two routes' depths (the cart's «متابعة الطلب» is a step in, a
    *  page opened from a link and closed to the store a step back). */
   export function useRoute(): { route: Route; step: Step; go: Navigate; back: (fallback: Route) => void } {
     const [state, setState] = useState<{ route: Route; step: Step }>(() => ({ route: current(), step: "none" }));
     // The depth of the history entry on screen, to tell the browser's Back from its Forward.
     const here = useRef(web ? (window.history.state?.depth ?? 0) : 0);
     useEffect(() => {
       if (!web) return;
       const onPop = () => {
         const depth = window.history.state?.depth ?? 0;
         const step = stepOf(here.current, depth);
         here.current = depth;
         setState({ route: current(), step });
       };
       window.addEventListener("popstate", onPop);
       return () => window.removeEventListener("popstate", onPop);
     }, []);
     const go = useCallback<Navigate>((next, how = "push") => {
       if (web) {
         const path = routePath(next);
         const at = window.location.pathname + window.location.search;
         if (path !== at) {
           const depth = (window.history.state?.depth ?? 0) + (how === "push" ? 1 : 0);
           window.history[how === "push" ? "pushState" : "replaceState"]({ depth }, "", path);
           here.current = depth;
         }
       }
       setState((s) => ({ route: next, step: how === "push" ? "forward" : stepOf(depthOf(s.route), depthOf(next)) }));
     }, []);
   ```

8. The last line of the hook, `  return { route, go, back };`, becomes `  return { route: state.route, step: state.step, go, back };`. The `back` callback between them stays unchanged.

### D. `apps/customer/App.tsx`

9. Line 9: replace `import { ScreenTransition } from "@naturecare/ui/src/ScreenTransition";` with

   ```tsx
   import { ScreenSwap } from "@naturecare/ui/src/ScreenSwap";
   import type { TransitionKind } from "@naturecare/ui/src/ScreenTransition";
   ```

10. Line 15: replace `import { depthOf, type Route, type StoreView } from "./src/route";` with `import { type Route, type Step, type StoreView } from "./src/route";`.
11. Replace the whole `Router` function (quoted in Problem 1) with:

    ```tsx
    /** A move's entrance: a step in from the left (right-to-left), a step back from the right, the same level a fade. */
    const kindOf = (step: Step): TransitionKind => (step === "forward" ? "forward" : step === "back" ? "back" : "fade");

    function Router() {
      const { route, step, go, back } = useRoute();
      // The front door and each store are pages of their own; the page leaving steps aside under the new one (ScreenSwap).
      const page = route.kind === "store" || route.kind === "product" || route.kind === "checkout" ? `store:${route.code}` : "home";
      const kind = kindOf(step);
      const openStore = (code: string) => go({ kind: "store", code, view: {} });
      return (
        <ScreenSwap screenKey={page} kind={kind} initial={false}>
          {route.kind === "store" || route.kind === "product" || route.kind === "checkout"
            ? <StoreRoute route={route} go={go} back={back} step={step} />
            : <HomeScreen openStore={openStore} unknown={route.kind === "prepared" || route.kind === "unknown"} />}
        </ScreenSwap>
      );
    }
    ```

    `key={route.code}` is no longer needed: the page key `store:CODE` mounts a new `StoreRoute` for another store.

12. In `StoreRoute`'s props, replace

    ```tsx
      direction: "forward" | "back";
    }) {
    ```

    with

    ```tsx
      step: Step;
    }) {
    ```

    and in its first line replace `function StoreRoute({ route, go, back, direction }: {` with `function StoreRoute({ route, go, back, step }: {`.

13. Replace the block quoted in Problem 2 (lines 99-114, from `  if (state.phase === "loading") return <StoreSkeleton slow={state.slow} />;` through `      </ScreenTransition>`) with:

    ```tsx
      const kind = kindOf(step);
      // The store's state is a screen of its own: the skeleton gives way to the store (or a state panel) by a cross-fade,
      // never a slide, since data arriving is not a move.
      const phase = state.phase === "ready" ? (state.read.status === "open" ? "open" : state.read.status) : state.phase;
      const screen = route.kind === "product" ? `p:${route.id}` : route.kind;
      let body: React.ReactNode;
      if (state.phase === "loading") body = <StoreSkeleton slow={state.slow} />;
      else if (state.phase === "failed") body = <Offline kind={state.kind} retry={retry} />;
      else if (state.read.status === "not_found") body = <NotFound home={home} />;
      else if (state.read.status === "closed") body = <Closed home={home} />;
      else if (state.read.status === "paused") body = <Paused name={state.read.store.display_name} />;
      else {
        const read = state.read;
        body = (
          <View style={{ flex: 1 }}>
            <ScreenSwap screenKey={screen} kind={kind} initial={false}>
              {route.kind === "product"
                ? <ProductScreen store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} />
                : route.kind === "checkout"
                ? <CheckoutScreen store={read} cart={cart} account={account} back={backToStore} openCart={openCart} openSignIn={() => setSigningIn(true)}
                    goToStore={(code) => go({ kind: "store", code, view: {} })} />
                : <StoreScreen store={read} view={storeView} setView={setView} openProduct={openProduct} openCart={openCart} cart={cart}
                    restoreScroll={step === "back"} />}
            </ScreenSwap>
    ```

    Then replace the remainder of the old return, from the line after the old `</ScreenTransition>` through the function's closing `}`:

    ```tsx
          {route.kind !== "checkout" && <CartSheet open={!!route.view.cart} close={closeCart} store={read} cart={cart}
            checkout={canOrder() ? checkout : undefined}
            openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />}
          <SignInSheet open={signingIn} close={() => setSigningIn(false)} storeName={read.store.display_name} done={account.signedIn} />
        </View>
      );
    }
    ```

    with:

    ```tsx
            {route.kind !== "checkout" && <CartSheet open={!!route.view.cart} close={closeCart} store={read} cart={cart}
              checkout={canOrder() ? checkout : undefined}
              openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />}
            <SignInSheet open={signingIn} close={() => setSigningIn(false)} storeName={read.store.display_name} done={account.signedIn} />
          </View>
        );
      }
      return <ScreenSwap screenKey={phase} kind="fade" initial={false}>{body}</ScreenSwap>;
    }
    ```

14. Check that no `direction` or `depthOf` reference is left in `App.tsx`, and that `React` is still imported for `React.ReactNode`. It is: `App.tsx:3`.

### E. `apps/customer/src/screens/StoreScreen.tsx`

15. Line 3: replace `import React, { useMemo, useState } from "react";` with `import React, { useMemo, useRef, useState } from "react";`.
16. Directly before `export function StoreScreen(` (line 20), insert:

    ```tsx
    /** Where she was in each store and view this session (code, search, category, sort): Back returns there. */
    const scrolls = new Map<string, number>();

    ```

17. Replace the props lines 20-22

    ```tsx
    export function StoreScreen({ store, view, setView, openProduct, openCart, cart }: {
      store: OpenStore; view: StoreView; setView: (view: StoreView) => void; openProduct: (id: string) => void; openCart: () => void; cart: CartApi;
    }) {
    ```

    with

    ```tsx
    export function StoreScreen({ store, view, setView, openProduct, openCart, cart, restoreScroll = false }: {
      store: OpenStore; view: StoreView; setView: (view: StoreView) => void; openProduct: (id: string) => void; openCart: () => void; cart: CartApi;
      /** Back to the store: return to where she was in it. */
      restoreScroll?: boolean;
    }) {
    ```

18. Directly after line 47 (`  const arrivalKey = \`store:${store.store.code}\`;`), insert:

    ```tsx
      // Back returns to the same place in her store: the offset is kept per store and view, and set again once the content
      // is tall enough (its tiles draw in place on a later visit, plan 013, so usually at the first size change).
      const scrollKey = `${store.store.code}|${view.q ?? ""}|${view.cat ?? ""}|${view.sort ?? ""}`;
      const scroller = useRef<ScrollView>(null);
      const [target] = useState(() => (restoreScroll ? scrolls.get(scrollKey) ?? 0 : 0));
      const restored = useRef(target === 0);
    ```

19. Line 64 (quoted in Problem 4): replace

    ```tsx
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: count ? 112 : 40 }} testID="store">
    ```

    with

    ```tsx
          <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: count ? 112 : 40 }} testID="store"
            scrollEventThrottle={32} onScroll={(e) => scrolls.set(scrollKey, e.nativeEvent.contentOffset.y)}
            onContentSizeChange={(_, h) => { if (!restored.current && h >= target) { restored.current = true; scroller.current?.scrollTo({ y: target, animated: false }); } }}>
    ```

### F. Check

20. `cd apps/customer && npm test`: everything passes, including the step 1-2 tests.
21. `cd apps/customer && npx tsc --noEmit -p .`
22. `node apps/customer/e2e/store.e2e.cjs` if it runs in this environment (it builds the web app). Its store journey still passes.

## Boundaries

- Do NOT edit `ProductScreen`, `CheckoutScreen`, `CartSheet`, `SignInSheet` or the kit. Plan 030 handles the cart → checkout exit and the sign-in steps.
- Keep the URL, `history.state.depth` and the `back()` fallback exactly as they work today. Only the step is new.
- Do NOT restore scroll on a fresh push to the store. Only Back restores.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the customer `npm test` and `tsc` pass; `grep -n "ScreenTransition\|depthOf" apps/customer/App.tsx` prints nothing.
- **Feel check** (web, 390 px and 1280 px, Arabic):
  - Front door → «افتح المعرض»: the door steps right and fades while the store slides in from the left; no blank frame.
  - The browser's Back to the door: the store steps left and fades; the door comes in from the right.
  - Deep link `/s/CODE/p/ID` on a cold load: the skeleton cross-fades into the product, with no slide.
  - In the store: scroll to the eighth row, open a product, press the in-app Back (and, separately, the browser's Back). The store slides in from the right **at the eighth row**. Do it again with a category chosen: same.
  - Type in the search, pick a chip, sort: the store never slides. Only its results change (plan 013 arrivals stay still).
  - Checkout → «عدّل السلة»: the store comes from the left (a push). The browser's Back returns to the checkout from the right.
  - Rapid: product → Back → product inside one second: one screen on top, fully opaque and touchable at the end.
  - Reduced motion (DevTools): every swap is instant, and the list position is still restored.
- **Device checks not run here**:
  - iPhone Safari: the edge-swipe Back. Safari animates its own swipe; check that our back slide does not double it. If it does, report it: the marketer's `move.system` approach is the model.
  - Android Chrome: the system Back gesture lands at the same list position.
  - The installed PWA from the home-screen icon on both.
- **Done when**: every move in the store follows the history, a replaced screen leaves in 200 ms, data never slides in, and Back lands at the same list position.
