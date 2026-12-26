import React from "react";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";

export type ProfitGestureProps = {
  enabled: boolean;
  children: React.ReactElement;
  move: (x: number, start: boolean) => void;
};

export function ProfitGesture({ enabled, children, move }: ProfitGestureProps) {
  const pan = usePanGesture({
    enabled,
    activeOffsetX: [-5, 5],
    failOffsetY: [-8, 8],
    maxPointers: 1,
    onActivate: (e) => move(e.x, true),
    onUpdate: (e) => move(e.x, false),
    onDeactivate: (e) => {
      if (!e.canceled) move(e.x, false);
    },
  });
  return (
    <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
      {children}
    </GestureDetector>
  );
}
