// Arabic words of the investment section. Pure, no React (tests/invest-labels.test.ts).
// The server sends its own titles and status labels; these are used where it sends a key only, and as a fallback.
import type { Direction, EntryDirection, EntryGroup, Progress } from "./types.ts";

export type Meaning = "done" | "attention" | "problem" | "info";

export const WALLET_NAME = "محفظة استثماراتي";
export const FINANCIAL_NAME = "الرصيد المالي";
export const accountName = (account: string) => (account === "investment" ? WALLET_NAME : FINANCIAL_NAME);

const entryTitles: Record<string, string> = {
  transfer_in: "تحويل من الرصيد المالي",
  transfer_out: "تحويل إلى الرصيد المالي",
  cash_deposit: "إيداع نقدي عبر الكابتن",
  shamcash_deposit: "إيداع شام كاش",
  deposit_reversal: "تصحيح إيداع",
  selected_fund: "مشاركة في منتج",
  basket_fund: "مشاركة ضمن سلة",
  collective_fund: "اكتتاب في فرصة جماعية",
  collective_refund: "ردّ اكتتاب",
  principal_return: "أصل مسترد",
  profit: "ربح محقق",
  close_return: "أصل مردود عند الإقفال",
  admin_adjust: "تصحيح إداري",
};
/** The entry's title: the server's own, else the contract's title of its kind, else a neutral word (never the raw key). */
export const entryTitle = (kind: string, title?: string | null) => (title && title.trim()) || entryTitles[kind] || "حركة في المحفظة";
/** Only `profit` is profit: every other incoming kind returns or adds principal and is never called «ربح». */
export const isProfitKind = (kind: string) => kind === "profit";

export const GROUPS: readonly (readonly [EntryGroup | "all", string])[] = [
  ["all", "الكل"], ["transfer", "تحويلات"], ["deposit", "إيداعات"], ["funding", "مشاركات"], ["settlement", "تسويات"], ["adjust", "تصحيحات"],
];
export const DIRECTIONS: readonly (readonly [EntryDirection | "all", string])[] = [["all", "الكل"], ["in", "وارد"], ["out", "صادر"]];
export const directionWord = (direction: EntryDirection) => (direction === "in" ? "وارد" : "صادر");

const entryStatuses: Record<string, string> = { posted: "مقيَّدة", pending: "قيد التنفيذ", reversed: "معكوسة" };
export const entryStatus = (status: string) => entryStatuses[status] ?? "مسجَّلة";
const transferStatuses: Record<string, string> = { completed: "مكتمل", pending: "قيد التنفيذ", failed: "لم يكتمل" };
export const transferStatus = (status: string) => transferStatuses[status] ?? "مسجَّل";

export const directionTitle = (direction: Direction) => (direction === "to_invest" ? "من الرصيد المالي إلى محفظة استثماراتي" : "من محفظة استثماراتي إلى الرصيد المالي");
export const directionShort = (direction: Direction) => (direction === "to_invest" ? "إلى محفظة استثماراتي" : "إلى الرصيد المالي");
export const sourceOf = (direction: Direction) => (direction === "to_invest" ? "financial" : "investment");
export const destinationOf = (direction: Direction) => (direction === "to_invest" ? "investment" : "financial");

// ---- Deposits ------------------------------------------------------------------------------------------------
export const channelName = (channel: string) => (channel === "shamcash" ? "شام كاش" : "نقداً عبر الكابتن");
const depositMeanings: Record<string, Meaning> = {
  pending: "info", awaiting_transfer: "attention", pending_review: "info", needs_info: "attention",
  confirmed: "done", declined: "problem", rejected: "problem", cancelled: "info",
};
export const depositMeaning = (status: string): Meaning => depositMeanings[status] ?? "info";
const depositLabels: Record<string, Record<string, string>> = {
  captain_cash: { pending: "بانتظار الكابتن", confirmed: "تم استلام الإيداع", declined: "تعذّر الاستلام", cancelled: "أُلغي الطلب" },
  shamcash: { awaiting_transfer: "بانتظار تحويلك", pending_review: "بانتظار التحقق", needs_info: "مطلوب توضيح", confirmed: "تم اعتماد الإيداع", rejected: "رُفض الطلب", cancelled: "أُلغي الطلب" },
};
export const depositLabel = (channel: string, status: string, label?: string | null) => (label && label.trim()) || depositLabels[channel]?.[status] || "قيد المتابعة";
/** A confirmed deposit the administration corrected afterwards: it keeps `confirmed` and carries `reversed`. It is
 * never drawn as a plain success: what it added was taken back by a `deposit_reversal` entry. */
export const depositCorrected = (deposit: { status: string; reversed?: unknown }) => deposit.status === "confirmed" && !!deposit.reversed;
export const depositShownLabel = (deposit: { channel: string; status: string; status_label?: string | null; reversed?: unknown }) =>
  depositCorrected(deposit) ? "صُحِّح الإيداع" : depositLabel(deposit.channel, deposit.status, deposit.status_label);
export const depositShownMeaning = (deposit: { status: string; reversed?: unknown }): Meaning => (depositCorrected(deposit) ? "attention" : depositMeaning(deposit.status));
/** Still waiting for someone: no balance yet, and nothing to celebrate. */
export const depositOpen = (status: string) => ["pending", "awaiting_transfer", "pending_review", "needs_info"].includes(status);
const actors: Record<string, string> = { you: "أنتِ", captain: "الكابتن", admin: "الإدارة", system: "النظام" };
export const actorName = (actor: string) => actors[actor] ?? "النظام";
const eventMeanings: Record<string, Meaning> = {
  created: "info", assigned: "info", submitted: "info", needs_info: "attention", confirmed: "done", declined: "problem", rejected: "problem", cancelled: "info", reversed: "attention",
};
export const eventMeaning = (kind: string): Meaning => eventMeanings[kind] ?? "info";

// ---- Participations --------------------------------------------------------------------------------------------
export const modelName = (model: string) => (model === "collective" ? "فرصة جماعية" : model === "basket" ? "ضمن سلة" : "استثماري المختار");
const positionMeanings: Record<string, Meaning> = { held: "attention", active: "info", completed: "done", closed: "info", cancelled: "info" };
export const positionMeaning = (status: string): Meaning => positionMeanings[status] ?? "info";
const positionLabels: Record<string, string> = { held: "بانتظار التفعيل", active: "نشطة", completed: "مكتملة", closed: "مقفلة", cancelled: "ملغاة" };
export const positionLabel = (status: string, label?: string | null) => (label && label.trim()) || positionLabels[status] || "قيد المتابعة";

export const PROGRESS: readonly { key: keyof Progress; label: string; hint: string }[] = [
  { key: "waiting", label: "بانتظار البيع", hint: "قطع مموّلة لم تُربط ببيع بعد" },
  { key: "reserved", label: "محجوزة لطلب", hint: "مرتبطة بطلب ما زال في الطريق" },
  { key: "awaiting_settlement", label: "بانتظار التسوية", hint: "سُلّمت وحُصّلت، وتنتظر التسوية اليومية" },
  { key: "settled", label: "مسوّاة", hint: "صُرف أصلها وربحها" },
];

const campaignMeanings: Record<string, Meaning> = { open: "info", active: "info", closed: "done", cancelled: "problem" };
export const campaignMeaning = (status: string): Meaning => campaignMeanings[status] ?? "info";
const campaignLabels: Record<string, string> = { open: "الاكتتاب مفتوح", active: "نشطة", closed: "مقفلة", cancelled: "ملغاة" };
export const campaignLabel = (status: string, label?: string | null) => (label && label.trim()) || campaignLabels[status] || "قيد المتابعة";

// ---- Terms she reads before confirming -------------------------------------------------------------------------
/** Every order attributed to the investor herself is excluded (not only her personal purchases): said before every
 * confirmation of «المختار» and of a basket, and in the participation's details. It does not belong on the collective
 * screens: the filter does not apply to their formula. */
export const selfExclusionLine = "الطلبات المنسوبة إليكِ أنتِ لا تُحتسب لهذه المشاركة؛ تُحتسب مبيعات بقية الشبكة فقط. عمولتكِ على مبيعاتكِ لا تتأثر.";
/** The team rule as it applies to this participation, or "" when it does not concern her (a marketer has no team).
 * `applies`: she is a supervisor, so the rule concerns her team. */
export function teamLine(policy: string | null | undefined, applies: boolean): string {
  if (!applies) return "";
  return policy === "count" ? "مبيعات فريقكِ تُحتسب ضمن مبيعات هذه المشاركة." : "مبيعات فريقكِ لا تُحتسب ضمن مبيعات هذه المشاركة.";
}
/** «المختار» and basket participations have no cancellation: the server offers none (`can.cancel` is false). */
export const noCancelLine = "بعد التأكيد لا يمكنكِ إلغاء المشاركة، ويبقى أصلها ملتزماً حتى تُباع قطعها وتُسوّى أو تُقفلها الإدارة.";
export function allocationLine(allocation: string | null | undefined): string {
  return allocation === "oldest_eligible"
    ? "كل قطعة مباعة مؤهلة تُحسب لأقدم مشاركة مؤهلة أولاً؛ ترتيبكِ بحسب تاريخ مشاركتكِ."
    : "ترتيب احتساب المبيعات تحدده الإدارة ويظهر في تفاصيل المشاركة.";
}
export const settlementLine = "الأصل والربح يُصرفان بعد بيع القطعة وتسليمها وتحصيل ثمنها، في التسوية اليومية.";
export const pendingDecisionsNote = "بعض الشروط المالية لهذا القسم ما زالت بانتظار اعتماد الإدارة. ما يظهر هنا هو المعتمد حالياً فقط.";

// ---- Counts ----------------------------------------------------------------------------------------------------
const grouped = (n: number) => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
function counted(n: number, one: string, two: string, few: string, many: string) {
  const v = Math.abs(Math.round(Number(n) || 0));
  if (v === 0) return `0 ${many}`;
  if (v === 1) return one;
  if (v === 2) return two;
  const tail = v % 100;
  return `${grouped(v)} ${tail >= 3 && tail <= 10 ? few : many}`;
}
/** «قطعة واحدة»، «قطعتان»، «5 قطع»، «11 قطعة». */
export const piecesCount = (n: number) => counted(n, "قطعة واحدة", "قطعتان", "قطع", "قطعة");
/** «حصة واحدة»، «حصتان»، «5 حصص»، «11 حصة». */
export const sharesCount = (n: number) => counted(n, "حصة واحدة", "حصتان", "حصص", "حصة");
export const requestsCount = (n: number) => counted(n, "طلب واحد", "طلبان", "طلبات", "طلباً");
export const positionsCount = (n: number) => counted(n, "مشاركة واحدة", "مشاركتان", "مشاركات", "مشاركة");
export const productsCount = (n: number) => counted(n, "منتج واحد", "منتجان", "منتجات", "منتجاً");
/** «فرصة واحدة»، «فرصتان»، «3 فرص»، «11 فرصة». */
export const campaignsCount = (n: number) => counted(n, "فرصة واحدة", "فرصتان", "فرص", "فرصة");
/** «نتيجة واحدة»، «نتيجتان»، «7 نتائج»، «12 نتيجة» (the products entry's search). */
export const resultsCount = (n: number) => counted(n, "نتيجة واحدة", "نتيجتان", "نتائج", "نتيجة");

// ---- The financial statement (earnings_my_statement) -----------------------------------------------------------
export const financialTransferTitle = (kind: string) => (kind === "invest_transfer_in" ? "تحويل من محفظة استثماراتي" : "تحويل إلى محفظة استثماراتي");
