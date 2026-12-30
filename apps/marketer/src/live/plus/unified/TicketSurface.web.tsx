import React, { useEffect, useRef } from "react";
import { applyTicket } from "./ticketApi";
import { createTicketBridge, type TicketSurfaceProps } from "./ticketBridge";
import { mountTear } from "./tearDocument";

export default function TicketSurface({ initial, settings, close, ready }: TicketSurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  const bridge = useRef<ReturnType<typeof createTicketBridge> | null>(null);
  const first = useRef(settings);
  useEffect(() => {
    const view = host.current!;
    const root = view.shadowRoot ?? view.attachShadow({ mode: "open" });
    const connection = createTicketBridge({
      initial, settings: first.current, close, ready, apply: applyTicket,
      send: text => surface.receive(text),
    });
    // No messages from window or other frames. Only this mounted document has the callback.
    const surface = mountTear(root, text => queueMicrotask(() => connection.receive(text)));
    bridge.current = connection;
    return () => {
      bridge.current = null;
      connection.stop();
      surface.leave();
      root.replaceChildren();
    };
  }, [initial, close, ready]);
  useEffect(() => { bridge.current?.update(settings); }, [settings]);
  return <div ref={host} dir="rtl" style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }} />;
}
