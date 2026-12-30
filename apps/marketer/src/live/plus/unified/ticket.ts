import type { DrawState } from "./drawApi.ts";

export type TicketRef = { id: string; uid: string };

export type Ticket = TicketRef & {
  code: string;
  orderNo: string | null;
  amount: number;
  deliveredAt: string | null;
  rule: "order" | "sum";
  min: number;
  seq: number;
  name: string;
  firstName: string;
  close: string;
  count: number;
  waiting: number;
  unseen: number;
  status: "attached" | "saved" | "deposited";
};

export type TicketDestination = "draw" | "inbox" | "tickets";
export type TicketSettings = {
  theme: "jasmine" | "original";
  mute: boolean;
  reduce: boolean;
  hideAmounts: boolean;
  haptics: boolean;
};
export type TicketAction = "tear" | "deposit";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function ticketRef(campaign: unknown, ticket: unknown): TicketRef | null {
  return typeof campaign === "string" && uuid.test(campaign) && typeof ticket === "string" && uuid.test(ticket)
    ? { id: campaign.toLowerCase(), uid: ticket.toLowerCase() } : null;
}

export function ticketNotice(notice: { kind: string; plus_activity?: string | null; plus_campaign?: string | null; plus_ticket?: string | null }) {
  return notice.kind === "points" && notice.plus_activity === "draw" ? ticketRef(notice.plus_campaign, notice.plus_ticket) : null;
}

export function ticketTheme(appearance: object, supportsJasmine: boolean): TicketSettings["theme"] {
  // Before the two storefronts were introduced the only available style was the original.
  return supportsJasmine && !("interfaceStyle" in appearance && appearance.interfaceStyle === "original") ? "jasmine" : "original";
}

const natural = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const timestamp = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
export const unavailable = "لم يعد الكوبون متاحاً. راجعي حالة القرعة في مكافآتي.";

export function readTicket(raw: unknown, target?: TicketRef): Ticket | null {
  if (raw == null) return null;
  const item = raw as Partial<Ticket>;
  const ref = ticketRef(item.id, item.uid);
  if (!ref || (target && (target.id !== ref.id || target.uid !== ref.uid)) ||
    typeof item.code !== "string" || !item.code || typeof item.name !== "string" || !item.name ||
    !natural(item.count) || !natural(item.waiting) || !natural(item.seq) ||
    !Number.isFinite(item.amount) || !Number.isFinite(item.min) ||
    !timestamp(item.close) || (item.deliveredAt != null && !timestamp(item.deliveredAt)) ||
    (item.orderNo != null && typeof item.orderNo !== "string" && !natural(item.orderNo)) ||
    (item.rule !== "order" && item.rule !== "sum") ||
    (item.status !== "attached" && item.status !== "saved" && item.status !== "deposited")) throw Error(unavailable);
  // Never hand data outside this allowlist to the drawing surface.
  return {
    ...ref, code: item.code, name: item.name, seq: item.seq, status: item.status, rule: item.rule,
    orderNo: item.orderNo == null ? null : String(item.orderNo), amount: Number(item.amount),
    deliveredAt: item.deliveredAt ?? null, close: String(item.close), min: Number(item.min),
    count: item.count, waiting: item.waiting, unseen: natural(item.unseen) ? item.unseen : 0,
    firstName: typeof item.firstName === "string" ? item.firstName.trim().split(/\s+/)[0] : "",
  };
}

// A successful RPC alone is not a receipt. Only this ticket, deposited in the same round,
// advances the flow. The total comes from the response even after a second tap/device.
export function receipt(ticket: Ticket, state: DrawState): Ticket {
  if (state.id !== ticket.id || !natural(state.count) || !natural(state.waiting) ||
    !state.tickets.some(row => row.uid === ticket.uid && row.code === ticket.code && row.deposited === true)) {
    throw Error(unavailable);
  }
  return { ...ticket, status: "deposited", count: state.count, waiting: state.waiting };
}
