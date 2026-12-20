// A live channel's local fan-out, generalised from the captain's liveBus (apps/captain/src/services/liveBus.ts). The
// owner of a channel sets its state and emits what it heard; screens with their own small reads listen here and keep only
// a slow safety read while the channel covers their data, or poll at their own period when it does not.
export type LiveBusListener = (kind: string, id: string | null) => void;

export type LiveBus<S extends string> = {
  state(): S;
  covered(): boolean;
  /** The poll period a screen should use now: its own period unless the channel covers its data. */
  period(base: number): number;
  setState(next: S): void;
  emit(kind: string, id: string | null): void;
  on(fn: LiveBusListener): () => void;
};

export function createLiveBus<S extends string>(options: { initial: S; covered: (state: S) => boolean; slowMs?: number }): LiveBus<S> {
  const listeners = new Set<LiveBusListener>();
  const slow = options.slowMs ?? 15 * 60_000;
  let current = options.initial;
  const notify = (kind: string, id: string | null) => {
    for (const fn of [...listeners]) fn(kind, id);
  };
  return {
    state: () => current,
    covered: () => options.covered(current),
    period: (base) => (options.covered(current) ? slow : base),
    setState(next) {
      if (next === current) return;
      const changed = options.covered(next) !== options.covered(current);
      current = next;
      // Listeners re-arm their timers only when the coverage changes.
      if (changed) notify("state", null);
    },
    emit: notify,
    on(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
