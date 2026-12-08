// Which face the cart shows (owner's brief, 7 December 2026): the empty scene only once the cart is known to be empty
// (restored from the phone with no line, or its last line removed), the restoring wait until then, the error when the
// phone's draft could not be read, and a pending send before anything else. Pure, tested in tests/product-details.test.ts.
export type CartView = "pending" | "loading" | "error" | "empty" | "items";

export function cartView({ ready, storageError, lines, pending }: { ready: boolean; storageError: string; lines: number; pending: boolean }): CartView {
  if (pending) return "pending";
  if (!ready) return storageError ? "error" : "loading";
  return lines > 0 ? "items" : "empty";
}
