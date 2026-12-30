// «حوافز التوصيل» (owner, 8 and 13 December 2026; reference 2.62): the delivery incentive as the captain reads it.
// The incentive runs in cycles: one starts when the administration switches it on for him and lasts a month from that
// moment, with the plan of that moment (each tier's ratio, amount per delivered order and one-time bonus; below the
// first tier he is «غير مصنف»). The server classifies every delivery order of the cycle and decides the tier and the
// amounts (captain_incentives, captain_incentive_orders, captain_incentive_celebration*); these rules only read what it
// sent: the words for each state, the progress towards the next tier, and when the one-time celebration may be asked for.
// Shipping orders never reach these screens: the server leaves them out of every number and list.

export type TierKey = "bronze" | "silver" | "gold" | "platinum";
/** A tier of the cycle's plan: `min` is the threshold as a fraction (compared before rounding), `min_percent` as set. */
export interface Tier { key: TierKey; name: string; rank: number; min: number; min_percent: number; per_order: number; bonus: number }
export type IncentiveState = "inactive" | "open" | "ready" | "review" | "approved" | "paid";
export type StateReason = "no_orders" | "below_first" | "qualified";
export interface IncentiveCycle {
  id: string; cycle_no: number; starts_at: string; ends_at: string; sla_hours: number; plan_source: "global" | "captain";
  currency: string; running: boolean;
}
export type ItemClass = "delivered" | "cancel_counted" | "late" | "on_time" | "excluded" | "needs_review";
export type ItemSection = "act" | "today" | "waiting";
export type OrdersGroup = "affecting" | ItemClass;
/** What he does with one order of the list: each opens the same window its own page does. */
export type IncentiveAction = "call" | "whatsapp" | "remind" | "postpone" | "decision" | "details";

export interface IncentiveSummary {
  cycle_id: string;
  cycle_no: number;
  starts_at: string;
  ends_at: string;
  measured_at?: string;
  computed_at?: string;
  open: boolean;
  configured: boolean;
  enabled: boolean;
  currency: string;
  sla_hours?: number;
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
  /** The final tier's one-time bonus, paid once with the cycle (0 below the first tier or when the tier has none). */
  bonus: number;
  orders_amount: number;
  /** per_order × delivered + bonus. */
  expected: number;
  needed_next: number | null;
  next_reachable: boolean;
  target_first: number;
}
export interface IncentivePayment { id: string; amount: number; currency: string; reference: string | null; paid_on: string | null; created_at: string }
export interface IncentiveHistoryRow extends IncentiveCycle {
  state: IncentiveState; tier: TierKey | null; per_order: number | null; bonus: number | null; amount: number | null; paid: number | null;
  ratio_display: number | null;
}
/** What «حوافز التوصيل» shows. With no cycle yet (`state` "inactive") everything else is empty. */
export interface IncentiveHome {
  cycle: IncentiveCycle | null;
  state: IncentiveState;
  summary: IncentiveSummary | null;
  statement: { id: string; statement_no: number; status: IncentiveState; tier: TierKey | null; per_order: number; bonus: number; amount: number;
    approved_at: string | null; prepared_at: string | null } | null;
  ledger: { entitled: number; paid: number; remaining: number; payments: IncentivePayment[] } | null;
  tiers: Tier[];
  history: IncentiveHistoryRow[];
  objections: { order_id: string; status: "open" | "decided"; note: string; decision: string | null }[];
  /** «طلبات أنقذتها» in this cycle: each already counts as the one delivery it is. */
  saved?: { count: number; orders: SavedOrder[] } | null;
}
export interface SavedOrder { order_id: string; order_no: number; stall: string; stall_label: string; delivered_at: string | null }
/** «أنقذت طلباً اليوم»: today's saved orders not shown yet, claimed for this device (captain_saved_order). */
export interface SavedMoment { count: number; title: string; body: string; orders: SavedOrder[]; cycle_count: number }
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
export interface IncentivePage { group: OrdersGroup; total: number; offset: number; limit: number; items: IncentiveItem[]; cycle_id: string }
export interface IncentiveCelebration {
  cycle_id: string;
  tier: Tier;
  first: boolean;
  ratio_display: number | null;
  delivered: number;
  denominator: number;
  per_order: number;
  bonus: number;
  previous_per_order: number | null;
  expected: number;
  currency: string;
  ends_at: string;
}

const states: Record<IncentiveState, { label: string; tone: "info" | "warning" | "success" | "neutral"; text: string }> = {
  inactive: { label: "غير مفعّلة", tone: "neutral", text: "تبدأ دورة الحوافز حين تفعّلها الإدارة لحسابك، وتمتد شهراً من لحظة التفعيل." },
  open: { label: "تقدير الدورة الجارية", tone: "info", text: "الأرقام تتحدث مع كل تسليم ومتابعة، وتثبت بعد نهاية الدورة ومراجعة الإدارة." },
  ready: { label: "بانتظار المراجعة", tone: "neutral", text: "انتهت الدورة وتنتظر الأرقام مراجعة الإدارة." },
  review: { label: "قيد المراجعة", tone: "warning", text: "تراجع الإدارة كشف الدورة قبل اعتماده." },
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

const monthNames = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
/** The day and month of a moment in Damascus time (UTC+3 all year), as «13 كانون الأول». */
export function dayName(at: string | null | undefined) {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return "—";
  const d = new Date(t + 3 * 3600_000);
  return d.getUTCDate() + " " + monthNames[d.getUTCMonth()];
}
/** A cycle's days: «13 كانون الأول – 13 كانون الثاني». */
export const cycleSpan = (c: { starts_at: string; ends_at: string }) => dayName(c.starts_at) + " – " + dayName(c.ends_at);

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
    case "no_orders": return { title: "لا توجد طلبات محتسبة في هذه الدورة", body: "تبدأ النسبة مع أول طلب توصيل يدخل الحساب. قيمة الحافز صفر حتى ذلك." };
    case "below_first": return {
      title: "غير مصنف",
      body: (s.next_tier ? "الباقة " + s.next_tier.name + " من " + percent(s.next_tier.min_percent) + ". " : "") + (nextStep(s, hidden) || "قيمة الحافز صفر حتى تبلغها."),
    };
    default: return {
      title: "الباقة " + (s.tier?.name ?? ""),
      body: (s.next_tier ? nextStep(s, hidden) : "") || (s.next_tier ? "" : "أعلى باقة. كل تسليم يضيف حافز الطلب كاملاً."),
    };
  }
}

/** What a tier pays, in words: «2,000 ل.س للطلب + 10,000 ل.س مرة واحدة». */
export function tierPays(t: Pick<Tier, "per_order" | "bonus">, currency: string, hidden = false) {
  return amount(t.per_order, currency, hidden) + " للطلب" + (Number(t.bonus) > 0 ? " + " + amount(t.bonus, currency, hidden) + " مرة واحدة" : "");
}

function nextStep(s: IncentiveSummary, hidden: boolean) {
  if (!s.next_tier || !s.needed_next || s.needed_next <= 0) return "";
  const goal = "الباقة " + s.next_tier.name + " (" + tierPays(s.next_tier, s.currency, hidden) + ")";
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
  const gain = !c.first && c.previous_per_order !== null ? c.per_order - Number(c.previous_per_order) : null;
  return {
    eyebrow: c.first ? "أول باقة في هذه الدورة" : "ارتقيت إلى باقة أعلى",
    title: "بلغت الباقة " + c.tier.name,
    body: "نسبة تسليمك " + percent(c.ratio_display) + " (" + c.delivered + " من " + c.denominator + ")، و" +
      (hidden ? (gain && gain > 0 ? "ارتفع حافزك عن كل طلب" : "لك حافز عن كل طلب")
        : "حافزك " + amount(c.per_order, c.currency) + " لكل طلب" + (gain && gain > 0 ? "، بزيادة " + amount(gain, c.currency) : "")) +
      (Number(c.bonus) > 0 ? "، ومعه " + (hidden ? "" : amount(c.bonus, c.currency) + " ") + (hidden ? "حافز إضافي مرة واحدة" : "حافزاً إضافياً مرة واحدة") + " إن بقيت فيها حتى نهاية الدورة" : "") + ".",
    // Hidden amounts are not written as a row of dots in a sentence: it says that they are hidden.
    note: hidden ? "المبالغ مخفية. تراها في صفحة حوافزك." : "المتوقع للدورة " + amount(c.expected, c.currency) + " حتى نهايتها في " + dayName(c.ends_at) + "، تقدير حتى مراجعة الإدارة.",
    label: "بلغت الباقة " + c.tier.name,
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
export const celebrationKey = (owner: string, cycle: string, tier: string) => `incentive:${owner}:${cycle}:${tier}`;

/** The order's last recorded step in words («لم يرد» and the rest come from the order statuses). */
export function lastResult(item: Pick<IncentiveItem, "last_status" | "last_note">, labels: Record<string, { label: string }>) {
  if (!item.last_status && !item.last_note) return "";
  const status = item.last_status ? labels[item.last_status]?.label ?? item.last_status : "";
  return [status, item.last_note].filter(Boolean).join(" · ");
}

/** Which actions a card offers: an order he can still work gets the follow-up actions; one that counts against him (a
 *  cancellation, a late order, or any of a closed cycle) offers a review request (once, while none is open); anything
 *  else only opens the order. */
export function itemActions(item: IncentiveItem, open: boolean): ("call" | "whatsapp" | "remind" | "postpone" | "decision" | "objection" | "details")[] {
  const objection = item.objection === "open" ? [] : (["objection"] as const);
  if (!open || item.class === "cancel_counted") {
    return item.class === "cancel_counted" || item.class === "late" || item.class === "needs_review" ? ["details", ...objection] : ["details"];
  }
  if (item.section === "waiting") return ["details", "call"];
  if (!item.section) return ["details"];
  // One that counts against him may be asked about while its cycle still runs.
  return ["call", "whatsapp", "remind", "postpone", "decision", "details", ...(item.class === "late" || item.class === "needs_review" ? objection : [])];
}
