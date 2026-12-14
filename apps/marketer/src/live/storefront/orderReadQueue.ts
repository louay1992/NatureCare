// Mounted, virtualized cards share a small request budget. Work for recycled/unmounted
// cards is removed from the queue or cancelled at the transport; no customer data is cached globally.
export function createOrderReadQueue(limit = 3) {
  let active = 0;
  const queue: (() => void)[] = [];
  function drain() {
    while (active < limit && queue.length) queue.shift()!();
  }
  return function run<T>(read: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
      function cancelled() { const error = Error("Order read cancelled"); error.name = "AbortError"; return error; }
      const abort = () => {
        const index = queue.indexOf(start);
        if (index >= 0) { queue.splice(index, 1); reject(cancelled()); }
      };
      const start = () => {
        signal?.removeEventListener("abort", abort);
        if (signal?.aborted) { reject(cancelled()); return; }
        active += 1;
        Promise.resolve().then(() => {
          if (signal?.aborted) throw cancelled();
          return read(signal);
        }).then(resolve, reject).finally(() => { active -= 1; drain(); });
      };
      if (signal?.aborted) { reject(cancelled()); return; }
      queue.push(start);
      signal?.addEventListener("abort", abort, { once: true });
      drain();
    });
  };
}

/** Coalesce reads from a single mount cycle. No completed result or customer data is cached. */
export function batchCardReads<T>(
  single: (id: string, signal?: AbortSignal) => Promise<T>,
  batch: (ids: string[], signal: AbortSignal) => Promise<Record<string, T> | undefined>,
) {
  type Waiter = { id: string; signal?: AbortSignal; resolve: (value: T | PromiseLike<T>) => void; reject: (error: unknown) => void };
  let queued: Waiter[] = [];
  const cancelled = () => Object.assign(Error("Order read cancelled"), { name: "AbortError" });
  async function send(group: Waiter[]) {
    const live = group.filter(w => !w.signal?.aborted);
    for (const w of group) if (w.signal?.aborted) w.reject(cancelled());
    if (!live.length) return;
    const controller = new AbortController();
    const abort = () => { if (live.every(w => w.signal?.aborted)) controller.abort(); };
    for (const w of live) w.signal?.addEventListener("abort", abort);
    try {
      const result = live.length > 1 ? await batch([...new Set(live.map(w => w.id))], controller.signal) : undefined;
      for (const w of live) {
        if (w.signal?.aborted) w.reject(cancelled());
        else if (result === undefined) w.resolve(single(w.id, w.signal));
        else if (Object.prototype.hasOwnProperty.call(result, w.id)) w.resolve(result[w.id]);
        else w.reject(Error("الطلب غير متاح"));
      }
    } catch (error) { for (const w of live) w.reject(w.signal?.aborted ? cancelled() : error); }
    finally { for (const w of live) w.signal?.removeEventListener("abort", abort); }
  }
  return (id: string, signal?: AbortSignal) => new Promise<T>((resolve, reject) => {
    if (!queued.length) queueMicrotask(() => {
      const pending = queued;
      queued = [];
      for (let i = 0; i < pending.length; i += 40) void send(pending.slice(i, i + 40));
    });
    queued.push({ id, signal, resolve, reject });
  });
}

// Old gateways can return a bare 404 before PostgREST sees this new RPC.
// Never fan out a denied, failed or aborted read into follow-up requests.
export function cardBatchUnavailable(status: number, code?: string) {
  return code === "PGRST202" || (status === 404 && !code);
}
