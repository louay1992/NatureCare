// Display data only. No sessions, prices, balances or permission decisions are kept here.
export const REFERENCE_MS = 5 * 60_000;
export const reuseReferences = process.env.EXPO_PUBLIC_SALES_REFERENCE_CACHE !== "off";

export function referenceRead<T>(keep: (value: T) => boolean, ttl = REFERENCE_MS, now = Date.now) {
  let slot: { promise: Promise<T>; at?: number } | undefined;
  function clear() { slot = undefined; }
  function read(load: () => Promise<T>) {
    const time = now();
    if (slot && (slot.at === undefined || (reuseReferences && time >= slot.at && time - slot.at < ttl))) return slot.promise;
    const promise: Promise<T> = load().then((value) => {
      if (slot?.promise !== promise) throw Object.assign(new Error("تغيّر نطاق القراءة."), { name: "AbortError" });
      if (keep(value)) slot.at = time;
      else clear();
      return value;
    }).catch((error) => {
      if (slot?.promise === promise) clear();
      throw error;
    });
    slot = { promise };
    return promise;
  }
  return { read, clear };
}

// One authenticated workspace in this JS process. A role/team change can happen without a token change.
// Reset both pending and completed reads synchronously, including on loss of access.
export function referenceScope() {
  let epoch = 0, key: string | undefined;
  const listeners = new Set<() => void>();
  return {
    current: () => epoch,
    available: () => key !== undefined,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    update(next?: string) {
      if (next !== undefined && key === next) return;
      key = next;
      epoch++;
      listeners.forEach((f) => f());
    },
  };
}

export const photoScope = referenceScope();
export const rewardScope = referenceScope();
export function resetSalesReferences() {
  photoScope.update();
  rewardScope.update();
}
