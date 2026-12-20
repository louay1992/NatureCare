// One trailing pass for all mounted cells. A late native measure must never
// start a request for a recycled tile, or while the next scroll is under way.
type Check = (current: () => boolean) => void;
function later(run: () => void) {
  const id = setTimeout(run, 200);
  return () => clearTimeout(id);
}
export function createIdlePass(schedule = later) {
  const checks = new Set<Check>();
  let revision = 0;
  let cancel: (() => void) | undefined;
  function scroll() {
    revision++;
    cancel?.();
    if (!checks.size) return;
    cancel = schedule(() => {
      cancel = undefined;
      const pass = revision;
      checks.forEach((check) => check(() => checks.has(check) && revision === pass));
    });
  }
  return {
    scroll,
    add(check: Check) {
      checks.add(check);
      if (!cancel) scroll();
      return () => {
        checks.delete(check);
        if (!checks.size) {
          cancel?.();
          cancel = undefined;
        }
      };
    },
  };
}
export const cardPass = createIdlePass();
