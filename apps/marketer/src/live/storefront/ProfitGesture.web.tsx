import React, { useRef } from "react";
import type { ProfitGestureProps } from "./ProfitGesture";

// Claim only a horizontal drag. A tap still belongs to the underlying accessible button.
export function ProfitGesture({ enabled, children, move, end, keyboard }: ProfitGestureProps) {
  const pointer = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  return (
    <div
      style={{ touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none" }}
      onKeyDown={(e) => {
        if (enabled && keyboard && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)) {
          e.preventDefault();
          keyboard(e.key);
        }
      }}
      onPointerDown={(e) => {
        if (!enabled || e.button !== 0 || !e.isPrimary) return;
        suppressClick.current = false;
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        if (!enabled || p?.id !== e.pointerId) return;
        const start = !p.dragging;
        if (start) {
          const dx = Math.abs(e.clientX - p.x),
            dy = Math.abs(e.clientY - p.y);
          if (dy > 8 && dy > dx) {
            pointer.current = null;
            return;
          }
          if (dx < 5) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          p.dragging = true;
          suppressClick.current = true;
        }
        move(e.clientX - e.currentTarget.getBoundingClientRect().left, start);
      }}
      onPointerUp={(e) => {
        const p = pointer.current;
        if (p?.id !== e.pointerId) return;
        pointer.current = null;
        if (enabled && p.dragging) {
          move(e.clientX - e.currentTarget.getBoundingClientRect().left, false);
          end?.(false);
        }
      }}
      onPointerCancel={() => {
        if (pointer.current?.dragging) end?.(true);
        pointer.current = null;
      }}
      onLostPointerCapture={(e) => {
        if (e.currentTarget === e.target) {
          if (pointer.current?.dragging) end?.(true);
          pointer.current = null;
        }
      }}
      onClickCapture={(e) => {
        if (suppressClick.current && e.detail > 0) {
          e.stopPropagation();
          e.preventDefault();
        }
        suppressClick.current = false;
      }}
    >
      {children}
    </div>
  );
}
