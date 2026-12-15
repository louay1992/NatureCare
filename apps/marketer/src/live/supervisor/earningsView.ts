// How «أرباحي من الفريق» and «كشفي» read (tests/supervisor-earnings-view.test.ts). The server gives every amount
// (supervisor_earnings, supervisor_earnings_orders, supervisor_statement); these only name and arrange them.
import { daysCount } from "../goals/model.ts";
import type { EarningsSplit, EarningsTriple, HeldFromBalance, ProfitChange, ProfitReason, StatementEntry } from "./data";

export type EarningsRow = { key: "net" | "deputy" | "gross"; label: string } & EarningsTriple;

const ZERO: EarningsTriple = { expected: 0, credited: 0, reversed: 0 };
const num = (t: EarningsTriple | undefined): EarningsTriple =>
  ({ expected: Number(t?.expected ?? 0), credited: Number(t?.credited ?? 0), reversed: Number(t?.reversed ?? 0) });
const empty = (t: EarningsTriple) => !t.expected && !t.credited && !t.reversed;

/** Her net first (what reaches her), then the deputy's share and their total; without a deputy share only her net. */
export function earningsRows(split: EarningsSplit): EarningsRow[] {
  const deputy = num(split.deputy ?? ZERO);
  const rows: EarningsRow[] = [{ key: "net", label: "صافيّ", ...num(split.net) }];
  if (empty(deputy)) return rows;
  return [...rows, { key: "deputy", label: "حصة النائبة", ...deputy }, { key: "gross", label: "إجمالي الإشراف", ...num(split.gross) }];
}

const ORDER_STATES: Record<string, string> = {
  open: "لم يُسلَّم بعد",
  awaiting_carrier: "سُلّم، بانتظار مبلغ شركة الشحن",
  credited: "أُضيف إلى رصيدكِ",
  partly_reversed: "رُدّ جزء منه بمرتجع",
  reversed: "رُدّ كاملاً بمرتجع",
};
export const orderStateLabel = (state: string) => ORDER_STATES[state] ?? state;

const SECTIONS: Record<string, string> = {
  supervision: "إشراف",
  own_sale: "مبيعاتي",
  purchase: "شراء من رصيدي",
  voucher: "قسيمة",
  challenge: "تحدّي الفريق",
  reward: "مكافأة",
  ads: "إعلانات",
  telecom: "خدمات الاتصالات",
  withdrawal: "سحب",
  admin: "الإدارة",
};
export const sectionLabel = (section: string) => SECTIONS[section] ?? "حركة";

export type StatementLine = { sign: "+" | "−"; amount: number; tone: "in" | "out"; title: string; from: number; to: number };

/** One statement entry: in or out, its amount, what it was (the reference, or the reason when it has none), before → after. */
export function statementLine(e: Pick<StatementEntry, "amount" | "balance_before" | "balance_after" | "reference" | "reason" | "section">): StatementLine {
  const amount = Number(e.amount);
  const named = e.reference && e.section === "supervision" ? `${sectionLabel(e.section)} · ${e.reference}` : e.reference;
  return {
    sign: amount < 0 ? "−" : "+", amount: Math.abs(amount), tone: amount < 0 ? "out" : "in",
    title: named || e.reason || sectionLabel(e.section),
    from: Number(e.balance_before), to: Number(e.balance_after),
  };
}

const HELD: [keyof Omit<HeldFromBalance, "total">, string][] = [
  ["vouchers", "قسائم لم تُستخدم"],
  ["challenges", "جوائز تحدّيات جارية"],
  ["purchases", "مشترياتي قيد التوصيل"],
  ["withdrawals", "طلبات سحب قيد المراجعة"],
  ["ads", "حملات إعلانية"],
  ["telecom", "خدمات الاتصالات"],
];
export function heldParts(held: HeldFromBalance) {
  return {
    total: Number(held.total ?? 0),
    parts: HELD.filter(([key]) => Number(held[key] ?? 0) > 0).map(([key, label]) => ({ key, label, value: Number(held[key]) })),
  };
}

/** What is held from her balance, as one total for home; 0 from an older server that does not send it. */
export function heldTotal(held: unknown): number {
  const total = held && typeof held === "object" ? Number((held as { total?: unknown }).total) : 0;
  return Number.isFinite(total) ? total : 0;
}

/** A waiting rate change has an active deputy behind it: she can cancel the change or end the post now. */
export function deputyActions(term: { state: string; kind: string }): ("cancel" | "remove" | "rate")[] {
  if (term.state === "pending") return term.kind === "rate" ? ["cancel", "remove"] : ["cancel"];
  return ["rate", "remove"];
}

const PERIOD_BEFORE: Record<number, string> = { 1: "اليوم السابق", 7: "الأيام السبعة السابقة", 30: "الثلاثين يوماً السابقة", 90: "التسعين يوماً السابقة" };
const pieceCount = (n: number) => (n === 1 ? "قطعة واحدة" : n === 2 ? "قطعتان" : n >= 3 && n <= 10 ? `${n} قطع` : `${n} قطعة`);
const orderCount = (n: number) => (n === 0 ? "لا طلبات" : n === 1 ? "طلب واحد" : n === 2 ? "طلبان" : n <= 10 ? `${n} طلبات` : `${n} طلباً`);
const REASON_TITLES: Record<ProfitReason["kind"], string> = {
  pieces: "عدد القطع", margin: "حصة الإشراف للقطعة", deputy: "حصة النائبة", returns: "المرتجعات", exchanges: "فروق الاستبدال",
};
type Tone = "up" | "down" | "same";
const toneOf = (n: number): Tone => (n > 0 ? "up" : n < 0 ? "down" : "same");

function reasonDetail(r: ProfitReason, money: (n: number) => string): string {
  switch (r.kind) {
    case "pieces": return `${pieceCount(Number(r.now ?? 0))} مقابل ${Number(r.before ?? 0)} في الفترة السابقة`;
    case "margin": return r.before == null ? `متوسط ${money(Number(r.now))} للقطعة` : `متوسط ${money(Number(r.now))} للقطعة مقابل ${money(Number(r.before))}`;
    case "deputy": {
      const terms = (r.terms ?? []).map((t) => t.ended_at ? `انتهت نيابة ${t.team}`
        : t.kind === "promote" ? `نائبة ${t.team} بنسبة ${Number(t.rate)}٪` : `نسبة جديدة ${Number(t.rate)}٪ لنائبة ${t.team}`);
      return [`${money(Number(r.now))} مقابل ${money(Number(r.before))}`, ...terms].join(" · ");
    }
    case "returns": return `${orderCount(Number(r.orders_now))} بمرتجع مقابل ${orderCount(Number(r.orders_before))}`;
    case "exchanges": return `${money(Number(r.now ?? 0))} مقابل ${money(Number(r.before ?? 0))}`;
  }
}

/** «لماذا تغيّر ربحي؟»: the change in her net against the period before, and each reason the server proved, in order. */
export function profitChange(change: ProfitChange, money: (n: number) => string) {
  const amount = Number(change.change);
  const before = PERIOD_BEFORE[change.days] ?? `الفترة السابقة (${daysCount(change.days)})`;
  const headline = amount > 0 ? `زاد صافيكِ ${money(amount)} عن ${before}`
    : amount < 0 ? `نقص صافيكِ ${money(-amount)} عن ${before}` : `لم يتغيّر صافيكِ عن ${before}`;
  return {
    source: change, tone: toneOf(amount), headline,
    reasons: change.reasons.map((r) => ({ key: r.kind, title: REASON_TITLES[r.kind], amount: Number(r.amount), tone: toneOf(Number(r.amount)), detail: reasonDetail(r, money) })),
  };
}

/** In the ledger, credited already includes exchanges and excludes the deputy.
 * Only returns posted within the same window reduce it. A negative net is valid. */
export function periodNet(amounts: EarningsTriple) {
  const values = num(amounts);
  return Number((values.credited - values.reversed).toFixed(2));
}

/** The server filters whole orders. A partially returned order can appear in
 * two filters. Each row must show the exact contribution to the chosen figure. */
export function orderContributions(order: EarningsSplit, filter: "all" | keyof EarningsTriple) {
  const keys: (keyof EarningsTriple)[] = ["credited", "reversed", "expected"];
  const labels = { credited: "أُضيف خلال الفترة", reversed: "رُدّ خلال الفترة", expected: "متوقّع الآن" };
  return keys.filter((key) => filter === "all" ? Number(order.gross[key]) !== 0 : key === filter)
    .map((key) => ({ key, label: labels[key], amount: Number(order.net[key]),
      deputy: Number(order.deputy[key]), gross: Number(order.gross[key]) }));
}
