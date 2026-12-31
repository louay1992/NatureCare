// One read per active key. Never carry a previous answer through a new visit, revision or retry.
// Settle only in the slot that started this request, even if the transport ignores cancellation.
type Snapshot<T> = { phase: "loading" } | { phase: "failed"; error: unknown } | { phase: "ready"; value: T };
type Slot<T> = {
  read: (signal: AbortSignal) => Promise<T>;
  snapshot: Snapshot<T>;
  listeners: Set<() => void>;
  controller?: AbortController;
  stop?: () => void;
};

export function activeRead<T>() {
  const slots = new Map<string, Slot<T>>();
  const waiting: Snapshot<T> = { phase: "loading" };
  function refresh(key: string) {
    const slot = slots.get(key);
    if (!slot || slot.controller) return;
    const controller = new AbortController();
    slot.controller = controller;
    const publish = (next: Snapshot<T>) => {
      slot.snapshot = next;
      slot.listeners.forEach(fn => fn());
    };
    const finish = (result: Snapshot<T>) => {
      if (controller.signal.aborted) return;
      slot.controller = undefined;
      publish(result);
    };
    publish(waiting);
    void slot.read(controller.signal).then(value => finish({ phase: "ready", value }), error => finish({ phase: "failed", error }));
  }
  function subscribe(key: string, read: Slot<T>["read"], notify: () => void, watch?: () => () => void) {
    let slot = slots.get(key);
    if (!slot) {
      slot = { read, snapshot: waiting, listeners: new Set() };
      slots.set(key, slot);
    }
    slot.listeners.add(notify);
    if (slot.listeners.size === 1) { slot.stop = watch?.(); refresh(key); }
    return () => {
      slot.listeners.delete(notify);
      if (!slot.listeners.size) {
        slots.delete(key);
        slot.stop?.();
        slot.controller?.abort();
      }
    };
  }
  return { subscribe, refresh, snapshot: (key: string) => slots.get(key)?.snapshot ?? waiting };
}
