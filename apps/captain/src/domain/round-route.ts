// The way through the round: area by area as he ordered them, the one he is on his way to first, and what may not be handed over last.
// A reply that comes in never moves the list under his thumb; only his own choice, a finished order or a stop does. Pure.
import { departureChecks, routeBlocked, routeRows, suggestStop, type RouteSignals } from "./route-assistant.ts";
import type { Order } from "./types.ts";

type Group = { key: string; orders: Order[] };
/** What the last look at the round left on the screen. */
export type Kept = { ids: string[]; lead?: string };
export type Walk = { /** The whole round, in the order he walks it. */ list: Order[]; /** The customer he is on his way to. */ lead?: Order; /** Not to be handed over now. */ stopped: Order[]; /** The order he fixed himself, while it can still be the next. */ pinned: string };

const eta = (o: Order) => Date.parse(o.captain_eta || "") || Number.MAX_SAFE_INTEGER;
/** Before he puts them in order himself: those he planned a time for, then the one he was given first. */
export const byPlan = (a: Order, b: Order) => eta(a) - eta(b) || Date.parse(a.created_at) - Date.parse(b.created_at) || a.order_no - b.order_no;

export function walkRound({ groups, signals, now, manual, pin, kept }: { groups: Group[]; signals: RouteSignals; now: number; manual: ReadonlyMap<string, number>; pin: string; kept?: Kept }): Walk {
  const at = pin ? groups.find((g) => g.orders.some((o) => o.id === pin)) : undefined;
  // An order he fixed brings its own area before the others, for as long as it stands.
  const fixed = at && suggestStop([at], signals, now, manual, pin)?.order.id === pin ? at : undefined;
  const areas = fixed ? [fixed, ...groups.filter((g) => g !== fixed)] : groups;
  const before = !fixed && kept?.lead ? areas.find((g) => g.orders.some((o) => o.id === kept.lead)) : undefined;
  const lead = (before ? suggestStop([before], signals, now, manual, kept!.lead) : undefined) ?? suggestStop(areas, signals, now, manual, fixed ? pin : "");
  const rows = routeRows(areas, kept?.ids ?? [...manual.keys()], lead?.order.id);
  const stopped = rows.filter((o) => routeBlocked(o, signals)), go = rows.filter((o) => !stopped.includes(o) && o !== lead?.order);
  return { list: [...(lead ? [lead.order] : []), ...go, ...stopped], lead: lead?.order, stopped, pinned: fixed ? pin : "" };
}

/** Who waits in the area he is about to leave: those who confirmed, those to be called now, and what stands still. */
export function areaLeaves(orders: Order[], signals: RouteSignals) {
  const checks = departureChecks(orders, signals), stopped = orders.filter((o) => routeBlocked(o, signals)).length;
  const confirmed = checks.filter((c) => c.confirmed).length, calls = checks.filter((c) => c.call).length;
  return confirmed || calls ? { orders: orders.length, confirmed, calls, stopped } : null;
}
