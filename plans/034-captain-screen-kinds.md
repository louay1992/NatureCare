# 034 — The captain's screens: tabs never slide wherever they are opened from, every Back comes from the right, and Back on the kit's clock

- **Status**: TODO
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 3. Physicality (spatial consistency) + 1. Frequency + 7. Tokens
- **Estimated scope**: 3 files.
  - `apps/captain/src/ui/CaptainApp.tsx`: about 10 lines.
  - `apps/captain/src/ui/primitives.tsx`: 1 line.
  - New `apps/captain/tests/screen-motion.test.ts`: about 50 lines.
- **Tests first**: yes, in `apps/captain/tests/`. Probity does not guard it, but write the tests red first.
- **UI only**: yes. It reaches the preview by OTA.

## Run order

- **After 033** (the same `CaptainApp.tsx`, different lines). Re-find the anchors below by their quoted text after 033.
- Independent of the kit plans: the captain's screen `Motion` is its own (`primitives.tsx:637-715`).

## Problem

All verified at `d6d0f8e6`.

**1. Every `navigate` defaults to `forward`, and an explicit kind beats the depth rule.** So reaching a bar destination from anywhere but the bar slides like a push:

```tsx
// apps/captain/src/ui/CaptainApp.tsx:297 — current
  const pendingTransition = useRef<{ from: Screen; to: Screen; kind: ScreenMotionKind } | null>(null);
// CaptainApp.tsx:300 — current
  const setScreen = useCallback((to: Screen, kind: ScreenMotionKind = "forward") => {
// CaptainApp.tsx:399-401 — current
    const kind = request?.from === seen.screen && request.to === screen
      ? request.kind
      : d(screen) > d(seen.screen) ? "forward" : d(screen) < d(seen.screen) ? "back" : "fade";
// CaptainApp.tsx:652 — current
  const go = (to: Screen, kind: ScreenMotionKind) => {
// CaptainApp.tsx:681 — current
  const navigate = (to: Screen, kind: ScreenMotionKind = "forward") => {
```

These callers all slide forward to a tab destination (`screenDepth` 0, `CaptainApp.tsx:3377-3382`), while the bar indicator springs at the same time:

- Today's shortcuts: `navigate("orders")` (lines 1548 and 1558), `navigate("account")` (1560) and `navigate("stock")` (1562).
- The hub's rows: `onPress={() => navigate(id as Screen)}` (line 2222).
- The «+» tab: `onPress={() => navigate("sale")}` (line 3142).

From the bar itself the same destinations fade (`navigate(id, "fade")`, line 3151).

**2. «حوافز التوصيل» goes back with a forward slide.** Four paths do it:

```tsx
// CaptainApp.tsx:798-800 — current (Android Back)
      if (screen === "incentives") {
        setScreen(incentiveBack);
        return true;
// CaptainApp.tsx:2100 and :2129 — current (twice)
          onBack={() => navigate(incentiveBack)}
// CaptainApp.tsx:2118 — current
          onBack={() => navigate("incentives")}
```

**3. Back runs on literals.** It is shorter and nearer than forward, with no token:

```tsx
// apps/captain/src/ui/primitives.tsx:638-642 — current
const screenMotion = {
  fade: { duration: motionDuration.feedback, distance: 0, opacity: 0.94 },
  forward: { duration: motionDuration.enter, distance: -28, opacity: 0.88 },
  back: { duration: 220, distance: 22, opacity: 0.91 },
} satisfies Record<ScreenMotionKind, { duration: number; distance: number; opacity: number }>;
```

## Target

| What | Target | Source |
| --- | --- | --- |
| Kind with no explicit request | a bar destination (`screenDepth` 0) → `fade`; otherwise shallower → `back`, and anything else (deeper **or the same depth**) → `forward`, so a push between two screens at one depth (for example «الأمان والتحديثات» → «تفضيلات الكابتن», both depth 2) still slides forward as it does today | animate-expo: tabs never slide |
| Explicit kinds | `navigateBack(…)` / `setScreen(…, "back")` → `back`; the bar's `"fade"` stays | — |
| Defaults | `setScreen`, `go`, `navigate`: `kind` optional, no default | — |
| Incentives Back | `back` on all four paths | RTL: Back from the right |
| Back values | `{ duration: motionDuration.enter (280), distance: 28, opacity: 0.88 }`, the mirror of forward | `duration.enter`; `tests/browser.cjs:919` keeps content ≥ 0.87 |
| Exit | none (decision kept): the entering screen starts at 0.88+ opacity, so the old one is covered at once; the browser test pins it (`tests/browser.cjs:919`) | motion map §5 |
| Reduced motion | unchanged: immediate (`tests/browser.cjs:968`) | — |

## Repo conventions to follow

- **Explicit Back:** `navigateBack` (`CaptainApp.tsx:690`, `const navigateBack = (to: Screen) => navigate(to, "back");`).
- **Captain source pins:** `apps/captain/tests/*.test.ts`. The browser journey is `apps/captain/tests/browser.cjs` (`npm run test:browser`).

## Steps

### A. Tests first

1. Create `apps/captain/tests/screen-motion.test.ts`:

   ```ts
   // The captain's screen moves (plan 034, docs/motion-map.ar.md §5): a bar destination fades wherever it is opened from,
   // every Back comes from the right, and Back mirrors forward on the kit's clock.
   import assert from "node:assert/strict";
   import test from "node:test";
   import { readFileSync } from "node:fs";

   const read = (file: string) => readFileSync(new URL(`../src/ui/${file}`, import.meta.url), "utf8");

   test("no navigation defaults to forward; a bar destination fades", () => {
     const app = read("CaptainApp.tsx");
     assert.doesNotMatch(app, /kind: ScreenMotionKind = "forward"/);
     assert.match(app, /: d\(screen\) === 0 \? "fade" : d\(screen\) < d\(seen\.screen\) \? "back" : "forward";/);
   });

   test("the implicit rule: bar destinations fade, shallower comes back, the rest (same depth included) pushes forward", () => {
     const app = read("CaptainApp.tsx");
     const rule = app.match(/: (d\(screen\) === 0 \? "fade" : [^;]+);/)?.[1];
     const table = app.match(/const screenDepth: Record<string, number> = \{([\s\S]*?)\};/)?.[1];
     assert.ok(rule && table, "the implicit kind rule and the screenDepth table");
     const depth = new Function(`return {${table}};`)() as Record<string, number>;
     const d = (x: string) => depth[x] ?? 1;
     const kind = (from: string, screen: string) =>
       new Function("d", "screen", "seen", `return ${rule};`)(d, screen, { screen: from }) as string;
     // «الأمان والتحديثات» → «تفضيلات الكابتن» (CaptainApp.tsx, the settings screen's `navigate("preferences")`): both depth 2.
     assert.equal(depth.settings, 2);
     assert.equal(depth.preferences, 2);
     assert.equal(kind("settings", "preferences"), "forward");
     assert.equal(kind("hub", "settings"), "forward");
     assert.equal(kind("settings", "hub"), "back");
     assert.equal(kind("home", "orders"), "fade");
     assert.equal(kind("hub", "orders"), "fade");
     assert.equal(kind("account", "sale"), "fade");
   });

   test("every incentives Back comes from the right", () => {
     const app = read("CaptainApp.tsx");
     assert.match(app, /setScreen\(incentiveBack, "back"\);/);
     assert.doesNotMatch(app, /onBack=\{\(\) => navigate\(incentiveBack\)\}/);
     assert.doesNotMatch(app, /onBack=\{\(\) => navigate\("incentives"\)\}/);
   });

   test("Back mirrors forward on the kit's clock", () => {
     assert.match(read("primitives.tsx"), /back: \{ duration: motionDuration\.enter, distance: 28, opacity: 0\.88 \},/);
   });
   ```

2. Run `cd apps/captain && node --experimental-strip-types --test tests/screen-motion.test.ts`. All four FAIL (the fourth because the new rule is not in the source yet, so `rule` is undefined).

### B. `apps/captain/src/ui/CaptainApp.tsx`

3. Line 297: replace `useRef<{ from: Screen; to: Screen; kind: ScreenMotionKind } | null>(null);` with `useRef<{ from: Screen; to: Screen; kind?: ScreenMotionKind } | null>(null);`.
4. Line 300: replace `  const setScreen = useCallback((to: Screen, kind: ScreenMotionKind = "forward") => {` with `  const setScreen = useCallback((to: Screen, kind?: ScreenMotionKind) => {`.
5. Lines 399-401 (quoted in Problem 1): replace them with:

   ```tsx
       // An explicit kind wins (the bar's fade, every Back). Otherwise a bar destination fades wherever it was opened from
       // (tabs are peers: they never slide), a shallower screen comes back, and every other move is a push: forward, even
       // between two screens at the same depth (settings → preferences).
       const kind = request?.from === seen.screen && request.to === screen && request.kind
         ? request.kind
         : d(screen) === 0 ? "fade" : d(screen) < d(seen.screen) ? "back" : "forward";
   ```

6. Line 652: replace `  const go = (to: Screen, kind: ScreenMotionKind) => {` with `  const go = (to: Screen, kind?: ScreenMotionKind) => {`.
7. Line 681: replace `  const navigate = (to: Screen, kind: ScreenMotionKind = "forward") => {` with `  const navigate = (to: Screen, kind?: ScreenMotionKind) => {`.
8. Line 799: replace `        setScreen(incentiveBack);` with `        setScreen(incentiveBack, "back");`.
9. Lines 2100 and 2129: replace both occurrences of `          onBack={() => navigate(incentiveBack)}` with `          onBack={() => navigateBack(incentiveBack)}`. There are exactly two.
10. Line 2118: replace `          onBack={() => navigate("incentives")}` with `          onBack={() => navigateBack("incentives")}`.
11. Run `npx tsc --noEmit -p .`. It must pass. A caller that passed `kind` through a variable typed `ScreenMotionKind` still type-checks.

### C. `apps/captain/src/ui/primitives.tsx`

12. Line 641: replace `  back: { duration: 220, distance: 22, opacity: 0.91 },` with `  back: { duration: motionDuration.enter, distance: 28, opacity: 0.88 },`.

### D. Check

13. `cd apps/captain && npm test && npx tsc --noEmit -p .`
14. If available, run `npm run test:browser`. The checks at `tests/browser.cjs:918-939` must pass:
    - forward from the left, with opacity ≥ 0.87;
    - back from the right, settling at 0;
    - a bar tab with x 0;
    - reduced motion immediate.

## Boundaries

- Do NOT add an exit layer to `Motion`. The decision is recorded in the motion map §5 and pinned by `tests/browser.cjs:919`.
- Do NOT change `fade` or `forward` values, `screenDepth`, the bar indicator spring, `DirectionalSwap`, `PeerStage` or the arranging mode (`renderArrange`, a known cut, later).
- Do NOT change which screen a Back lands on: only its motion.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the captain `npm test` and `tsc` pass.
  - `grep -n 'navigate(incentiveBack)\|navigate("incentives")' apps/captain/src/ui/CaptainApp.tsx` prints only non-`onBack` uses (the `go` guard, if any).
- **Feel check** (captain web or device, 390 px):
  - Today → «الطلبات» shortcut: the orders list **fades** in, with no slide, while the bar marker moves. The same from «المخزون» and «حسابي» shortcuts, and from a hub row to a bar destination.
  - «+»: opening the private sale fades.
  - «الأقسام» → «الأمان والتحديثات» → «تفضيلات الكابتن»: both pushes slide forward from the left (the second is between two screens at the same depth).
  - «حوافز التوصيل» from «حسابي» → the orders affecting a cycle → Back (on screen) → Back (Android or the on-screen button): each Back comes in from the right.
  - Any detail → Back: comes from the right over 280 ms, the same distance forward came from.
  - Reduced motion: every move is instant.
- **Device checks not run here**: Android hardware Back on incentives and incentive orders (`BackHandler`). Fast double Back must not leave a screen offset.
- **Done when**: no bar destination ever slides, a push between screens at the same depth still slides forward, every Back comes from the right, and Back mirrors forward at 280 ms and 28 px.
