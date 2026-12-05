// A Facebook connection now survives a closed «إعلاناتي» through metaConnect.ts (storage, never the token); this generic
// one-shot transfer stays for the shell's lock handling.
type MetaDiscoveryTask = { readonly pending: boolean; discard: () => void };

type Capture<T> = { value: T; discard: () => void };

/** A one-shot transfer between the old and new views, scoped to the current account and JS process. */
export function createMetaHandoff<T>(ttlMs: number) {
  type Stored = Capture<T> & { owner: string; until: number; timer: ReturnType<typeof setTimeout> };
  let bound: { owner: string; capture: () => Capture<T> | undefined } | undefined;
  let stored: Stored | undefined;

  function clear(owner: string) {
    if (stored?.owner !== owner) return;
    const entry = stored;
    stored = undefined;
    clearTimeout(entry.timer);
    entry.discard();
  }

  return {
    bind(owner: string, capture: () => Capture<T> | undefined) {
      const entry = { owner, capture };
      bound = entry;
      return () => { if (bound === entry) bound = undefined; };
    },
    suspend(owner: string) {
      if (bound?.owner !== owner) return;
      const captured = bound.capture();
      if (!captured) return;
      if (stored) clear(stored.owner);
      const entry: Stored = { ...captured, owner, until: Date.now() + ttlMs,
        timer: setTimeout(() => { if (stored === entry) clear(owner); }, ttlMs) };
      stored = entry;
    },
    peek(owner: string, now = Date.now()) {
      return stored?.owner === owner && stored.until > now ? stored.value : undefined;
    },
    take(owner: string, expected: T) {
      if (stored?.owner !== owner || stored.value !== expected) return false;
      if (stored.until <= Date.now()) { clear(owner); return false; }
      clearTimeout(stored.timer);
      stored = undefined;
      return true;
    },
    clear,
  };
}

export type MetaResume = {
  route: { tab: "home" | "pages" } | { compose: string | null };
  /** The wizard now saves its draft to the server as she types, so no draft rides along. */
  draft?: never;
  task: MetaDiscoveryTask;
};

export const adsMetaHandoff = createMetaHandoff<MetaResume>(5 * 60_000);
