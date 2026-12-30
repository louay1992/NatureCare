// Order lenses: how each order state is shown. Every state remembers its own lens — grouped by area or not, and one
// sort chosen from options that make sense for that state — plus the captain's own manual order. Stored in the
// device preferences of the account, so it survives signing out and in, and changes at any time.
import type { Order } from "./types.ts";
import type { OrderFilter } from "./model.ts";

export type LensKey = "assigned" | "in_delivery" | "followup" | "postponed" | "done";
export type SortKey =
  | "oldest" | "newest" | "amount" | "pieces" | "route"
  | "plan" | "note" | "started"
  | "overdue" | "nextCall" | "updated"
  | "soonest"
  | "manual";
export interface Lens { group: boolean; sort: SortKey; joined?: true }
export type OrderLayout = "single" | "area" | "joined";
export function orderLayout(lens: Lens): OrderLayout {
  return !lens.group ? "single" : lens.joined ? "joined" : "area";
}
export function withLayout(lens: Lens, layout: OrderLayout): Lens {
  return { sort: lens.sort, group: layout !== "single", ...(layout === "joined" ? { joined: true } : {}) };
}
export interface SortChoice { key: SortKey; label: string; hint: string; icon: string }

export const lensLabels: Record<LensKey, string> = {
  assigned: "جديد", in_delivery: "قيد التوصيل", followup: "للمتابعة", postponed: "المؤجلة", done: "المنتهية",
};

const manual: SortChoice = { key: "manual", label: "ترتيبي اليدوي", hint: "كما رتّبتها بنفسك", icon: "swap" };
export const sortChoices: Record<LensKey, SortChoice[]> = {
  assigned: [
    { key: "oldest", label: "الأقدم إسناداً", hint: "الذي ينتظر أكثر أولاً", icon: "hourglass" },
    { key: "route", label: "الأقرب لمسار اليوم", hint: "مناطق فيها توصيلاتك الجارية أولاً", icon: "truck" },
    { key: "amount", label: "الأعلى تحصيلاً", hint: "أكبر تحصيل أولاً", icon: "cash" },
    { key: "pieces", label: "الأكثر قطعاً", hint: "الطلبات الكبيرة أولاً", icon: "box" },
    { key: "newest", label: "الأحدث", hint: "آخر ما أُسند إليك أولاً", icon: "inbox" },
    manual,
  ],
  in_delivery: [
    { key: "plan", label: "ترتيب الجولة", hint: "كما تمشيها: ما خططت له موعداً أولاً، ثم الأقدم", icon: "motorcycle" },
    { key: "note", label: "حسب ملاحظتي", hint: "الطلبات بنفس الملاحظة معاً", icon: "note" },
    { key: "started", label: "الأقدم بدءاً", hint: "ما بدأت توصيله قبل غيره أولاً", icon: "truck" },
    { key: "amount", label: "الأعلى تحصيلاً", hint: "أكبر تحصيل أولاً", icon: "cash" },
    manual,
  ],
  followup: [
    { key: "overdue", label: "المستحق أولاً", hint: "الاتصالات التي حان موعدها ثم الأقدم", icon: "phone" },
    { key: "nextCall", label: "موعد الاتصال القادم", hint: "الأقرب موعداً أولاً", icon: "hourglass" },
    { key: "updated", label: "آخر تحديث", hint: "ما تغيّرت حالته مؤخراً أولاً", icon: "refresh" },
    manual,
  ],
  postponed: [
    { key: "soonest", label: "الموعد الأقرب", hint: "ما يحين وقته أولاً", icon: "hourglass" },
    { key: "amount", label: "الأعلى تحصيلاً", hint: "أكبر تحصيل أولاً", icon: "cash" },
  ],
  done: [
    { key: "newest", label: "الأحدث", hint: "آخر ما انتهى أولاً", icon: "checkc" },
    { key: "amount", label: "الأعلى مبلغاً", hint: "أكبر مبلغ أولاً", icon: "cash" },
  ],
};

// Area first wherever orders are worked on: new orders and deliveries are grouped by area out of the box.
export const defaultLenses: Record<LensKey, Lens> = {
  assigned: { group: true, sort: "oldest" },
  in_delivery: { group: true, sort: "plan" },
  followup: { group: false, sort: "overdue" },
  postponed: { group: false, sort: "soonest" },
  done: { group: false, sort: "newest" },
};
export const lensKeys = Object.keys(defaultLenses) as LensKey[];

export function lensKeyOf(filter: OrderFilter): LensKey {
  if (filter === "assigned" || filter === "in_delivery" || filter === "postponed") return filter;
  if (filter === "followup" || filter === "no_answer" || filter === "closed" || filter === "other") return "followup";
  return "done";
}

/** "assigned=1.oldest;in_delivery=0.plan" ⇄ lenses; anything unknown falls back to the default of that state. */
export function parseLenses(raw: unknown): Record<LensKey, Lens> {
  const out = { ...defaultLenses };
  if (typeof raw !== "string") return out;
  for (const part of raw.split(";")) {
    const m = /^([a-z_]+)=([01])\.([a-zA-Z]+)(\.joined)?$/.exec(part.trim());
    if (!m || !Object.hasOwn(defaultLenses, m[1])) continue;
    const key = m[1] as LensKey, sort = m[3] as SortKey;
    if (!sortChoices[key].some((c) => c.key === sort)) continue;
    out[key] = { group: m[2] === "1", sort, ...(m[4] && m[2] === "1" ? { joined: true } : {}) };
  }
  return out;
}
export function serializeLenses(lenses: Record<LensKey, Lens>) {
  return lensKeys.map((k) => `${k}=${lenses[k].group ? 1 : 0}.${lenses[k].sort}${orderLayout(lenses[k]) === "joined" ? ".joined" : ""}`).join(";");
}
export function isDefaultLens(key: LensKey, lens: Lens) {
  return orderLayout(lens) === orderLayout(defaultLenses[key]) && lens.sort === defaultLenses[key].sort;
}

const ID = /^[\w-]{1,40}$/;
/** Manual orders per state: "in_delivery=id1,id2;assigned=id3". At most 80 ids per state. */
export function parseManual(raw: unknown): Partial<Record<LensKey, string[]>> {
  const out: Partial<Record<LensKey, string[]>> = {};
  if (typeof raw !== "string") return out;
  for (const part of raw.split(";")) {
    const [key, ids = ""] = part.split("=");
    if (!lensKeys.includes(key as LensKey)) continue;
    out[key as LensKey] = [...new Set(ids.split(",").filter((x) => ID.test(x)))].slice(0, 80);
  }
  return out;
}
export function serializeManual(manualOrders: Partial<Record<LensKey, string[]>>) {
  return lensKeys.filter((k) => manualOrders[k]?.length).map((k) => `${k}=${manualOrders[k]!.slice(0, 80).join(",")}`).join(";");
}
/** A plain list of ids (area groups, state chips), deduplicated and bounded. */
export function parseIdList(raw: unknown, limit = 200) {
  return typeof raw === "string" ? [...new Set(raw.split(",").filter((x) => ID.test(x)))].slice(0, limit) : [];
}

export interface LensContext {
  /** Open follow-ups per order (call reminder, postponement). */
  followups?: Map<string, { call?: { due_at: string }; postpone?: { deliver_from?: string | null } }>;
  now?: number;
  /** The captain's manual order for this state. */
  manual?: string[];
  /** Areas where the captain has orders in delivery right now («الأقرب لمسار اليوم»). */
  routeAreas?: Set<string>;
}

const time = (v: string | null | undefined) => (v ? new Date(v).getTime() : NaN);
const pieces = (o: Order) => o.order_items.reduce((n, i) => n + Number(i.qty || 0), 0);
const byNumber = (a: number, b: number) => (Number.isNaN(a) ? (Number.isNaN(b) ? 0 : 1) : Number.isNaN(b) ? -1 : a - b);

/** Sorts one state's orders by its lens. Ties always fall back to the oldest first, so the result is stable. */
export function applyLens<T extends Order>(orders: T[], sort: SortKey, ctx: LensContext = {}): T[] {
  const now = ctx.now ?? Date.now();
  const oldest = (a: T, b: T) => time(a.created_at) - time(b.created_at);
  const call = (o: T) => time(ctx.followups?.get(o.id)?.call?.due_at);
  const compare: Record<SortKey, (a: T, b: T) => number> = {
    oldest,
    newest: (a, b) => time(b.created_at) - time(a.created_at),
    amount: (a, b) => Number(b.total) - Number(a.total),
    pieces: (a, b) => pieces(b) - pieces(a),
    route: (a, b) => Number(!ctx.routeAreas?.has(a.area_id || "")) - Number(!ctx.routeAreas?.has(b.area_id || "")),
    plan: (a, b) => byNumber(time(a.captain_eta), time(b.captain_eta)),
    note: (a, b) => (a.captain_note ? 0 : 1) - (b.captain_note ? 0 : 1) || (a.captain_note || "").localeCompare(b.captain_note || "", "ar")
      || byNumber(time(a.captain_eta), time(b.captain_eta)),
    started: (a, b) => byNumber(time(a.status_at), time(b.status_at)),
    overdue: (a, b) => Number(!(call(a) <= now)) - Number(!(call(b) <= now)) || (call(a) <= now && call(b) <= now ? call(a) - call(b) : 0),
    nextCall: (a, b) => byNumber(call(a), call(b)),
    updated: (a, b) => byNumber(-time(a.status_at), -time(b.status_at)),
    soonest: (a, b) => byNumber(time(ctx.followups?.get(a.id)?.postpone?.deliver_from), time(ctx.followups?.get(b.id)?.postpone?.deliver_from)),
    manual: () => 0,
  };
  if (sort === "manual") {
    // Orders the captain placed keep his order; new ones join after them, oldest first.
    const at = new Map((ctx.manual || []).map((id, n) => [id, n]));
    return orders.slice().sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity) || oldest(a, b));
  }
  return orders.slice().sort((a, b) => compare[sort](a, b) || oldest(a, b));
}

/** Moves the item at `from` to `to` (both indices in the list), the way a drop or an arrow does. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, item);
  return next;
}

/** Puts the listed keys first in that order; the rest keep their own order after them. */
export function orderBy<T>(items: T[], key: (t: T) => string, order: string[]): T[] {
  if (!order.length) return items;
  const at = new Map(order.map((k, n) => [k, n]));
  return items.map((t, n) => ({ t, n })).sort((a, b) => (at.get(key(a.t)) ?? Infinity) - (at.get(key(b.t)) ?? Infinity) || a.n - b.n).map((x) => x.t);
}

const hindi = new Intl.DateTimeFormat("ar-SY", { hour: "numeric", minute: "2-digit", hourCycle: "h12", timeZone: "Asia/Damascus" });
/** «٤:١٥ م» in Arabic-Indic digits, as the owner chose for the plan badge. */
export function planTime(iso: string) {
  return hindi.format(new Date(iso));
}
export const toHindi = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
/** The badge on a card in delivery: «المزة · ٤:١٥ م», or just one of them; late by «متأخر ٢٠ د» once the time passed. */
export function planBadge(o: Pick<Order, "captain_note" | "captain_eta">, now = Date.now()) {
  const note = (o.captain_note || "").trim();
  const short = note.length > 24 ? note.slice(0, 23) + "…" : note;
  const eta = o.captain_eta ? time(o.captain_eta) : NaN;
  if (!short && Number.isNaN(eta)) return null;
  const late = !Number.isNaN(eta) && eta < now ? Math.round((now - eta) / 60000) : 0;
  return {
    text: [short, o.captain_eta ? planTime(o.captain_eta) : ""].filter(Boolean).join(" · "),
    late: late >= 1 ? (late >= 60 ? `متأخر ${toHindi(Math.floor(late / 60))} س` : `متأخر ${toHindi(late)} د`) : "",
  };
}
