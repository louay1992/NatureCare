// One short-lived capture per request. A fast SMS may arrive before the challenge response.
export function captureCode(cleanup: () => void) {
  let stopped = false, pending = "";
  let listener: ((value: string) => void) | undefined;
  function cancel() {
    if (stopped) return;
    stopped = true;
    pending = ""; listener = undefined;
    cleanup();
  }
  function accept(value: string) {
    if (stopped || pending || !/^[0-9]{6}$/.test(value)) return;
    const fn = listener;
    if (!fn) { pending = value; return; }
    cancel();
    fn(value);
  }
  function attach(fn: (value: string) => void) {
    if (stopped) return;
    listener = fn;
    if (pending) {
      const value = pending;
      pending = "";
      accept(value);
    }
  }
  return { accept, attach, cancel };
}
