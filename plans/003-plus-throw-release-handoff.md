# 003 — Make the Plus throw leave the finger without a freeze or a jump back

- **Status**: DONE
- **Commit**: 0dec55c (written against 8c6ef6c on main)
- **Severity**: HIGH (needs a device to confirm the size of the gain)
- **Category**: Performance · Interruptibility (velocity handoff)
- **Estimated scope**: 3 files plus 1 test file; about 60 changed lines

## Problem

When she throws the floating Plus flower (long-press, fast drag, release), three costly things happen synchronously in
the release handler, before the first flight frame can be drawn. In
`apps/marketer/src/live/plus/portal/PlusPortal.tsx` (line numbers at commit 8c6ef6c):

```tsx
// PlusPortal.tsx:478-486 — current (inside startToss, called from the release)
const plan = planToss({
  world: area,
  flower: { x: from ? from.x : bx.get() + v.x.get(), y: from ? from.y : by.get() + v.y.get(), r: tossTurn.get() + v.rotate.get() },
  word: { x: wx.get(), y: wy.get(), vx: wvx.get(), vy: wvy.get(), r: tilt.get() + v.wr.get() + seat.get() },
  velocity, home: at, seat: seatNow.current, wordRadius: WORD_ARC,
});
tossPlan.current = plan;
const rows = { f: plan.flower, w: plan.word, c: plan.cues, b: plan.beats, total: plan.total };
setTossing(true);
```

1. **The plan is copied to the UI thread number by number.** `rows` holds four plain `number[]` arrays of about
   9,000–11,000 numbers in total. `react-native-worklets` 0.13 clones a plain array element by element (one native call per
   number: `node_modules/react-native-worklets/src/memory/serializable.native.ts:390-401`). A typed array
   (`Float64Array`) crosses as one buffer (`cloneArrayBufferView`, same file, lines 208-210).
2. **The heavy overlays mount at the release.** `setTossing(true)` mounts about 115 SVG elements that are not needed
   until much later: the angry flower, its side and leaf, three stars and the vein. They are gated on `tossing` at
   `PlusPortal.tsx:1048`, `:1075`, `:1077` and `:1080`. Across 243 test throws, the first of these cues starts showing
   504–2196 ms after the release (median 1429 ms). The first impact happens 5–70 ms after the release (median 70 ms).
3. **«PLUS» jumps back at the release.** The word's start is read on the JS thread before planning (`wx.get()`,
   `wy.get()`, `tilt.get()` above). It keeps moving on its spring until the UI worklet in `startToss` runs, then the
   first frame writes the plan's row 0 (the old snapshot):

```tsx
// PlusPortal.tsx:319-321 — current (in the frame callback `step`)
const wo = [0, 0, 0, 0];
wRow.set(sampleRows(plan.w, WORD_STRIDE, t, wRow.get(), wo));
free.set(wo[3] > 0.5 ? 1 : 0);
if (wo[3] > 0.5) { wx.set(wo[0]); wy.set(wo[1]); tilt.set(wo[2] - seat.get()); wvx.set(0); wvy.set(0); }
```

On a slow Android phone this reads as "the flower sticks to the release point, then shoots off". The word jumps back,
and the first (strongest) impact haptic can lag its squash, because the JS thread is still busy when the beat arrives.

## Target

- The plan crosses to the UI thread as four `Float64Array`s (one buffer each).
- The overlays (angry flower, side, angry leaf, stars, vein) mount `max(CUE_MIN, cueStart − CUE_LEAD)` ms after the
  release, with `CUE_MIN = 250` and `CUE_LEAD = 350`. `cueStart` is when the first of leaf/flush/stars/vein starts to
  show. Hiding the capsule, the intro and the hint still happens at the release (cheap, stays on `tossing`).
- The first frames start from where the flower and «PLUS» are drawn at that instant, not from the JS snapshot. The
  offset between the drawn position and the plan's row 0 is captured on the UI thread when the throw starts. It fades out
  over `FIX_MS = 120` ms with the remaining share `(1 − p)³`, where `p = min(1, t / FIX_MS)` (the complement of a
  cubic ease-out). This applies to the flower's x/y and the word's x/y/rotation.
- Nothing else in the throw changes: the planner's physics, timings and cue values, and the clock start (`tossT0` is
  still set on the first frame).

## Repo conventions to follow

- Pure, testable logic lives in the kit planner `packages/naturecare-ui/src/toss.ts` and is tested in
  `apps/marketer/tests/toss.test.ts` (Node test runner, `node --experimental-strip-types`). Exemplar: `sampleRows`
  (`toss.ts:659`) is a pure `"worklet"` function, exported from `packages/naturecare-ui/src/index.ts:64` and used by both
  the test and `PlusPortal.tsx`.
- Every function called inside a worklet must itself start with `"worklet"`, and no worklet may take a default
  parameter value that names an outer value. Both are enforced by `apps/marketer/tests/worklets.test.ts`. Keep the new
  math in `step` inline (plain arithmetic, no helper call).
- An animated style or frame callback reads its shared values itself; `worklets.test.ts` also guards this.
- Timers live in the `timers` ref (`PlusPortal.tsx:266-267`), are cleared with `clearTimer(name)`, and are all cleared
  on unmount by the loop over `Object.keys(timers.current)`.
- Comments are full English sentences that say why (look at the comments around `startToss`).

## Steps

1. **`packages/naturecare-ui/src/toss.ts`:** widen `sampleRows` to accept typed arrays. Change only its first parameter
   type:

   ```ts
   export function sampleRows(rows: ArrayLike<number>, stride: number, t: number, from: number, out: number[]): number {
   ```

2. **`packages/naturecare-ui/src/toss.ts`:** add these exports right after `CUE_STRIDE` (`toss.ts:408`):

   ```ts
   /** A plan's rows as typed arrays: the UI thread receives each one as a single block (react-native-worklets copies a
    * plain array number by number, about 10,000 calls for one throw). */
   export type TossRows = { f: Float64Array; w: Float64Array; c: Float64Array; b: Float64Array; total: number };
   export const NO_TOSS_ROWS: TossRows = { f: new Float64Array(0), w: new Float64Array(0), c: new Float64Array(0), b: new Float64Array(0), total: 0 };
   export function tossRows(plan: TossPlan): TossRows {
     return { f: Float64Array.from(plan.flower), w: Float64Array.from(plan.word), c: Float64Array.from(plan.cues), b: Float64Array.from(plan.beats), total: plan.total };
   }

   /** When the first cue (the reaching leaf, the flush, the stars or the vein) starts to show, in ms after the release:
    * the overlays that draw them are mounted a little before, not at the release. */
   export function cueStart(cues: ArrayLike<number>): number {
     for (let i = 0; i + CUE_STRIDE <= cues.length; i += CUE_STRIDE) {
       if (cues[i + 1] > 0.001 || cues[i + 2] > 0.001 || cues[i + 3] > 0.001 || cues[i + 4] > 0.001) return i === 0 ? cues[0] : cues[i - CUE_STRIDE];
     }
     return cues.length >= CUE_STRIDE ? cues[cues.length - CUE_STRIDE] : 0;
   }
   ```

   Cue rows are `[t, arm, anger, daze, vein, ground]`, so indices `i+1`–`i+4` are the four visible cues. The ground is
   not a cue.

3. **`packages/naturecare-ui/src/index.ts:64-65`:** add the new names to the existing toss export lines:

   ```ts
   export { TOSS, TOSS_EASE, FLOWER_STRIDE, WORD_STRIDE, CUE_STRIDE, NO_TOSS_ROWS, cueStart, groundOf, isThrow, planToss, releaseVelocity, sampleRows, tossRows } from "./toss";
   export type { PointerSample, TossPlan, TossPoint, TossRows, TossStart, TossWorld } from "./toss";
   ```

4. **Test first.** In `apps/marketer/tests/toss.test.ts`, add `NO_TOSS_ROWS, cueStart, tossRows` to the existing import
   from `../../../packages/naturecare-ui/src/toss.ts`. Then add the test below. It uses the file's existing `throws()`
   generator and `startAt()` helper. Run `npm test` in `apps/marketer`: it must fail before steps 1–3 exist and pass after.

   ```ts
   test("the plan crosses to the UI thread as typed rows, and its cues are mounted before they show", () => {
     assert.equal(NO_TOSS_ROWS.f.length + NO_TOSS_ROWS.w.length + NO_TOSS_ROWS.c.length + NO_TOSS_ROWS.b.length, 0);
     for (const c of throws()) {
       const plan = planToss(startAt(c.world, c.spot, c.v, c.seat));
       const typed = tossRows(plan);
       for (const [key, list] of [["f", plan.flower], ["w", plan.word], ["c", plan.cues], ["b", plan.beats]] as const) {
         assert.ok(typed[key] instanceof Float64Array, `${c.name}: ${key}`);
         assert.deepEqual(Array.from(typed[key]), list, `${c.name}: ${key}`);
       }
       assert.equal(typed.total, plan.total);
       // The same samples from either form.
       for (const t of [0, 16, plan.total / 3, plan.total]) {
         const a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0];
         sampleRows(plan.flower, FLOWER_STRIDE, t, 0, a);
         sampleRows(typed.f, FLOWER_STRIDE, t, 0, b);
         assert.deepEqual(a, b, `${c.name} at ${t}`);
       }
       // No cue shows before cueStart, and the story is still going when it starts.
       const start = cueStart(plan.cues);
       assert.ok(start >= 0 && start < plan.total, `${c.name}: cues start at ${start}`);
       for (let i = 0; i < plan.cues.length && plan.cues[i] < start; i += CUE_STRIDE) {
         for (let k = 1; k <= 4; k++) assert.ok(plan.cues[i + k] <= 0.001, `${c.name}: cue ${k} at ${plan.cues[i]} before ${start}`);
       }
     }
   });
   ```

5. **`PlusPortal.tsx` imports (lines 43-49):** add `NO_TOSS_ROWS`, `cueStart` and `tossRows as typedRows` to the value
   list and `type TossRows` to the type list of the `@naturecare/ui` import. The alias is needed because the component
   already has a shared value named `tossRows` (`PlusPortal.tsx:242`), which keeps its name. Delete the local
   `const NO_TOSS = { f: [] as number[], … }` (`PlusPortal.tsx:112`). Change `useSharedValue(NO_TOSS)`
   (`PlusPortal.tsx:242`) to `useSharedValue<TossRows>(NO_TOSS_ROWS)`.

6. **`PlusPortal.tsx` constants:** after `const TOUCH = 56;` (around line 69) add:

   ```ts
   /** The throw's overlays (flush, stars, vein, reaching leaf) mount this long before their first cue shows, and never
    * sooner than CUE_MIN after the release, so mounting them never lands on the launch frames. */
   const CUE_LEAD = 350;
   const CUE_MIN = 250;
   /** The throw's first frames ease from where the flower and «PLUS» were drawn onto the plan over this long. */
   const FIX_MS = 120;
   ```

7. **`PlusPortal.tsx` state and timers:**
   - Right after `const [tossing, setTossing] = React.useState(false);` (line 276) add:

     ```ts
     /** The throw's overlays are mounted (a while after the release, just before their first cue: `cueStart`). */
     const [cues, setCues] = React.useState(false);
     ```
   - In the `timers` ref type (lines 266-267) add `cues?: ReturnType<typeof setTimeout>;` after `tossFade?: …`.

8. **`PlusPortal.tsx` shared values:** right after `const tossRows = useSharedValue<TossRows>(NO_TOSS_ROWS);` (the
   line changed in step 5) add:

   ```ts
   // Where the flower and «PLUS» were drawn when the throw started, less the plan's first row (their first frames ease
   // from there onto the plan, so the word that kept moving while the plan was made never jumps back).
   const fixFx = useSharedValue(0);
   const fixFy = useSharedValue(0);
   const fixWx = useSharedValue(0);
   const fixWy = useSharedValue(0);
   const fixWr = useSharedValue(0);
   ```

9. **`PlusPortal.tsx` `startToss` (lines 471-505):**
   - Add `clearTimer("cues");` to the existing line of `clearTimer(...)` calls.
   - Replace `const rows = { f: plan.flower, w: plan.word, c: plan.cues, b: plan.beats, total: plan.total };` with
     `const rows = typedRows(plan);` (the imported `tossRows`, under its alias).
   - Right after `setTossing(true);` add:

     ```ts
     timers.current.cues = setTimeout(() => { if (mounted.current && tossSeq.current === id) setCues(true); }, Math.max(CUE_MIN, cueStart(plan.cues) - CUE_LEAD));
     ```
   - Inside the `scheduleOnUI(() => { "worklet"; … })` block, BEFORE the line
     `v.x.set(0); v.y.set(0); v.rotate.set(0); v.wr.set(0); v.wx.set(0); v.wy.set(0);` insert:

     ```ts
     fixFx.set(bx.get() + v.x.get() - rows.f[1]); fixFy.set(by.get() + v.y.get() - rows.f[2]);
     fixWx.set(wx.get() - rows.w[1]); fixWy.set(wy.get() - rows.w[2]);
     fixWr.set(tilt.get() + v.wr.get() + seat.get() - rows.w[3]);
     ```

     (Flower rows are `[t, x, y, r, sx, sy]`; word rows are `[t, x, y, r, free]`.)

10. **`PlusPortal.tsx` `step` (lines 303-321):** after `const t = Math.min(frame.timestamp - tossT0.get(), plan.total);`
    add:

    ```ts
    // Its first frames ease from where it was drawn when the throw started onto the plan (the share left: (1 − p)³).
    const fp = Math.min(1, t / FIX_MS);
    const fix = (1 - fp) * (1 - fp) * (1 - fp);
    ```

    Then change three lines:
    - `bx.set(fo[0]); by.set(fo[1]); tossTurn.set(fo[2]); v.scaleX.set(fo[3]); v.scaleY.set(fo[4]);` becomes

      ```ts
      const fy = fo[1] + fixFy.get() * fix;
      bx.set(fo[0] + fixFx.get() * fix); by.set(fy); tossTurn.set(fo[2]); v.scaleX.set(fo[3]); v.scaleY.set(fo[4]);
      ```
    - `v.gy.set(co[4] - fo[1]);` becomes `v.gy.set(co[4] - fy);`
    - `if (wo[3] > 0.5) { wx.set(wo[0]); wy.set(wo[1]); tilt.set(wo[2] - seat.get()); wvx.set(0); wvy.set(0); }` becomes

      ```ts
      if (wo[3] > 0.5) { wx.set(wo[0] + fixWx.get() * fix); wy.set(wo[1] + fixWy.get() * fix); tilt.set(wo[2] + fixWr.get() * fix - seat.get()); wvx.set(0); wvy.set(0); }
      ```

11. **`PlusPortal.tsx` `haltToss` (lines 509-541):**
    - Change `clearTimer("toss"); clearTimer("tossFade");` to `clearTimer("toss"); clearTimer("tossFade"); clearTimer("cues");`.
    - Change the two `setTossing(false)` lines so the overlays go with them:

      ```ts
      if (instant) { setTossing(false); setCues(false); }
      else timers.current.tossFade = setTimeout(() => { setTossing(false); setCues(false); }, 240);
      ```

12. **`PlusPortal.tsx` `tossDoneRef.current` (around line 552):** add `clearTimer("cues");` after `clearTimer("toss");`,
    and change `setTossing(false);` to `setTossing(false); setCues(false);`.

13. **`PlusPortal.tsx` JSX:** change `tossing &&` to `cues &&` in exactly these four places:
    - line 1048 (`ArmLeaf id="portalArmAngry"`);
    - line 1075 (`FlowerSide … angry.side`);
    - line 1077 (`NatureCareFlower … relief={angry}`);
    - line 1080 (the stars and the vein).

    Leave `!tossing` at lines 1099, 1106 and 1119 (hint, capsule, intro) unchanged.

## Boundaries

- Do NOT change the planner's physics, timings, cue values or row layouts in `toss.ts`, apart from steps 1–2.
- Do NOT move the clock start: `tossT0` stays set on the first frame (`if (tossT0.get() < 0) tossT0.set(frame.timestamp);`).
- Do NOT touch the catch/recall logic, scenes, the drag, or `PortalHost.tsx`.
- Do NOT add dependencies, and do NOT edit `.github/` or other apps.
- If a quoted line does not match what you find (drift since 8c6ef6c), STOP and report instead of improvising.

## Verification

- **Mechanical** (in `apps/marketer`):
  - `npm test`: all tests pass, including the new one and `worklets.test.ts`.
  - `npx tsc --noEmit`: exit 0.
  - `npx eslint src`: 0 errors (one pre-existing warning in `ShippingParts.tsx` is fine).
  - In `apps/captain`: `npx tsc --noEmit` exits 0 (it imports the kit too).
- **Web journey** (in `apps/marketer`, after `npx expo export --platform web --output-dir dist` or the workflow's
  export step):
  - `REVIEW_PORTAL=1 VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 BROWSER_BINARY=/opt/pw-browsers/chromium node tests/e2e/web-journey.cjs dist out/shots/review-portal`
    passes. Its throw step requires the stars and the vein lit for at least 15 frames, so it also proves the deferred
    mount is in time.
  - `REVIEW_PORTAL=1 DESIGN_THEME=night VIEWPORT_WIDTH=320 VIEWPORT_HEIGHT=640 BROWSER_BINARY=/opt/pw-browsers/chromium node tests/e2e/web-journey.cjs dist out/shots/review-portal-320`
    passes.
  - Run them one after the other, never in parallel.
- **Feel check** (release build, the slowest Android available):
  - Throw hard from the default place toward the floor and toward a wall. The flower leaves the finger with no visible
    stop at the release point.
  - «PLUS» never jumps backwards at the release. Step through the web screencast (`PORTAL_TOUR=toss` in the same
    journey) frame by frame: the first 8 frames after the release show the word moving away from its last drawn spot,
    never back.
  - The first wall or floor haptic lands with the visible squash, not after it.
  - The stars, the red flush and the vein appear exactly when they did before, with no pop-in. Watch "Profile GPU
    rendering" for one tall bar between 250 ms and 2 s after the release (the deferred mount). It should be a single bar,
    not a stall at the release.
  - Catching the flower within the first 250 ms never mounts the overlays at all.
- **Done when**: all mechanical checks pass, the web journeys pass, and the overlays mount after the release as above.
  Only the device feel check remains for the owner.
