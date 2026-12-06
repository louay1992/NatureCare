# 005 — Offer «أو ارميه» in the drag hint only when a throw can happen

- **Status**: DONE
- **Commit**: 6d74caf (written against 8c6ef6c on main)
- **Severity**: LOW
- **Category**: Accessibility (honest feedback under reduced motion / «ثابتة» / TalkBack)
- **Estimated scope**: 1 new module, 1 new test file, 2 edits in `PlusPortal.tsx`, 1 edit in the design reference

## Problem

The first long-press on the floating Plus flower shows a one-time hint that always offers the throw:

```tsx
// apps/marketer/src/live/plus/portal/PlusPortal.tsx:1099-1104 — current
{!hidden && hinting && !tossing && (
  <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.beside, hintStyle]}>
    <View style={[styles.hint, { backgroundColor: c.ink }]}>
      <Txt kind="caption" maxFontSizeMultiplier={1.3} style={{ color: c.surface, textAlign: "center" }}>اسحبي لتغيير المكان أو ارميه</Txt>
    </View>
  </Animated.View>
)}
```

```tsx
// PlusPortal.tsx:766-772 — current
function liftUp() {
  if (live.current.reduced) lift.set(1);
  else lift.set(withTiming(1, { duration: PORTAL_MOTION.lift, easing: EASE_OUT, reduceMotion: NEVER }));
  live.current.onLift();
  // The hint shows now; it is remembered on the drop, so nothing renders the whole shell while she holds the mark.
  if (live.current.dragHint) { setHinting(true); grab.current.hinted = true; }
}
```

There is no throw at all under reduced motion, the «ثابتة» preference or TalkBack: a fast drag is an ordinary drag
there. This is an owner-approved rule, and `canThrow()` at `PlusPortal.tsx:463-467` encodes it. In those states the hint
promises something that cannot happen.

## Target

- The hint reads «اسحبي لتغيير المكان أو ارميه» when `canThrow()` is true at the moment of the lift.
- Otherwise it reads «اسحبي لتغيير المكان».
- The choice is a pure function in a `.ts` module, covered by a unit test.
- Nothing else changes: the hint still shows once, at the same moment, in the same place, with the same style and
  motion.

## Repo conventions to follow

- Small pure helpers of the portal live in plain `.ts` modules next to it, so Node tests can import them. Exemplar:
  `apps/marketer/src/live/plus/portal/memory.ts`, imported by `apps/marketer/tests/portal-host.test.ts` as
  `../src/live/plus/portal/memory.ts`. TSX files cannot be imported by the Node tests.
- Tests use `node:test` and `node:assert/strict` (see the top of `apps/marketer/tests/portal-host.test.ts`). The marketer
  test script runs every `apps/marketer/tests/*.test.ts`.
- Arabic UI text addresses the marketer in the feminine («اسحبي»). The hint's «ارميه» (the logo, masculine) stays as
  the owner approved it.
- `docs/naturecare-apps-design-reference.ar.md` is the binding reference. A change to what the user sees updates its
  text, bumps its version in the header, and adds a row to its version table.

## Steps

1. **Write the test first.** Create `apps/marketer/tests/portal-hint.test.ts`:

   ```ts
   import test from "node:test";
   import assert from "node:assert/strict";
   import { dragHintText } from "../src/live/plus/portal/hint.ts";

   // The first drag's hint offers the throw only when a fast release would throw now (never with reduced motion, «ثابتة»
   // or TalkBack, where a fast drag is an ordinary drag).
   test("the drag hint offers the throw only when a throw can happen", () => {
     assert.equal(dragHintText(true), "اسحبي لتغيير المكان أو ارميه");
     assert.equal(dragHintText(false), "اسحبي لتغيير المكان");
     assert.ok(!dragHintText(false).includes("ارم"));
   });
   ```

   Run `npm test` in `apps/marketer`: it fails because `hint.ts` does not exist yet.

2. **Create `apps/marketer/src/live/plus/portal/hint.ts`:**

   ```ts
   /** The first drag's hint (shown once): it offers the throw only when a fast release would throw now. With reduced
    * motion, «ثابتة» or TalkBack a fast drag is an ordinary drag, so the hint does not promise one. */
   export function dragHintText(canToss: boolean): string {
     return canToss ? "اسحبي لتغيير المكان أو ارميه" : "اسحبي لتغيير المكان";
   }
   ```

   Run `npm test` again: the new test passes.

3. **`PlusPortal.tsx`:**
   - Add `import { dragHintText } from "./hint";` after the existing `import { usePlusRelief } from "./usePlusRelief";`.
   - Right after `const [hinting, setHinting] = React.useState(false);` (line 279) add:

     ```ts
     /** Whether the hint on screen offers the throw (decided at the lift: `canThrow`). */
     const [hintToss, setHintToss] = React.useState(false);
     ```
   - In `liftUp` (line 771), replace
     `if (live.current.dragHint) { setHinting(true); grab.current.hinted = true; }` with

     ```ts
     if (live.current.dragHint) { setHintToss(canThrow()); setHinting(true); grab.current.hinted = true; }
     ```
   - In the hint JSX (line 1102), replace the literal `اسحبي لتغيير المكان أو ارميه` inside `<Txt …>` with
     `{dragHintText(hintToss)}`.
   - Update the prop comment at line 168 from
     `/** The first drag shows «اسحبي لتغيير المكان أو ارميه» once. */` to
     `/** The first drag shows its hint once («اسحبي لتغيير المكان»، و«أو ارميه» when a throw can happen: hint.ts). */`.

4. **Design reference, `docs/naturecare-apps-design-reference.ar.md`:**
   - On line 324 (the «اللمس والسحب» bullet), replace the exact text
     `وتلميح «اسحبي لتغيير المكان أو ارميه» مرة واحدة)` with
     `وتلميح «اسحبي لتغيير المكان أو ارميه» مرة واحدة، و«اسحبي لتغيير المكان» وحدها حين لا تكون الرمية ممكنة: مع تقليل الحركة أو «ثابتة» أو TalkBack)`.
   - In the header line `**النسخة 1.65** · **6 كانون الأول 2026، بتوقيت دمشق**`, raise the version by 0.01 from
     whatever the header says when you run this (1.65 → 1.66), and set the date to today in the same format.
   - Add a row after the last row of the version table (the table whose rows look like `| 1.65 | 6 كانون الأول 2026 | … |`).
     Use the new version and date:

     `| 1.66 | <date> | تلميح السحب الأول يذكر الرمية («أو ارميه») فقط حين تكون ممكنة، ويقول «اسحبي لتغيير المكان» وحدها مع تقليل الحركة و«ثابتة» وTalkBack. |`

## Boundaries

- Do NOT change when or how often the hint shows (`dragHint`, `onDragHintShown`, the memory), its style or its motion.
- Do NOT change `canThrow()`, the accessibility label or hint of the flower button, the intro text, or any other copy.
- Do NOT touch other apps or `.github/`.
- If a quoted line does not match what you find (drift since 8c6ef6c), STOP and report instead of improvising.

## Verification

- **Mechanical** (in `apps/marketer`):
  - `npm test`: all pass, including `portal-hint.test.ts`.
  - `npx tsc --noEmit`: exit 0.
  - `npx eslint src`: 0 errors.
- **Web journey:** the three portal runs of `.github/workflows/marketer-check.yml` (390 light, 320 night, 360 night with
  larger text and `REDUCED_MOTION=1`) pass, with `BROWSER_BINARY=/opt/pw-browsers/chromium` and run one after the other.
- **Feel check** (on a phone or the web preview; the hint shows once per account, so clear the portal memory or use a
  fresh account between checks):
  - **Default «حيوية»:** long-press the flower. The hint reads «اسحبي لتغيير المكان أو ارميه».
  - **«ثابتة»** (Plus → تفضيلات NatureCare Plus → شعار Plus العائم): the hint reads «اسحبي لتغيير المكان».
  - **System reduced motion on, or TalkBack on:** the hint reads «اسحبي لتغيير المكان».
- **Done when**: the checks pass and the hint's words match whether a throw is possible.
