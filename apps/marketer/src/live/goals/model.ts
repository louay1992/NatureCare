// «أهدافي»: what the server says about her personal goals, read defensively, and every sentence and figure the screens
// show, computed in one place and tested without a screen (tests/goals.test.ts).
//
// The rules the whole section stands on:
// - Progress is the server's. Nothing here adds to `confirmed`; the phone only words and draws what it received.
// - Confirmed and expected never share a number: the percentage and the bar's solid fill are confirmed only, and the
//   expected part is drawn and worded apart («بعد التسليم»), because it can still be cancelled or returned.
// - An estimate says it is one («نحو»، «تقدير لا وعد») and is only made from her own last thirty days.
// - One arrival is celebrated once, however many milestones passed while she was away.
import { formatAmount, formatMoney, formatQty, unbroken } from "../../design/format.ts";

export type GoalMetric = "profit" | "orders";
export type GoalState = "active" | "paused" | "archived";
export type GoalPhase = "upcoming" | "running" | "ended";
export type GoalEventKind = "quarter" | "half" | "three_quarters" | "reached";
export type GoalEvent = { kind: GoalEventKind; at: string; value: number; target: number; seen: boolean };
export type PersonalGoal = {
  id: string; title: string; reason: string | null; icon: string; metric: GoalMetric; target: number;
  starts_on: string; ends_on: string; state: GoalState; is_primary: boolean; phase: GoalPhase;
  days_total: number; days_left: number;
  /** Earned and still standing. The only figure the percentage is made of. */
  confirmed: number; orders: number;
  /** What open orders would add if they are delivered. Never part of `percent`. */
  expected: number; expected_orders: number;
  remaining: number; percent: number; reached_at: string | null; events: GoalEvent[];
};
export type Control = "yours" | "customer" | "delivery" | "stock" | "admin";
export type ControlBalance = Record<Control, number>;
export type GoalAction = { id: string; kind: "decision" | "stock"; control: Control; order_id: string; order_no: number; source: string; at: string };
export type Baseline = { days: number; orders: number; profit: number; mean_profit: number | null; previous: { orders: number; profit: number } };
export type GoalPath = "start" | "returning" | "growth";
export type PlanRule = "followup_due" | "postpone_day" | "stock_wait";
export type GoalPlan = { rule: PlanRule; enabled: boolean; since: string | null; due: number };
export type SupportReason = "stock" | "delivery" | "customers" | "pricing" | "plan" | "other";
export type SupportRequest = { id: string; reason: SupportReason; note: string | null; shared: boolean; created_at: string; closed_at: string | null };
export type GoalsHome = {
  enabled: boolean; challengesEnabled: boolean; role: string; today: string; goals: PersonalGoal[]; limit: number;
  balance: ControlBalance; actions: GoalAction[]; baseline: Baseline; profile: { path: GoalPath | null; rhythm: number[] };
  plans: GoalPlan[]; support: SupportRequest[]; supportInboxOpen: number;
};
export type GoalRow = {
  order_id: string; order_no: number; status: string; amount: number; at: string;
  state: "confirmed" | "partly_reversed" | "reversed"; reversal: { amount: number; at: string; reason: string | null } | null;
};
export type GoalWaiting = { order_id: string; order_no: number; status: string; amount: number; at: string };
export type GoalChange = { at: string; field: string; before: string | null; after: string | null };
export type GoalDetails = { goal: PersonalGoal; rows: GoalRow[]; waiting: GoalWaiting[]; changes: GoalChange[] };

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
const text = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const optional = (v: unknown) => (typeof v === "string" && v ? v : null);
const pick = <T extends string>(v: unknown, known: readonly T[], fallback: T): T => (known.includes(v as T) ? (v as T) : fallback);

const METRICS = ["profit", "orders"] as const;
const STATES = ["active", "paused", "archived"] as const;
const PHASES = ["upcoming", "running", "ended"] as const;
const EVENTS = ["quarter", "half", "three_quarters", "reached"] as const;
const CONTROLS = ["yours", "customer", "delivery", "stock", "admin"] as const;
const RULES = ["followup_due", "postpone_day", "stock_wait"] as const;
const REASONS = ["stock", "delivery", "customers", "pricing", "plan", "other"] as const;

export function readGoal(value: unknown): PersonalGoal {
  const g = obj(value);
  const target = Math.max(0, num(g.target));
  const confirmed = num(g.confirmed);
  return {
    id: text(g.id), title: text(g.title), reason: optional(g.reason), icon: text(g.icon, "target"),
    metric: pick(g.metric, METRICS, "profit"), target, starts_on: text(g.starts_on), ends_on: text(g.ends_on),
    state: pick(g.state, STATES, "active"), is_primary: g.is_primary === true, phase: pick(g.phase, PHASES, "running"),
    days_total: Math.max(0, num(g.days_total)), days_left: Math.max(0, num(g.days_left)),
    confirmed, orders: Math.max(0, num(g.orders)), expected: Math.max(0, num(g.expected)), expected_orders: Math.max(0, num(g.expected_orders)),
    remaining: Math.max(0, num(g.remaining, Math.max(0, target - confirmed))),
    // The server rounds down so 99.6% never reads as reached; a missing figure is recomputed the same way.
    percent: Math.max(0, Math.min(100, Math.floor(num(g.percent, target > 0 ? (confirmed * 100) / target : 0)))),
    reached_at: optional(g.reached_at),
    events: list(g.events).filter((e) => EVENTS.includes(e.kind as GoalEventKind)).map((e) => ({
      kind: e.kind as GoalEventKind, at: text(e.at), value: num(e.value), target: num(e.target), seen: e.seen === true })),
  };
}

export function readGoalsHome(value: unknown): GoalsHome {
  const d = obj(value);
  const balance = obj(d.balance);
  const baseline = obj(d.baseline);
  const previous = obj(baseline.previous);
  const profile = obj(d.profile);
  const mean = baseline.mean_profit == null ? null : num(baseline.mean_profit, NaN);
  return {
    enabled: d.enabled === true, challengesEnabled: d.challenges_enabled === true, role: text(d.role, "marketer"), today: text(d.today),
    goals: list(d.goals).map(readGoal).filter((g) => g.id), limit: Math.max(1, num(d.limit, 5)),
    balance: { yours: num(balance.yours), customer: num(balance.customer), delivery: num(balance.delivery), stock: num(balance.stock), admin: num(balance.admin) },
    actions: list(d.actions).filter((a) => text(a.id)).map((a) => ({ id: text(a.id), kind: a.kind === "stock" ? "stock" : "decision",
      control: pick(a.control, CONTROLS, "yours"), order_id: text(a.order_id), order_no: num(a.order_no), source: text(a.source), at: text(a.at) })),
    baseline: { days: Math.max(1, num(baseline.days, 30)), orders: Math.max(0, num(baseline.orders)), profit: Math.max(0, num(baseline.profit)),
      mean_profit: mean != null && Number.isFinite(mean) && mean > 0 ? mean : null,
      previous: { orders: Math.max(0, num(previous.orders)), profit: Math.max(0, num(previous.profit)) } },
    profile: { path: profile.path === "start" || profile.path === "returning" || profile.path === "growth" ? profile.path : null,
      rhythm: Array.isArray(profile.rhythm) ? profile.rhythm.map((n) => num(n, -1)).filter((n) => n >= 0 && n <= 6) : [] },
    plans: RULES.map((rule) => { const p = list(d.plans).find((x) => x.rule === rule) ?? {}; return { rule, enabled: p.enabled === true, since: optional(p.since), due: Math.max(0, num(p.due)) }; }),
    support: list(d.support).filter((r) => text(r.id)).map((r) => ({ id: text(r.id), reason: pick(r.reason, REASONS, "other"), note: optional(r.note),
      shared: r.shared === true, created_at: text(r.created_at), closed_at: optional(r.closed_at) })),
    supportInboxOpen: Math.max(0, num(d.support_inbox_open)),
  };
}

export function readGoalDetails(value: unknown): GoalDetails {
  const d = obj(value);
  return {
    goal: readGoal(d.goal),
    rows: list(d.rows).map((r) => { const reversal = r.reversal ? obj(r.reversal) : null; return {
      order_id: text(r.order_id), order_no: num(r.order_no), status: text(r.status), amount: num(r.amount), at: text(r.at),
      state: pick(r.state, ["confirmed", "partly_reversed", "reversed"] as const, "confirmed"),
      reversal: reversal ? { amount: num(reversal.amount), at: text(reversal.at), reason: optional(reversal.reason) } : null }; }),
    waiting: list(d.waiting).map((w) => ({ order_id: text(w.order_id), order_no: num(w.order_no), status: text(w.status), amount: num(w.amount), at: text(w.at) })),
    changes: readChanges(d.changes),
  };
}
const CHANGE_FIELDS = ["title", "target", "ends_on", "icon"] as const;
const shown = (v: unknown) => (v == null || v === "" ? null : String(v));
/** The server logs one record per save, with the goal before and after it (her private reason left out). Read as one
 * entry per field that changed; a record in which nothing visible differs is a change of the reason. */
function readChanges(value: unknown): GoalChange[] {
  return list(value).flatMap((c): GoalChange[] => {
    const at = text(c.at);
    if (typeof c.field === "string") return [{ at, field: c.field, before: optional(c.before), after: optional(c.after) }];
    if (!c.before || !c.after || typeof c.before !== "object" || typeof c.after !== "object") return [];
    const before = obj(c.before), after = obj(c.after);
    const fields = CHANGE_FIELDS.filter((f) => shown(before[f]) !== shown(after[f]) && !(f === "target" && num(before[f], NaN) === num(after[f], NaN)));
    return fields.length ? fields.map((field) => ({ at, field, before: shown(before[field]), after: shown(after[field]) })) : [{ at, field: "reason", before: null, after: null }];
  });
}

// ───────────── Arabic counts ─────────────
/** «طلب واحد»، «طلبان»، «3 طلبات»، «11 طلباً»، «100 طلب». `oblique` is the form after a preposition or a noun
 * («من طلبين»، «تسليم طلبين»): only the dual changes. */
export function ordersCount(n: number, oblique = false) {
  const v = Math.abs(Math.round(n));
  if (v === 0) return "لا طلبات";
  if (v === 1) return "طلب واحد";
  if (v === 2) return oblique ? "طلبين" : "طلبان";
  const last = v % 100;
  return `${formatQty(v)} ${last >= 3 && last <= 10 ? "طلبات" : last >= 11 ? "طلباً" : "طلب"}`;
}
/** The same count with «مسلَّم» agreeing with it: «طلب واحد مسلَّم»، «طلبان مسلَّمان»، «3 طلبات مسلَّمة»، «11 طلباً مسلَّماً». */
export function deliveredCount(n: number, oblique = false) {
  const v = Math.abs(Math.round(n));
  if (v === 0) return "لا طلبات مسلَّمة";
  if (v === 1) return "طلب واحد مسلَّم";
  if (v === 2) return oblique ? "طلبين مسلَّمين" : "طلبان مسلَّمان";
  const last = v % 100;
  return `${ordersCount(v)} ${last >= 3 && last <= 10 ? "مسلَّمة" : last >= 11 ? "مسلَّماً" : "مسلَّم"}`;
}
/** The verb that follows a count of orders: one, two, or many. */
const agree = (n: number, one: string, two: string, many: string) => (n === 1 ? one : n === 2 ? two : many);
/** «يوم واحد»، «يومان»، «3 أيام»، «12 يوماً». */
export function daysCount(n: number) {
  const v = Math.abs(Math.round(n));
  if (v === 1) return "يوم واحد";
  if (v === 2) return "يومان";
  const last = v % 100;
  return `${formatQty(v)} ${last >= 3 && last <= 10 ? "أيام" : last >= 11 ? "يوماً" : "يوم"}`;
}
/** A figure of the goal in its own unit: money for a profit goal, a count for an orders goal. */
export function goalAmount(goal: Pick<PersonalGoal, "metric">, value: number) {
  return goal.metric === "profit" ? formatMoney(value) : ordersCount(value);
}

// ───────────── the card ─────────────
export function activeGoals(home: GoalsHome) { return home.goals.filter((g) => g.state !== "archived"); }
export function archivedGoals(home: GoalsHome) { return home.goals.filter((g) => g.state === "archived"); }
/** The goal the card leads with: the one she marked, otherwise the first that is running. */
export function primaryGoal(home: GoalsHome): PersonalGoal | null {
  const live = activeGoals(home);
  return live.find((g) => g.is_primary) ?? live.find((g) => g.state === "active") ?? live[0] ?? null;
}
export function canAddGoal(home: GoalsHome) { return activeGoals(home).length < home.limit; }

/** The two parts of the bar as fractions of the target. The expected part is clipped at the target so the bar never
 * overflows, but its figure is always written in full beside it. */
export function goalBar(goal: PersonalGoal) {
  if (goal.target <= 0) return { confirmed: 0, expected: 0 };
  const confirmed = Math.max(0, Math.min(1, goal.confirmed / goal.target));
  return { confirmed, expected: Math.max(0, Math.min(1 - confirmed, goal.expected / goal.target)) };
}
export const goalReached = (goal: PersonalGoal) => goal.percent >= 100 || goal.reached_at != null;

export type GoalFigures = { achieved: string; of: string; percent: string; remaining: string; expected: string | null; spoken: string };
/** Every figure of the card. «المحقق» is what was earned; «المتوقع» stands in its own line and its own sentence. */
export function goalFigures(goal: PersonalGoal): GoalFigures {
  const money = goal.metric === "profit";
  const achieved = money ? formatAmount(goal.confirmed) : formatQty(goal.confirmed);
  const of = money ? formatMoney(goal.target) : ordersCount(goal.target);
  const remaining = goal.remaining > 0 ? `بقي ${goalAmount(goal, goal.remaining)}` : "اكتمل الهدف";
  const expected = goal.expected > 0
    ? money ? `${formatMoney(goal.expected)} متوقعة من ${ordersCount(goal.expected_orders, true)} بعد التسليم`
      : `${ordersCount(goal.expected)} في الطريق، ${agree(goal.expected, "يُحتسب", "يُحتسبان", "تُحتسب")} بعد التسليم`
    : null;
  return {
    achieved, of, percent: `${goal.percent}%`, remaining, expected,
    spoken: [`${goal.title}: تحقق ${goalAmount(goal, goal.confirmed)} من ${of}، أي ${goal.percent} بالمئة`, remaining,
      expected ? `${expected}، ولا تدخل في النسبة` : ""].filter(Boolean).join("، "),
  };
}

const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const calendarDate = new RegExp(`\\b\\d{1,2} (?:${MONTHS.join("|")})(?: \\d{4})?`, "g");
/** Keep a Damascus calendar date together when a goal's caption wraps. */
export function keepCalendarDate(text: string) {
  return text.replace(calendarDate, unbroken);
}
/** «31 كانون الأول» from a calendar day (YYYY-MM-DD); the year is added when it is not `today`'s. */
export function calendarDay(day: string, today = "") {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return "";
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return "";
  return `${Number(m[3])} ${month}${today && today.slice(0, 4) === m[1] ? "" : ` ${m[1]}`}`;
}
/** The Damascus calendar day of an instant (Syria keeps UTC+3 all year). */
export function instantDay(iso: string) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + 3 * 3600000).toISOString().slice(0, 10) : "";
}
const dayNumber = (day: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN; };
export function addDays(day: string, n: number) {
  const base = dayNumber(day);
  return Number.isFinite(base) ? new Date((base + n) * 86400000).toISOString().slice(0, 10) : day;
}
export function daysBetween(from: string, to: string) { return dayNumber(to) - dayNumber(from); }

/** Where the goal stands in time, in one line. */
export function goalTimeLine(goal: PersonalGoal, today: string) {
  if (goal.state === "paused") return "متوقف مؤقتاً · يعود حين تريدين";
  if (goal.phase === "upcoming") { const wait = Math.max(1, daysBetween(today, goal.starts_on)); return `يبدأ ${wait === 1 ? "غداً" : `بعد ${daysCount(wait)}`} · ${calendarDay(goal.starts_on, today)}`; }
  if (goal.phase === "ended") return `انتهت الفترة في ${calendarDay(goal.ends_on, today)}`;
  return `${goal.days_left === 1 ? "اليوم آخر يوم" : `بقي ${daysCount(goal.days_left)}`} · حتى ${calendarDay(goal.ends_on, today)}`;
}

export type CardState = "upcoming" | "running" | "paused" | "reached" | "ended";
/** The one state the card names. A goal that was reached stays reached, paused or past its period. */
export function cardState(goal: PersonalGoal): CardState {
  if (goalReached(goal)) return "reached";
  if (goal.state === "paused") return "paused";
  return goal.phase;
}
/** A period that closed before the target, said without blame. */
export const endedLine = (goal: PersonalGoal) => `انتهت الفترة عند ${goal.percent}%`;

/** What it takes each day from now, only while the goal runs and something is left. */
export function goalPace(goal: PersonalGoal) {
  if (goal.state !== "active" || goal.phase !== "running" || goal.remaining <= 0 || goal.days_left <= 0) return null;
  const perDay = goal.remaining / goal.days_left;
  if (goal.metric === "orders") {
    const every = Math.floor(goal.days_left / goal.remaining);
    return every >= 2 ? `طلب كل ${daysCount(every)} يكفي` : `نحو ${ordersCount(Math.ceil(perDay), true)} يومياً`;
  }
  return `نحو ${formatMoney(Math.ceil(perDay / 500) * 500)} يومياً`;
}

// ───────────── the simulator: an estimate, from her own numbers only ─────────────
export const SIMULATOR_MIN_ORDERS = 3;
export type Simulation =
  | { kind: "estimate"; orders: number; mean: number; line: string; basis: string }
  | { kind: "exact"; orders: number; line: string }
  | { kind: "unknown"; line: string }
  | { kind: "done" };
/** How many delivered orders the remaining distance is about. 210,000 ÷ 20,000 = 10.5 reads «نحو 11 طلباً». */
export function simulate(goal: PersonalGoal, baseline: Baseline): Simulation {
  if (goal.remaining <= 0) return { kind: "done" };
  if (goal.metric === "orders") return { kind: "exact", orders: Math.ceil(goal.remaining), line: `بقي تسليم ${ordersCount(goal.remaining, true)}` };
  if (baseline.mean_profit == null || baseline.orders < SIMULATOR_MIN_ORDERS)
    return { kind: "unknown", line: `لا تقدير الآن: نحتاج ${deliveredCount(SIMULATOR_MIN_ORDERS)} على الأقل في آخر ${baseline.days} يوماً لنحسب متوسطكِ.` };
  const orders = Math.ceil(goal.remaining / baseline.mean_profit);
  return { kind: "estimate", orders, mean: baseline.mean_profit, line: `يكتمل الهدف بتسليم نحو ${ordersCount(orders, true)}`,
    basis: `بمتوسط ربحكِ ${formatMoney(Math.round(baseline.mean_profit))} للطلب في آخر ${baseline.days} يوماً. تقدير لا وعد: يتغيّر بحسب كل طلب.` };
}
/** The «ماذا لو؟» step of the simulator: what `extra` delivered orders at her mean would make of the goal. */
export function simulateExtra(goal: PersonalGoal, baseline: Baseline, extra: number) {
  const per = goal.metric === "orders" ? 1 : baseline.mean_profit;
  if (per == null || goal.target <= 0) return null;
  const value = goal.confirmed + Math.max(0, Math.round(extra)) * per;
  return { value, percent: Math.max(0, Math.min(100, Math.floor((value * 100) / goal.target))), remaining: Math.max(0, goal.target - value) };
}

// ───────────── does the target fit her rhythm? ─────────────
export type GoalFit = { level: "near" | "stretch" | "far" | "unknown"; title: string; body: string };
/** Compares what the target asks per day with what her last thirty days gave per day. A description, never a verdict:
 * every level can be saved. */
export function goalFit(metric: GoalMetric, target: number, days: number, baseline: Baseline): GoalFit {
  const base = metric === "profit" ? baseline.profit : baseline.orders;
  if (!(target > 0) || !(days > 0)) return { level: "unknown", title: "", body: "" };
  if (!(base > 0)) return { level: "unknown", title: "بداية جديدة", body: `لا طلبات مسلَّمة في آخر ${baseline.days} يوماً نقارن بها. اختاري رقماً ترينه ممكناً، ويمكنكِ تعديله لاحقاً.` };
  const ratio = (target / days) / (base / baseline.days);
  const rhythm = metric === "profit" ? `${formatMoney(Math.round((base / baseline.days) * days / 500) * 500)}` : ordersCount(Math.round((base / baseline.days) * days));
  const basis = `إيقاعكِ الأخير يعطي نحو ${rhythm} في ${daysCount(days)}.`;
  if (ratio <= 1.15) return { level: "near", title: "قريب من إيقاعكِ", body: basis };
  if (ratio <= 1.6) return { level: "stretch", title: "طموح وممكن", body: `${basis} هدفكِ أعلى منه بنحو ${Math.round((ratio - 1) * 100)}%.` };
  return { level: "far", title: "أبعد من إيقاعكِ الحالي", body: `${basis} هدفكِ نحو ${ratio >= 2 ? `${formatQty(Math.round(ratio * 10) / 10)} أضعافه` : `مرة ونصف منه`}؛ يمكنكِ إطالة الفترة أو البدء بمحطة أقرب.` };
}
const nice = (n: number) => { if (n <= 0) return 0; const step = n < 20000 ? 1000 : n < 200000 ? 5000 : n < 1000000 ? 10000 : 50000; return Math.max(step, Math.round(n / step) * step); };
/** Three starting points for a new goal over `days`, from her own last thirty days: the same rhythm, a little more, a
 * clear step up. Empty when she has no delivered orders to start from. */
export function suggestedTargets(metric: GoalMetric, days: number, baseline: Baseline) {
  const base = metric === "profit" ? baseline.profit : baseline.orders;
  if (!(base > 0) || !(days > 0)) return [];
  const scaled = (base / baseline.days) * days;
  const make = (factor: number) => (metric === "profit" ? nice(scaled * factor) : Math.max(1, Math.round(scaled * factor)));
  const values = [make(1), make(1.15), make(1.4)];
  const labels = ["إيقاعي الحالي", "خطوة أعلى", "قفزة واضحة"];
  return values.map((value, i) => ({ value, label: labels[i] })).filter((s, i, all) => s.value > 0 && all.findIndex((x) => x.value === s.value) === i);
}

// ───────────── comparison with herself only ─────────────
/** Her last thirty days beside the thirty before them. No one else's numbers, and no word of blame when it is lower. */
export function selfComparison(baseline: Baseline) {
  const now = baseline.orders, before = baseline.previous.orders;
  if (!now && !before) return null;
  const line = `آخر ${baseline.days} يوماً: ${deliveredCount(now)} · الفترة التي قبلها: ${deliveredCount(before)}`;
  const note = now > before ? "أكثر من الفترة السابقة" : now === before ? "الإيقاع نفسه" : "أقل من الفترة السابقة، وكل فترة تبدأ من جديد";
  return { line, note, direction: now > before ? "up" as const : now === before ? "same" as const : "down" as const };
}

// ───────────── milestones: one arrival, however many passed ─────────────
const EVENT_ORDER: Record<GoalEventKind, number> = { quarter: 1, half: 2, three_quarters: 3, reached: 4 };
const EVENT_TITLE: Record<GoalEventKind, string> = { quarter: "ربع الطريق", half: "منتصف الطريق", three_quarters: "ثلاثة أرباع الطريق", reached: "اكتمل الهدف" };
export const milestoneTitle = (kind: GoalEventKind) => EVENT_TITLE[kind];
export type Arrival = {
  /** A stable key: the same arrival is never played twice (remount, refresh, a second visit). */
  key: string; reached: boolean; title: string; body: string;
  /** What to mark as seen on the server once it has been shown. */
  seen: { goal: string; kinds: GoalEventKind[] }[];
};
/** Everything unseen, as ONE moment: the goal that was reached leads, otherwise the furthest milestone. Three
 * deliveries while she was away are one summary, not three celebrations. */
export function arrival(goals: PersonalGoal[]): Arrival | null {
  const fresh = goals.map((goal) => ({ goal, events: goal.events.filter((e) => !e.seen).sort((a, b) => EVENT_ORDER[b.kind] - EVENT_ORDER[a.kind]) }))
    .filter((x) => x.events.length);
  if (!fresh.length) return null;
  fresh.sort((a, b) => EVENT_ORDER[b.events[0].kind] - EVENT_ORDER[a.events[0].kind] || Number(b.goal.is_primary) - Number(a.goal.is_primary));
  const lead = fresh[0], top = lead.events[0], reached = top.kind === "reached";
  const others = fresh.length - 1;
  const figure = goalAmount(lead.goal, top.value);
  return {
    key: fresh.map((x) => `${x.goal.id}:${x.events.map((e) => e.kind).sort().join("+")}`).sort().join("|"),
    reached, title: reached ? `اكتمل «${lead.goal.title}»` : `${EVENT_TITLE[top.kind]} في «${lead.goal.title}»`,
    body: [reached ? `تحقق ${figure} من أرباح مؤكدة. إنجاز يُحسب لكِ.` : `تحقق ${figure} حتى الآن، وبقي ${goalAmount(lead.goal, Math.max(0, top.target - top.value))}.`,
      others > 0 ? `وتقدّمتِ في ${others === 1 ? "هدف آخر" : others === 2 ? "هدفين آخرين" : `${others} أهداف أخرى`} أيضاً.` : ""].filter(Boolean).join(" "),
    seen: fresh.map((x) => ({ goal: x.goal.id, kinds: x.events.map((e) => e.kind) })),
  };
}

// ───────────── the next step, from records only ─────────────
export const CONTROL_LABEL: Record<Control, string> = { yours: "بيدكِ الآن", customer: "بانتظار موعد العميل", delivery: "مع الكابتن", stock: "بانتظار المخزون", admin: "بانتظار الإدارة" };
export type NextStep =
  | { kind: "followup"; action: GoalAction; title: string; reason: string; cta: string; more: number }
  | { kind: "waiting"; title: string; reason: string; cta: string }
  | { kind: "new_order"; title: string; reason: string; cta: string };
/** One step, and why it was chosen. A step is offered only where a record says there is something she can do; an order
 * waiting on stock or on the captain is named as outside her hands, never as her task. */
export function nextStep(home: GoalsHome, goal: PersonalGoal | null): NextStep {
  const mine = home.actions.filter((a) => a.kind === "decision");
  if (mine.length) {
    const action = mine[0];
    return { kind: "followup", action, more: mine.length - 1, title: `تابعي طلب رقم ${action.order_no}`,
      reason: `العميل لم يردّ، والطلب ينتظر قراركِ${mine.length > 1 ? `، ومعه ${agree(mine.length - 1, "طلب آخر", "طلبان آخران", `${ordersCount(mine.length - 1)} غيره`)}` : ""}. هذه الخطوة التي بيدكِ الآن.`,
      cta: "افتحي الطلب" };
  }
  const outside = home.balance.delivery + home.balance.stock + home.balance.admin + home.balance.customer;
  if (outside > 0) {
    const parts = (["delivery", "customer", "stock", "admin"] as Control[]).filter((k) => home.balance[k] > 0).map((k) => `${home.balance[k]} ${CONTROL_LABEL[k]}`);
    return { kind: "waiting", title: outside === 1 ? "طلبكِ المفتوح يسير في طريقه" : `طلباتكِ المفتوحة (${outside}) تسير في طريقها`,
      reason: `${parts.join(" · ")}. لا شيء منها ينتظر منكِ خطوة الآن${goal && goal.remaining > 0 ? "؛ طلب جديد هو ما يقرّب الهدف." : "."}`, cta: "طلب جديد" };
  }
  return { kind: "new_order", title: goal && goal.remaining > 0 ? "طلب جديد يقرّبكِ من هدفكِ" : "ابدئي بطلب جديد",
    reason: "لا طلبات مفتوحة تنتظر منكِ شيئاً. الخطوة الأقرب الآن طلب جديد لعميل.", cta: "طلب جديد" };
}
/** The control balance as rows: what is in her hands first, then what waits on others. Zero rows are left out. */
export function controlRows(balance: ControlBalance) {
  return (["yours", "customer", "delivery", "stock", "admin"] as Control[]).filter((k) => balance[k] > 0)
    .map((key) => ({ key, label: CONTROL_LABEL[key], count: balance[key], hers: key === "yours" }));
}

// ───────────── if … then … plans, support, paths ─────────────
export const PLAN_COPY: Record<PlanRule, { when: string; then: string; due: (n: number) => string }> = {
  followup_due: { when: "إذا لم يردّ العميل على طلب", then: "أتابعه في اليوم نفسه", due: (n) => (n ? `${ordersCount(n)} ${agree(n, "ينتظر", "ينتظران", "تنتظر")} متابعتكِ الآن` : "لا طلب ينتظر متابعة الآن") },
  postpone_day: { when: "إذا حلّ موعد طلب مؤجَّل", then: "أتواصل مع العميل قبل خروج الكابتن", due: (n) => (n ? `${ordersCount(n)} حلّ ${agree(n, "موعده", "موعدهما", "موعدها")}` : "لا موعد مؤجَّل اليوم") },
  stock_wait: { when: "إذا انتظر طلبٌ توفّر المنتج", then: "أخبر العميل بالموعد المتوقع", due: (n) => (n ? `${ordersCount(n)} بانتظار المخزون` : "لا طلب بانتظار المخزون") },
};
export const SUPPORT_REASONS: { key: SupportReason; label: string }[] = [
  { key: "customers", label: "الوصول إلى عملاء" }, { key: "stock", label: "توفّر المنتجات" }, { key: "delivery", label: "التوصيل" },
  { key: "pricing", label: "التسعير" }, { key: "plan", label: "ترتيب خطتي" }, { key: "other", label: "أمر آخر" },
];
export const supportReasonLabel = (reason: SupportReason) => SUPPORT_REASONS.find((r) => r.key === reason)?.label ?? "أمر آخر";
export const PATHS: { key: GoalPath; title: string; body: string }[] = [
  { key: "start", title: "أبدأ", body: "أول هدف لي، بمحطة قريبة أتعرّف بها على إيقاعي." },
  { key: "returning", title: "أعود", body: "أعود بعد توقف، بهدف هادئ يعيدني إلى العمل." },
  { key: "growth", title: "أتقدّم", body: "أعمل بانتظام وأريد خطوة أعلى من إيقاعي الحالي." },
];
/** Sunday first, as the week is read here. */
export const WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
/** Her own days of work, in words. No chain to break: a day off is part of the rhythm, not a loss. */
export function rhythmLine(rhythm: number[]) {
  const days = [...new Set(rhythm)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (!days.length) return "لم تختاري أياماً بعد؛ كل يوم تعملين فيه يُحسب.";
  if (days.length === 7) return "كل أيام الأسبوع";
  return `أيامكِ: ${days.map((d) => WEEKDAYS[d]).join("، ")}`;
}

// ───────────── the editor ─────────────
export const GOAL_ICONS = ["target", "home", "gift", "plane", "book", "heart", "phone", "sprout"] as const;
export type GoalDraft = { title: string; reason: string; icon: string; metric: GoalMetric; target: string; starts_on: string; ends_on: string };
/** Digits typed in any script, as a number; separators and spaces are ignored. */
export function typedNumber(value: string) {
  const digits = value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[^\d]/g, "");
  return digits ? Number(digits) : NaN;
}
/** The first thing that stops the draft from being saved, in her words; null when it can go to the server. The server
 * checks all of it again. */
export function draftProblem(draft: GoalDraft, today: string, editing: boolean): string | null {
  const title = draft.title.trim();
  if (!title) return "اكتبي اسماً قصيراً لهدفكِ";
  if (title.length > 80) return "اسم الهدف حتى 80 حرفاً";
  if (draft.reason.trim().length > 140) return "سبب الهدف حتى 140 حرفاً";
  const target = typedNumber(draft.target);
  if (!(target > 0)) return "اكتبي قيمة الهدف برقم أكبر من صفر";
  const span = daysBetween(draft.starts_on, draft.ends_on);
  if (!Number.isFinite(span)) return "اختاري بداية الفترة ونهايتها";
  if (span < 0) return "نهاية الفترة قبل بدايتها";
  if (span > 365) return "الفترة سنة واحدة على الأكثر";
  if (!editing && daysBetween(today, draft.ends_on) < 0) return "نهاية الفترة مضت";
  return null;
}
export type PeriodPreset = { key: string; label: string; starts_on: string; ends_on: string };
/** Ready periods from today: to the end of this month, thirty days, ninety days. */
export function periodPresets(today: string): PeriodPreset[] {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(today);
  if (!m) return [];
  const monthEnd = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).toISOString().slice(0, 10);
  const presets = [
    { key: "month", label: "حتى نهاية الشهر", starts_on: today, ends_on: monthEnd },
    { key: "30", label: "30 يوماً", starts_on: today, ends_on: addDays(today, 29) },
    { key: "90", label: "90 يوماً", starts_on: today, ends_on: addDays(today, 89) },
  ];
  // The last days of a month would make «حتى نهاية الشهر» a goal of a day or two.
  return daysBetween(today, monthEnd) >= 6 ? presets : presets.slice(1);
}

const typedFigure = (n: number) => formatQty(n);
/** A new goal started from one of the three paths: a thirty-day period from today and, when her last thirty days give
 * one, a figure from her own rhythm (the same for «أبدأ» and «أعود», a step above for «أتقدّم»). Never a name, and never
 * a figure she has no record for. */
export function pathStart(path: GoalPath | null, today: string, baseline: Baseline): GoalDraft {
  const ends_on = addDays(today, 29);
  const offers = suggestedTargets("profit", 30, baseline);
  const pick = offers[path === "growth" ? Math.min(1, offers.length - 1) : 0];
  return { title: "", reason: "", icon: "target", metric: "profit", target: pick ? typedFigure(pick.value) : "", starts_on: today, ends_on };
}
export function editDraft(goal: PersonalGoal): GoalDraft {
  return { title: goal.title, reason: goal.reason ?? "", icon: goal.icon, metric: goal.metric, target: typedFigure(goal.target), starts_on: goal.starts_on, ends_on: goal.ends_on };
}
/** The same goal over a new period of the same length, from today. It is saved as a new goal: the old one keeps its
 * own record. */
export function renewDraft(goal: PersonalGoal, today: string): GoalDraft {
  return { ...editDraft(goal), starts_on: today, ends_on: addDays(today, Math.max(0, Math.min(365, goal.days_total - 1))) };
}
/** The draft as the server takes it. */
export function draftInput(draft: GoalDraft) {
  return { title: draft.title.trim(), reason: draft.reason.trim(), icon: draft.icon, metric: draft.metric, target: typedNumber(draft.target), starts_on: draft.starts_on, ends_on: draft.ends_on };
}

// ───────────── the details ─────────────
/** A contribution's state, as a word (drawn with an icon beside it, never colour alone). */
export const ROW_STATE: Record<GoalRow["state"], string> = { confirmed: "مؤكد", partly_reversed: "مرتجع جزئياً", reversed: "مرتجع" };
/** One line of the goal's own history. */
export function changeLine(change: GoalChange, metric: GoalMetric, today: string) {
  const amount = (v: string | null) => (v == null ? "—" : goalAmount({ metric }, Number(v)));
  if (change.field === "target") return `القيمة: من ${amount(change.before)} إلى ${amount(change.after)}`;
  if (change.field === "ends_on") return `نهاية الفترة: من ${calendarDay(change.before ?? "", today) || "—"} إلى ${calendarDay(change.after ?? "", today) || "—"}`;
  if (change.field === "title") return `الاسم: من «${change.before ?? ""}» إلى «${change.after ?? ""}»`;
  if (change.field === "icon") return "تغيّر رمز الهدف";
  return "عُدّل سبب الهدف (يبقى خاصاً بكِ)";
}

// ───────────── after a scene, and the tools in a few words ─────────────
/** The copy on screen after an arrival was shown: its events are seen, so nothing replays from this copy. */
export function markSeen(home: GoalsHome, seen: Arrival["seen"]): GoalsHome {
  return { ...home, goals: home.goals.map((goal) => {
    const kinds = seen.find((s) => s.goal === goal.id)?.kinds;
    return kinds ? { ...goal, events: goal.events.map((e) => (kinds.includes(e.kind) ? { ...e, seen: true } : e)) } : goal;
  }) };
}
export function plansSummary(plans: GoalPlan[]) {
  const on = plans.filter((p) => p.enabled).length;
  return on === 0 ? "لا خطة مفعّلة بعد" : on === 1 ? "خطة واحدة مفعّلة" : on === 2 ? "خطتان مفعّلتان" : `${on} خطط مفعّلة`;
}
export function supportSummary(support: SupportRequest[]) {
  if (!support.length) return "مشرفتكِ تقرأ السبب وملاحظتكِ فقط";
  const open = support.filter((r) => !r.closed_at).length;
  return open === 0 ? "لا طلب مفتوح الآن" : open === 1 ? "طلب واحد مفتوح" : open === 2 ? "طلبان مفتوحان" : `${open} طلبات مفتوحة`;
}

// ───────────── the story ─────────────
/** What she may share after a goal is reached. The amount is hers to include: without her choice the text carries no
 * figure of her income. */
export function storyText(goal: PersonalGoal, withFigure: boolean) {
  const what = withFigure ? ` (${goalAmount(goal, goal.confirmed)})` : "";
  return `حققتُ هدفي «${goal.title}»${what} مع NatureCare 🌿`;
}
export function storyLines(goal: PersonalGoal, today: string) {
  const reached = (goal.reached_at && instantDay(goal.reached_at)) || goal.ends_on;
  const took = Math.max(1, daysBetween(goal.starts_on, reached) + 1);
  return [
    `بدأتِ في ${calendarDay(goal.starts_on, today)} ووصلتِ في ${calendarDay(reached, today)}: ${daysCount(took)}.`,
    goal.metric === "profit" ? `${formatMoney(goal.confirmed)} ربحاً مؤكداً من ${deliveredCount(goal.orders, true)}.` : `${deliveredCount(goal.confirmed)}، وصل كلٌّ منها إلى عميل.`,
  ];
}
