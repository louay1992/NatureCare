import React from "react";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";

export type ScratchGestureProps = {
  children: React.ReactElement;
  enabled: boolean;
  scratch: (x: number, y: number, start: boolean) => void;
  finish: (canceled?: boolean) => void;
};

export function ScratchGesture({ children, enabled, scratch, finish }: ScratchGestureProps) {
  const drag = usePanGesture({
    // Complete the native finger gesture even when the reveal request starts.
    enabled,
    minDistance: 1,
    maxPointers: 1,
    onActivate: (event) => scratch(event.x - event.translationX, event.y - event.translationY, true),
    onUpdate: (event) => scratch(event.x, event.y, false),
    onDeactivate: (event) => { if (!event.canceled) scratch(event.x, event.y, false); },
    onFinalize: (event) => finish(event.canceled),
  });
  return <GestureDetector gesture={drag} touchAction="none" userSelect="none">{children}</GestureDetector>;
}
