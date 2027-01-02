// Back in the browser lives in the shared kit (packages/naturecare-ui/src/webBack.ts), which the captain web uses too. Here it gets its hook.
import { useEffect, useRef } from "react";
import { webBack, type BackRegistration } from "../../../../../packages/naturecare-ui/src/webBack.ts";

export * from "../../../../../packages/naturecare-ui/src/webBack.ts";

/**
 * Closes a layer with the browser's Back (and the Android back gesture, and the iOS edge swipe) while `active`. The
 * newest active layer answers first. `onBack` returning false passes Back on to the layer below; anything else counts as
 * handled (staying open while busy is fine). Does nothing on the phone: Android's Back keeps its BackHandler.
 */
export function useWebBack(active: boolean, onBack: () => boolean | void, { beforeGesture = false }: { beforeGesture?: boolean } = {}) {
  const handler = useRef(onBack);
  useEffect(() => { handler.current = onBack; });
  const registration = useRef<BackRegistration | null>(null);
  // Registered once, at mount, so it keeps its place under the layers opened after it; the next effect of the same
  // commit sets whether it is active (the history is only touched after both, in one microtask).
  useEffect(() => {
    const back = webBack();
    if (!back) return;
    registration.current = back.register({ active: false, beforeGesture, run: () => handler.current() });
    return () => { registration.current?.remove(); registration.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { registration.current?.setActive(active); }, [active]);
}
