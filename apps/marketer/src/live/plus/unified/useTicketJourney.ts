import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useToast } from "@naturecare/ui";
import { useStableCallback } from "../../stable";
import type { Activity } from "../../storefront/activity";
import { getTicket } from "./ticketApi";
import type { Ticket, TicketDestination, TicketRef } from "./ticket";
import { createTicketQueue } from "./ticketQueue";

type Entry = {
  owner: string;
  activity?: Activity;
  ready: boolean;
  idle: boolean;
  draw: (ticket: TicketRef, history: boolean) => void;
  inbox: () => void;
};

export function useTicketJourney({ owner, activity, ready, idle, draw, inbox }: Entry) {
  const toast = useToast();
  const [visible, setVisible] = useState<{ owner: string; ticket: Ticket } | null>(null);
  const [foreground, setForeground] = useState(() => AppState.currentState !== "background" && AppState.currentState !== "inactive");
  const queue = useRef<ReturnType<typeof createTicketQueue> | null>(null);
  const saved = useStableCallback((target: TicketRef) => draw(target, false));
  const problem = useStableCallback((message: string, retry?: () => void) => {
    toast.show({ title: "قرعة المبيعات", message, meaning: "problem", action: retry ? { label: "إعادة المحاولة", onPress: retry } : undefined });
  });

  useEffect(() => {
    const instance = createTicketQueue({
      read: getTicket, saved, problem,
      present: ticket => setVisible(ticket ? { owner, ticket } : null),
    });
    queue.current = instance;
    const sub = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => { sub.remove(); queue.current = null; instance.stop(); };
  }, [owner, problem, saved]);

  // Existing inbox refreshes cover cold start, returning to the app and targeted notifications.
  // A hint is consumed only once per response. Navigation never replays it.
  const seen = useRef<Activity | undefined>(undefined);
  useEffect(() => {
    const hint = activity !== seen.current ? activity?.plus_ticket_pending : undefined;
    seen.current = activity;
    queue.current?.wake(ready && foreground, idle && foreground, hint);
  }, [activity, ready, idle, foreground, owner]);

  const openTicket = useStableCallback((ref: TicketRef) => queue.current?.open(ref));
  const closeTicket = useStableCallback((ticket: Ticket, destination?: TicketDestination) => {
    if (owner !== visible?.owner || ticket.uid !== visible.ticket.uid || ticket.id !== visible.ticket.id) return;
    queue.current?.close(ticket);
    if (destination === "inbox") inbox();
    else if (destination === "draw" || destination === "tickets") draw(ticket, destination === "tickets");
  });
  return { ticket: visible?.owner === owner ? visible.ticket : null, openTicket, closeTicket };
}
