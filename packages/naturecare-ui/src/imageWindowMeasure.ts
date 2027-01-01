// The native fallback is driven by actual list scroll/layout events. Dropping
// the last scroll while measureInWindow is still pending can strand a cell.
type Check = () => void;
export const buffer = 420;
export function makeWindow() {
  const waiting = new Set<Check>();
  return {
    add(check: Check) {
      waiting.add(check);
      return () => { waiting.delete(check); };
    },
    scroll() {
      waiting.forEach(check => check());
    },
  };
}

type Box = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };

export function waitInList(node: Box, screenHeight: () => number, reveal: Check) {
  let active = true;
  let measuring = false;
  let dirty = false;
  function check() {
    if (!active) return;
    if (measuring) {
      dirty = true;
      return;
    }
    measuring = true;
    node.measureInWindow((_x, y, width, height) => {
      measuring = false;
      if (!active) return;
      // Only the vertical list owns this signal. Horizontal rails in its
      // header must not depend on a vertical scroll to reveal their content.
      if (width > 0 && height > 0 && y < screenHeight() + buffer && y + height > -buffer) {
        active = false;
        reveal();
      } else if (dirty) {
        // A visible result remains useful during a fling. Only retry a
        // negative result if the scroll offset changed while it was pending.
        dirty = false;
        check();
      }
    });
  }
  return { check, cancel() { active = false; } };
}
