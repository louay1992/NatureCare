// «حوافز التوصيل» (owner, 8 December 2026; reference 2.62): the monthly delivery incentive as the captain reads it.
// The server classifies every delivery order of the Damascus month and decides the tier and the amounts
// (captain_incentives, captain_incentive_orders, captain_incentive_celebration*); these rules only read what it sent:
// the words for each state, the progress towards the next tier, and when the one-time celebration may be asked for.
// Shipping orders never reach these screens: the server leaves them out of every number and list.

export type TierKey = "bronze" | "silver" | "gold" | "platinum";
export interface Tier { key: TierKey; name: string; rank: number; min: number; factor: number }
export type IncentiveState = "open" | "ready" | "review" | "approved" | "paid";
export type StateReason = "no_orders" | "not_configured" | "disabled" | "below_first" | "qualified";
export type ItemClass = "delivered" | "cancel_counted" | "late" | "on_time" | "excluded" | "needs_review";
export type ItemSection = "act" | "today" | "waiting";
export type OrdersGroup = "affecting" | ItemClass;

export interface IncentiveSummary {
  month: string;
  measured_at?: string;
  computed_at?: string;
  open: boolean;
  configured: boolean;
  enabled: boolean;
  cap: number;
  currency: string;
  setting_from?: string | null;
  delivered: number;
  cancelled: number;
  late: number;
  denominator: number;
  on_time: number;
  excluded: number;
  needs_review: number;
  objections: number;
  state_reason: StateReason;
  ratio: number | null;
  ratio_display: number | null;
  cancel_ratio_display: number | null;
  late_ratio_display: number | null;
  tier: Tier | null;
  next_tier: Tier | null;
  per_order: number;
  expected: number;
  needed_next: number | null;
  next_reachable: boolean;
}
export interface IncentivePayment { id: string; amount: number; currency: string; reference: string | null; paid_on: string | null; created_at: string }
export interface IncentiveHistoryRow { month: string; state: IncentiveState; tier: TierKey | null; per_order: number; amount: number; currency: string; paid: number; ratio_display: number | null }
export interface IncentiveHome {
  month: string;
  current_month: string;
  state: IncentiveState;
  summary: IncentiveSummary;
  statement: { id: string; statement_no: number; status: IncentiveState; amount: number; approved_at: string | null; prepared_at: string | null } | null;
  ledger: { entitled: number; paid: number; remaining: number; payments: IncentivePayment[] };
  tiers: Tier[];
  history: IncentiveHistoryRow[];
  objections: { order_id: string; status: "open" | "decided"; note: string; decision: string | null }[];
  /** «طلبات أنقذتها» this month (absent on an older server): each already counts as the one delivery it is. */
  saved?: { count: number; orders: SavedOrder[] };
}
export interface SavedOrder { order_id: string; order_no: number; stall: string; stall_label: string; delivered_at: string | null }
/** «أنقذت طلباً اليوم»: today's saved orders not shown yet, claimed for this device (captain_saved_order). */
export interface SavedMoment { count: number; title: string; body: string; orders: SavedOrder[]; month_count: number }
export interface IncentiveItem {
  order_id: string;
  order_no: number;
  class: ItemClass;
  reason: string;
  section: ItemSection | null;
  ref_at: string | null;
  due_at: string | null;
  area: string | null;
  status: string;
  last_status: string | null;
  last_note: string | null;
  last_at: string | null;
  reviewed: boolean;
  objection: "open" | "decided" | null;
}
export interface IncentivePage { group: OrdersGroup; total: number; offset: number; limit: number; items: IncentiveItem[]; month: string }
export interface IncentiveCelebration {
  month: string;
  tier: Tier;
  first: boolean;
  ratio_display: number | null;
  delivered: number;
  denominator: number;
  per_order: number;
  previous_per_order: number | null;
  expected: number;
  currency: string;
}

/** Each tier's own colour, letter and words: the colour is never the only sign (the name and the letter go with it). */
export const tierLook: Record<TierKey, { label: string; letter: string; color: string; deep: string }> = {
  bronze: { label: "برونزية", letter: "ب", color: "#B87333", deep: "#7A4A1F" },
  silver: { label: "فضية", letter: "ف", color: "#9AA4AE", deep: "#5E6872" },
  gold: { label: "ذهبية", letter: "ذ", color: "#D4A72C", deep: "#8C6A12" },
  platinum: { label: "بلاتينية", letter: "ل", color: "#6FA8B8", deep: "#2F6675" },
};

const states: Record<IncentiveState, { label: string; tone: "info" | "warning" | "success" | "neutral"; text: string }> = {
  open: { label: "تقدير الشهر الجاري", tone: "info", text: "الأرقام تتحدث مع كل تسليم ومتابعة، وتثبت بعد إقفال الشهر ومراجعة الإدارة." },
  ready: { label: "بانتظار المراجعة", tone: "neutral", text: "انتهى الشهر وتنتظر الأرقام مراجعة الإدارة." },
  review: { label: "قيد المراجعة", tone: "warning", text: "تراجع الإدارة كشف الشهر قبل اعتماده." },
  approved: { label: "معتمد", tone: "success", text: "اعتمدت الإدارة الحافز وسُجّل قيداً مستقلاً في رصيدك، ويُصرف بخصمه من عهدتك." },
  paid: { label: "مدفوع", tone: "success", text: "صُرف الحافز كاملاً بخصمه من عهدتك." },
};
export function incentiveState(state: string) {
  return states[state as IncentiveState] ?? { label: "حالة أخرى", tone: "neutral" as const, text: "" };
}

const classes: Record<ItemClass, { label: string; short: string }> = {
  delivered: { label: "مسلَّم", short: "مسلَّمة" },
  cancel_counted: { label: "إلغاء مؤثر", short: "إلغاءات مؤثرة" },
  late: { label: "معلّق متأخر", short: "معلّقة متأخرة" },
  on_time: { label: "في موعده", short: "في موعدها" },
  excluded: { label: "مستبعد بسبب موثق", short: "مستبعدة" },
  needs_review: { label: "يحتاج تصنيفاً", short: "تحتاج تصنيفاً" },
};
export const classLabel = (c: string) => classes[c as ItemClass]?.label ?? c;
export const groupTitle = (g: OrdersGroup) => (g === "affecting" ? "الطلبات المؤثرة" : "طلبات " + (classes[g]?.short ?? g));

export const sectionTitles: Record<ItemSection, { title: string; hint: string }> = {
  act: { title: "تحتاج إجراءك", hint: "الأكثر تأخراً أولاً" },
  today: { title: "تستحق اليوم", hint: "مواعيد ومتابعات مجدولة لليوم" },
  waiting: { title: "بانتظار الإدارة", hint: "لا إجراء مطلوب منك الآن" },
};

/** Arabic month name and year of a month key ("2026-12-01"), in Damascus terms (the key already is). */
export function monthName(key: string) {
  const [y, m] = key.split("-").map(Number);
  const names = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  return (names[(m || 1) - 1] ?? "") + " " + y;
}

/** The percentage as the server floored it (one decimal), never rounded up into the next tier. */
export function percent(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  return (Number.isInteger(n) ? String(n) : n.toFixed(1)) + "%";
}

/** The money as the app writes it, or a mask when the captain hides amounts. */
export function amount(value: number, currency: string, hidden = false) {
  if (hidden) return "•••• " + currency;
  return Math.round(Number(value) || 0).toLocaleString("en-US") + " " + currency;
}

/** Where the bar stands between the current tier's threshold (or zero) and the next one: 0…1. */
export function progress(s: Pick<IncentiveSummary, "ratio" | "tier" | "next_tier">) {
  if (s.ratio === null || s.ratio === undefined) return 0;
  const from = s.tier ? s.tier.min : 0;
  const to = s.next_tier ? s.next_tier.min : 1;
  if (!s.next_tier) return 1;
  return Math.max(0, Math.min(1, (Number(s.ratio) - from) / (to - from)));
}

/** The line under the tier: what the month means now, and the next step when it is a real, reachable one. */
export function headline(s: IncentiveSummary, hidden = false) {
  switch (s.state_reason) {
    case "no_orders": return { title: "لا توجد طلبات محتسبة هذا الشهر", body: "تبدأ النسبة مع أول طلب توصيل يدخل الحساب. قيمة الحافز صفر حتى ذلك." };
    case "not_configured": return { title: "الحافز غير مضبوط لحسابك", body: "تضبطه الإدارة لكل كابتن. نسبة تسليمك محسوبة كما ترى." };
    case "disabled": return { title: "الحافز غير مفعّل هذا الشهر", body: "نسبة تسليمك محسوبة، وقيمة الحافز صفر." };
    case "below_first": return { title: "الهدف الأول 80%", body: nextStep(s, hidden) || "قيمة الحافز صفر حتى تبلغ 80%." };
    default: return {
      title: "الباقة " + (s.tier?.name ?? ""),
      body: (s.next_tier ? nextStep(s, hidden) : "") || (s.next_tier ? "" : "أعلى باقة. كل تسليم يضيف حافز الطلب كاملاً."),
    };
  }
}

function nextStep(s: IncentiveSummary, hidden: boolean) {
  if (!s.next_tier || !s.needed_next || s.needed_next <= 0) return "";
  const per = s.cap * s.next_tier.factor;
  const goal = "الباقة " + s.next_tier.name + (s.enabled ? " (" + amount(per, s.currency, hidden) + " للطلب)" : "");
  if (s.next_reachable) return (s.needed_next === 1 ? "تسليم واحد" : s.needed_next === 2 ? "تسليمان" : count(s.needed_next, "تسليمات", "تسليماً")) +
    " من طلباتك المتأخرة يوصلك إلى " + goal + ".";
  return "تسليم الطلبات المتأخرة ومتابعة المواعيد يرفع نسبتك نحو " + goal + ".";
}

/** Arabic counting for 3…10 (plural) and 11+ (singular accusative). */
export function count(n: number, plural: string, single: string) {
  return n + " " + (n >= 3 && n <= 10 ? plural : single);
}

/** The celebration's words: a tier's own title, the new value per order, and the difference on a later climb. */
export function celebrationText(c: IncentiveCelebration, hidden = false) {
  const look = tierLook[c.tier.key];
  const gain = !c.first && c.previous_per_order !== null ? c.per_order - Number(c.previous_per_order) : null;
  return {
    eyebrow: c.first ? "أول باقة هذا الشهر" : "ارتقيت إلى باقة أعلى",
    title: "مبروك يا كابتن! وصلت للباقة " + c.tier.name,
    body: "نسبة تسليمك " + percent(c.ratio_display) + " (" + c.delivered + " من " + c.denominator + ")، وحافزك " +
      amount(c.per_order, c.currency, hidden) + " لكل طلب" + (gain && gain > 0 ? "، بزيادة " + amount(gain, c.currency, hidden) : "") + ".",
    note: "المبلغ المتوقع للشهر " + amount(c.expected, c.currency, hidden) + "، تقدير حتى الإقفال ومراجعة الإدارة.",
    label: "مبروك، وصلت للباقة " + c.tier.name + " " + look.label,
  };
}

/**
 * The celebration is asked for only at a calm moment: signed in, the account loaded and live (not a saved copy), no
 * other window, sheet, confirmation, delivery or closing in progress, and not on a screen that holds a draft.
 */
export function calmMoment(c: {
  loaded: boolean; readonly: boolean; gated: boolean; locked: boolean; busy: boolean; overlay: boolean; confirmation: boolean;
  updatePrompt: boolean; arranging: boolean; screen: string;
}) {
  return c.loaded && !c.readonly && !c.gated && !c.locked && !c.busy && !c.overlay && !c.confirmation && !c.updatePrompt && !c.arranging &&
    !["preferences", "round", "sale", "payment-requests", "shipping-accounts", "invest-deposits"].includes(c.screen);
}

/** A celebration this device already acknowledged is not asked again before the server hears about it. */
export const celebrationKey = (owner: string, month: string, tier: string) => `incentive:${owner}:${month}:${tier}`;

/** The order's last recorded step in words («لم يرد» and the rest come from the order statuses). */
export function lastResult(item: Pick<IncentiveItem, "last_status" | "last_note">, labels: Record<string, { label: string }>) {
  if (!item.last_status && !item.last_note) return "";
  const status = item.last_status ? labels[item.last_status]?.label ?? item.last_status : "";
  return [status, item.last_note].filter(Boolean).join(" · ");
}

/** Which actions a card offers: an order he can still work gets the follow-up actions; a counted cancellation or a
 *  closed month offers a review request (once, while none is open); anything else only opens the order. */
export function itemActions(item: IncentiveItem, open: boolean): ("call" | "whatsapp" | "remind" | "postpone" | "decision" | "objection" | "details")[] {
  const objection = item.objection === "open" ? [] : (["objection"] as const);
  if (!open || item.class === "cancel_counted") {
    return item.class === "cancel_counted" || item.class === "late" || item.class === "needs_review" ? ["details", ...objection] : ["details"];
  }
  if (item.section === "waiting") return ["details", "call"];
  if (!item.section) return ["details"];
  return ["call", "whatsapp", "remind", "postpone", "decision", "details"];
}
