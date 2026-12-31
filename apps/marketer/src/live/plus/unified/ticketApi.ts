import { rpc } from "../../api";
import { drawRequest } from "./drawApi";
import { readTicket, receipt, unavailable, type Ticket, type TicketAction, type TicketRef } from "./ticket";

export async function getTicket(target: TicketRef | undefined, signal: AbortSignal, action: "next" | "open" | "tear" = target ? "open" : "next") {
  const value = await rpc<unknown>("marketer_plus_tear", {
    p_action: action, p_campaign: target?.id ?? null, p_ticket: target?.uid ?? null,
  }, signal);
  return readTicket(value, target);
}

export async function applyTicket(ticket: Ticket, action: TicketAction, signal: AbortSignal): Promise<Ticket> {
  if (ticket.status === "deposited" || (action === "tear" && ticket.status === "saved")) return ticket;
  if (action === "deposit" && ticket.status !== "saved") throw Error(unavailable);
  try {
    if (action === "deposit") {
      const state = await drawRequest("deposit", { id: ticket.id, uid: ticket.uid }, signal);
      return receipt(ticket, state);
    }
    const updated = await getTicket(ticket, signal, "tear");
    if (!updated || updated.status === "attached") throw Error(unavailable);
    return updated;
  } catch (problem) {
    // The request might have committed even though the response was lost. Read, never replay a write.
    if (signal.aborted || (problem instanceof Error && problem.message === unavailable)) throw problem;
    const status = await getTicket(ticket, signal);
    if (!status) throw Error(unavailable);
    if (status.status === "deposited" || (action === "tear" && status.status === "saved")) return status;
    throw problem;
  }
}
