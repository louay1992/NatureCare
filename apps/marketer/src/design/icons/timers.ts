// Timers an icon schedules for itself (reduced motion jumps between still states on a clock, a bag waits for a landing).
// All of them stop with the next event and when the icon leaves, so nothing lands on a screen she has left.
import { useEffect, useState } from "react";

export type IconTimers = { after: (ms: number, run: () => void) => void; clear: () => void };

export function useIconTimers(): IconTimers {
  const [timers] = useState(() => {
    const pending = new Set<ReturnType<typeof setTimeout>>();
    return {
      after(ms: number, run: () => void) {
        const id = setTimeout(() => { pending.delete(id); run(); }, ms);
        pending.add(id);
      },
      clear() {
        pending.forEach(clearTimeout);
        pending.clear();
      },
    };
  });
  useEffect(() => () => timers.clear(), [timers]);
  return timers;
}
