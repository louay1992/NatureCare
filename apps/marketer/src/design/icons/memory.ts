// «الدخول مرة لكل زيارة فعلية»: an animated icon enters once per real visit of its place, never because the screen
// rendered again, a balance refreshed, a sheet closed over it or the icon style was switched. A visit is a key the
// screen gives (e.g. "home:3", the third time she came back to the home tab); the item is the icon in it ("gear").
// A list row claims its entrance the first time it becomes visible in the visit, and never again in that visit.
// The memory belongs to one account: switching account forgets it. Pure, so the rules are tested with node.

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
