// A single in-memory entry owned by one mounted assignment. Nothing is written
// to the offline snapshot. A save is never coalesced with another operation.
export function shippingReference<T, Changes>(request: (changes?: Changes) => Promise<T>, now = Date.now) {
  let version = 0;
  let last: { at: number; value: T } | undefined;
  let pending: Promise<T> | undefined;
  let writing: Promise<T> | undefined;
  const listeners = new Set<(result: T) => void>();
  const publish = (ticket: number, value: T) => {
    if (ticket !== version) throw new Error("تغيّر إسناد الشحن، حدّث البيانات.");
    last = { at: now(), value };
    listeners.forEach((notify) => notify(value));
    return value;
  };
  return {
    invalidate() {
      ++version;
      last = pending = writing = undefined;
    },
    subscribe(notify: (value: T) => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    read() {
      if (writing) return writing;
      if (pending) return pending;
      const age = last ? now() - last.at : -1;
      if (last && age >= 0 && age < 60_000) return Promise.resolve(last.value);
      const ticket = ++version;
      pending = request().then((value) => publish(ticket, value))
        .finally(() => { if (version === ticket) pending = undefined; });
      return pending;
    },
    save(changes: Changes) {
      if (writing) return Promise.reject(new Error("انتظر اكتمال الحفظ الجاري."));
      last = pending = undefined;
      const ticket = ++version;
      writing = request(changes).then((value) => publish(ticket, value))
        .finally(() => { if (version === ticket) writing = undefined; });
      return writing;
    },
  };
}

export function assignmentKey(owner: string, captain: string, warehouse: string | null | undefined,
  orders: ReadonlyArray<{ shipping_company_id?: string | null; area_id?: string | null }>) {
  return JSON.stringify([owner, captain, warehouse, [...new Set(orders.map((order) =>
    JSON.stringify([order.shipping_company_id, order.area_id])))].sort()]);
}
