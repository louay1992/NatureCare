import React, { useRef } from "react";
import type { ScratchGestureProps } from "./ScratchGesture";

/** Browser pointer capture keeps a stroke on the foil without taking the RN Web
 * responder used by the surrounding Back and retry buttons. */
export function ScratchGesture({ children, enabled, scratch, finish }: ScratchGestureProps) {
  const pointer = useRef<number | null>(null);
  const mark = (event: React.PointerEvent<HTMLDivElement>, start: boolean) => {
    const box = event.currentTarget.getBoundingClientRect();
    scratch(event.clientX - box.left, event.clientY - box.top, start);
  };
  const end = (event: React.PointerEvent<HTMLDivElement>, canceled = false) => {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    if (!canceled) mark(event, false);
    finish(canceled);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return <div style={{ position: "absolute", inset: 0, touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}
    onPointerDown={(event) => {
      if (!enabled || pointer.current !== null || event.button !== 0) return;
      pointer.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      mark(event, true);
    }}
    onPointerMove={(event) => { if (pointer.current === event.pointerId) mark(event, false); }}
    onPointerUp={(event) => end(event)} onPointerCancel={(event) => end(event, true)}
    onLostPointerCapture={(event) => end(event, true)}>{children}</div>;
}
