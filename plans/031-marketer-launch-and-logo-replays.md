# 031 — The marketer's launch carries one logo from the splash, and the logo stops replaying on frequent screens

- **Status**: DONE
- **Commit**: —
- **Severity**: HIGH
- **Category**: 1. Purpose & frequency + 3. Physicality (continuity) + 7. Cohesion & tokens
- **Estimated scope**: 7 files.
  - `apps/marketer/src/live/App.tsx`: 1 line.
  - `apps/marketer/src/design/BrandLoading.tsx`: about 16 lines.
  - `apps/marketer/src/live/screens/ProductsHome.tsx`: about 6 lines.
  - `apps/marketer/src/live/storefront/TeamChat.tsx`: 1 line.
  - `scripts/build-marketer-web.cjs`: 4 lines.
  - Tests: `tests/marketer-web-domain.test.cjs` (about 6 lines) and a new `apps/marketer/tests/brand-launch.test.ts` (about 40 lines).
- **Tests first**: **yes, Probity**. `tests/marketer-web-domain.test.cjs` is under `tests/**`, so its new assertions must be written and seen failing first. The app test is in `apps/marketer/tests/`; write it red first too.
- **UI only**: yes. The web boot ships with the marketer web build; the app reaches the preview by OTA.

## Run order

- **After 026.** It uses `intro={false}` and the visible wait.
- It is independent of 029–030 (customer) and of 033–037.
- **Before 032.** Both edit marketer files but not the same ones. Run them one after the other in the marketer chain anyway, so the e2e run in 032 sees this launch.
- Earlier plans: 024 edited marketer offer parts, none of these files. 022 pinned `Cart.tsx`/`design/motion.ts`, which are untouched here.

## Problem

All verified at `d6d0f8e6`.

**1. Two copies of the loader, and the first is never seen.**

```tsx
// apps/marketer/src/live/App.tsx:807 — current
          {loaded || fontError ? <UpdateProvider production={server.production}><Home /><InstallInvite /><PushSheetHost /></UpdateProvider> : <BrandLoading />}
```

- Before the fonts load, a `BrandLoading` plays its intro behind the native splash, unseen.
- `Home` then returns another `BrandLoading` at a different tree position (`App.tsx:650`: `if (!authReady || !biometricReady) return <BrandLoading />;`). That remounts the logo and the intro starts again from nothing.

**2. The splash's logo is shown twice, with a blank frame between.** The splash is the bag on forest green (`app.json` expo-splash-screen, `marketer-splash.png`). The loader then starts the emblem empty and hands back to the same bag after about 1.6 s. On top of that, its wait loop is invisible (fixed in the kit by 026).

The loader's bag is also smaller and higher than the splash's, so even a loader that starts with the bag in place would jump:

- **Size.** The native splash draws the bag 156 dp wide (`apps/marketer/app.json:64`, `"imageWidth": 156`), and so does the web boot (`scripts/build-marketer-web.cjs:112`, `.nc-boot-mark{width:156px;height:156px`). The loader draws it at `size * 2` = 116 dp (`size = 58`, `BrandLoading.tsx:13`). None of the full-screen callers passes `size`.
- **Place.** The splash centres the bag on the window. The loader centres the bag **and its label** as one column (`styles.scene`, `gap: space.lg`), so the bag sits about 20 dp above the centre. At launch its box is also the window less the top inset (`TopInset`, `App.tsx:803`) and the bottom and side insets (`SafeAreaView edges={["left", "right", "bottom"]}`, `App.tsx:802`).

```tsx
// apps/marketer/src/design/BrandLoading.tsx:40-45 — current
  // The full-screen opening: the NatureCare emblem assembles (ring, flower, leaf) and hands over to the bag logo,
  // then waits calmly. Compact inline loaders keep the traced frame around the live (console-set) logo.
  if (!compact) return <View style={[styles.scene, onHero && styles.onHero]} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}>
    <AnimatedLogo size={size * 2} mode="wait" active={active} image={require("../../assets/marketer-mark.png")} label="شعار NatureCare للمسوّقات" />
    <Txt kind="body" tone={onHero ? "onHero" : "soft"}>{label}</Txt>
  </View>;
```

`BrandLoading` is also the route loader for lazy web chunks: `CartRoute.web.tsx:27`, `WalletRoute.web.tsx:23`, `AccountSettingsEntry.web.tsx:22`, `StudioEntry.web.tsx:28`, `SupervisorEntry.web.tsx:24`, `TelecomEntry.tsx:23` and `MonthlyActivityRoute.tsx:23`. Every one of them replays the 1.6 s assembly and then cuts.

**3. Each compact loader replays the logo's reveal on top of its looping trace.** One small spinner runs two motions, and a button's `loadingIcon` (`MonthlyActivity.tsx:41`) pops the logo again on every send:

```tsx
// BrandLoading.tsx:48 — current
      <LiveBrandMark size={size} animated />
```

**4. The products tab replays the brand reveal on every visit.** The band mounts conditionally (`{homeShown && …}`, `Shell.tsx:1306`):

```tsx
// apps/marketer/src/live/screens/ProductsHome.tsx:86 — current
            <LiveBrandMark size={32} animated />
```

So the 360 ms reveal and the gold halo play on every visit to «المنتجات» and on every Back to it, a frequent screen. The home header's mark is static (`Shell.tsx:1319`).

**5. An empty, settled conversation loops the `fetch` loader for ever** on the JS thread (`TeamMotion.tsx:21`, variant `fetch` for size 46):

```tsx
// apps/marketer/src/live/storefront/TeamChat.tsx:202 — current
          {!problem && <TeamBloom size={46} />}
```

That includes a loaded, empty conversation («ابدئي برسالة…», `page` set).

**6. The web boot splash runs on its own clock.**

```js
// scripts/build-marketer-web.cjs:110 — current (excerpt)
  + 'background:' + THEME + ';transition:opacity .28s cubic-bezier(.23,1,.32,1),visibility 0s linear .28s}'
// scripts/build-marketer-web.cjs:112 — current
  + '.nc-boot-mark{width:156px;height:156px;animation:nc-boot-in .62s cubic-bezier(.23,1,.32,1) both,nc-boot-breathe 2.4s cubic-bezier(.45,0,.55,1) .9s infinite}'
```

- It uses a private curve `.23,1,.32,1`, a 2.4 s breathe and a 280 ms exit.
- The kit uses `ease.out` `.16,1,.3,1`, `duration.breathe` 1600 each way on `inOut(sin)`, and `duration.exit` 200.
- So the page's first breath and the app's next one disagree.

## Target

| What | Target | Source |
| --- | --- | --- |
| Before the fonts | `null` (the native or web splash covers it); one loader instance after | — |
| Launch loader | `BrandLoading` full: `AnimatedLogo` with `intro={false}`, so the bag is in place at once and **breathes** (026's visible wait). No second assembly | motion map §4, decision 2 |
| Loader bag size and place | **156 dp**, the splash's and the web boot's size (`SPLASH_MARK`), centred on the window: the label sits absolutely below it (`top: "50%"`, `marginTop: 78 + space.lg`), out of its column, and the bag and label move back by half the difference of the safe-area insets, as the captain's session check does (plan 033). Choice made (review of 18 December 2026): the loader grows to 156 rather than shrinking the splash and the boot to 116, because the splash changes only with a new app build | `app.json` `imageWidth`, `.nc-boot-mark` |
| Route loaders | the same: the bag breathing, no replayed assembly | — |
| Compact loader | the live mark **still** inside the looping trace (one motion) | Emil frequency gate |
| Products band mark | the reveal plays once per session, then the mark is still | plan 013 pattern |
| Empty conversation | no loop once the conversation is read (`page`); the loader only while it opens | «لا تكرار إلا لما يمثل انتظاراً» |
| Web boot | enters over 280 ms on `cubic-bezier(.16,1,.3,1)`; breathes 3.2 s per cycle (1.6 s each way) on `cubic-bezier(.37,0,.63,1)` (sine in-out), scale 1.035, from 0.28 s; fades out over 200 ms on `cubic-bezier(.16,1,.3,1)` | `duration.enter`, `duration.breathe`, `ease.breathe`, `duration.exit`, `curve.out` |

## Repo conventions to follow

- **Once per session:** a module flag in a `useState` initialiser and an effect. `apps/captain/src/ui/Dashboard.tsx:44-45`, `:249-252`.
- **Marketer source pins:** `apps/marketer/tests/*.test.ts` read files under `src/` with `readFileSync` (e.g. `apple-shell.test.ts`, `kit-motion-tokens.test.ts`).
- **Boot CSS:** one-line strings in `scripts/build-marketer-web.cjs`. Edit substrings only.

## Steps

### A. Tests first (Probity guards `tests/**`)

1. `tests/marketer-web-domain.test.cjs`: directly after line 123

   ```js
     assert.match(page, /@media \(prefers-reduced-motion: ?reduce\)\{[^}]*#nc-boot/);
   ```

   insert

   ```js
     // The splash breathes on the kit's clock (plan 031): the mark eases in on ease.out, breathes 1.6 s each way on the sine
     // in-out, and the splash leaves on the exit token, so the app's own breath continues it.
     assert.match(page, /animation:nc-boot-in \.28s cubic-bezier\(\.16,1,\.3,1\) both,nc-boot-breathe 3\.2s cubic-bezier\(\.37,0,\.63,1\) \.28s infinite/);
     assert.match(page, /transition:opacity \.2s cubic-bezier\(\.16,1,\.3,1\),visibility 0s linear \.2s/);
     assert.doesNotMatch(page, /cubic-bezier\(\.23,1,\.32,1\)/);
   ```

2. Create `apps/marketer/tests/brand-launch.test.ts`:

   ```ts
   // The marketer's launch carries one logo (plan 031, docs/motion-map.ar.md §4): nothing behind the splash, the loader
   // continues the splash's bag (it breathes, no second assembly), compact loaders keep one motion, the products band's
   // reveal plays once a session, and a settled empty conversation does not loop.
   import assert from "node:assert/strict";
   import test from "node:test";
   import { readFileSync } from "node:fs";

   const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

   test("one loader after the splash, continuing its bag", () => {
     assert.match(read("live/App.tsx"), /<PushSheetHost \/><\/UpdateProvider> : null\}/);
     const loading = read("design/BrandLoading.tsx");
     assert.match(loading, /<AnimatedLogo size=\{SPLASH_MARK\} mode="wait" intro=\{false\} active=\{active\}/);
     assert.match(loading, /<LiveBrandMark size=\{size\} \/>/);
   });

   test("the loader's bag is the splash's: the same size, centred on the window, the label out of its column", () => {
     const loading = read("design/BrandLoading.tsx");
     const mark = Number(loading.match(/const SPLASH_MARK = (\d+);/)?.[1]);
     assert.equal(mark, 156);
     const splash = readFileSync(new URL("../app.json", import.meta.url), "utf8");
     assert.match(splash, new RegExp(`"imageWidth": ${mark},`), "the native splash's bag");
     const boot = readFileSync(new URL("../../../scripts/build-marketer-web.cjs", import.meta.url), "utf8");
     assert.match(boot, new RegExp(`\\.nc-boot-mark\\{width:${mark}px;height:${mark}px;`), "the web boot's bag");
     assert.match(loading, /below: \{ position: "absolute", left: space\.xl, right: space\.xl, top: "50%", marginTop: SPLASH_MARK \/ 2 \+ space\.lg, alignItems: "center" \}/);
     assert.match(loading, /transform: \[\{ translateX: \(insets\.right - insets\.left\) \/ 2 \}, \{ translateY: \(insets\.bottom - insets\.top\) \/ 2 \}\]/);
   });

   test("the products band reveals its mark once a session", () => {
     const band = read("live/screens/ProductsHome.tsx");
     assert.match(band, /let bandRevealed = false;/);
     assert.match(band, /<LiveBrandMark size=\{32\} animated=\{reveal\} \/>/);
   });

   test("a settled empty conversation shows no loader", () => {
     assert.match(read("live/storefront/TeamChat.tsx"), /\{!problem && !page && <TeamBloom size=\{46\} \/>\}/);
   });
   ```

3. Run `node --test tests/marketer-web-domain.test.cjs` from the repo root, then `cd apps/marketer && node --experimental-strip-types --test tests/brand-launch.test.ts`. The new assertions FAIL.

### B. `scripts/build-marketer-web.cjs`

4. Line 103-106 comment: replace `the iPhone startup image, so launch, page and app hand over without a flash. The mark eases in, then breathes, while a` with
   `the iPhone startup image, so launch, page and app hand over without a flash. The mark eases in, then breathes on the kit's clock (the app's loader continues the same breath, plan 031), while a`.
5. Line 110: replace `transition:opacity .28s cubic-bezier(.23,1,.32,1),visibility 0s linear .28s}` with `transition:opacity .2s cubic-bezier(.16,1,.3,1),visibility 0s linear .2s}`.
6. Line 112: replace `animation:nc-boot-in .62s cubic-bezier(.23,1,.32,1) both,nc-boot-breathe 2.4s cubic-bezier(.45,0,.55,1) .9s infinite}` with
   `animation:nc-boot-in .28s cubic-bezier(.16,1,.3,1) both,nc-boot-breathe 3.2s cubic-bezier(.37,0,.63,1) .28s infinite}`.
   Leave the keyframes (`nc-boot-breathe` at 50% `scale(1.035)`, the same as the kit's breath), the gold line and the slow sentence unchanged.

### C. `apps/marketer/src/live/App.tsx`

7. Line 807: in the line quoted in Problem 1, replace `<PushSheetHost /></UpdateProvider> : <BrandLoading />}` with `<PushSheetHost /></UpdateProvider> : null}`.
   - The native splash (`SplashScreen.hideAsync` waits for the fonts, lines 783-787) and the web boot splash cover this moment.
   - If `BrandLoading` is no longer used anywhere else in `App.tsx`, keep its import anyway: lines 650, 693 and 807 are the three uses, and 650 and 693 remain.

### D. `apps/marketer/src/design/BrandLoading.tsx`

Work from the bottom of the file up, so each line number below is still the one at `d6d0f8e6` when you reach it.

8. In `useStyles` (lines 58-63), directly after `  label: { flexShrink: 1 },` (line 62), insert:

   ```tsx
     below: { position: "absolute", left: space.xl, right: space.xl, top: "50%", marginTop: SPLASH_MARK / 2 + space.lg, alignItems: "center" },
     belowText: { textAlign: "center" },
   ```

9. Line 48: replace `      <LiveBrandMark size={size} animated />` with `      <LiveBrandMark size={size} />`.

10. Replace lines 39-45 (from `  const traced = useAnimatedProps(` to the full branch's closing `  </View>;`: the comment and the full branch quoted in Problem 2) with:

   ```tsx
     const traced = useAnimatedProps(() => ({ strokeDashoffset: -progress.get() * perimeter }));
     const insets = useSafeAreaInsets();
     // The window's centre, where the splash drew the bag: the loader's box is the window less the safe-area insets at
     // launch, so the bag and the label move back by half their difference (as the captain's session check, plan 033).
     const centre = { transform: [{ translateX: (insets.right - insets.left) / 2 }, { translateY: (insets.bottom - insets.top) / 2 }] };
     // The full-screen loader continues the splash: the bag is already in place at the splash's size and breathes while she
     // waits (no second assembly: docs/motion-map.ar.md §4). The label sits below it, out of its column, so the bag stays
     // centred. Compact inline loaders keep the traced frame around the live (console-set) logo, which stays still so the
     // frame's trace is the one motion.
     if (!compact) return <View style={[styles.scene, onHero && styles.onHero]} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}>
       <View style={centre}>
         <AnimatedLogo size={SPLASH_MARK} mode="wait" intro={false} active={active} image={require("../../assets/marketer-mark.png")} label="شعار NatureCare للمسوّقات" />
       </View>
       <View style={[styles.below, centre]}>
         <Txt kind="body" tone={onHero ? "onHero" : "soft"} style={styles.belowText}>{label}</Txt>
       </View>
     </View>;
   ```

   - The hook sits before the early return, so the hook order is the same in both branches.
   - The full branch no longer reads `size`: no full-screen caller passes one (check with `grep -rn "<BrandLoading" apps/marketer/src | grep -v compact`: none of the lines it prints has `size=`). Compact loaders still use it.
   - On a route loader inside the shell (cart, wallet, telecom…), the inset offset is a few dp off the content's own centre; that is accepted, as the launch is the moment that must match the splash.

11. Directly after line 10 (`import { motionDuration, useReducedMotionSetting } from "./motion";`), insert:

   ```tsx
   import { useSafeAreaInsets } from "react-native-safe-area-context";

   /** The bag's size on the native splash (app.json `imageWidth`) and the web boot (`.nc-boot-mark`): the full-screen loader
    *  continues it at the same size and place. */
   const SPLASH_MARK = 156;
   ```

   `KitBridge.tsx:13` imports `useSafeAreaInsets` the same way. Every `BrandLoading` renders inside `App.tsx`'s `SafeAreaProvider` (line 801).

### E. `apps/marketer/src/live/screens/ProductsHome.tsx`

12. Directly before `export function ProductsBand(` (line 60), insert:

    ```tsx
    // The band's brand mark reveals itself on the first visit of the session only; later visits and every Back to the tab
    // show it in place (the band mounts on each visit: Shell's homeShown).
    let bandRevealed = false;

    ```

13. Directly after `  const animated = useIconStyle() === "animated";` (line 75), insert:

    ```tsx
      const [reveal] = useState(() => !bandRevealed);
      useEffect(() => { bandRevealed = true; }, []);
    ```

14. Line 86: replace `            <LiveBrandMark size={32} animated />` with `            <LiveBrandMark size={32} animated={reveal} />`.

### F. `apps/marketer/src/live/storefront/TeamChat.tsx`

15. Line 202: replace `          {!problem && <TeamBloom size={46} />}` with `          {!problem && !page && <TeamBloom size={46} />}`.
    - `page` is the loaded conversation; the sentence on line 203 already reads it.
    - Before `page` is set, the loader shows «جارٍ فتح المحادثة…». After it, only the sentence shows.

### G. Check

16. Re-run both test files of step 3: they pass. Then run:
    - `cd apps/marketer && npm test`
    - `cd apps/marketer && npx tsc --noEmit -p .`
    - `node --test tests/marketer-web-domain.test.cjs tests/marketer-web-boot.test.cjs` from the root

## Boundaries

- Do NOT change `AnimatedLogo` (026/027), `BrandMark.tsx`, `LiveBrandMark`, `TeamMotion.tsx`, `Shell.tsx` or `layerMotion.ts`.
- Do NOT change `app.json`'s splash. Do NOT use `SplashScreen.setOptions` (its fade on expo-splash-screen 58 is not verified here).
- Do NOT wire the console-set occasion logo into `BrandLoading`. That is listed as later in the motion map §8.
- Keep the web boot's reduced-motion rules and its keyframes as they are.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the four commands of step 16 exit 0.
- **Feel check** (web build, `npm run build` then the marketer web at 390 px; and Expo Go or a preview build if at hand):
  - Cold load on the web: the bag eases in on forest green and breathes. The page fades out in 200 ms onto the ivory loader whose bag is **already there**, at the same 156 px and in the same place, breathing at the same pace.
  - There is no empty frame, and no assembly.
  - Open the cart and the wallet on the web: their chunk loader shows the breathing bag, not a ring drawing a fragment.
  - «المنتجات» → another tab → «المنتجات» ×3: the band's mark reveals on the first visit only.
  - A button that sends (monthly activity): the small spinner's frame traces round and the mark inside stays still.
  - Team chat with no messages: the sentence only. While opening: the small loader.
  - Reduced motion (system and the app's setting): everything still. The web boot is removed at once.
- **Device checks not run here**:
  - Android and iPhone cold start: the splash's bag and the loader's bag do not jump in size or position (both 156 dp, both on the window's centre; the background changes from forest green to ivory, as today). If `marketer-splash.png` (1024 px) and `marketer-mark.png` (256 px) frame the bag differently inside their squares, the bag can still step a little: report the measured step, do not tune it by eye.
  - The installed PWA launched from the home-screen icon on iPhone (startup image) and Android.
- **Done when**: the launch shows one bag that keeps breathing into the app, no loader replays the assembly, and no settled screen loops.
