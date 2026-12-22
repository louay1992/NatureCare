import { useRef } from "react";
import type { GestureResponderEvent, ViewProps } from "react-native";

// Web pressables can emit a click even after a drag returns to the start.
// Keep the maximum excursion for this pointer, never across new presses.
export function useTapGuard() {
  const origin = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const begin = (x: number, y: number) => {
    origin.current = { x, y };
    dragged.current = false;
  };
  const track = (x: number, y: number) => {
    const at = origin.current;
    if (at && Math.hypot(x - at.x, y - at.y) > 12) dragged.current = true;
  };
  const events: ViewProps = {
    onPointerDown: (e) => begin(e.nativeEvent.clientX, e.nativeEvent.clientY),
    onPointerMove: (e) => {
      if (e.nativeEvent.buttons) track(e.nativeEvent.clientX, e.nativeEvent.clientY);
    },
    onPointerUp: (e) => track(e.nativeEvent.clientX, e.nativeEvent.clientY),
    onTouchStart: (e) => begin(e.nativeEvent.pageX, e.nativeEvent.pageY),
    onTouchMove: (e) => track(e.nativeEvent.pageX, e.nativeEvent.pageY),
  };
  function isTap(e: GestureResponderEvent) {
    const { pageX, pageY } = e.nativeEvent;
    if (!pageX && !pageY) return true;
    track(pageX, pageY);
    return !dragged.current;
  }
  return { events, isTap };
}
