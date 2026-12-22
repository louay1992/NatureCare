// The shared availability labels' state: the read from the server, its retry state, the copy kept on the phone, and
// forgetting them with the account. availabilityService.ts runs one of these with the real server read, vault and stores;
// the tests run it with stubs (tests/label-catalogue.test.ts). Free of React Native, so it runs under node.
import { settleLabels, type Labels } from "../workspaceSync.ts";

export const LABELS_KEY = "availability.catalogue";
/** When the labels were last read (`at`), whether a read is in flight, how many reads failed in a row and when the
 *  next retry may run (`next`). */
export type LabelStatus = { failures: number; at: number; loading: boolean; next: number };
type Cell<T> = { get(): T; set(next: T): void };
type Storage = { get<T>(key: string): Promise<T | null>; set(key: string, value: unknown): Promise<void>; remove(key: string): Promise<void> };

export function createLabelCatalogue<L extends Labels>(deps: {
  /** The server read: null when the server has no availability. */
  read: () => Promise<L | null>;
  /** The copy on the phone, checked; null when unreadable. */
  parse: (saved: unknown) => L | null;
  vault: Storage;
  /** undefined: not read yet; null: the server has no availability; else the labels. */
  labels: Cell<L | null | undefined>;
  status: Cell<LabelStatus>;
  retryDelay: (failures: number) => number;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  let restored = false;
  let reading: Promise<void> | null = null;
  /** Bumped when the account changes: a read still in flight for the earlier account is dropped when it lands. */
  let generation = 0;
  /** When the copy on the phone was last written (0: not this launch). */
  let savedAt = 0;
  /** The labels come with the catalogue sync (its labels lane, kept with the workspace copy): no separate read, no
   *  separate copy. Off on a server without the sync, and with the account. */
  let lane = false;
  let separateCopyRemoved = false;
  return {
    /** The copy on the phone, once per launch, unless a read or a change of account came first. */
    restore() {
      if (restored || lane) return;
      restored = true;
      const started = generation;
      void deps.vault.get<L>(LABELS_KEY).then((saved) => {
        const read = saved ? deps.parse(saved) : null;
        if (read && deps.labels.get() === undefined && started === generation) deps.labels.set(read);
      }).catch(() => {});
    },
    load(force = false): Promise<void> {
      if (lane) return Promise.resolve();
      if (reading) return reading;
      const previous = deps.status.get();
      if (!force && previous.next > now()) return Promise.resolve();
      deps.status.set({ ...previous, loading: true });
      const started = generation;
      const read: Promise<void> = deps.read()
        .then((next) => {
          if (started !== generation) return;
          const at = now();
          if (next) {
            // Unchanged labels keep their products object and skip the 390 KB write (workspaceSync.settleLabels).
            const settled = settleLabels(deps.labels.get(), next, savedAt, at);
            deps.labels.set(settled.labels);
            if (settled.write) { savedAt = at; void deps.vault.set(LABELS_KEY, settled.labels).catch(() => {}); }
          } else {
            deps.labels.set(next);
            savedAt = 0;
            void deps.vault.remove(LABELS_KEY).catch(() => {});
          }
          deps.status.set({ at, failures: 0, loading: false, next: 0 });
        })
        .catch(() => {
          if (started !== generation) return;
          const failures = previous.failures + 1;
          deps.status.set({ ...previous, failures, loading: false, next: now() + deps.retryDelay(failures) });
        })
        .finally(() => { if (reading === read) reading = null; });
      reading = read;
      return reading;
    },
    /** Sign-out and a change of account: the labels, their refresh state and the copy on the phone go; a read or a
     *  restore still in flight is dropped when it lands; the next account reads its own with its first catalogue. */
    /** The labels of a catalogue sync (catalogueSync/merge.ts LabelState, checked by `parse`'s caller): shown at once and
     *  confirmed now, or at `confirmedAt` (labels restored with the copy on the phone are as old as that copy, so the
     *  notice that they may have changed still shows). `null`: the server has no sync (the old full read), so the
     *  separate read takes over again. */
    accept(next: L | null, confirmedAt?: number) {
      if (next === null) { lane = false; return; }
      if (!lane) { generation++; reading = null; }
      lane = true;
      if (deps.labels.get() !== next) deps.labels.set(next);
      deps.status.set({ at: confirmedAt ?? now(), failures: 0, loading: false, next: 0 });
      if (!separateCopyRemoved) {
        separateCopyRemoved = true;
        savedAt = 0;
        void deps.vault.remove(LABELS_KEY).catch(() => {});
      }
    },
    /** The labels shown are still the server's (a wide event's wait retry that brought none, `checkedAt` its time): the
     *  time they were confirmed moves in place, with no listener told, so nothing is drawn again every 2-3 s. The
     *  notice reads it at its next look (every 30 s). */
    confirm(checkedAt?: string) {
      const held = deps.labels.get();
      if (!lane || !held) return;
      if (checkedAt !== undefined) held.checked_at = checkedAt;
      deps.status.get().at = now();
    },
    forget() {
      generation++;
      savedAt = 0;
      lane = false;
      separateCopyRemoved = false;
      reading = null;
      deps.labels.set(undefined);
      deps.status.set({ failures: 0, at: 0, loading: false, next: 0 });
      return deps.vault.remove(LABELS_KEY).catch(() => {});
    },
  };
}
