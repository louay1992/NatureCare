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
