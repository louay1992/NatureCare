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
 * How far past the reachable bottom a place may sit and still count as reached. Android reports the offset as float32
 * DIPs converted from pixels while the content and viewport arrive as layout floats, so the place she left at the very
 * bottom can come back a hair beyond content - viewport; an exact comparison would never let that restore finish.
 */
const REACH_SLACK = 1;

/**
 * One attempt at a restore. Right after the route changes the list may not be laid out yet (the details' height is
 * still the one measured, or the remounted list has no content yet), so scrolling to the target would be clamped short.
 * Scroll as far as can be reached now and keep the restore pending until the content is tall enough; until the
 * viewport is measured the target cannot be confirmed reachable, except the top, which always is.
 *
 * `settled` is the last attempt, once the list has had time to lay out after the route change: the place may never be
 * reachable again (she archived or cancelled the last card from its details, a refresh shortened the list, or the list
 * is now shorter than the screen), and a restore left pending would ignore every scroll she makes and pull the list
 * back to the stale place on the next content change. So it lands as close as the list allows and ends.
 */
export function restoreStep(target: number, contentHeight: number, viewportHeight: number, settled = false): { y: number; done: boolean } {
  const goal = measure(target);
  if (goal === 0) return { y: 0, done: true };
  const viewport = measure(viewportHeight);
  const reachable = Math.max(0, measure(contentHeight) - viewport);
  return { y: Math.min(goal, reachable), done: settled || viewport > 0 && goal <= reachable + REACH_SLACK };
}

/** Where a list route stands: a tab, or a campaign's details opened from a tab. */
export type ListRoute<T extends string = string> = { tab: T } | { id: string; from: T };

/**
 * Where the wizard is opened from, so closing it returns there (home's resume card, «حملاتي», or the details she pressed
 * «تعديل» or «إرسال» in), with the arrival "back" that brings back that list's place. Never the wizard itself.
 */
export function wizardOrigin<T extends string>(current: ListRoute<T> | { compose: unknown; key: string; from: ListRoute<T> }): ListRoute<T> {
  return "compose" in current ? current.from : current;
}

/**
 * Where closing the wizard lands: its origin, unless that origin is a campaign's details and the campaign is gone (she
 * deleted the draft from inside the wizard): then the tab those details were opened from.
 */
export function wizardReturn<T extends string>(from: ListRoute<T>, gone: (id: string) => boolean): ListRoute<T> {
  return "id" in from && gone(from.id) ? { tab: from.from } : from;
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
