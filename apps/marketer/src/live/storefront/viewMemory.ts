// Where she was on a screen she left (the customers list, a product page), as pure rules. Shell keeps these memories in
// refs, never in state: a screen reports its offset as she scrolls (every 100ms), only the next visit reads it (the
// value a screen starts from when it mounts again), and a state update per scroll event re-rendered the whole shell,
// every tab and the top layer, about ten times a second, which is the stutter she felt while scrolling.

/** The offset worth coming back to. iOS reports a negative offset while the list bounces past its top (and the last
 *  throttled event can be one of those), and scrolling a ScrollView to a negative offset leaves the page pulled down
 *  with nothing to spring it back; so anything at or above the top, or not a number, is the top. */
export function restingOffset(y: number): number {
  return Number.isFinite(y) && y > 0 ? y : 0;
}

/** A product page's memory, keyed by marketer and product so another account on the same phone never inherits it. */
export function productViewKey(owner: string, productId: string): string {
  return owner + ":" + productId;
}
