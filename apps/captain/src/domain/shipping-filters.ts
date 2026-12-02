// Filters and area grouping inside each shipping section (owner, 2 December 2026): every state is sorted by province and
// area, and offers the filters that fit it. Pure, so it is tested without a screen.
import type { Order } from "./types.ts";
import type { ShippingDueMap, ShippingSectionKey } from "./shipping.ts";
import { groupByArea, type AreaName } from "./operations34.ts";

export type SectionFilter = { area?: string; company?: string; chip?: string };
export type FilterContext = {
  due: ShippingDueMap; reminded: Set<string>; matches: Record<string, string[]>;
  /** Company names by id. */
  companies: Record<string, string>;
  areas: AreaName[]; provinces: { id: string; name: string }[];
  now: number;
};
export type FilterOption = { key: string; label: string; count: number };
type Chip = { key: string; label: string; test: (o: Order, ctx: FilterContext) => boolean };

const DAY = 86_400_000;
const day = (t: number) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 10); // Damascus calendar day
const deliveredAt = (o: Order) => Date.parse(o.delivered_at ?? o.status_at ?? o.created_at);

/** The filters that fit each state; a state not listed has only the area and company rows. */
const sectionChips: Partial<Record<ShippingSectionKey, Chip[]>> = {
  confirm: [
    { key: "fresh", label: "لم يُتصل بعد", test: (o) => !o.shipping_contact },
    { key: "no_answer", label: "لم يرد", test: (o) => o.shipping_contact === "no_answer" },
    { key: "closed", label: "مغلق", test: (o) => o.shipping_contact === "closed" },
    { key: "other", label: "ملاحظة", test: (o) => o.shipping_contact === "other" },
  ],
  ready: [
    { key: "match", label: "لها شحنة مطابقة", test: (o, c) => Boolean(c.matches[o.id]?.length) },
    { key: "no_match", label: "دون مطابقة", test: (o, c) => !c.matches[o.id]?.length },
  ],
  at_company: [
    { key: "handed", label: "سُلّمت للشركة", test: (o) => o.shipping_stage === "handed_to_carrier" },
    { key: "transit", label: "في الطريق", test: (o) => o.shipping_stage === "in_transit" },
    { key: "notice", label: "إشعار يحتاج تحديثاً", test: (o) => Boolean(o.receipt_update_pending) },
  ],
  pickup_due: [
    { key: "todo", label: "لم يُذكَّر اليوم", test: (o, c) => !c.reminded.has(o.id) },
    { key: "done", label: "ذُكّر اليوم", test: (o, c) => c.reminded.has(o.id) },
  ],
  return_due: [
    { key: "back", label: "قيد الرجوع", test: (o) => o.shipping_stage === "return_started" },
    { key: "still", label: "ما زالت عند الشركة", test: (o) => o.shipping_stage !== "return_started" },
  ],
  delivered: [
    { key: "today", label: "اليوم", test: (o, c) => day(deliveredAt(o)) === day(c.now) },
    { key: "week", label: "آخر 7 أيام", test: (o, c) => c.now - deliveredAt(o) < 7 * DAY },
  ],
};

const count = (orders: Order[], key: (o: Order) => string | null | undefined, label: (k: string) => string): FilterOption[] => {
  const m = new Map<string, number>();
  for (const o of orders) { const k = key(o); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([k, n]) => ({ key: k, label: label(k), count: n }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ar"));
};

/** The rows of choices for a section. A row shows only when it offers two choices or more. */
export function sectionFilterOptions(key: ShippingSectionKey, orders: Order[], ctx: FilterContext) {
  const areaName = new Map(ctx.areas.map((a) => [a.id, a.name]));
  const areas = count(orders, (o) => o.area_id ?? null, (k) => areaName.get(k) ?? "منطقة غير محددة");
  const companies = count(orders, (o) => o.shipping_company_id ?? null, (k) => ctx.companies[k] ?? "شركة");
  const chips = (sectionChips[key] ?? []).map((c) => ({ key: c.key, label: c.label, count: orders.filter((o) => c.test(o, ctx)).length }))
    .filter((c) => c.count > 0);
  return { areas: areas.length > 1 ? areas : [], companies: companies.length > 1 ? companies : [], chips: chips.length > 1 ? chips : [] };
}

/** The orders a section shows under its choices. A choice that no longer exists (the order moved on) is ignored. */
export function applySectionFilter(key: ShippingSectionKey, orders: Order[], f: SectionFilter, ctx: FilterContext): Order[] {
  const chip = (sectionChips[key] ?? []).find((c) => c.key === f.chip);
  const byArea = f.area && orders.some((o) => o.area_id === f.area);
  const byCompany = f.company && orders.some((o) => o.shipping_company_id === f.company);
  return orders.filter((o) => (!byArea || o.area_id === f.area) && (!byCompany || o.shipping_company_id === f.company) && (!chip || chip.test(o, ctx)));
}

/** The section's orders under one heading per area, by province then area; each keeps the section's own order inside. */
export function sectionAreaGroups(orders: Order[], ctx: Pick<FilterContext, "areas" | "provinces">) {
  return groupByArea(orders, ctx.areas, ctx.provinces).map((g) => ({
    // An area whose name is not known yet (the names arrive with captain_operations) reads as its province alone.
    key: g.key, label: g.key === "none" ? g.province || g.area : g.province ? `${g.province} · ${g.area}` : g.area, orders: g.orders,
  }));
}
