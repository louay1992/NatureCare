# 033 — The captain's launch carries the bike from the splash, waits visibly, and the logo stops replaying or looping where nothing waits

- **Status**: DONE
- **Commit**: —
- **Severity**: HIGH
- **Category**: 1. Purpose & frequency + 3. Physicality (continuity) + 7. Cohesion
- **Estimated scope**: 7 files.
  - `apps/captain/src/ui/AnimatedLogo.tsx`: about 8 lines.
  - `apps/captain/src/ui/CaptainApp.tsx`: about 20 lines.
  - `apps/captain/src/ui/PeerMotion.tsx`: 2 lines.
  - `apps/captain/src/ui/StockHold.tsx`: 1 line.
  - `apps/captain/src/ui/Login.tsx`: about 22 lines removed.
  - `apps/captain/app.config.js`: 1 line.
  - New `apps/captain/tests/brand-launch.test.ts`: about 35 lines.
- **Tests first**: yes, in `apps/captain/tests/`. Probity does not guard it, but write the tests red first.
- **UI only**: yes.
  - The splash colour (`app.config.js`) reaches devices only with the next app build, which the owner asks for.
  - Everything else ships by OTA.

## Run order

- **After 026**, which provides `intro`, `once` and the visible wait.
- **Before 034** (the captain chain). Both edit `CaptainApp.tsx`, at different lines; run 033 first, then re-find 034's anchors by text.
- 018 and 020 edited `PrivateSale.tsx` and other captain files, none of these lines. 001 and 002 edited `apps/captain/src/ui/motion.tsx`, which is not touched here.

## Problem

All verified at `d6d0f8e6`.

**1. The wrapper defaults to an endless wait and keeps a dead prop.**

```tsx
// apps/captain/src/ui/AnimatedLogo.tsx:9-15 — current
export function AnimatedLogo({ size = 112, testID, active = true, mode = "wait", variant, label, onDone }: {
  size?: number; ring?: string; testID?: string; active?: boolean; mode?: "intro" | "wait";
  variant?: "save" | "fetch" | "done"; label?: string; onDone?: () => void;
}) {
  const image = useBrandSource();
  return <KitLogo size={size} mode={mode} active={active} testID={testID} label={label ?? "شعار كابتن التوصيل"} image={variant ? undefined : image}
    variant={variant} onDone={onDone} />;
}
```

- **The default is `mode = "wait"`**, the opposite of the kit's `intro`.
- **Today's calm card loops for ever.** «شغلك مرتب» is not a wait, yet it starts an endless loop on its first view (`Dashboard.tsx:468`, `<AnimatedLogo size={64} testID="today-logo" active={play} />`).
- **`ring` is declared and never used.** Two callers pass it for nothing:
  - `CaptainApp.tsx:2835`: `<AnimatedLogo size={110} ring={colors.accent} testID="animated-logo" />`
  - `PeerMotion.tsx:247`: `<AnimatedLogo size={56} ring={colors.accent} active={foreground} />`

**2. The splash hands over to the session check with a cut.**

```js
// apps/captain/app.config.js:91-97 — current
      [
        "expo-splash-screen",
        {
          backgroundColor: "#16483A",
          image: "./assets/captain-192.png",
          imageWidth: 92,
        },
      ],
```

The next frame draws `[colors.navy, colors.primary]` (navy `#08341D` in the default palette, `palettes.ts:40`) with a 110 px emblem starting from empty. It sits above the centre because the title and status line share its column:

```tsx
// apps/captain/src/ui/CaptainApp.tsx:2826-2845 — current
          <LinearGradient
            colors={[colors.navy, colors.primary]}
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 20,
            }}
          >
            <AnimatedLogo size={110} ring={colors.accent} testID="animated-logo" />
            <Text style={{ fontSize: 23, fontWeight: "700", color: "#fff" }}>
              كابتن التوصيل
            </Text>
            <Text
              testID="session-checking"
              style={{ color: colors.headerText }}
            >
              جارٍ التحقق من الجلسة…
            </Text>
          </LinearGradient>
```

- **The bike vanishes and comes back.** It disappears at the splash and reappears about 1.6 s later through the hand-over.
- **The screen's centre is not the window's centre.** The native splash centres the bike on the whole window. This screen sits inside the root `View`, which pads by the safe-area insets (`CaptainApp.tsx:2811-2814`, `paddingTop: insets.top`, `paddingBottom: insets.bottom`, `paddingLeft: insets.left`, `paddingRight: insets.right`). So its centre is lower or higher than the window's by `(insets.top - insets.bottom) / 2`, and sideways by `(insets.left - insets.right) / 2` in landscape. On a phone with a 47 dp status bar and a 34 dp home indicator that is 6.5 dp.
- **The background under the bike changes.** The splash is one solid colour. The gradient matches it only at its top edge; at the centre, behind the bike, it is already halfway to `primary` (`#0F4A2B`).
- **The wait then freezes.** The loop runs on the hidden emblem; 026 fixes that in the kit.

**3. The hub's store card and «تحديث التطبيق» replay the assembly on every visit.** Pages are recreated on each screen change, and these cards have no once-per-session gate:

```tsx
// CaptainApp.tsx:2210 — current
              <KitLogo size={64} image={brandSource} label={"شعار " + business} />
// CaptainApp.tsx:2443 — current
              <KitLogo size={56} image={brandSource} label={"شعار " + business} />
```

**4. The sign-in hero drifts ±6 px for ever while nothing is pending** (lines 84-105, an `Animated.loop` of two 1600 ms timings). That breaks the kit's rule that nothing loops unless it represents waiting (`motion.ts:1-3`).

```tsx
// apps/captain/src/ui/Login.tsx:84-105 — current
  useEffect(() => {
    if (!motion) {
      drive.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(drive, {
          toValue: 1,
          duration: 1600,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(drive, {
          toValue: 0,
          duration: 1600,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [drive, motion]);
```

**5. Two real waits rely on the wrapper's default.**

```tsx
// apps/captain/src/ui/StockHold.tsx:167 — current
          <AnimatedLogo size={44} testID="hold-logo" />
```

`PeerWaiting` (`PeerMotion.tsx:247`, above) is the other.

## Target

| What | Target | Source |
| --- | --- | --- |
| Wrapper | default `mode="intro"`; no `ring`; passes `intro` and `once` through | kit default |
| Splash | background `#08341D` (the default palette's `navy`), the bike 92 dp, centred | `palettes.ts:40` |
| Session check | `<AnimatedLogo size={92} mode="wait" intro={false} …>` **at the window's centre**, like the native splash: the logo and the lines under it move back by half the difference of the safe-area insets, `translateX (insets.right - insets.left) / 2` and `translateY (insets.bottom - insets.top) / 2`. The title and line sit 66 dp below the screen's centre, out of the logo's column. The splash's bike continues in place and breathes (026) | motion map §5, decision 2 |
| Session check background | solid `colors.navy`, the splash's own colour, instead of the `navy → primary` gradient, so nothing behind the bike changes at the hand-over (behind the insets, the root `View` is already `colors.navy` while it loads with no data, `CaptainApp.tsx:2809-2810`; while `model.gate === "checking"` it stays `colors.bg`, as today, which this plan does not change: report it if a device shows light strips at the edges) | continuity |
| Today's calm card | the wrapper's default `intro`: one assembly on the first view of the session (`active={play}` as today), then still. **No loop** | Dashboard `introPlayed` |
| Hub and update cards | `once="captain-card"`: the assembly plays once per session across both | 026 |
| Real waits | `PeerWaiting` and `StockHold` pass `mode="wait"` | — |
| Sign-in hero | still: the drift loop is removed | `motion.ts:1-3` |
| Reduced motion | still everywhere (the kit) | — |

## Repo conventions to follow

- **Captain kit imports:** the wrapper `./AnimatedLogo` for the app's own logo, and `KitLogo` (the raw kit) where an explicit `image` is given (`CaptainApp.tsx:67`, `:86`).
- **Source-pinned tests:** `apps/captain/tests/*.test.ts` (e.g. `shipping-motion.test.ts`).

## Steps

### A. Tests first

1. Create `apps/captain/tests/brand-launch.test.ts`:

   ```ts
   // The captain's launch carries one logo (plan 033, docs/motion-map.ar.md §5): the splash's bike continues in place at the
   // session check and breathes, the calm card assembles once without looping, the account cards assemble once a
   // session, the waits say so, and the sign-in hero does not drift.
   import assert from "node:assert/strict";
   import test from "node:test";
   import { readFileSync } from "node:fs";

   const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

   test("the wrapper assembles by default and passes intro and once through", () => {
     const logo = read("src/ui/AnimatedLogo.tsx");
     assert.match(logo, /mode = "intro"/);
     assert.doesNotMatch(logo, /ring\?: string/);
     assert.match(logo, /intro=\{intro\} once=\{once\}/);
   });

   test("the splash's bike continues at the session check", () => {
     assert.match(read("app.config.js"), /backgroundColor: "#08341D",\n\s*image: "\.\/assets\/captain-192\.png",\n\s*imageWidth: 92,/);
     const app = read("src/ui/CaptainApp.tsx");
     assert.match(app, /<AnimatedLogo size=\{92\} mode="wait" intro=\{false\} testID="animated-logo" \/>/);
     // Centred on the window like the native splash, not on the safe-area padded root, over the splash's solid navy.
     assert.equal((app.match(/transform: \[\{ translateX: \(insets\.right - insets\.left\) \/ 2 \}, \{ translateY: \(insets\.bottom - insets\.top\) \/ 2 \}\]/g) ?? []).length, 2);
     assert.doesNotMatch(app, /colors=\{\[colors\.navy, colors\.primary\]\}/);
     assert.doesNotMatch(app, /ring=\{colors\.accent\}/);
     assert.equal((app.match(/once="captain-card"/g) ?? []).length, 2);
   });

   test("only real waits loop, and the sign-in hero is still", () => {
     assert.match(read("src/ui/PeerMotion.tsx"), /<AnimatedLogo size=\{56\} mode="wait" active=\{foreground\} \/>/);
     assert.match(read("src/ui/StockHold.tsx"), /<AnimatedLogo size=\{44\} mode="wait" testID="hold-logo" \/>/);
     assert.doesNotMatch(read("src/ui/Login.tsx"), /Animated\.loop\(/);
   });
   ```

2. Run `cd apps/captain && node --experimental-strip-types --test tests/brand-launch.test.ts`. All three FAIL.

### B. `apps/captain/src/ui/AnimatedLogo.tsx`

3. Replace the whole file body from line 1 to the end with:

   ```tsx
   // The captain logo, animated from the shared NatureCare emblem, then handed over to the delivery-bike logo (or the
   // console's). It assembles once by default; `mode="wait"` keeps a calm loop (the bike breathes) while the app checks the
   // session or loads; `intro={false}` starts with the bike in place, for the screen right after the native splash; `once`
   // plays the assembly once per session for a place. `variant` (save | fetch | done) picks one of the short shipping
   // states drawn from the same emblem (no image hand-over). Static with reduced motion (the kit follows both the app and
   // the system setting).
   import React from "react";
   import { AnimatedLogo as KitLogo } from "@naturecare/ui";
   import { useBrandSource } from "../services/branding";

   export function AnimatedLogo({ size = 112, testID, active = true, mode = "intro", variant, label, onDone, intro, once }: {
     size?: number; testID?: string; active?: boolean; mode?: "intro" | "wait";
     variant?: "save" | "fetch" | "done"; label?: string; onDone?: () => void; intro?: boolean; once?: string;
   }) {
     const image = useBrandSource();
     return <KitLogo size={size} mode={mode} active={active} testID={testID} label={label ?? "شعار كابتن التوصيل"} image={variant ? undefined : image}
       variant={variant} onDone={onDone} intro={intro} once={once} />;
   }
   ```

### C. `apps/captain/app.config.js`

4. Line 94: replace `          backgroundColor: "#16483A",` with `          backgroundColor: "#08341D",`.
   - This is the default palette's `navy` (`src/ui/palettes.ts:40`), the first colour of the session check's gradient.
   - Search the file for any other `#16483A` (an Android adaptive icon background, for example) and leave those alone.

### D. `apps/captain/src/ui/CaptainApp.tsx`

5. Replace the block quoted in Problem 2 (lines 2826-2845) with:

   ```tsx
             <View
               style={{
                 flex: 1,
                 alignItems: "center",
                 justifyContent: "center",
                 backgroundColor: colors.navy,
               }}
             >
               {/* The splash's bike, the same size in the same place, now breathing while the session is checked. The native
                   splash centres it on the window; this screen sits inside the root's safe-area padding, so the logo and the
                   lines move back by half the difference of the insets. The background is the splash's solid navy. */}
               <View style={{ transform: [{ translateX: (insets.right - insets.left) / 2 }, { translateY: (insets.bottom - insets.top) / 2 }] }}>
                 <AnimatedLogo size={92} mode="wait" intro={false} testID="animated-logo" />
               </View>
               <View style={{ position: "absolute", left: 0, right: 0, top: "50%", marginTop: 66, alignItems: "center", gap: 8,
                 transform: [{ translateX: (insets.right - insets.left) / 2 }, { translateY: (insets.bottom - insets.top) / 2 }] }}>
                 <Text style={{ fontSize: 23, fontWeight: "700", color: "#fff" }}>
                   كابتن التوصيل
                 </Text>
                 <Text
                   testID="session-checking"
                   style={{ color: colors.headerText }}
                 >
                   جارٍ التحقق من الجلسة…
                 </Text>
               </View>
             </View>
   ```

   - `View` is already imported in `CaptainApp.tsx` (it is used throughout the file).
   - `insets` is the component's `useSafeAreaInsets()` (line 247), already used by the root `View` at lines 2811-2814.
   - `LinearGradient` stays imported: it is still used at line 3061.
   - Choice made (review of 18 December 2026): a solid `colors.navy` behind the bike, not the gradient, so the first JS frame equals the splash. The alternative, keeping the gradient, would match the splash only along its top edge.

6. Line 2210: replace `              <KitLogo size={64} image={brandSource} label={"شعار " + business} />` with
   `              <KitLogo size={64} image={brandSource} label={"شعار " + business} once="captain-card" />`.
7. Line 2443: replace `              <KitLogo size={56} image={brandSource} label={"شعار " + business} />` with
   `              <KitLogo size={56} image={brandSource} label={"شعار " + business} once="captain-card" />`.

### E. `apps/captain/src/ui/PeerMotion.tsx` and `StockHold.tsx`

8. `PeerMotion.tsx:247`: replace `      <AnimatedLogo size={56} ring={colors.accent} active={foreground} />` with `      <AnimatedLogo size={56} mode="wait" active={foreground} />`.
   - Then, in `PeerWaiting` (line 242), replace `  const { colors, s } = useTheme();` with `  const { s } = useTheme();`.
   - First check that `colors` is used nowhere else between lines 241 and the function's end. It is not at `d6d0f8e6`: lines 249-250 use `s` only.
9. `StockHold.tsx:167`: replace `          <AnimatedLogo size={44} testID="hold-logo" />` with `          <AnimatedLogo size={44} mode="wait" testID="hold-logo" />`.

### F. `apps/captain/src/ui/Login.tsx`

10. Delete the whole effect quoted in Problem 4 (lines 84-105).
    - `drive` stays at its initial 0 (`const drive = useAnimatedValue(0);`, line 40), so the hero's `translateX` interpolation at line 144 rests at 0.
    - After the deletion, run `npx tsc --noEmit -p .` and the linter.
    - If `Platform` or `Animated` is now unused in `Login.tsx`, remove it from its import. At `d6d0f8e6` both are still used elsewhere in the file (the shake), so most likely nothing changes.

### G. Check

11. `cd apps/captain && npm test && npx tsc --noEmit -p .`
12. If the browser test harness runs here, run `cd apps/captain && npm run test:browser`. It waits for `testID="animated-logo"` and `session-checking` and must still pass. The logo's size changed from 110 to 92; if an assertion pins 110, report it, do not loosen it silently.

## Boundaries

- Do NOT change `Dashboard.tsx` (its `active={play}` already limits the assembly to the first view; the default change removes the loop).
- Do NOT change `ShippingMotion.tsx`, `ExchangeTasks.tsx`, `ClubRewards.tsx`, `Finance.tsx` or `PlusMark.tsx`. They pass a variant or `active={false}`, or use the raw kit logo with its own mode.
- Do NOT change screen transitions (034).
- Do NOT change the palettes or the login layout beyond removing the loop.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the captain `npm test` and `tsc` pass; `grep -rn "ring={" apps/captain/src/ui | grep AnimatedLogo` prints nothing.
- **Feel check** (captain web build at 390 px, `npm run test:browser` screenshots, or Expo):
  - Cold start: the solid navy screen shows the bike in the middle of the window, already there, slowly breathing, with the two lines under it. No flower drawing from nothing.
  - Today with nothing to do: the flower assembles once, hands over to the bike and **stays still**.
  - «حسابي» → «الأقسام والإعدادات» → back → again: the store card's logo assembles the first time only. «تحديث التطبيق» then shows it in place.
  - A peer transfer wait and the stock hold check: the bike breathes for as long as the wait lasts.
  - Sign-in: the hero bike stays still while she types.
  - Reduced motion (the app's setting, then the system's): all still.
- **Device checks not run here**:
  - **Android cold start from the launcher** (needs a new build for the splash colour): the splash's green and the screen's green match across the whole screen. The bike stays the same size and place with no jump when the JS screen takes over, on a phone with a tall status bar and a gesture bar (the inset offset). Report the theme palettes (`#1B4258`, `#0F2A1C` navy) as a known mismatch for non-default themes.
  - **iPhone cold start** (notch and home indicator, the largest inset difference): the same. If the bike still jumps by a few points, report the measured offset; do not tune it by eye.
  - **Android mid-range**: the session check's breathe stays smooth while the JS thread is busy.
- **Done when**: the bike carries from the splash into the session check, nothing loops except real waits, and the account cards assemble once a session.
