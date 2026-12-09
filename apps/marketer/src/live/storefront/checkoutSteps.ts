// The checkout's steps (customer → place → payment → review) as the system's Back walks them, and where a failure is
// shown. Pure, so node's tests read it (tests/apple-shop.test.ts).
//
// Back (Android's button and gesture, the browser's Back, the iOS edge swipe on the web) used to close the whole
// checkout from any step: from «المراجعة» it left the order instead of going back to «الدفع». It now steps back one
// stage, as the step track and the in-card «رجوع» do, and closes the checkout only from the first step.
export type CheckoutStage = "customer" | "place" | "payment" | "review";

/** The steps this order shows: a payment step only when the administration offers a choice. */
export function checkoutStages(choices: boolean): CheckoutStage[] {
  return choices ? ["customer", "place", "payment", "review"] : ["customer", "place", "review"];
}

/** Where a stage sits among the steps. A payment stage left from settings that no longer offer a choice stands for the
 *  review (the step track draws it there). */
export function stageIndex(stages: readonly CheckoutStage[], stage: CheckoutStage): number {
  return Math.max(0, stages.indexOf(stage === "payment" && !stages.includes("payment") ? "review" : stage));
}

/** The step before this one, or null on the first step. */
export function previousStage(stages: readonly CheckoutStage[], stage: CheckoutStage): CheckoutStage | null {
  const index = stageIndex(stages, stage);
  return index > 0 ? stages[index - 1] : null;
}

export type CheckoutBack = { kind: "pass" } | { kind: "stay" } | { kind: "step"; to: CheckoutStage; clearQuote: boolean };

/**
 * What the system's Back does in the checkout:
 * - `pass`: the layer's own Back (the shell closes the checkout): on the first step, and while an order is sent, being
 *   sent or on its receipt (`locked`), which Back never edits, exactly as before;
 * - `stay`: a price review is in flight (`busy`); stepping back now would be undone when its answer lands on the review,
 *   so Back is taken and waits, as a busy sheet does;
 * - `step`: the step before, the review dropping its quote as «تعديل البيانات» does.
 */
export function checkoutBack(stages: readonly CheckoutStage[], stage: CheckoutStage, { locked, busy }: { locked: boolean; busy: boolean }): CheckoutBack {
  const to = locked ? null : previousStage(stages, stage);
  if (!to) return { kind: "pass" };
  if (busy) return { kind: "stay" };
  return { kind: "step", to, clearQuote: stageIndex(stages, stage) === stages.indexOf("review") };
}

/**
 * Where a failure shows. A field problem goes to the top banner (the fields also mark themselves), and hides an older
 * request failure as it always did. A request that failed (a price review from the place or payment step, the send from
 * the review) goes right above the button that asked for it, where her eyes are: at the top of a long review it was out
 * of sight and only the button's spinner stopped. The customer step asks the server nothing, so a failure carried back
 * to it stays at the top.
 */
export function checkoutErrors({ stage, fieldError, error }: { stage: CheckoutStage; fieldError: string; error: string }): { top: string; action: string } {
  if (fieldError) return { top: fieldError, action: "" };
  if (!error) return { top: "", action: "" };
  return stage === "customer" ? { top: error, action: "" } : { top: "", action: error };
}

type BackSource = { addEventListener: (event: "hardwareBackPress", listener: () => boolean) => { remove: () => void } };

/**
 * Adds a hardware Back listener that stays the newest (React Native asks the newest first). Called from an effect that
 * runs after every commit: the shell, the checkout's parent, re-adds its own listener in an effect that runs after the
 * child's in the same commit, so the checkout's is added on a timer, once that commit's effects are done. Returns the
 * effect's cleanup (a timer that has not run yet adds nothing). `schedule` and `cancel` are setTimeout and clearTimeout
 * unless a test gives its own.
 */
export function holdNewestBack<T = ReturnType<typeof setTimeout>>(source: BackSource, listener: () => boolean,
  schedule: (run: () => void) => T = (run) => setTimeout(run, 0) as T,
  cancel: (timer: T) => void = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>)): () => void {
  let subscription: { remove: () => void } | undefined;
  const timer = schedule(() => { subscription = source.addEventListener("hardwareBackPress", listener); });
  return () => { cancel(timer); subscription?.remove(); };
}

/**
 * holdNewestBack kept across commits: `refresh()` (from an effect that runs after every commit) adds a fresh listener on a
 * timer, once that commit's effects are done, and only then removes the one before it, so the checkout always has a
 * listener in place and a Back that lands between a commit and its timer still steps the checkout (QA, 8 December 2026:
 * taken down and put back on every keystroke, the shell's handler was briefly the newest and Back closed the checkout).
 * Several commits before the timer runs share one timer. `dispose()` cancels the timer and removes the listener. Each
 * subscription wraps the listener in its own function, so removing one never removes another.
 */
export function newestBack<T = ReturnType<typeof setTimeout>>(source: BackSource, listener: () => boolean,
  schedule: (run: () => void) => T = (run) => setTimeout(run, 0) as T,
  cancel: (timer: T) => void = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>)) {
  let current: { remove: () => void } | undefined;
  let timer: { id: T } | undefined;
  return {
    refresh() {
      if (timer) return;
      timer = { id: schedule(() => {
        timer = undefined;
        const previous = current;
        current = source.addEventListener("hardwareBackPress", () => listener());
        previous?.remove();
      }) };
    },
    dispose() {
      if (timer) cancel(timer.id);
      timer = undefined;
      current?.remove();
      current = undefined;
    },
  };
}

export type DecisionPart = "error" | "primary" | "secondary";

/** Below this much room above the keyboard (at the normal text size; it grows with hers), a sheet's title and a fixed
 *  footer leave a multiline field less than its own height. */
export const SHEET_ROOM_FOR_FOOTER = 360;

/**
 * Where a sheet's decision sits (the pricing sheet). Keyboard down: the error above both buttons, all in the footer,
 * seen without scrolling. Keyboard up: the footer, which never scrolls, keeps only the primary action, so the room left
 * above the keyboard stays the field's; the error and the way back follow the field in the scrolling body. With too
 * little room even for that (320 px with the largest text: 308 px above the keyboard, a three-line title), the whole
 * decision follows the field, the primary action right under it, so the field she types in is never covered.
 * `roomAbove`: the height above the keyboard's top.
 */
export function decisionPlacement({ keyboardOpen, roomAbove, textScale }: { keyboardOpen: boolean; roomAbove: number; textScale: number }): { footer: DecisionPart[]; body: DecisionPart[] } {
  if (!keyboardOpen) return { footer: ["error", "primary", "secondary"], body: [] };
  if (roomAbove < SHEET_ROOM_FOR_FOOTER * textScale) return { footer: [], body: ["error", "primary", "secondary"] };
  return { footer: ["primary"], body: ["error", "secondary"] };
}
