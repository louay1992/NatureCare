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
