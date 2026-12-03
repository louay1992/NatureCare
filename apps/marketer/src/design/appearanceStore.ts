// Her appearance (colours, text size, corners and icon style), saved per account in the phone's encrypted storage
// under "appearance.<account>", as before. One place decides what is shown: a preview while the appearance sheet is
// open, otherwise what is saved. A preview never changes what is saved; cancelling returns to it; a failed save keeps
// the saved value (the sheet keeps her draft to retry). A late read never overwrites a save made after it started.
// Pure (the storage is passed in), so the rules are tested with node.

import { defaultAppearance, readAppearance, type AppearanceOptions } from "./appearance.ts";

export type AppearanceStorage = {
  get: <T>(key: string) => Promise<T | null>;
  set: (key: string, value: unknown) => Promise<void>;
};

export const appearanceKey = (owner: string) => "appearance." + owner;

export function createAppearanceStore(storage: AppearanceStorage, owner: string, initial?: AppearanceOptions) {
  const key = appearanceKey(owner);
  let saved = initial ?? defaultAppearance;
  let preview: AppearanceOptions | undefined;
  let writes = 0;
  let snapshot = { saved, shown: saved };
  const listeners = new Set<() => void>();
  const emit = () => {
    snapshot = { saved, shown: preview ?? saved };
    listeners.forEach((listener) => listener());
  };
  return {
    /** What is saved and what is shown now (the same object until something changes, for useSyncExternalStore). */
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Reads the saved appearance of this account (values saved before an option existed get its default). */
    async load() {
      const started = writes;
      const value = await storage.get(key);
      if (writes !== started) return;
      saved = readAppearance(value);
      emit();
    },
    /** Shows a choice everywhere without saving it. */
    preview(value: AppearanceOptions | undefined) {
      preview = value;
      emit();
    },
    /** Saves, then shows what was saved. A failure throws and leaves the saved value and the preview as they were. */
    async save(value: AppearanceOptions) {
      writes += 1;
      await storage.set(key, value);
      saved = value;
      preview = undefined;
      emit();
    },
  };
}
export type AppearanceStore = ReturnType<typeof createAppearanceStore>;
