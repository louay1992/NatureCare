// A press in progress on the web: from the pointer going down until the click it makes has been delivered. A screen
// whose content arrives late (a fresh answer replacing the copy drawn first) holds a change that would move what is
// under her finger until the press is over, so a tap is never lost to the page jumping away mid-press
// (useSteadyWhilePressed.ts). Kept free of React Native so the node tests can drive it.

type PointerLike = { pointerId?: number; target?: unknown };
type Target = {
  addEventListener(type: string, listener: (event: PointerLike) => void, options?: boolean | { capture?: boolean; passive?: boolean }): void;
};

export type PressTracker = {
  /** True while a pointer is down, and until the click of the last one up has been delivered. */
  held(): boolean;
  /** Called once each time the hold ends; answers a function that stops it. */
  onRelease(listener: () => void): () => void;
};

/** Watches the pointers of `target` (the page's window; none on the phone, where nothing is ever held). `later` runs a
 *  task after the current input event and the click that follows it (a zero timeout in the browser). */
export function createPressTracker(target: Target | undefined, later: (task: () => void) => void): PressTracker {
  const down = new Set<number>();
  const listeners = new Set<() => void>();
  let holding = false;
  const release = () => {
    if (!holding || down.size) return;
    holding = false;
    for (const listener of [...listeners]) listener();
  };
  const settle = () => later(release);
  if (target) {
    const options = { capture: true, passive: true };
    target.addEventListener("pointerdown", (event) => { down.add(event.pointerId ?? 0); holding = true; }, options);
    const up = (event: PointerLike) => { down.delete(event.pointerId ?? 0); settle(); };
    target.addEventListener("pointerup", up, options);
    target.addEventListener("pointercancel", up, options);
    // The page lost focus mid-press (another app, a system dialog): no pointerup will come for those pointers. A control
    // of the page losing it (a sheet's title, as she presses a row under it) passes here too, and ends nothing.
    target.addEventListener("blur", (event) => { if (event.target && event.target !== target) return; down.clear(); settle(); }, options);
  }
  return {
    held: () => holding,
    onRelease: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
