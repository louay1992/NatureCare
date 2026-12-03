// «الدخول مرة لكل زيارة فعلية»: an animated icon enters once per real visit of its place, never because the screen
// rendered again, a balance refreshed, a sheet closed over it or the icon style was switched. A visit is a key the
// screen gives (e.g. "home:3", her third real visit of the home tab, see createVisitTracker); the item is the icon in
// it ("gear").
// A list row claims its entrance the first time it becomes visible in the visit, and never again in that visit.
// The memory belongs to one account: switching account forgets it. Pure, so the rules are tested with node.

import { iconTiming } from "./tokens.ts";

export type EntranceMemory = ReturnType<typeof createEntranceMemory>;

export function createEntranceMemory(now: () => number = () => Date.now()) {
  let account = "";
  let quietUntil = 0;
  const played = new Set<string>();
  const key = (visit: string, item: string) => `${visit}\u0001${item}`;
  return {
    account: () => account,
    /** A different account starts with a clean memory; the same account keeps it. */
    setAccount(id: string) {
      if (id === account) return;
      account = id;
      played.clear();
      quietUntil = 0;
    },
    /** Nothing enters for `ms` (the icon style was just switched): the icons come up settled, and their visit counts
     *  as entered so they do not play late either. */
    quiet(ms: number) {
      quietUntil = Math.max(quietUntil, now() + ms);
    },
    /** True the first time (visit, item) is claimed while not quiet; every later claim of the same pair is false. */
    claim(visit: string, item: string) {
      const id = key(visit, item);
      if (played.has(id)) return false;
      played.add(id);
      return now() >= quietUntil;
    },
    /** Whether (visit, item) has already entered (or was skipped by a quiet window). */
    seen(visit: string, item: string) {
      return played.has(key(visit, item));
    },
    /** Forget everything (sign-out). */
    clear() {
      played.clear();
      quietUntil = 0;
      account = "";
    },
  };
}

/** The app's one memory. Shell sets the account; the icons claim through useEntrance (see runtime.tsx). */
export const entranceMemory = createEntranceMemory();

// «زيارة فعلية»: arriving at a place counts as a new visit after a launch, after the app comes back from the
// background, or after at least `revisitAfter` away from it. Hopping between tabs (tens of times a day) is not a new
// visit, so the icons there do not replay their entrance each time (the frequency rule of the motion standard).
export type VisitTracker = ReturnType<typeof createVisitTracker>;
export function createVisitTracker(now: () => number = () => Date.now(), revisitAfter = iconTiming.revisitAfter) {
  const places = new Map<string, { count: number; leftAt: number | null }>();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** The current visit of a place (0 before the first arrival). */
    count: (place: string) => places.get(place)?.count ?? 0,
    arrive(place: string) {
      const visit = places.get(place) ?? { count: 0, leftAt: null };
      const fresh = visit.count === 0 || (visit.leftAt !== null && now() - visit.leftAt >= revisitAfter);
      visit.leftAt = null;
      places.set(place, visit);
      if (fresh) { visit.count += 1; emit(); }
    },
    leave(place: string) {
      const visit = places.get(place);
      if (visit && visit.leftAt === null) visit.leftAt = now();
    },
    /** The app went to the background: coming back to any place is a new visit. */
    background() {
      for (const visit of places.values()) visit.leftAt = Number.NEGATIVE_INFINITY;
    },
    clear() {
      places.clear();
      emit();
    },
  };
}
export const visitTracker = createVisitTracker();
