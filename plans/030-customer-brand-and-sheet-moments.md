# 030 — The customer's front door logo once per session, a slow line that shifts nothing, the cart closing into the checkout, and sign-in steps that move

- **Status**: TODO
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 1. Purpose & frequency + 3. Physicality + 6. Accessibility
- **Estimated scope**: 5 files.
  - `apps/customer/src/screens/HomeScreen.tsx`: about 20 lines.
  - `apps/customer/src/screens/StateScreens.tsx`: about 15 lines.
  - `apps/customer/App.tsx`: 3 lines.
  - `apps/customer/src/SignInSheet.tsx`: about 12 lines.
  - `apps/customer/tests/screen-motion.test.ts`: about 25 lines added.
- **Tests first**: yes, in `apps/customer/tests/`. Probity does not guard it, but write the tests red first.
- **UI only**: yes.

## Run order

- **After 026, 028 and 029.**
  - It uses `intro` from 026.
  - It uses the kit `ScreenTransition` after 028's fix.
  - It edits `App.tsx` lines that 029 wrote.
- This is the last plan in the customer chain.
- Find anchors by quoted text. If a quote does not match, STOP and report.

## Problem

All verified at `d6d0f8e6`.

**1. The front door replays the whole assembly on every visit, and nothing follows it.**

```tsx
// apps/customer/src/screens/HomeScreen.tsx:18-24 — current
          <View style={{ alignItems: "center", gap: 12 }}>
            <AnimatedLogo size={96} />
            <T size={24} bold center accessibilityRole="header" style={{ fontFamily: theme.font.bold }}>NatureCare</T>
            <T size={15} center color={theme.inkSoft}>
              {unknown ? "لم نتعرّف إلى هذا الرابط. افتح الرابط كما وصلك، أو اكتب رمز المعرض." : "منتجات طبيعية تختارها لك مسوّقتك. افتح الرابط الذي أرسلته لك، أو اكتب رمز معرضها."}
            </T>
          </View>
```

- **The assembly replays on every mount.** `HomeScreen` mounts afresh on every return: the browser's Back from a store, «فتح معرض برمز آخر», or an unknown link.
- **Only the logo moves.** The title, body, field and button are all there from the first frame while the logo assembles, so the screen is not choreographed.
- **The brand is announced twice.** The default label «شعار NatureCare» sits next to the header «NatureCare».

**2. The slow line pushes the skeleton tiles down by about 90 px when it appears after 6 s.** It is inserted between the blocks:

```tsx
// apps/customer/src/screens/StateScreens.tsx:21-24 — current
        {slow && <View style={{ alignItems: "center", gap: 8 }} testID="store-slow">
          <AnimatedLogo size={56} mode="wait" />
          <T size={14} center color={theme.inkSoft}>الاتصال بطيء. ما زلنا نفتح المعرض…</T>
        </View>}
```

**3. The cart vanishes in one frame when she continues to the checkout.** «متابعة الطلب» replaces the route with `checkout` (`App.tsx:88`), and the sheet is unmounted in that same render, scrim and all. The comment on line 87 promises «the cart closing behind it». After 029 the line reads:

```tsx
// apps/customer/App.tsx (after 029) — current
        {route.kind !== "checkout" && <CartSheet open={!!route.view.cart} close={closeCart} store={read} cart={cart}
          checkout={canOrder() ? checkout : undefined}
          openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />}
```

`CartSheet` already keeps itself mounted until its exit has played (`CartSheet.tsx:33-39`, 200 ms on `ease.out`) when its `open` turns false.

**4. The sign-in steps are cuts.** The number, code and name steps are conditional blocks in the same sheet (`SignInSheet.tsx:73-104`), swapped in one render, with no direction between them.

## Target

| What | Target | Source |
| --- | --- | --- |
| Front door logo | assembles on the **first** front door of the session only (`intro`), decorative (`label=""`) next to the header | motion map §3; 026 |
| Front door content | on that first visit, title, body, field and button rise 8 dp and fade over `duration.enter` (280), starting 120 ms in, `duration.stagger` (45) apart: ready by about 0.5 s while the logo finishes at 1.24 s. On later visits it is in place | `useArrival`; Emil: never hold content back for decoration |
| Slow line | stays **where it is today**, between the search block and the tiles, high on the screen, but in a slot **reserved from the first frame**: `minHeight` 88 dp (`SLOW_SLOT`: the 56 dp logo, the 8 dp gap and the 21 dp line of 14 px text at the default text size, rounded up). After 6 s the line **fades** into it (`useArrival(0, 0)`: `duration.enter`, no rise), so nothing around it moves. Not moved below the tiles: there it would fall under the fold on a phone (150 + 48 + two rows of tiles is taller than a 390 × 844 screen) | quality standard: «مع ثبات مواضع العناصر المحيطة» |
| Cart → checkout | the sheet stays mounted with `open={false}` and plays its own exit (200 ms, `ease.out`) while the checkout enters | `CartSheet.tsx:33-39` |
| Sign-in steps | `ScreenTransition` keyed by the step: on to the code and the name `forward`, «تغيير الرقم» `back`; `duration.enter` (280), not filling the sheet (`fill={false}`), no entrance on the first step | 028 |
| Reduced motion | the logo is still; content, steps and the slow line show in place | kit |

## Repo conventions to follow

- **"Once per session"** is a module flag read in a `useState` initialiser and set in an effect, as in `apps/captain/src/ui/Dashboard.tsx:44-45` and `:249-252` (`introPlayed`).
- **`useArrival(delay, rise, arrives)`** comes from `@naturecare/ui/src/useArrival`. It plays once per mount on the native driver.
- **Derived step state during render:** the `last`/`setLast` idiom (`App.tsx` before 029).

## Steps

### A. Tests first

1. Append to `apps/customer/tests/screen-motion.test.ts` (created by 029):

   ```ts
   test("the front door assembles its logo once a session, and its content follows at once", () => {
     const home = read("src/screens/HomeScreen.tsx");
     assert.match(home, /let doorSeen = false;/);
     assert.match(home, /<AnimatedLogo size=\{96\} label="" intro=\{arrives\} \/>/);
     assert.match(home, /useArrival\(120 \+ i \* duration\.stagger, 8, arrives\)/);
   });

   test("the slow line fades into a slot reserved between the search block and the tiles, so nothing moves", () => {
     const states = read("src/screens/StateScreens.tsx");
     const slot = states.indexOf('<View style={{ minHeight: SLOW_SLOT, justifyContent: "center" }} testID="store-slow-slot">{slow && <SlowLine />}</View>');
     assert.ok(slot > 0, "the slot is always there, and the line appears inside it");
     assert.ok(slot > states.indexOf("<SkeletonBlock height={48} radius={999} />"), "after the search block");
     assert.ok(slot < states.indexOf("[0, 1, 2, 3].map"), "before the tiles, so it shows without scrolling");
     assert.match(states, /const SLOW_SLOT = 88;/);
     assert.match(states, /const arrival = useArrival\(0, 0\);/, "a fade in place: no rise");
     assert.doesNotMatch(states, /\{slow && <View/, "the old line that pushed the tiles is gone");
   });

   test("the cart closes behind the checkout, and the sign-in steps move", () => {
     assert.match(read("App.tsx"), /<CartSheet open=\{route\.kind !== "checkout" && !!route\.view\.cart\}/);
     const sign = read("src/SignInSheet.tsx");
     assert.match(sign, /<ScreenTransition kind=\{stepMove\} transitionKey=\{step\.kind\} fill=\{false\} initial=\{false\} duration=\{duration\.enter\}>/);
   });
   ```

2. Run `cd apps/customer && npm test`. The three new tests FAIL.

### B. `apps/customer/src/screens/HomeScreen.tsx`

3. Line 3: replace `import React, { useState } from "react";` with `import React, { useEffect, useState } from "react";`.
4. Line 4: replace `import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";` with
   `import { Animated, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";`.
5. After line 6 (`import { useUITheme } from "@naturecare/ui/src/theme";`), insert:

   ```tsx
   import { duration } from "@naturecare/ui/src/motion";
   import { useArrival } from "@naturecare/ui/src/useArrival";
   ```

6. Directly before `export function HomeScreen(`, insert:

   ```tsx
   // The front door's brand moment plays on its first showing in the session (the JavaScript module's lifetime): the logo
   // assembles and the content rises right behind it. Later returns (Back from a store, a wrong code) show it in place.
   let doorSeen = false;

   ```

7. Directly after `  const valid = /^[A-Z0-9]{5,12}$/.test(clean);`, insert:

   ```tsx
     const [arrives] = useState(() => !doorSeen);
     useEffect(() => { doorSeen = true; }, []);
     // Title, words, field and button: 120 ms after the logo starts, 45 ms apart, ready long before the logo settles.
     const [title, words, field, button] = [0, 1, 2, 3].map((i) => useArrival(120 + i * duration.stagger, 8, arrives)); // eslint-disable-line react-hooks/rules-of-hooks
   ```

   The `map` always calls the hook four times in the same order, so the rules of hooks hold. The comment silences the linter's static check only.

8. Replace the block quoted in Problem 1 (lines 18-24) with:

   ```tsx
             <View style={{ alignItems: "center", gap: 12 }}>
               <AnimatedLogo size={96} label="" intro={arrives} />
               <Animated.View style={title}>
                 <T size={24} bold center accessibilityRole="header" style={{ fontFamily: theme.font.bold }}>NatureCare</T>
               </Animated.View>
               <Animated.View style={words}>
                 <T size={15} center color={theme.inkSoft}>
                   {unknown ? "لم نتعرّف إلى هذا الرابط. افتح الرابط كما وصلك، أو اكتب رمز المعرض." : "منتجات طبيعية تختارها لك مسوّقتك. افتح الرابط الذي أرسلته لك، أو اكتب رمز معرضها."}
                 </T>
               </Animated.View>
             </View>
   ```

9. Line 25: replace `          <View style={{ gap: 8 }}>` (the field group) with `          <Animated.View style={[{ gap: 8 }, field]}>`. Replace its closing `          </View>` (the line right before `          <PrimaryButton label="افتح المعرض"`) with `          </Animated.View>`.
10. Replace

    ```tsx
              <PrimaryButton label="افتح المعرض" onPress={() => openStore(clean)} disabled={!valid} testID="home-open" />
    ```

    with

    ```tsx
              <Animated.View style={button}>
                <PrimaryButton label="افتح المعرض" onPress={() => openStore(clean)} disabled={!valid} testID="home-open" />
              </Animated.View>
    ```

### C. `apps/customer/src/screens/StateScreens.tsx`

11. Line 4: replace `import { ScrollView, View } from "react-native";` with `import { Animated, ScrollView, View } from "react-native";`.
12. After line 9 (`import { useUITheme } from "@naturecare/ui/src/theme";`), insert `import { useArrival } from "@naturecare/ui/src/useArrival";`.
13. Replace the four lines quoted in Problem 2 (lines 21-24) with the slot, in the same place (after `        <SkeletonBlock height={48} radius={999} />`, before the tiles' `        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 12 }}>`):

    ```tsx
            <View style={{ minHeight: SLOW_SLOT, justifyContent: "center" }} testID="store-slow-slot">{slow && <SlowLine />}</View>
    ```

    - The slot is there from the first frame, so the tiles sit at the same place before and after the line appears.
    - `minHeight`, not `height`: with a larger text size the line may need a few more points, and then the slot grows rather than clipping the words or drawing them over the tiles. At the default size nothing moves.
14. Directly before `export function StoreSkeleton(` (line 12), insert:

    ```tsx
    /** The slow line's reserved place (56 dp logo + 8 dp gap + one 21 dp line of 14 px text, rounded up), kept from the
     *  first frame so the tiles never move when the line appears. */
    const SLOW_SLOT = 88;

    ```

15. Directly before `function Centered(`, insert:

    ```tsx
    /** The slow connection's line, in the slot the skeleton keeps for it so nothing around it moves: the logo waits (it
     *  breathes) and the line fades in once, in place. */
    function SlowLine() {
      const theme = useUITheme();
      const arrival = useArrival(0, 0);
      return (
        <Animated.View style={[{ alignItems: "center", gap: 8 }, arrival]} testID="store-slow">
          <AnimatedLogo size={56} mode="wait" label="" />
          <T size={14} center color={theme.inkSoft}>الاتصال بطيء. ما زلنا نفتح المعرض…</T>
        </Animated.View>
      );
    }

    ```

### D. `apps/customer/App.tsx` (after 029)

16. Replace the three lines quoted in Problem 3 with:

    ```tsx
            {/* On to the checkout the cart closes behind it (its own 200 ms exit), not with a cut. */}
            <CartSheet open={route.kind !== "checkout" && !!route.view.cart} close={closeCart} store={read} cart={cart}
              checkout={canOrder() ? checkout : undefined}
              openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />
    ```

### E. `apps/customer/src/SignInSheet.tsx`

17. Line 7: after `import { useUITheme } from "@naturecare/ui/src/theme";`, insert:

    ```tsx
    import { duration } from "@naturecare/ui/src/motion";
    import { ScreenTransition } from "@naturecare/ui/src/ScreenTransition";
    ```

18. Directly after line 27 (`  const [wait, setWait] = useState(0);`), insert:

    ```tsx
      // The steps move like screens (right-to-left): on to the code and the name from the left, back to the number from the
      // right. A new code for the same step does not move.
      const order = { phone: 0, code: 1, name: 2 } as const;
      const [shownStep, setShownStep] = useState(step.kind);
      const [stepMove, setStepMove] = useState<"forward" | "back">("forward");
      if (shownStep !== step.kind) { setStepMove(order[step.kind] > order[shownStep] ? "forward" : "back"); setShownStep(step.kind); }
    ```

    If `Step["kind"]` has a value other than `phone`, `code` or `name`, STOP and report.

19. Insert this line directly before `        {step.kind === "phone" && <>`:

    ```tsx
            <ScreenTransition kind={stepMove} transitionKey={step.kind} fill={false} initial={false} duration={duration.enter}>
            <View style={{ gap: 14 }}>
    ```

20. Replace the closing pair (unique)

    ```tsx
            </>}
          </ScrollView>
    ```

    with

    ```tsx
            </>}
            </View>
            </ScreenTransition>
          </ScrollView>
    ```

### F. Check

21. `cd apps/customer && npm test && npx tsc --noEmit -p .`

## Boundaries

- Do NOT change `CartSheet.tsx` or `form.tsx` (their motion is pinned by `tests/sheet-motion.test.ts`), `CheckoutScreen` or the kit.
- Do NOT delay the field or the button behind the logo. They must be usable within about half a second.
- Do NOT add a second waiting indicator. The skeleton shimmer and the slow logo already exist.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the customer `npm test` and `tsc` pass.
- **Feel check** (web, 390 px):
  - Cold load of `/`: the flower assembles. The title, sentence, field and button rise in quick succession and are ready while the flower is still finishing.
  - Open a store, then press the browser's Back: the door is in place with a still flower and no assembly.
  - Throttle the network to «Slow 3G» on `/s/CODE`: after 6 s the slow line fades in **between the search bar and the tiles**, in the space kept for it, with no scrolling needed (390 × 844 and 320 × 568). Nothing moves: compare the tiles' top before and after (`getBoundingClientRect`).
  - Add to cart, open the cart, then «متابعة الطلب»: the sheet sinks and fades over 200 ms while the checkout enters from the left. The scrim fades with it.
  - Sign-in: the number goes to the code (from the left). «تغيير الرقم» comes back from the right. «أرسل الرمز مجدداً» does not move. The keyboard stays up and the field keeps focus.
  - Screen reader (VoiceOver on macOS or TalkBack): the door reads «NatureCare» once.
  - Reduced motion: everything appears at once.
- **Device checks not run here**:
  - iPhone Safari with the keyboard open on the code step: the step's slide does not push the code field under the keyboard.
  - Android Chrome with large text.
- **Done when**: the door's brand moment plays once a session with its content right behind it, the slow line fades into its kept place and moves nothing, the cart closes behind the checkout and the sign-in steps move.
