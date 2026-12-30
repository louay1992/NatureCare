// The way through today's round, held in one place: the round's page and «من الكيس» both ask it which customer is next. The order he sees stays
// still under his thumb; it changes when he orders the areas anew, fixes an order as the next, finishes one, or one of them stops.
import { useMemo, useState } from "react";
import { parseIdList, orderBy, parseLenses, parseManual } from "../domain/lens";
import { groupByArea, type AreaName } from "../domain/operations34";
import type { RouteSignals } from "../domain/route-assistant";
import { walkRound, type Kept, type Walk } from "../domain/round-route";
import { inRound } from "../domain/day";
import { isPrivate } from "../domain/operations";
import { isShipping } from "../domain/shipping";
import type { Order } from "../domain/types";

export type Route = Walk & { groups: ReturnType<typeof groupByArea<Order>>; /** Every area he has orders in, new ones too: what he puts in order. */ areas: ReturnType<typeof groupByArea<Order>>; toggle: (order: Order) => void };
const byStart = (a: Order, b: Order) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.order_no - b.order_no;

export function useRoute({ work, areas, provinces, prefs, signals, day, captain, now }: {
  work: Order[]; areas?: AreaName[]; provinces?: { id: string; name: string }[]; prefs: { areaOrder: string; lenses: string; manualOrders: string };
  signals: RouteSignals; /** Today, in Damascus. */ day: string; captain?: string; now: number;
}): Route {
  const [pin, setPin] = useState({ id: "", scope: "" }), [kept, setKept] = useState<Kept & { scope: string }>();
  const round = inRound(work, signals.postponed), mine = [day, captain].join("|");
  const groups = useMemo(() => orderBy(groupByArea([...round].sort(byStart), areas, provinces), (g) => g.key, parseIdList(prefs.areaOrder)), [round, areas, provinces, prefs.areaOrder]);
  // Before he has put them in order: the round as it goes now, then the areas that wait.
  const going = new Map(groups.map((g, i) => [g.key, i])), all = orderBy(groupByArea([...work].filter((o) => !isPrivate(o) && !isShipping(o) && (o.status === "assigned" || o.status === "in_delivery") && !signals.postponed?.(o)).sort(byStart), areas, provinces).sort((a, b) => (going.get(a.key) ?? 1e6) - (going.get(b.key) ?? 1e6)), (g) => g.key, parseIdList(prefs.areaOrder));
  const manual = useMemo(() => new Map((parseLenses(prefs.lenses).in_delivery.sort === "manual" ? parseManual(prefs.manualOrders).in_delivery ?? [] : []).map((id, i) => [id, i])), [prefs.lenses, prefs.manualOrders]);
  const fixed = pin.scope === mine ? pin.id : "", scope = JSON.stringify([mine, prefs.areaOrder, prefs.manualOrders, prefs.lenses, fixed]);
  const walk = walkRound({ groups, signals, now, manual, pin: fixed, kept: kept?.scope === scope ? kept : undefined });
  const ids = walk.list.map((order) => order.id), lead = walk.lead?.id;
  if (kept?.scope !== scope || kept.lead !== lead || kept.ids.length !== ids.length || ids.some((id, i) => id !== kept.ids[i])) setKept({ scope, ids, lead });
  return { ...walk, groups, areas: all, toggle: (order) => setPin({ id: walk.pinned === order.id ? "" : order.id, scope: mine }) };
}
