// Holds what would move the layout while she is pressing on the web (pressHold.ts): a fresh answer that inserts or
// grows a card above the control she is tapping waits until her press has been delivered, then appears, so a tap is
// never lost to the page jumping away under her finger. On the phone nothing is ever held: everything draws as before.
import React, { useEffect, useReducer } from "react";
import { Platform } from "react-native";
import { createPressTracker, type PressTracker } from "./pressHold";

const tracker: PressTracker = createPressTracker(
  Platform.OS === "web" && typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : undefined,
  (task) => { setTimeout(task, 0); },
);

/** True while a press is under way; a screen that rendered during one renders again once it is over. */
export function usePressHeld(): boolean {
  const held = tracker.held();
  const [, wake] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!held) return;
    // The press may have ended between the render and this effect.
    if (!tracker.held()) { wake(); return; }
    return tracker.onRelease(wake);
  }, [held]);
  return held;
}

/** Its children as they were drawn before the press while `held` (from usePressHeld), the latest once it is over. Only
 *  this part waits: the children's own state (a press on them, their animations) keeps running. */
export const SteadyWhilePressed = React.memo(function SteadyWhilePressed({ children }: { held: boolean; children: React.ReactNode }) {
  return <>{children}</>;
}, (_before, next) => next.held);
