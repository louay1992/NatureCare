// Captain 3.4: follow-ups (call reminders and postponement), edit revisions, administration decisions, the custody
// ledger and round closing. Pure logic shared by the screens and the unit tests; Damascus time throughout.
import type { Order } from "./types.ts";

export type FollowupKind = "call" | "postpone";
export interface Followup {
  id: string;
  order_id: string;
  kind: FollowupKind;
  status: "open" | "done" | "cancelled";
  due_at: string;
  deliver_from?: string | null;
  deliver_to?: string | null;
  confirmed?: boolean | null;
  reason?: PostponeReason | null;
  note?: string | null;
  shared_note?: string | null;
  postpone_count: number;
  first_due_at?: string | null;
  escalated?: boolean;
  outcome?: string | null;
  version: number;
  updated_at?: string;
  /** A call the customer asked for with «أنا متاح الآن» (20261223235000), and the time that suits her, if she gave one. */
  requested_by?: "captain" | "customer";
  requested_at?: string | null;
  suits_from?: string | null;
  suits_to?: string | null;
}
export interface Change { field: string; before: unknown; after: unknown }
export interface RevisionAlert {
  order_id: string;
  revision: number;
  seen: number | null;
  latest?: { actor_kind: string; actor_name: string; reason?: string | null; changes: Change[]; at: string } | null;
  changes: Change[];
}
export type DecisionReason = "price" | "address" | "products" | "refused" | "damaged" | "other";
export interface Decision {
  id: string;
  order_id: string;
  order_no?: number;
  reason: DecisionReason;
  note?: string | null;
  status: "open" | "answered" | "closed";
  answer?: string | null;
  answered_by?: string | null;
  answered_at?: string | null;
  seen: boolean;
  created_at: string;
}
export interface AreaName { id: string; name: string; province_id?: string | null; province?: string | null }
export interface CaptainSettings {
  wa_no_answer?: string;
  wa_phone_off?: string;
  followup_mode?: "quiet" | "balanced" | "intense";
  work_start?: string;
  work_end?: string;
  summary_time?: string;
  default_reminder?: "hour_before" | "day_before" | "custom";
  sound?: boolean;
  vibrate?: boolean;
}
export interface Operations {
  now: string;
  followups: Followup[];
  revisions: RevisionAlert[];
  decisions: Decision[];
  settings: CaptainSettings;
  areas?: AreaName[];
  provinces?: { id: string; name: string }[];
}

export type PostponeReason = "customer_request" | "not_available" | "no_answer" | "unreachable" | "other";
export const postponeReasons: [PostponeReason, string][] = [
  ["customer_request", "طلب الزبون"],
  ["not_available", "غير متواجد"],
  ["no_answer", "لم يرد"],
  ["unreachable", "تعذّر الوصول"],
  ["other", "سبب آخر"],
];
export const decisionReasons: [DecisionReason, string][] = [
  ["price", "المبلغ أو السعر"],
  ["address", "العنوان أو الموقع"],
  ["products", "المنتجات أو الكمية"],
  ["refused", "الزبون يرفض الاستلام"],
  ["damaged", "تلف أو نقص في البضاعة"],
  ["other", "أمر آخر"],
];
export const fieldLabels: Record<string, string> = {
  address: "العنوان",
  map_url: "الموقع على الخريطة",
  governorate: "المحافظة",
  province: "المحافظة",
  area: "المنطقة",
  total: "المطلوب",
  items_total: "قيمة المنتجات",
  delivery_fee: "الأجرة",
  items: "المنتجات",
};

// ───────── Damascus time ─────────
const DAMASCUS = 3 * 60; // UTC+3 all year since 2022
/** Wall-clock parts of a moment in Damascus. */
export function damascus(at: Date | string | number) {
  const d = new Date(new Date(at).getTime() + DAMASCUS * 60_000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), dow: d.getUTCDay() };
}
/** The moment of a Damascus wall-clock time. */
export function fromDamascus(y: number, m: number, d: number, h = 0, min = 0) {
  return new Date(Date.UTC(y, m - 1, d, h, min) - DAMASCUS * 60_000);
}
export function damascusDay(at: Date | string | number = Date.now()) {
  const p = damascus(at);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}
export function shiftDay(day: string, by: number) {
  const [y, m, d] = day.split("-").map(Number);
  return damascusDay(new Date(Date.UTC(y, m - 1, d + by, 12)).getTime() - DAMASCUS * 60_000);
}
const days = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export function clock(at: Date | string | number) {
  const p = damascus(at);
  const h = p.h % 12 || 12;
  return `${h}:${String(p.min).padStart(2, "0")} ${p.h < 12 ? "ص" : "م"}`;
}
/** «اليوم» · «غداً» · «أمس» · «الخميس 12/4». */
export function dayLabel(at: Date | string | number, now: Date | number = Date.now()) {
  const day = damascusDay(at), today = damascusDay(now);
  return day === today ? "اليوم" : day === shiftDay(today, 1) ? "غداً" : day === shiftDay(today, -1) ? "أمس"
    : `${days[damascus(at).dow]} ${damascus(at).d}/${damascus(at).m}`;
}
/** «اليوم، 3:45 م» · «غداً، 9:00 ص» · «الخميس 12/4، 11:00 ص». */
export function when(at: Date | string | number, now: Date | number = Date.now()) {
  return `${dayLabel(at, now)}، ${clock(at)}`;
}
export function windowLabel(from: string, to?: string | null, now: Date | number = Date.now()) {
  if (!to || to === from) return when(from, now);
  return `${when(from, now)}–${clock(to)}`;
}
/** «بعد 12 دقيقة» · «متأخر 45 دقيقة» · «بعد 3 ساعات». */
export function relative(at: string | number | Date, now: number = Date.now()) {
  const diff = Math.round((new Date(at).getTime() - now) / 60_000), abs = Math.abs(diff);
  const text = abs < 1 ? "الآن" : abs < 60 ? `${abs} دقيقة` : abs < 1440 ? `${Math.round(abs / 60)} ساعة` : `${Math.round(abs / 1440)} يوم`;
  if (abs < 1) return "الآن";
  return diff > 0 ? `بعد ${text}` : `متأخر ${text}`;
}

// ───────── Quick choices ─────────
export function callChoices(now: number = Date.now()) {
  return [
    { key: "15", label: "بعد 15 دقيقة", at: new Date(now + 15 * 60_000) },
    { key: "30", label: "بعد 30 دقيقة", at: new Date(now + 30 * 60_000) },
    { key: "60", label: "بعد ساعة", at: new Date(now + 60 * 60_000) },
  ];
}
function hm(v: string | undefined, fallback: number) {
  const m = /^(\d{2}):(\d{2})$/.exec(v || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
}
/** Delivery windows: in two hours, tomorrow morning, tomorrow evening (within working hours). */
export function postponeChoices(now: number = Date.now(), settings: CaptainSettings = {}) {
  const start = hm(settings.work_start, 9 * 60), end = hm(settings.work_end, 21 * 60);
  const p = damascus(now), out: { key: string; label: string; from: Date; to: Date; valid: boolean; why?: string }[] = [];
  const inTwo = new Date(Math.ceil((now + 2 * 3600_000) / 900_000) * 900_000);
  const minute = (d: Date) => damascus(d).h * 60 + damascus(d).min;
  out.push({ key: "2h", label: "بعد ساعتين", from: inTwo, to: new Date(inTwo.getTime() + 2 * 3600_000),
    valid: minute(inTwo) >= start && minute(inTwo) + 120 <= end, why: "خارج ساعات العمل" });
  const tomorrow = { y: p.y, m: p.m, d: p.d + 1 };
  const morning = fromDamascus(tomorrow.y, tomorrow.m, tomorrow.d, Math.floor(start / 60), start % 60);
  out.push({ key: "am", label: "غداً صباحاً", from: morning, to: new Date(morning.getTime() + 3 * 3600_000), valid: true });
  const evening = fromDamascus(tomorrow.y, tomorrow.m, tomorrow.d, 16, 0);
  out.push({ key: "pm", label: "غداً بعد الرابعة", from: evening, to: new Date(Math.min(evening.getTime() + 3 * 3600_000,
    fromDamascus(tomorrow.y, tomorrow.m, tomorrow.d, Math.floor(end / 60), end % 60).getTime())), valid: 16 * 60 < end });
  return out;
}
export function reminderChoices(from: Date, now: number = Date.now()) {
  const list = [
    { key: "hour", label: "قبل الموعد بساعة", at: new Date(from.getTime() - 3600_000) },
    { key: "day", label: "قبل الموعد بيوم", at: new Date(from.getTime() - 86400_000) },
  ];
  return list.map((c) => ({ ...c, valid: c.at.getTime() > now + 60_000 }));
}
export function validatePostpone(from: Date | null, to: Date | null, remind: Date | null, now: number = Date.now()) {
  if (!from || !to) return "اختر موعد التوصيل";
  if (from.getTime() <= now) return "موعد التوصيل في الماضي؛ اختر موعداً لاحقاً";
  if (to.getTime() < from.getTime()) return "نهاية الفترة قبل بدايتها";
  if (!remind) return "اختر موعد التذكير بالتواصل";
  if (remind.getTime() <= now) return "موعد التذكير في الماضي";
  if (remind.getTime() > from.getTime()) return "التذكير يجب أن يسبق بداية فترة التوصيل";
  return "";
}
export function validateCall(at: Date | null, now: number = Date.now()) {
  if (!at || Number.isNaN(at.getTime())) return "اختر الوقت";
  if (at.getTime() < now + 30_000) return "اختر وقتاً لاحقاً";
  if (at.getTime() > now + 30 * 86400_000) return "اختر موعداً خلال 30 يوماً";
  return "";
}

// ───────── Lists ─────────
export function followupsByOrder(list: Followup[] = []) {
  const map = new Map<string, { call?: Followup; postpone?: Followup }>();
  for (const f of list) {
    if (f.status !== "open") continue;
    const e = map.get(f.order_id) || {};
    e[f.kind] = f;
    map.set(f.order_id, e);
  }
  return map;
}
/** A postponed order leaves the current work until its window starts, then comes back with its real status. */
export function isPostponedAway(f: { postpone?: Followup } | undefined, now: number = Date.now()) {
  return !!f?.postpone?.deliver_from && new Date(f.postpone.deliver_from).getTime() > now;
}
export function isDue(f: Followup | undefined, now: number = Date.now()) {
  return !!f && f.status === "open" && new Date(f.due_at).getTime() <= now;
}
/** Only the customer's own app reads public_note (customer_order_view), so only its orders ask the captain for a note
 *  «يراها الزبون»: on a seller's order nobody would read it. */
export const customerReadsNote = (o: { entry_channel?: string | null }) => o.entry_channel === "customer";
/** A closed address, recorded with its own result; her note goes with it only on her own app's order, and only when it
 *  changed (empty clears it). */
export function addressClosedAttempt(o: { entry_channel?: string | null; public_note?: string | null }, note: string) {
  const changed = customerReadsNote(o) && note.trim() !== (o.public_note || "").trim();
  return { result: "address_closed" as const, publicNote: changed ? note.trim() : undefined };
}
/** The customer asked to be called («أنا متاح الآن»): while that call is due it is urgent and says so, with the time
 *  that suits him («يناسبه»), which is never the order's window. Moved later by the captain, it is an ordinary
 *  reminder again (null here). */
export function customerAsked(f: Followup | undefined, now: number = Date.now()) {
  if (!f || f.kind !== "call" || f.requested_by !== "customer" || !isDue(f, now)) return null;
  const suits = f.suits_from ? windowLabel(f.suits_from, f.suits_to, now) : null;
  return {
    text: suits ? `الزبون متاح · يناسبه ${suits}` : "الزبون متاح الآن",
    label: suits ? `طلب الزبون أن تتصل به، ويناسبه ${suits}` : "طلب الزبون أن تتصل به الآن",
    suits,
  };
}
export type PostponedGroup = "call_now" | "today" | "upcoming" | "late";
export function postponedGroups(f: Followup, now: number = Date.now()): PostponedGroup[] {
  const g: PostponedGroup[] = [];
  if (isDue(f, now)) g.push("call_now");
  const from = f.deliver_from ? new Date(f.deliver_from).getTime() : 0;
  if (from && from <= now) g.push("late");
  else if (from && damascusDay(from) === damascusDay(now)) g.push("today");
  else g.push("upcoming");
  return g;
}
export const postponedGroupLabels: Record<PostponedGroup, string> = {
  call_now: "تحتاج اتصالاً الآن", today: "توصيل اليوم", upcoming: "القادمة", late: "حان موعدها",
};

/** Due call reminders rise to the top of «لم يتم الرد», the oldest due first; the rest keep their order. */
export function sortWithDue<T extends Order>(orders: T[], byOrder: Map<string, { call?: Followup }>, now: number = Date.now()) {
  const due = orders.filter((o) => isDue(byOrder.get(o.id)?.call, now))
    .sort((a, b) => new Date(byOrder.get(a.id)!.call!.due_at).getTime() - new Date(byOrder.get(b.id)!.call!.due_at).getTime());
  const ids = new Set(due.map((o) => o.id));
  return [...due, ...orders.filter((o) => !ids.has(o.id))];
}

/** Groups by the real area and province ids: same-named areas in two provinces stay apart; missing → «منطقة غير محددة». */
export interface AreaGroup<T> { key: string; area: string; province: string | null; showProvince: boolean; orders: T[]; pieces: number }
export function groupByArea<T extends Order & { area_id?: string | null; province_id?: string | null }>(
  orders: T[], areas: AreaName[] = [], provinces: { id: string; name: string }[] = [],
): AreaGroup<T>[] {
  const byId = new Map(areas.map((a) => [a.id, a])), prov = new Map(provinces.map((p) => [p.id, p.name]));
  const groups = new Map<string, AreaGroup<T>>();
  for (const o of orders) {
    const a = o.area_id ? byId.get(o.area_id) : undefined;
    const key = a ? a.id : "none";
    const g = groups.get(key) || { key, area: a?.name || "منطقة غير محددة", province: a?.province || (o.province_id ? prov.get(o.province_id) || null : null) || o.governorate || null,
      showProvince: false, orders: [], pieces: 0 };
    g.orders.push(o);
    g.pieces += o.order_items.reduce((n, i) => n + Number(i.qty || 0), 0);
    groups.set(key, g);
  }
  const list = [...groups.values()];
  const names = new Map<string, number>();
  for (const g of list) names.set(g.area, (names.get(g.area) || 0) + 1);
  for (const g of list) g.showProvince = (names.get(g.area) || 0) > 1;
  // A stable, explainable order: province, then area name; «غير محددة» last.
  return list.sort((a, b) => (a.key === "none" ? 1 : 0) - (b.key === "none" ? 1 : 0)
    || (a.province || "").localeCompare(b.province || "", "ar") || a.area.localeCompare(b.area, "ar"));
}

/**
 * New orders wait behind «طلبات جديدة (N)»: only unique orders that would show in the current filter count, minus
 * any that were cancelled or moved away meanwhile. Changes to orders already shown apply at once.
 */
export function pendingNew(shownIds: Set<string>, latest: Order[], eligible: (o: Order) => boolean) {
  const seen = new Set<string>(), out: Order[] = [];
  for (const o of latest) {
    if (shownIds.has(o.id) || seen.has(o.id) || !eligible(o)) continue;
    seen.add(o.id);
    out.push(o);
  }
  return out;
}

/** After an order leaves the list, the card that takes its place: the next one, else the previous one. */
export function successor(ids: string[], removed: string): string | null {
  const i = ids.indexOf(removed);
  if (i < 0) return null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

// ───────── Revisions ─────────
export function changeSummary(changes: Change[], currency: string, money: (n: number, c: string) => string) {
  const total = changes.find((c) => c.field === "total");
  if (total && typeof total.before === "number" && typeof total.after === "number")
    return `المطلوب صار ${money(total.after, currency)} بدل ${money(total.before, currency)}`;
  if (changes.some((c) => c.field === "address" || c.field === "map_url" || c.field === "area" || c.field === "province"))
    return "تغيّر العنوان — اعرض الجديد";
  if (changes.some((c) => c.field === "items")) return "تغيّرت المنتجات — اعرض التفاصيل";
  if (changes.some((c) => c.field === "delivery_fee")) return "تغيّرت الأجرة — اعرض التفاصيل";
  return "تغيّر الطلب — اعرض التفاصيل";
}
export function unseen(alert?: RevisionAlert) {
  return !!alert && alert.revision > (alert.seen ?? 0) && alert.changes.length > 0;
}

// ───────── Ledger ─────────
export type LedgerKind = "exchange_cash" | "exchange_fee" | "wallet_delivery_fee" | "collection" | "collection_reversal" | "collection_adjust" | "admin_payment" | "pickup_payout" | "payment_reversal"
  | "peer_in" | "peer_out" | "peer_reverse_in" | "peer_reverse_out"
  // Investment wallet deposits (contract section 4): cash taken from an investor (in) and its correction (out).
  | "invest_deposit" | "invest_deposit_reversal";
export interface CustodyRow {
  seq: number;
  at: string;
  kind: LedgerKind;
  title: string;
  amount: number;
  currency: string;
  direction: "in" | "out";
  before: number;
  after: number;
  note?: string | null;
  source: "live" | "backfill";
  status: "posted";
  order_id?: string | null;
  order_no?: number | null;
  party?: string | null;
  withdrawal_id?: string | null;
  request_no?: number | null;
  fee?: number | null;
  net?: number | null;
  why?: string;
  reference?: string;
  backfilled?: boolean;
  peer_transfer_id?: string | null;
  peer_reference?: string | null;
  /** Rows of an investment wallet deposit or its correction. */
  invest_deposit_id?: string | null;
  deposit_no?: number | null;
  reward_claim_id?: string | null;
  reward_no?: number | null;
  exchange_no?: number | null;
  /** The balance the entry belongs to (absent before the two balances). */
  scope?: "delivery" | "shipping";
}
export interface Totals { count: number; in: number; out: number; net: number }
export interface CustodyLog {
  currency: string;
  from: string;
  to: string;
  as_of: string;
  current: boolean;
  opening: number;
  closing: number;
  day: Totals;
  filtered: Totals;
  rows: CustodyRow[];
}
export interface AccountOverview {
  currency: string;
  balance: number;
  peer_reserved?: number;
  peer_available?: number;
  peer_in?: number;
  peer_out?: number;
  as_of: string;
  from: string;
  to: string;
  opening: number;
  closing: number;
  flow: Totals;
  orders: { count: number; value: number; collected: number };
  pickups: { count: number; deducted: number; net: number; fees: number };
  payments: { count: number; total: number };
  wages: { delivery: number; pickup: number; paid: number | null };
  wallet_fees?: number;
  telecom?: number;
  reward_delivery_fees?: number;
  exchange_cash?: number;
  exchange_fees?: number;
  adjustments: { count: number; total: number };
  /** Investment wallet deposits he took in the period, net of corrections (absent before the investment section). */
  invest_deposits?: { count: number; total: number };
  days: { day: string; delivered: number }[];
  recent: CustodyRow[];
  backfilled_until?: string | null;
  /** The two balances (shipping areas, 5 December 2026); `shipping_officer` when he runs shipping areas. */
  scopes?: { delivery: number; shipping: number; shipping_officer: boolean };
}
export interface StatementDoc {
  reference: string;
  statement_no: number;
  kind: "all" | "pickups" | "payments" | "wages";
  captain: string;
  captain_code: string;
  phone?: string;
  from: string;
  to: string;
  currency: string;
  issued_at: string;
  opening: number;
  closing: number;
  total_in: number;
  total_out: number;
  rows: (CustodyRow & { kind: string })[];
}
export const statementKinds: [StatementDoc["kind"], string][] = [
  ["all", "كشف شامل"], ["pickups", "كشف القبض"], ["payments", "كشف التسديدات"], ["wages", "كشف الأجور"],
];
export const ledgerKinds: [string, string][] = [
  ["collection", "تحصيل"], ["pickup_payout", "صرف قبض"], ["admin_payment", "تسديد للإدارة"],
  ["wallet_delivery_fee", "أجور طلبات الرصيد"], ["telecom", "خدمات الاتصالات"], ["reward_delivery_fee", "أجور توصيل الجوائز"], ["adjustment", "تسوية وعكس"],
  ["exchange_cash", "فرق التبديل"], ["exchange_fee", "أجرة التبديل"],
  ["peer_in", "تحويل كابتن وارد"], ["peer_out", "تحويل كابتن صادر"],
];
/** The ledger's kind filters. «إيداعات المحفظة» is offered only to a captain who has wallet deposits, so the ledger of
 *  everyone else reads exactly as before the investment section. */
export function ledgerKindChoices(investDeposits: boolean): [string, string][] {
  return investDeposits ? [...ledgerKinds, ["invest_deposit", "إيداعات المحفظة"]] : ledgerKinds;
}
/** Icon of a ledger row by its kind; a wallet order's fee (#91) is a delivery wage, not a reversal. A wallet deposit
 *  (cash in) carries the wallet, never the pickup's cash icon (cash out). */
export function ledgerIcon(kind: string) {
  if (kind === "exchange_cash") return "swap";
  if (kind === "exchange_fee") return "truck";
  return kind.startsWith("peer_") || kind === "pickup_payout" ? "cash" : kind === "admin_payment" || kind === "invest_deposit" ? "wallet" : kind === "collection" ? "checkc"
    : (kind === "wallet_delivery_fee" || kind === "reward_delivery_fee") ? "truck" : "undo";
}
/** What a ledger row belongs to, as plain text: the peer transfer, the order, the pickup or the wallet deposit. */
export function ledgerRef(r: Pick<CustodyRow, "peer_reference" | "order_no" | "request_no" | "deposit_no" | "reward_no" | "exchange_no">) {
  if (r.exchange_no) return "تبديل #" + r.exchange_no;
  return r.peer_reference || (r.order_no ? "طلب #" + r.order_no : r.request_no ? "قبض #" + r.request_no : r.deposit_no ? "إيداع #" + r.deposit_no : r.reward_no ? "جائزة #" + r.reward_no : "");
}
/** closing = opening + in − out (to the cent). */
export function balanced(log: Pick<CustodyLog, "opening" | "closing" | "day">) {
  return Math.round((Number(log.opening) + Number(log.day.in) - Number(log.day.out)) * 100) === Math.round(Number(log.closing) * 100);
}
export type CustodyStep = { key: string; kind: "start" | "plus" | "minus" | "signed" | "total"; value: number };
/** «كيف تكوّن هذا المبلغ؟»: the period from its opening balance to its closing one. The optional lines (wallet deposits,
 *  wallet-order fees, adjustments) appear only when the server reports an amount, so a period without them reads exactly
 *  as before. Wallet deposits add to the custody; when the period's corrections outweigh them the line subtracts. */
export function custodySteps(o: Pick<AccountOverview, "opening" | "closing" | "telecom" | "orders" | "pickups" | "payments" | "wallet_fees" | "adjustments" | "invest_deposits" | "peer_in" | "peer_out" | "reward_delivery_fees" | "exchange_cash" | "exchange_fees">): CustodyStep[] {
  const exchangeCash = Number(o.exchange_cash ?? 0), exchangeFees = Number(o.exchange_fees ?? 0);
  const deposits = Number(o.invest_deposits?.total ?? 0), fees = Number(o.wallet_fees ?? 0), adjust = Number(o.adjustments?.total ?? 0);
  const rewardFees = Number(o.reward_delivery_fees ?? 0), peerIn = Number(o.peer_in ?? 0), peerOut = Number(o.peer_out ?? 0);
  return [
    { key: "opening", kind: "start", value: Number(o.opening) },
    { key: "orders", kind: "plus", value: Number(o.orders.collected) },
    ...(deposits ? [{ key: "invest", kind: deposits > 0 ? "plus" : "minus", value: Math.abs(deposits) } as CustodyStep] : []),
    ...(peerIn ? [{ key: "peer_in", kind: "plus", value: peerIn } as CustodyStep] : []),
    ...(peerOut ? [{ key: "peer_out", kind: "minus", value: peerOut } as CustodyStep] : []),
    { key: "pickups", kind: "minus", value: Number(o.pickups.deducted) },
    { key: "payments", kind: "minus", value: Number(o.payments.total) },
    ...(fees ? [{ key: "fees", kind: "minus", value: fees } as CustodyStep] : []),
    ...(exchangeCash ? [{ key: "exchange_cash", kind: exchangeCash > 0 ? "plus" : "minus", value: Math.abs(exchangeCash) } as CustodyStep] : []),
    ...(exchangeFees ? [{ key: "exchange_fees", kind: "minus", value: exchangeFees } as CustodyStep] : []),
    ...(rewardFees ? [{ key: "reward_fees", kind: "minus", value: rewardFees } as CustodyStep] : []),
    ...(Number(o.telecom) ? [{ key: "telecom", kind: "signed", value: Number(o.telecom) } as CustodyStep] : []),
    ...(adjust ? [{ key: "adjust", kind: "signed", value: adjust } as CustodyStep] : []),
    { key: "closing", kind: "total", value: Number(o.closing) },
  ];
}
/** The period summary's line for wallet deposits: the server's net (what he took minus what the administration
 *  corrected), named by its direction. null when there is nothing to tell (an older server, or a period without any). */
export function investSummary(d: AccountOverview["invest_deposits"]): { title: string; sign: "" | "−"; amount: number; detail: string } | null {
  const count = Number(d?.count ?? 0), total = Number(d?.total ?? 0);
  if (!count && !total) return null;
  if (total < 0)
    return { title: "تصحيح إيداعات المحفظة", sign: "−", amount: -total,
      detail: count ? `${count} إيداع استلمته، والتصحيحات أكبر منه في هذه الفترة` : "خرج من عهدتك بقيد تصحيح من الإدارة" };
  return { title: "إيداعات المحفظة المستلمة", sign: "", amount: total, detail: `${count} إيداع · صافي ما دخل عهدتك منها` };
}
/** What the listed steps leave unexplained: closing − (opening + additions − subtractions), to the cent. Zero when the
 *  steps add up to the closing balance. */
export function stepsGap(steps: CustodyStep[]) {
  const c = (n: number) => Math.round(n * 100);
  let sum = 0, closing = 0;
  for (const s of steps) {
    if (s.kind === "total") closing = c(s.value);
    else sum += s.kind === "minus" ? -c(s.value) : c(s.value);
  }
  return (closing - sum) / 100;
}

// ───────── Rounds ─────────
// The captain closes his round himself and waits for nobody (owner, 29 December 2026): the server's statement of it, open or closed.
/** How the customer's money came: in his hand, into his own Sham Cash account, to the administration, out of a balance, or
 *  through the shipping company. */
export type RoundMethod = "cash" | "sham" | "admin" | "wallet" | "shipping";
/** The cash that must be with him now: what he owes, less what he declared to the administration, less what a colleague took and
 *  did not confirm, and less the shipping money, which is counted apart. */
export interface RoundCash {
  custody: number;
  /** Declared to the administration, and still waiting for its confirmation. */ handed: number;
  /** Handed to another captain who has not confirmed it. */ given: number;
  /** All that must be with him; below zero when the administration owes him. */ held: number;
  /** Of it, in his own Sham Cash account. */ sham: number;
  /** Of it, in his hand. */ pocket: number;
  /** His own: the wages of the round, his profit on what he sold himself, and what the administration owed him when it began. */ own: number;
  shipping: number;
  shipping_held: number;
}
export interface RoundWages {
  orders: number; pickups: number; gifts: number; exchanges: number; incentives: number; total: number;
  /** Of the orders' part, what came into his Sham Cash account with the customers' payments. */ sham: number;
  /** His own profit on what he sold himself. It is no wage and no part of the total. */ sales?: number;
}
/** His count of the cash, as the server keeps it with the statement. */
/** `sham_seen` is false when he did not look in his Sham Cash account: the sum of the records stands there, and he is told so. */
export interface CashCount { notes?: Record<string, number>; cash: number; sham: number; sham_seen?: boolean; own: boolean; expected: number; total: number; gap: number }
export type RoundOperation = Omit<CustodyRow, "currency" | "source" | "status" | "direction" | "before">;
export interface RoundSummary {
  captain: string;
  from: string;
  to: string;
  currency: string;
  last_seq: number | null;
  /** `amount` is what the order added to what he owes: never his wage (`fee`), and less than nothing when only the wage is his. */
  delivered: { order_id: string; order_no: number; customer: string; amount: number; at: string; method?: RoundMethod; fee?: number }[];
  postponed: { order_id: string; order_no: number; customer: string; deliver_from: string; deliver_to: string; confirmed: boolean }[];
  returns: { order_id: string; order_no: number; customer: string; status: string; at: string; pieces: number }[];
  money: { telecom?: number; exchange_cash?: number; exchange_fees?: number; reward_delivery_fees?: number; wallet_fees?: number; opening: number; collections: number; pickups: number; payments: number; adjustments: number; closing: number; peer_in?: number; peer_out?: number;
    /** Investment wallet deposits he took in the round, net of corrections (absent before the investment section). */
    invest_deposits?: number;
    /** The monthly incentive, paid to him out of what he owes. */
    incentives?: number };
  pendingPeer?: { id: string; reference: string; kind: string; status: string; amount?: number; currency?: string; direction?: "in" | "out"; party?: string; handed_over?: boolean }[];
  pendingPayments?: { id: string; request_no: number; amount: number; scope: "delivery" | "shipping"; label: string; at: string }[];
  /** Absent on a server, and in a statement, of before the captain closed his rounds himself. */
  wages?: RoundWages;
  cash?: RoundCash;
  /** The movements of the round, the newest first (the last 300), and how many there were. */
  operations?: RoundOperation[];
  operations_count?: number;
  previous?: { id?: string; round_no: number; at: string; status: string; gap?: number | null } | null;
}
export type RoundLine = { key: string; label: string; value: number };
/** The round's money, line by line, signed so that the lines add up to `closing`: only the lines that have something, the
 *  beginning always, and whatever a later server adds is told as «حركات أخرى», never left out of the sum. */
export function roundMoneyRows(money: RoundSummary["money"]): RoundLine[] {
  const deposits = Number(money.invest_deposits ?? 0), cents = (n: number) => Math.round(n * 100);
  const lines: RoundLine[] = ([
    ["opening", "رصيد بداية الجولة", money.opening],
    ["collections", "تحصيل الطلبات", money.collections],
    ["invest", deposits < 0 ? "تصحيح إيداعات المحفظة" : "إيداعات المحفظة المستلمة", deposits],
    ["peer_in", "استلمت من كباتن", money.peer_in],
    ["exchange_cash", "فروق التبديل", money.exchange_cash],
    ["telecom", "خدمات الاتصالات", money.telecom],
    ["pickups", "طلبات قبض دفعتها", -Number(money.pickups)],
    ["payments", "تسديدات ومصاريف معتمدة", -Number(money.payments)],
    ["peer_out", "سلّمت لكباتن", -Number(money.peer_out ?? 0)],
    ["wallet_fees", "أجور طلبات مدفوعة من الرصيد", -Number(money.wallet_fees ?? 0)],
    ["reward_fees", "أجور توصيل الجوائز", -Number(money.reward_delivery_fees ?? 0)],
    ["exchange_fees", "أجور التبديل", -Number(money.exchange_fees ?? 0)],
    ["incentives", "حافز التوصيل الشهري", -Number(money.incentives ?? 0)],
    ["adjustments", "تسويات ومرتجعات", money.adjustments],
  ] as [string, string, number | undefined][]).map(([key, label, value]) => ({ key, label, value: Number(value ?? 0) || 0 }));
  const rest = (cents(Number(money.closing)) - lines.reduce((n, l) => n + cents(l.value), 0)) / 100;
  if (rest) lines.push({ key: "rest", label: "حركات أخرى", value: rest });
  return lines.filter((l) => l.key === "opening" || l.value);
}
export interface Round {
  id: string;
  round_no: number;
  period_from: string;
  period_to: string;
  /** The list of statements leaves the orders and the movements out (they are in the one he opens) and counts them in `counts`. */
  snapshot: RoundSummary;
  counts?: { delivered: number; postponed: number; returns: number };
  /** null when he closed without counting. */
  cash_count?: CashCount | null;
  /** «closed» at once; the other two are of before 29 December 2026, when a round waited for the administration's review. */
  status: "closed" | "submitted" | "acknowledged";
  admin_note?: string | null;
  created_at: string;
}

// ───────── Pickups ─────────
export type PickupState = "new" | "in_progress" | "no_answer" | "closed" | "other" | "cancelled" | "delivered";
export const pickupStates: [PickupState | "all", string][] = [
  ["all", "الكل"], ["new", "جديد"], ["in_progress", "قيد التنفيذ"], ["no_answer", "لم يتم الرد"], ["closed", "مغلق"],
  ["other", "ملاحظة"], ["cancelled", "ملغى"], ["delivered", "مسلَّم"],
];
export interface PickupRow {
  id: string;
  request_no: number;
  state: PickupState;
  revision?: number;
  name: string;
  phone?: string | null;
  area?: string | null;
  amount: number;
  fee: number;
  net: number;
  stage?: "in_progress" | "no_answer" | "closed" | "other" | null;
  stage_note?: string | null;
  requested_at: string;
  assigned_at?: string | null;
  decided_at?: string | null;
  handoff_from?: string | null;
  handoff_note?: string | null;
  custody_before?: number | null;
  custody_after?: number | null;
}
export interface PickupPage { custody: number; currency: string; counts: Partial<Record<PickupState, number>>; total: number; rows: PickupRow[] }
