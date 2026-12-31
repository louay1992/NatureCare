import React, { useEffect, useRef } from "react";
import { mountGoal } from "./goalScene";
import { connectPrize, type SurfaceProps } from "./protocol";

export default function GoalSurface({ initial, current, ready, failed }: SurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = host.current!;
    const root = view.shadowRoot ?? view.attachShadow({ mode: "open" });
    const link = connectPrize({ initial, current, ready, failed }, (msg) => surface.receive(msg));
    const surface = mountGoal(root, (action) => {
      void link.handle(action);
    });
    surface.receive(initial);
    return () => {
      link.stop();
      surface.leave();
    };
  }, [initial, current, ready, failed]);
  return <div ref={host} dir="rtl" style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }} />;
}
