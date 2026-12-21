import { useEffect, useLayoutEffect, useState } from "react";
import { AppState, Platform, type GestureResponderEvent } from "react-native";

// Only the inline notices wait for a press. Sync, order submission and retry always use the real connection.
export function useBannerPress(offline: boolean) {
  const [shownOffline, setShownOffline] = useState(offline);
  const [press] = useState(() => {
    let held = false;
    let pending: boolean | undefined;
    let frame: number | undefined;
    function start() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      held = true;
    }
    function finish() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      held = false;
      if (pending !== undefined) setShownOffline(pending);
      pending = undefined;
    }
    function end() {
      // Let the browser dispatch click (or native Pressability dispatch onPress) before moving its target.
      if (held && frame === undefined) frame = requestAnimationFrame(finish);
    }
    function releaseTouch(event: GestureResponderEvent) {
      if (!event.nativeEvent.touches.length) end();
    }
    return {
      start, end, finish,
      update(value: boolean) {
        if (held) pending = value;
        else setShownOffline(value);
      },
      dispose() { pending = undefined; finish(); },
      native: { onTouchStartCapture: start, onTouchEndCapture: releaseTouch, onTouchCancelCapture: releaseTouch },
    };
  });

  useLayoutEffect(() => { press.update(offline); }, [offline, press]);
  useEffect(() => {
    if (Platform.OS !== "web") {
      const sub = AppState.addEventListener("change", (state) => { if (state !== "active") press.finish(); });
      return () => { sub.remove(); press.dispose(); };
    }
    // Capture also sees releases outside the original control and events stopped by nested controls.
    const pointers = new Set<number>();
    const down = (e: PointerEvent) => { pointers.add(e.pointerId); press.start(); };
    const up = (e: PointerEvent) => { pointers.delete(e.pointerId); if (!pointers.size) press.end(); };
    const reset = () => { pointers.clear(); press.finish(); };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("blur", reset);
      press.dispose();
    };
  }, [press]);

  return { shownOffline, touchHandlers: Platform.OS === "web" ? undefined : press.native };
}
