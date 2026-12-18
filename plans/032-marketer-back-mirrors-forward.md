# 032 — In the marketer app, Back always comes from the right: to a tab, out of the team space, and inside a member's file

- **Status**: DONE
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 3. Physicality (spatial consistency) + 6. Accessibility (reduced motion kept)
- **Estimated scope**: 6 files.
  - `apps/marketer/src/live/layerMotion.ts`: about 12 lines.
  - `apps/marketer/src/live/TabPane.tsx`: 1 line.
  - `apps/marketer/src/live/storefront/useTeamFlip.ts`: about 24 lines.
  - `apps/marketer/src/live/Shell.tsx`: about 10 lines.
  - `apps/marketer/src/live/supervisor/MemberScreen.tsx`: about 12 lines.
  - `apps/marketer/tests/apple-shell.test.ts`: about 25 lines.
- **Tests first**: yes, in `apps/marketer/tests/`. Probity does not guard it, but write the tests red first.
- **UI only**: yes. It reaches the preview by OTA.

## Run order

- **After 028**, which adds the kit kind `leanBack`.
- **After 031** in the marketer chain. They share no file, but run them one after the other.
- No earlier plan edits these files. 024 touched marketer offer parts only.
- Find anchors by quoted text. If one does not match, STOP and report.

## Problem

All verified at `d6d0f8e6`.

**1. In her default «تلاشي» (and in «صعود» and «توسّع»), Back to a tab is a plain fade with no direction.**

```ts
// apps/marketer/src/live/layerMotion.ts:77-82 — current
export function paneEntrance(mode: LayerMode, move: LayerMove): PaneEntrance | null {
  if (move.system) return null;
  if (move.dir === "back") return mode === "slide" ? "back" : "fade";
  if (move.dir === "forward") return mode === "slide" ? "forward" : mode === "lift" ? "rise" : mode === "expand" ? "expand" : "fade";
  return "fade";
}
```

`paneUncovered` turns that `fade` into `reveal`. The screen leaving over the tab leans left (`leanBack` exit, `layerMotion.ts:71`), and a Back that lands on a layer leans in from the right (`layerEntrance`: `{ kind: "leanBack", duration: 220, delay: LEAN_WAIT }`, line 59). So the same Back mirrors when it lands on a layer and not when it lands on a tab.

**2. Leaving the team space outside the flip mode is a cut.** Opening the team space slides it in from the left:

```tsx
// apps/marketer/src/live/Shell.tsx:1288-1289 — current
      {inTeam && <Animated.View style={[styles.flex, flip && face]}>
      <ScreenTransition kind="forward" initial={!flip} style={{ backgroundColor: color.ivory }}>
```

`closeTeam` (`Shell.tsx:198-201`) then unmounts it with no exit. The shop's root drops `display: none` with no entrance, and its `TabPane`s keep `shown` true, so they play nothing:

```tsx
// Shell.tsx:1303 — current (excerpt)
      <Animated.View ref={rootView} accessibilityElementsHidden={inTeam} importantForAccessibility={inTeam ? "no-hide-descendants" : "auto"} collapsable={false} style={[{ flex: 1, backgroundColor: color.ivory }, Platform.OS === "web" && styles.webClip, flip && face, inTeam && { display: "none" }]}
```

Forward slides, and Back does not mirror it.

`closeTeam` is not only her Back, though. The same callback also closes the team space on the way to something else, which then plays its own entrance:

```tsx
// Shell.tsx:198-201 — current
  const closeTeam = useCallback(() => {
    setTeamRequested(false);
    void reload({ keepSnapshot: true, background: true }).catch(() => {});
  }, [reload]);
// Shell.tsx:1291 — current
          destination: typeof teamRequested === "object" ? teamRequested : undefined, close: closeTeam, onInvalid: closeTeam, newOrder: () => { closeTeam(); newOrder(); },
// Shell.tsx:1294-1298 — current
            pickups: () => { closeTeam(); void run(async () => { await openWallet("pickups"); }); },
            shop: personalShop && !personalMarketer ? () => { closeTeam(); push({ k: "personalShop" }); } : undefined,
            invest: teamInvestOpen ? () => { closeTeam(); openInvestFromHome(); } : undefined,
          },
          openRewards: () => { closeTeam(); openProgrammeFromHome({ tab: "rewards", section: "store" }); },
```

Only `controls.close` is a Back. `SupervisorApp` (`apps/marketer/src/live/supervisor/SupervisorApp.tsx`) calls it from the hardware Back (line 61), «العودة للمتجر» (lines 65 and 246), the «المتجر» action (line 311) and the end of its Back chain (line 195). So the return must play for `close` only, never for `newOrder`, `walletLinks`, `openRewards`, `onInvalid`, `logout` or the activity path (`Shell.tsx:1284`), which call `closeTeam()` or `setTeamRequested(false)` directly.

**3. Inside a member's file, Back is a cut.** An order or a panel slides in (`kind="forward"`). `returnFromPanel` clears it, and the view underneath shows again by switching `display` back to `flex`, with an unchanged key, so it plays no `back` entrance:

```tsx
// apps/marketer/src/live/supervisor/MemberScreen.tsx:202-203 — current
      {hasHistory && panel && <View style={{ flex: 1, display: orderId ? "none" : "flex" }}>
        <ScreenTransition kind="forward" transitionKey={panel}>
// MemberScreen.tsx:215 — current
      <View style={{ flex: 1, display: nested && hasHistory ? "none" : "flex" }}>
```

The member file's `View` closes at line 454, in this unique tail:

```tsx
// MemberScreen.tsx:453-456 — current
      </ScrollView>
      </View>
    </View>
  );
```

## Target

| What | Target | Source |
| --- | --- | --- |
| Back to a tab in «تلاشي», «صعود» or «توسّع» | `leanBack`: from the right, `translateX +12 → 0`, from opacity 0, **220 ms** (the layer lean's length), after the exit wait (`exitWait`: 88 ms in «تلاشي», 128 ms otherwise) | `layerEntrance` back lean; 028 `leanBack` |
| Back to a tab in «انزلاق» | unchanged: `back` 240 | — |
| Tab switch | unchanged: `fade` 180 | animate-expo: tabs never slide |
| Closing the team space as a Back (`controls.close` only), not flipped | the shop comes back from the right: native `translateX 28 → 0` with opacity 0 → 1; web opacity only (a transform on the root would trap the fixed bars); `duration.screen` 320, kit `ease.out` | kit `ScreenTransition` `back` |
| Closing the team space to open something (`newOrder`, `walletLinks`, `openRewards`, `onInvalid`, `logout`, the activity path) | unchanged: no return; what opens plays its own entrance | — |
| Flip mode | unchanged (`useTeamFlip`) | — |
| Member's file | closing an order or a panel replays a `back` entrance on the view uncovered (the panel, or the file) | — |
| Reduced motion | nothing moves (the app's setting and the system's) | — |

## Repo conventions to follow

- `layerMotion.ts` is pure, with no React Native import, and is pinned by `apps/marketer/tests/apple-shell.test.ts`.
- `TabPane` reads `enter`/`delay` once per showing.
- Reanimated in the app uses `useReducedMotionSetting` from `design/motion`. The kit's curves come from `@naturecare/ui/src/curves` (`EASE_OUT` = kit `ease.out`), the kit's durations from `@naturecare/ui/src/motion`.
- The derived-state idiom (`if (seen !== x) setSeen(...)`) appears, for example, in `apps/captain/src/ui/CaptainApp.tsx:395-403`.

## Steps

### A. Tests first

1. `apps/marketer/tests/apple-shell.test.ts`:
   - Line 123: replace `  assert.equal(paneEntrance("fade", { dir: "back", system: false }), "fade");` with `  assert.equal(paneEntrance("fade", { dir: "back", system: false }), "leanBack", "Back comes from the right in every mode");`.
   - Directly after line 124 (`  assert.equal(paneEntrance("fade", { dir: "tab", system: false }), "fade");`), insert:

     ```ts
       assert.equal(paneEntrance("lift", { dir: "back", system: false }), "leanBack");
       assert.equal(paneEntrance("expand", { dir: "back", system: false }), "leanBack");
       assert.match(pane, /kind === "leanBack" \? 220 : 240/, "the back lean takes the layer lean's 220 ms");
     ```

     Move the `const pane = read("live/TabPane.tsx");` line (line 126) above these three lines, so `pane` is defined before it is used.
   - Line 6: add `teamReturns` to the `../src/live/layerMotion.ts` import, after `paneUncovered`.
   - Line 144: replace `{ kind: "reveal", delay: 88 }, "from nothing, not from 30 % as after a tab switch");` with `{ kind: "leanBack", delay: 88 }, "from the right and from nothing, not from 30 % as after a tab switch");`.
   - Lines 146-147: replace `assert.deepEqual(paneUncovered("lift", back), { kind: "reveal", delay: 128 });` with `assert.deepEqual(paneUncovered("lift", back), { kind: "leanBack", delay: 128 });`, and the same for `"expand"`.
   - Append at the end of the file:

     ```ts
     test("only her Back out of the team space plays the shop's return", () => {
       const closed = { closed: true, back: true, flip: false, reduced: false };
       assert.equal(teamReturns(closed), true, "controls.close: the shop comes back from the right");
       assert.equal(teamReturns({ ...closed, back: false }), false, "newOrder, walletLinks, openRewards, onInvalid: no return");
       assert.equal(teamReturns({ ...closed, flip: true }), false, "the flip mode keeps its own turn");
       assert.equal(teamReturns({ ...closed, reduced: true }), false);
       assert.equal(teamReturns({ ...closed, closed: false }), false, "opening the team space");
       const shell = read("live/Shell.tsx");
       assert.match(shell, /const closeTeamBack = useCallback\(\(\) => closeTeam\(\{ back: true \}\), \[closeTeam\]\);/);
       assert.equal(shell.split("closeTeam({ back: true })").length - 1, 1, "close is the only Back");
       assert.match(shell, /close: closeTeamBack, onInvalid: closeTeam, newOrder: \(\) => \{ closeTeam\(\); newOrder\(\); \},/);
       assert.match(shell, /pickups: \(\) => \{ closeTeam\(\); void run/);
       assert.match(shell, /\? \(\) => \{ closeTeam\(\); push\(\{ k: "personalShop" \}\); \}/);
       assert.match(shell, /\? \(\) => \{ closeTeam\(\); openInvestFromHome\(\); \}/);
       assert.match(shell, /openRewards: \(\) => \{ closeTeam\(\); openProgrammeFromHome/);
     });

     test("leaving the team space and closing a member's panel come back from the right", () => {
       const flip = read("live/storefront/useTeamFlip.ts");
       assert.match(flip, /export function useTeamReturn\(flip: boolean, team: boolean, asBack: \{ current: boolean \}\)/);
       assert.match(flip, /teamReturns\(\{ closed, back: asBack\.current, flip, reduced \}\)/);
       assert.match(flip, /withTiming\(0, \{ easing: KIT_EASE_OUT, duration: duration\.screen \}\)/);
       assert.match(read("live/Shell.tsx"), /const teamReturn = useTeamReturn\(flip, inTeam, teamBack\);/);
       assert.match(read("live/Shell.tsx"), /flip && face, !flip && teamReturn, inTeam && \{ display: "none" \}/);
       const member = read("live/supervisor/MemberScreen.tsx");
       assert.match(member, /<ScreenTransition kind=\{nest\.closed \? "back" : "forward"\} transitionKey=\{nest\.closed \? `\$\{panel\}:\$\{nest\.back\}` : panel\}>/);
       assert.match(member, /<ScreenTransition kind="back" transitionKey=\{nest\.back\} initial=\{false\} style=\{\{ display: nested && hasHistory \? "none" : "flex" \}\}>/);
     });
     ```

2. Run `cd apps/marketer && node --experimental-strip-types --test tests/apple-shell.test.ts`. It FAILS: first on the missing `teamReturns` export, then, once step 5a is in, on the changed and new assertions.

### B. `apps/marketer/src/live/layerMotion.ts`

3. Line 31: replace `export type PaneEntrance = "forward" | "back" | "rise" | "expand" | "fade" | "reveal";` with
   `export type PaneEntrance = "forward" | "back" | "rise" | "expand" | "fade" | "reveal" | "leanBack";`.
4. Line 79: replace `  if (move.dir === "back") return mode === "slide" ? "back" : "fade";` with
   `  if (move.dir === "back") return mode === "slide" ? "back" : "leanBack";`.
5. Lines 75-76, the comment above `paneEntrance`. Replace `/** The entrance of a tab's screen as it shows again: a fade from another tab, Back from the right, deeper from the left` with
   `/** The entrance of a tab's screen as it shows again: a fade from another tab, Back from the right in every mode (a slide in «انزلاق», the layer's 12 px lean otherwise), deeper from the left`.

5a. Append at the end of the file:

   ```ts

   /** Whether the shop plays its return from the right as the team space closes (plan 032): only when she closed it as a Back
    *  (`controls.close`: its Back control, «العودة للمتجر», the hardware Back), outside the flip mode, with motion allowed. A
    *  close on the way to something else (a new order, the wallet, rewards, sign-out) leaves the motion to what opens. */
   export function teamReturns(move: { closed: boolean; back: boolean; flip: boolean; reduced: boolean }): boolean {
     return move.closed && move.back && !move.flip && !move.reduced;
   }
   ```

`paneUncovered` needs no change: it maps only `fade` to `reveal`, and `leanBack` already starts from nothing.

### C. `apps/marketer/src/live/TabPane.tsx`

6. Line 29: replace `    duration={!kind ? 0 : kind === "fade" || kind === "reveal" ? 180 : 240}>{children}</ScreenTransition>;` with
   `    duration={!kind ? 0 : kind === "fade" || kind === "reveal" ? 180 : kind === "leanBack" ? 220 : 240}>{children}</ScreenTransition>;`.

### D. `apps/marketer/src/live/storefront/useTeamFlip.ts`

7. Directly after line 5 (`import { secondTap } from "./teamAccess";`), insert:

   ```ts
   import { Platform } from "react-native";
   import { EASE_OUT as KIT_EASE_OUT } from "@naturecare/ui/src/curves";
   import { duration } from "@naturecare/ui/src/motion";
   import { teamReturns } from "../layerMotion";
   ```

   Line 2 already imports `AppState` from `react-native`. Merge the two `react-native` imports into `import { AppState, Platform } from "react-native";` and drop the separate line.

8. Append at the end of the file:

   ```ts

   // Leaving the team space as a Back without the flip: the shop comes back from the right (Back, in right-to-left), as a
   // screen returning in the kit does (ScreenTransition "back": 28 px over duration.screen on ease.out). `asBack` is set by
   // Shell's closeTeam({ back: true }) (controls.close) and read once here. In the browser only its opacity moves: a
   // transform on the shop's root would become the containing block of its fixed bars.
   export function useTeamReturn(flip: boolean, team: boolean, asBack: { current: boolean }) {
     const reduced = useReducedMotionSetting();
     const back = useSharedValue(0);
     const previous = useRef(team);
     useLayoutEffect(() => {
       const closed = previous.current && !team;
       previous.current = team;
       const plays = teamReturns({ closed, back: asBack.current, flip, reduced });
       asBack.current = false;
       if (!plays) { back.set(0); return; }
       back.set(1);
       back.set(withTiming(0, { easing: KIT_EASE_OUT, duration: duration.screen }));
     }, [flip, team, back, reduced, asBack]);
     const web = Platform.OS === "web";
     return useAnimatedStyle(() => web ? { opacity: 1 - back.get() } : { opacity: 1 - back.get(), transform: [{ translateX: 28 * back.get() }] });
   }
   ```

### E. `apps/marketer/src/live/Shell.tsx`

9. Line 65: replace `import { useTeamFlip, useTeamTap } from "./storefront/useTeamFlip";` with `import { useTeamFlip, useTeamReturn, useTeamTap } from "./storefront/useTeamFlip";`.
9a. Lines 198-201 (`closeTeam`, quoted in Problem 2): replace them with

    ```tsx
      // Only her own Back out of the team space (controls.close) plays the shop's return from the right (plan 032). A close
      // on the way to something else (a new order, the wallet, rewards) leaves the motion to what opens.
      const teamBack = useRef(false);
      const closeTeam = useCallback((options?: { back?: boolean }) => {
        teamBack.current = options?.back === true;
        setTeamRequested(false);
        void reload({ keepSnapshot: true, background: true }).catch(() => {});
      }, [reload]);
      const closeTeamBack = useCallback(() => closeTeam({ back: true }), [closeTeam]);
    ```

    `closeTeamBack` is stable, so `SupervisorApp`'s Back listener (its effect depends on `close`, line 63) is not re-registered on every render.
9b. In line 1291 (quoted in Problem 2), replace `close: closeTeam, onInvalid: closeTeam,` with `close: closeTeamBack, onInvalid: closeTeam,`. Leave `newOrder`, `walletLinks`, `openRewards`, `logout` and the activity path (line 1284) as they are: they call `closeTeam()` with no option, or `setTeamRequested(false)`, so they play no return.
10. Directly after line 1050 (`  const face = useTeamFlip(flip, inTeam);`), insert `  const teamReturn = useTeamReturn(flip, inTeam, teamBack);`.
11. In line 1303 (quoted in Problem 2), replace `flip && face, inTeam && { display: "none" }]}` with `flip && face, !flip && teamReturn, inTeam && { display: "none" }]}`.

### F. `apps/marketer/src/live/supervisor/MemberScreen.tsx`

12. Directly after the line `  const nested = !!(panel || orderId);` (line 56), insert:

    ```tsx
      // Which way the last move inside her file went: closing an order or a panel is a step back, so the view it uncovers
      // (the panel, or the file) comes in from the right, as the order and the panel came in from the left.
      const [nest, setNest] = useState({ panel, orderId, back: 0, closed: false });
      if (nest.panel !== panel || nest.orderId !== orderId) {
        const closed = (!!nest.orderId && !orderId) || (!!nest.panel && !panel);
        setNest({ panel, orderId, back: closed ? nest.back + 1 : nest.back, closed });
      }
    ```

13. Line 203: replace `        <ScreenTransition kind="forward" transitionKey={panel}>` with
    ``        <ScreenTransition kind={nest.closed ? "back" : "forward"} transitionKey={nest.closed ? `${panel}:${nest.back}` : panel}>``.
14. Line 215: replace `      <View style={{ flex: 1, display: nested && hasHistory ? "none" : "flex" }}>` with
    `      <ScreenTransition kind="back" transitionKey={nest.back} initial={false} style={{ display: nested && hasHistory ? "none" : "flex" }}>`.
15. In the tail quoted in Problem 3, replace

    ```tsx
          </ScrollView>
          </View>
        </View>
      );
    ```

    with

    ```tsx
          </ScrollView>
          </ScreenTransition>
        </View>
      );
    ```

### G. Check

16. `cd apps/marketer && npm test && npx tsc --noEmit -p .`
17. If the browser is available, run `node apps/marketer/tests/e2e/apple-shell.cjs` with and without `REDUCED_MOTION=1`. The checks at 381 and 404 must still hold. Line 22's «انزلاق RTL» journey must be unchanged.

## Boundaries

- Do NOT change `layerEntrance`, `layerExit`, `exitWait`, `LEAN_WAIT`, `OVER_TAB_FROM`, the layer stack or `useTeamFlip`.
- Do NOT add exits to the supervisor's records or to `FollowOrder` (motion map §8, later).
- Do NOT retime the marketer's own `EASE_OUT` (0.23 …) anywhere. That alignment is separate (motion map §8).
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the marketer `npm test` and `tsc` pass.
- **Feel check** (marketer web 390 px; then a preview build):
  - With «حركة التنقل» = «تلاشي»:
    - open a product from «الرئيسية», then press Back. The product leans out to the left, then the home tab leans in **from the right** 12 px.
    - Do the same with «صعود» and «توسّع».
    - With «انزلاق», nothing changes.
  - Switch tabs from the bar: still a plain fade.
  - Supervisor: open the team space (it slides in from the left), close it with «العودة للمتجر» (and again with the hardware Back), and the shop comes back **from the right** on the phone and fades on the web. In flip mode the flip is unchanged.
  - From the team space, start a new order, open «الاستلامات» from the wallet links, and open the rewards: none plays the shop's return; only what opens moves.
  - A member's file → «طلباتها» → an order → Back: the orders list comes in from the right. Back again: the file comes in from the right. Repeat quickly three times: nothing doubles.
  - Reduced motion (the app's setting, then the system's): no movement anywhere.
- **Device checks not run here**:
  - Android: the hardware Back on a member's panel lands with the same `back` entrance (via `useWebBack`/BackHandler).
  - iPhone PWA: the edge swipe (`move.system`) still plays nothing of ours.
- **Done when**: every Back in these three places comes from the right, a close of the team space that opens something else plays no return, and tab switches still never slide.
