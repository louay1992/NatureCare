// Which way one page gives its place to another. Pure, measured by the captain's tests/leaf.test.ts.

/** `left`, `right`: two places of the bar, side by side. `over`: a page comes in over the one before it. `away`: it leaves and uncovers it. */
export type Move = "left" | "right" | "over" | "away";
type End = { id: string; root: boolean };

export function moveOf(kind: "fade" | "forward" | "back", from: End, to: End, order: readonly string[]): Move {
  // The places lie side by side under every other page: none of them ever comes in over another, however it was asked for.
  if (from.root && to.root) return order.indexOf(to.id) >= order.indexOf(from.id) ? "left" : "right";
  if (to.root) return "away";
  if (from.root) return "over";
  return kind === "back" ? "away" : "over";
}
