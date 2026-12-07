/**
 * Her place in each «إعلاناتي» list, so Back returns her to the same card (with the same filters, which AdsRoot already
 * keeps), as the products list does.
 *
 * The ads section does not use a navigator. A campaign's details are drawn inside the same ScrollView as the list they
 * were opened from (only the AdScene key changes), so the native offset the list leaves behind is clamped by the
 * shorter details and moved by any scroll on them; and the wizard replaces the whole tree, so the list's ScrollView
 * unmounts and comes back at its top. Nothing native can be trusted to remember the place: it is kept here, per tab,
 * and restored on the way back. Pure on purpose (no React, no React Native) so the node tests can import it.
 */

/** The last offset she left each tab at, keyed by tab. */
export type ListPlaces = Partial<Record<string, number>>;

/** Where a route is reached from: the same three movements the AdScene plays. */
export type Arrival = "forward" | "back" | "peer";

const measure = (value: number) => Number.isFinite(value) && value > 0 ? value : 0;

/**
 * The offset to show a route at, or null when the list has nothing to restore.
 * - A campaign always opens at its top: a record starts where it starts, like each wizard step.
 * - A tab reached by Back returns to where she left it (details, the wizard, or a sub-page back to home).
 * - A tab reached forward or from a peer tab starts at its top: she chose something new, so she reads it from the start.
 * - The wizard owns its own scroller.
 */
export function arrivalOffset(places: ListPlaces, next: { tab: string } | { id: string } | { compose: unknown }, arrival: Arrival): number | null {
  if ("compose" in next) return null;
  if ("id" in next) return 0;
  return arrival === "back" ? measure(places[next.tab] ?? 0) : 0;
}

/**
 * One attempt at a restore. Right after the route changes the list may not be laid out yet (the details' height is
 * still the one measured, or the remounted list has no content yet), so scrolling to the target would be clamped short.
 * Scroll as far as can be reached now and keep the restore pending until the content is tall enough; until the
 * viewport is measured the target cannot be confirmed reachable, except the top, which always is.
 */
export function restoreStep(target: number, contentHeight: number, viewportHeight: number): { y: number; done: boolean } {
  const goal = measure(target);
  if (goal === 0) return { y: 0, done: true };
  const viewport = measure(viewportHeight);
  const reachable = Math.max(0, measure(contentHeight) - viewport);
  return { y: Math.min(goal, reachable), done: viewport > 0 && goal <= reachable };
}

/**
 * Record a scroll under the tab on screen. While a campaign or the wizard is on screen (`here` is null) the shared
 * ScrollView's offset belongs to them, and while a restore is pending the offsets are the clamped steps toward it:
 * neither may overwrite the place she left. The same object comes back when nothing changes.
 */
export function recordPlace(places: ListPlaces, here: string | null, y: number, restoring: boolean): ListPlaces {
  if (here === null || restoring) return places;
  return { ...places, [here]: measure(y) };
}
