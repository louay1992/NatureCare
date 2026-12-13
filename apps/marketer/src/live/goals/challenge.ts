// «تحدّي الفريق»: a challenge the team's supervisor opens and pays for from her own balance. What the server sends,
// read defensively, and every sentence the cards and sheets show (tests/challenges.test.ts).
//
// The rules the screens stand on:
// - Three different moments are never mixed: joining closes, the challenge runs, the results are confirmed.
// - While it runs a share is «نصيب تقديري»: it depends on everyone's contributions and on the target being reached.
//   «أُضيف إلى رصيدكِ» is written only for a share the server marked as paid.
// - Reaching the target, confirming the results and paying are three states. A target that is not reached pays nothing:
//   75% of the target is not 75% of the prize.
// - A marketer sees the team's total, who joined, and her own part. Never another marketer's part.
// - Time is the server's (`now` from the page) and is written in Damascus time; the countdown is coarse on purpose, so a
//   screen reader is never fed a number every second.
// - Every challenge announced from now on carries the second terms (`terms.version` 2): joining stays open until half the
//   duration, her balance purchases count from the later of the start and her joining, it closes at the target or the
//   end, and the prize is paid at the next run with no waiting time. A challenge announced on the first terms keeps its
//   own words: nothing published is changed silently.
import { formatMoney, formatQty } from "../../design/format.ts";
import { ordersCount } from "./model.ts";

export type ChallengeMetric = "orders" | "sales_value" | "product_orders" | "product_units";
export type ChallengeState = "draft" | "open" | "reached" | "settled" | "failed" | "cancelled";
export type ChallengePhase = "draft" | "joining" | "waiting" | "running" | "closing" | "settling" | "done";
export type ShareState = "none" | "paid" | "held" | "released";
export type ChallengePart = { contribution: number; estimated_share: number | null; share: number | null; share_state: ShareState | null };
export type ChallengeRow = ChallengePart & { member_id: string; name: string };
export type Challenge = {
  id: string; title: string; team: string; team_id: string; sponsor: string; mine: boolean; metric: ChallengeMetric; target: number; min_qty: number;
  product: { id: string; name: string } | null; prize: number; join_closes_at: string; starts_at: string; ends_at: string;
  state: ChallengeState; phase: ChallengePhase; close_reason: string | null; published_at: string | null; reached_at: string | null;
  settle_due_at: string | null; closed_at: string | null;
  terms: ChallengeTerms;
  joined: boolean; can_join: boolean; can_leave: boolean; members: { name: string; me: boolean }[];
  total: number; percent: number; my: ChallengePart | null;
  /** The supervisor who opened it only. */
  hold: { held: number; released: number; paid: number } | null; rows: ChallengeRow[] | null;
};
/** The terms the server announced the challenge under. Version 1 for the first challenges, 2 for every new one. */
export type ChallengeTerms = { version: 1 | 2; close_policy: "at_target" | "at_end" | null; value_basis: "company_price" | "marketer_price" | "customer_invoice" | null; settle_hours: number | null };
export type ChallengePolicies = { close_policy: "at_target" | "at_end" | null; value_basis: "company_price" | "marketer_price" | "customer_invoice" | null; settle_hours: number | null; max_days: number; max_prize: number | null };
export type ChallengesPage = {
  enabled: boolean; fundingEnabled: boolean; now: string; role: "sponsor" | "member" | "none";
  /** A marketer's team now; a challenge of another team is one she joined before a transfer. Empty from an older server. */
  myTeamId: string;
  teams: { id: string; name: string; marketers: number }[]; policies: ChallengePolicies; challenges: Challenge[];
};
export type StockCheck = { state: "not_needed" | "ok" | "short" | "unknown"; required: number; free: number; warehouses: number };
export type ChallengeCheck = {
  challenge: Challenge; balance: { available: number; prize: number; after: number; enough: boolean }; stock: StockCheck;
  sharing: { marketers: number; if_equal: number | null; if_one: number }; blockers: { code: string; message: string }[]; canPublish: boolean;
  /** Every rule of the challenge in words, as the server announces it (none from an older server). */
  rules: { code: string; text: string }[];
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
const maybe = (v: unknown) => (v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const text = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const optional = (v: unknown) => (typeof v === "string" && v ? v : null);
const pick = <T extends string>(v: unknown, known: readonly T[], fallback: T): T => (known.includes(v as T) ? (v as T) : fallback);
const pickOrNull = <T extends string>(v: unknown, known: readonly T[]): T | null => (known.includes(v as T) ? (v as T) : null);

const METRICS = ["orders", "sales_value", "product_orders", "product_units"] as const;
const STATES = ["draft", "open", "reached", "settled", "failed", "cancelled"] as const;
const PHASES = ["draft", "joining", "waiting", "running", "closing", "settling", "done"] as const;
const SHARES = ["none", "paid", "held", "released"] as const;
const CLOSE = ["at_target", "at_end"] as const;
const BASIS = ["company_price", "marketer_price", "customer_invoice"] as const;

/** A draft is always announced on the second terms, whatever it carries yet. */
const readTerms = (v: unknown, draft: boolean): ChallengeTerms => {
  const t = obj(v);
  return { version: draft || num(t.version) >= 2 ? 2 : 1, close_policy: pickOrNull(t.close_policy, CLOSE), value_basis: pickOrNull(t.value_basis, BASIS), settle_hours: maybe(t.settle_hours) };
};
const readPart = (v: unknown): ChallengePart => { const p = obj(v); return { contribution: num(p.contribution), estimated_share: maybe(p.estimated_share), share: maybe(p.share), share_state: pickOrNull(p.share_state, SHARES) }; };

export function readChallenge(value: unknown): Challenge {
  const c = obj(value), product = c.product ? obj(c.product) : null, hold = c.hold ? obj(c.hold) : null;
  const state = pick(c.state, STATES, "draft");
  return {
    id: text(c.id), title: text(c.title), team: text(c.team), team_id: text(c.team_id), sponsor: text(c.sponsor), mine: c.mine === true,
    metric: pick(c.metric, METRICS, "orders"), target: Math.max(0, num(c.target)), min_qty: Math.max(1, num(c.min_qty, 1)),
    product: product && text(product.id) ? { id: text(product.id), name: text(product.name) } : null, prize: Math.max(0, num(c.prize)),
    join_closes_at: text(c.join_closes_at), starts_at: text(c.starts_at), ends_at: text(c.ends_at), state,
    phase: pick(c.phase, PHASES, state === "draft" ? "draft" : state === "open" ? "running" : state === "reached" ? "settling" : "done"),
    close_reason: optional(c.close_reason), published_at: optional(c.published_at), reached_at: optional(c.reached_at),
    settle_due_at: optional(c.settle_due_at), closed_at: optional(c.closed_at),
    terms: readTerms(c.terms, state === "draft"),
    joined: c.joined === true, can_join: c.can_join === true, can_leave: c.can_leave === true,
    members: list(c.members).map((m) => ({ name: text(m.name), me: m.me === true })),
    total: Math.max(0, num(c.total)), percent: Math.max(0, Math.min(100, Math.floor(num(c.percent)))), my: c.my ? readPart(c.my) : null,
    hold: hold ? { held: num(hold.held), released: num(hold.released), paid: num(hold.paid) } : null,
    rows: Array.isArray(c.rows) ? list(c.rows).map((r) => ({ ...readPart(r), member_id: text(r.member_id), name: text(r.name) })) : null,
  };
}
export function readChallengesPage(value: unknown): ChallengesPage {
  const d = obj(value), p = obj(d.policies);
  return {
    enabled: d.enabled === true, fundingEnabled: d.funding_enabled === true, now: text(d.now), role: pick(d.role, ["sponsor", "member", "none"] as const, "none"),
    myTeamId: text(d.my_team_id),
    teams: list(d.teams).filter((t) => text(t.id)).map((t) => ({ id: text(t.id), name: text(t.name), marketers: Math.max(0, num(t.marketers)) })),
    policies: { close_policy: pickOrNull(p.close_policy, CLOSE), value_basis: pickOrNull(p.value_basis, BASIS), settle_hours: maybe(p.settle_hours),
      max_days: Math.max(1, num(p.max_days, 31)), max_prize: maybe(p.max_prize) },
    challenges: list(d.challenges).map(readChallenge).filter((c) => c.id),
  };
}
export function readChallengeCheck(value: unknown): ChallengeCheck {
  const d = obj(value), b = obj(d.balance), s = obj(d.stock), sh = obj(d.sharing);
  const challenge = readChallenge(d.challenge);
  // The terms that will be announced (for a draft) or that were (for an announced one), as the server says them.
  if (d.terms && typeof d.terms === "object") challenge.terms = readTerms(d.terms, challenge.state === "draft");
  return {
    challenge,
    balance: { available: num(b.available), prize: num(b.prize), after: num(b.after), enough: b.enough === true },
    stock: { state: pick(s.state, ["not_needed", "ok", "short", "unknown"] as const, "unknown"), required: num(s.required), free: num(s.free), warehouses: num(s.warehouses) },
    sharing: { marketers: Math.max(0, num(sh.marketers)), if_equal: maybe(sh.if_equal), if_one: num(sh.if_one) },
    blockers: list(d.blockers).map((x) => ({ code: text(x.code), message: text(x.message) })).filter((x) => x.message),
    canPublish: d.can_publish === true,
    rules: list(d.rules).map((r) => ({ code: text(r.code), text: text(r.text) })).filter((r) => r.code && r.text),
  };
}

// ───────────── units ─────────────
/** «3 قطع»، «قطعتان»، «11 قطعة». */
export function unitsCount(n: number, oblique = false) {
  const v = Math.abs(Math.round(n));
  if (v === 0) return "لا قطع";
  if (v === 1) return "قطعة واحدة";
  if (v === 2) return oblique ? "قطعتين" : "قطعتان";
  const last = v % 100;
  return `${formatQty(v)} ${last >= 3 && last <= 10 ? "قطع" : "قطعة"}`;
}
/** A contribution or a total in the challenge's own unit. */
export function challengeAmount(c: Pick<Challenge, "metric">, value: number, oblique = false) {
  if (c.metric === "sales_value") return formatMoney(value);
  if (c.metric === "product_units") return unitsCount(value, oblique);
  return ordersCount(value, oblique);
}
/** What the team is asked for, in one line. Fifty orders of a product are not fifty units: each is said in its own words. */
export function challengeGoalLine(c: Pick<Challenge, "metric" | "target" | "product" | "min_qty">) {
  const product = c.product?.name ? `«${c.product.name}»` : "المنتج المحدَّد";
  if (c.metric === "orders") return `${ordersCount(c.target)} ${c.target === 1 ? "مسلَّم" : c.target === 2 ? "مسلَّمان" : c.target % 100 >= 3 && c.target % 100 <= 10 ? "مسلَّمة" : c.target % 100 >= 11 ? "مسلَّماً" : "مسلَّم"}`;
  if (c.metric === "sales_value") return `مبيعات مسلَّمة بقيمة ${formatMoney(c.target)}`;
  if (c.metric === "product_units") return `${unitsCount(c.target)} مسلَّمة من ${product}`;
  return `${ordersCount(c.target)} فيها ${product}${c.min_qty > 1 ? ` (${unitsCount(c.min_qty)} على الأقل في الطلب)` : ""}`;
}
export const METRIC_CHOICES: { key: ChallengeMetric; title: string; detail: string }[] = [
  { key: "orders", title: "عدد الطلبات", detail: "كل طلب مسلَّم يُحتسب مرة واحدة" },
  { key: "sales_value", title: "قيمة المبيعات", detail: "قيمة المنتجات المسلَّمة، دون أجرة التوصيل" },
  { key: "product_orders", title: "طلبات منتج", detail: "طلبات فيها المنتج؛ تعدّد القطع لا يزيد العدد" },
  { key: "product_units", title: "قطع منتج", detail: "عدد القطع المسلَّمة من المنتج" },
];
export const needsProduct = (metric: ChallengeMetric) => metric === "product_orders" || metric === "product_units";

// ───────────── time ─────────────
const DAMASCUS = 3 * 3600000;
const WEEK = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const two = (n: number) => String(n).padStart(2, "0");
/** «الخميس 10 كانون الأول · 18:00» in Damascus time (UTC+3 all year). */
export function damascusMoment(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t + DAMASCUS);
  return `${WEEK[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} · ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
/** An instant from a Damascus calendar day and hour, for the supervisor's form. */
export function damascusInstant(day: string, hour: number) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour) - DAMASCUS).toISOString() : "";
}
export function damascusDayOf(iso: string) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + DAMASCUS).toISOString().slice(0, 10) : "";
}
export function damascusHourOf(iso: string) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + DAMASCUS).getUTCHours() : 0;
}
/** What is left until `until`, coarse on purpose: days and hours, then hours and minutes, then minutes. It changes at
 * most once a minute, so nothing ticks every second on screen or in a screen reader. */
export function timeLeft(until: string, now: number) {
  const ms = Date.parse(until) - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const minutes = Math.ceil(ms / 60000), days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60;
  const d = days === 1 ? "يوم" : days === 2 ? "يومين" : days <= 10 ? `${days} أيام` : `${days} يوماً`;
  const h = hours === 1 ? "ساعة" : hours === 2 ? "ساعتين" : hours <= 10 ? `${hours} ساعات` : `${hours} ساعة`;
  const m = mins === 1 ? "دقيقة" : mins === 2 ? "دقيقتين" : mins <= 10 ? `${mins} دقائق` : `${mins} دقيقة`;
  if (days > 0) return hours > 0 && days < 7 ? `${d} و${h}` : d;
  if (hours > 0) return mins > 0 && hours < 6 ? `${h} و${m}` : h;
  return m;
}

export type ChallengeClock = { label: string; left: string | null; at: string; spoken: string };
/** The one clock the card shows now: joining, then the wait for the start, then the run, then the confirmation. Each has
 * its own words and its absolute time, and none restarts another. */
export function challengeClock(c: Challenge, now: number): ChallengeClock | null {
  const make = (label: string, until: string, done: string) => {
    const left = timeLeft(until, now), at = damascusMoment(until);
    return { label: left ? label : done, left, at, spoken: left ? `${label} ${left}، ${at} بتوقيت دمشق` : `${done}، ${at} بتوقيت دمشق` };
  };
  // On the second terms joining can stay open while the challenge runs: who has joined follows the run.
  if (c.phase === "joining" && c.joined && Date.parse(c.starts_at) <= now) return make("ينتهي التحدّي خلال", c.ends_at, "انتهت مدة التحدّي");
  if (c.phase === "joining") return make("يُغلق الانضمام خلال", c.join_closes_at, "أُغلق الانضمام");
  if (c.phase === "waiting") return make("يبدأ الاحتساب خلال", c.starts_at, "بدأ الاحتساب");
  if (c.phase === "running") return make("ينتهي التحدّي خلال", c.ends_at, "انتهت مدة التحدّي");
  if (c.phase === "closing") return { label: "انتهت المدة، والنتيجة تُحسب الآن", left: null, at: damascusMoment(c.ends_at), spoken: "انتهت المدة، والنتيجة تُحسب الآن" };
  if (c.phase === "settling" && c.terms.version === 2) {
    const label = "بلغ الفريق الهدف، وتُصرف الحصص في دورة المعالجة التالية", at = c.reached_at ? damascusMoment(c.reached_at) : "";
    return { label, left: null, at, spoken: label };
  }
  if (c.phase === "settling" && c.settle_due_at) return make("تُعتمد النتائج خلال", c.settle_due_at, "حان اعتماد النتائج");
  return null;
}
/** Whether the challenge is counting now. On the second terms it counts from its start even while joining is open. */
export function countingNow(c: Challenge, now: number) {
  if (c.phase === "joining") return Date.parse(c.starts_at) <= now;
  return c.phase === "running" || c.phase === "closing" || c.phase === "settling" || c.phase === "done";
}
const PHASE_LABEL: Record<ChallengePhase, string> = {
  draft: "مسودة", joining: "الانضمام مفتوح", waiting: "يبدأ قريباً", running: "جارٍ الآن", closing: "تُحسب النتيجة", settling: "بلغ الهدف", done: "انتهى",
};
/** The word on the card's badge. Joining open while it already counts is said as both. */
export const phaseLabel = (c: Challenge, now: number) => (c.phase === "joining" && countingNow(c, now) ? "جارٍ والانضمام مفتوح" : PHASE_LABEL[c.phase]);

// ───────────── what the card says ─────────────
/** Whose challenge it is to the one reading it: her own team's, her predecessor's (a supervisor who took the team over), or
 * her former team's (a marketer moved after she joined). */
export type ChallengeViewer = "team" | "previous_supervisor" | "former_team";
export function challengeViewer(page: Pick<ChallengesPage, "role" | "myTeamId">, c: Pick<Challenge, "mine" | "team_id">): ChallengeViewer {
  if (c.mine) return "team";
  if (page.role === "sponsor") return "previous_supervisor";
  return page.role === "member" && page.myTeamId && c.team_id && c.team_id !== page.myTeamId ? "former_team" : "team";
}
export const sponsorLine = (c: Pick<Challenge, "sponsor" | "mine">, viewer: ChallengeViewer = "team") => (c.mine ? "تحدٍّ فتحتِه لفريقكِ"
  : viewer === "previous_supervisor" ? `أعلنته المشرفة السابقة للفريق ${c.sponsor || ""}`.trim()
    : viewer === "former_team" ? `برعاية مشرفة فريقكِ السابق ${c.sponsor || ""}`.trim() : `برعاية مشرفتكِ ${c.sponsor || ""}`.trim());
/** Under a challenge the supervisor took over with the team. */
export const INHERITED_NOTE = "أُعلن قبل تسلّمكِ الفريق، ويستمر بشروطه وجائزته المحجوزة من رصيد من أعلنته حتى إغلاقه. تتابعينه هنا للاطلاع: لا يُعدَّل ولا يُلغى من حسابكِ.";
/** Under a challenge of the team she was moved from. */
export const MOVED_NOTE = "نُقلتِ إلى فريق آخر بعد انضمامكِ، وتبقين مشاركة في هذا التحدّي بشروطه حتى إغلاقه.";
/** Why she cannot join a challenge she sees, or null when she can (or is in it). One live challenge at a time. */
export function joinBlockedLine(page: Pick<ChallengesPage, "challenges">, c: Challenge): string | null {
  if (c.joined || c.mine || (c.state === "open" && c.phase === "joining" && c.can_join)) return null;
  if (c.state === "open" && c.phase === "joining" && page.challenges.some((x) => x.id !== c.id && x.joined && (x.state === "open" || x.state === "reached")))
    return "أنتِ مشاركة في تحدٍّ آخر قائم. تنضمين إلى هذا بعد إغلاق ذاك.";
  return "أُغلق الانضمام لهذا التحدّي";
}
/** Said only for a challenge the server has announced: announcing and holding the prize are one step there. */
export const prizeHeldLine = (c: Pick<Challenge, "state" | "mine">) =>
  c.state === "open" || c.state === "reached" ? (c.mine ? "الجائزة محجوزة من رصيدكِ" : "الجائزة محجوزة من رصيد المشرفة") : null;
/** «27 من 40 طلباً — بقي 13». Orders still on their way are not in it. */
export function trackLine(c: Challenge) {
  const left = Math.max(0, c.target - c.total);
  const done = c.metric === "sales_value" ? formatMoney(c.total) : formatQty(c.total);
  return `${done} من ${challengeAmount(c, c.target)}${left > 0 ? ` — بقي ${challengeAmount(c, left)}` : " — اكتمل"}`;
}
export function membersLine(c: Pick<Challenge, "members">) {
  const n = c.members.length;
  if (!n) return "لم تنضم أي مسوّقة بعد";
  return n === 1 ? "مسوّقة واحدة انضمت" : n === 2 ? "مسوّقتان انضمتا" : n <= 10 ? `${n} مسوّقات انضممن` : `${n} مسوّقة انضمت`;
}
/** Two letters at most from a name, for the row of who joined. */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean), first = (word: string) => Array.from(word)[0];
  return words.length ? (first(words[0]) + (words.length > 1 ? "‌" + first(words[1]) : "")) : "؟";
}
export const ESTIMATE_NOTE = "نصيب تقديري وفق المساهمات الحالية، مشروط بتحقيق الهدف واعتماد النتائج.";
export type MyPart = { contribution: string; percent: string | null; share: string | null; note: string | null; paid: boolean };
/** Her part of the challenge. While it runs the share is an estimate and says so; after settlement it is what the
 * ledger holds. A share the administration still holds is never written as paid. */
export function myPart(c: Challenge): MyPart | null {
  if (!c.my) return null;
  const p = c.my, contribution = challengeAmount(c, p.contribution);
  const percent = c.total > 0 && p.contribution > 0 ? `${Math.round((p.contribution * 100) / c.total)}% من مساهمات الفريق` : null;
  if (c.state === "settled") {
    if (p.share_state === "paid") return { contribution, percent, share: formatMoney(p.share ?? 0), note: "أُضيفت إلى رصيدكِ", paid: true };
    if (p.share_state === "held") return { contribution, percent, share: formatMoney(p.share ?? 0), note: "حصتكِ محفوظة لدى الإدارة حتى يُفعَّل حسابكِ، ولا توزَّع على غيركِ", paid: false };
    if (p.share_state === "released") return { contribution, percent, share: null, note: "أُعيدت الحصة إلى المشرفة بقرار من الإدارة", paid: false };
    return { contribution, percent, share: null, note: "لم تُسجَّل لكِ مساهمة في هذا التحدّي، فلا حصة فيه", paid: false };
  }
  if (c.state === "failed" || c.state === "cancelled") return { contribution, percent, share: null, note: null, paid: false };
  if (!(p.contribution > 0)) return { contribution: "لم تُضيفي مساهمة بعد", percent: null, share: null, note: "حصتكِ تبدأ مع أول طلب مسلَّم لكِ داخل التحدّي.", paid: false };
  return { contribution, percent, share: p.estimated_share != null ? `نحو ${formatMoney(p.estimated_share)}` : null, note: ESTIMATE_NOTE, paid: false };
}
/** How it ended, in words that blame no one. */
export function outcomeLine(c: Challenge) {
  if (c.state === "settled") return "اكتمل الهدف ووُزِّعت الجائزة بحسب مساهمة كل مسوّقة.";
  if (c.state === "reached") return c.terms.version === 2 ? "بلغ الفريق الهدف. يُعاد التحقق من الطلبات وتُصرف الحصص في دورة المعالجة التالية."
    : "بلغ الفريق الهدف. تُعتمد النتائج أولاً، ثم تُصرف الحصص.";
  if (c.state === "failed") return c.close_reason === "no_members" ? "أُغلق الانضمام دون مشاركات، وعادت الجائزة إلى المشرفة."
    : "انتهت المدة قبل بلوغ الهدف. لا جائزة تُصرف، وطلباتكِ وأرباحكِ كما هي.";
  if (c.state === "cancelled") return c.close_reason === "sponsor_before_join" ? "تراجعت المشرفة عن التحدّي قبل انضمام أحد."
    : c.close_reason === "draft_discarded" ? "حُذفت المسودة." : `أوقفت الإدارة التحدّي${c.close_reason ? `: ${c.close_reason}` : ""}. عادت الجائزة إلى المشرفة.`;
  return null;
}
/** From when her orders count, said for the moment she reads it before joining. */
export function countsFromLine(c: Challenge, now: number) {
  const start = damascusMoment(c.starts_at);
  if (c.terms.version !== 2) return `تُحتسب طلباتكِ الجديدة من ${start} بتوقيت دمشق.`;
  return Date.parse(c.starts_at) <= now ? `التحدّي جارٍ منذ ${start}، وتُحتسب طلباتكِ الجديدة من لحظة انضمامكِ.`
    : `تُحتسب طلباتكِ الجديدة من ${start} بتوقيت دمشق، أو من لحظة انضمامكِ إن انضممتِ بعدها.`;
}
const valueLine = (c: Challenge) => (c.terms.value_basis === "customer_invoice" ? "قيمة المبيعات بسعر فاتورة العميل، دون أجرة التوصيل."
  : c.terms.value_basis === "marketer_price" ? "قيمة المبيعات بسعر المسوّقة قبل ربحها، دون أجرة التوصيل." : "قيمة المبيعات بسعر الشركة، دون أجرة التوصيل.");
/** What the terms say before she joins: until when she can join, what counts and from when, how it closes and pays, and
 * what a return or a transfer does. The words follow the terms the challenge was announced under. */
export function termsLines(c: Challenge) {
  if (c.terms.version === 2) {
    const second = [
      "الانضمام اختياري ومجاني بلا أي اقتطاع من رصيدكِ، ومفتوح حتى انقضاء نصف مدة التحدّي.",
      "يُحتسب لكِ كل طلب جديد لزبوناتكِ أو من مشترياتكِ من رصيدكِ يُنشأ ويُسلَّم ضمن المدة، من لحظة انضمامكِ أو من بداية التحدّي، أيهما أحدث. بيع المشرفة نفسها لا يُحتسب.",
      "المرتجع قبل الصرف يُنقص القطع والقيمة، ويبقى الطلب في عدد الطلبات ما دام فيه جزء مؤهل.",
      "تُوزَّع الجائزة كاملة بحسب مساهمة كل مسوّقة من مجموع مساهمات المنضمات. من لا مساهمة لها لا حصة لها.",
      "يُغلق التحدّي عند بلوغ الهدف أو بانتهاء المدة، أيهما أسبق.",
      "عند بلوغ الهدف يُعاد التحقق من الطلبات، وتُصرف الحصص في دورة المعالجة التالية دون مهلة تثبيت.",
      "إن لم يبلغ الفريق الهدف في المدة لا تُصرف جائزة، وتعود كاملة إلى المشرفة.",
      "المرتجع بعد صرف الحصص لا يُسترد من حصتكِ في الجائزة، ويُعكس ربحكِ من القطع المرتجعة كأي مرتجع.",
      "إن نُقلتِ إلى فريق آخر تبقين مشاركة في هذا التحدّي بشروطه حتى إغلاقه.",
    ];
    if (c.metric === "sales_value") second.splice(2, 0, valueLine(c));
    return second;
  }
  const lines = [
    "الانضمام اختياري وبلا أي رسوم أو اقتطاع من رصيدكِ.",
    "تُحتسب طلبات العملاء الجديدة التي تُنشأ بعد بداية التحدّي وتُسلَّم قبل نهايته. الطلب المرتجع لا يُحتسب.",
    "تُوزَّع الجائزة كاملة بحسب مساهمة كل مسوّقة من مجموع مساهمات المنضمات. من لا مساهمة لها لا حصة لها.",
    c.terms.close_policy === "at_target" ? "يُغلق الاحتساب عند بلوغ الهدف." : "يستمر الاحتساب حتى نهاية المدة ولو بلغ الفريق الهدف قبلها.",
    c.terms.settle_hours ? `تُعتمد النتائج بعد ${c.terms.settle_hours === 1 ? "ساعة" : c.terms.settle_hours === 2 ? "ساعتين" : `${c.terms.settle_hours} ساعة`} من بلوغ الهدف، ثم تُصرف الحصص.` : "تُصرف الحصص عند اعتماد النتيجة.",
    "إن لم يبلغ الفريق الهدف في المدة لا تُصرف جائزة، وتعود كاملة إلى المشرفة.",
  ];
  if (c.metric === "sales_value") lines.splice(2, 0, valueLine(c));
  return lines;
}

// ───────────── the supervisor ─────────────
/** Where the prize is: still held, paid to marketers, back with her. The three always add up to the prize. */
export function holdParts(c: Challenge) {
  if (!c.hold) return null;
  const still = Math.max(0, c.hold.held - c.hold.paid - c.hold.released);
  return { still, paid: c.hold.paid, released: c.hold.released, total: c.hold.held };
}
export function stockLine(stock: StockCheck) {
  if (stock.state === "not_needed") return null;
  if (stock.state === "ok") return { ok: true, text: `المتاح الآن ${unitsCount(stock.free)}، والهدف يحتاج ${unitsCount(stock.required)} على الأقل. فحص لحظي وليس حجزاً للبضاعة: مبيعات أخرى قد تستهلكها.` };
  if (stock.state === "short") return { ok: false, text: `المتاح الآن ${unitsCount(stock.free)} والهدف يحتاج ${unitsCount(stock.required)} على الأقل. خفّضي الهدف أو اختاري منتجاً آخر أو اطلبي تزويد المخزون.` };
  return { ok: false, text: "تعذّر التحقق من توفر المنتج لفريقكِ الآن، ولا يُعلن تحدّي منتج دون هذا التحقق." };
}
export type ChallengeDraft = {
  title: string; metric: ChallengeMetric; target: string; product_id: string; min_qty: string; prize: string; team_id: string;
  joinDay: string; joinHour: number; startDay: string; startHour: number; endDay: string; endHour: number;
};
const digits = (value: string) => { const d = value.replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 0x6f0)).replace(/[^\d]/g, ""); return d ? Number(d) : NaN; };
/** The first thing that stops the draft from being saved; null when it can go to the server, which checks it all again. */
export function challengeDraftProblem(d: ChallengeDraft, now: number, policies: Pick<ChallengePolicies, "max_days" | "max_prize">): string | null {
  const title = d.title.trim();
  if (!title) return "اكتبي اسماً قصيراً للتحدّي";
  if (title.length > 80) return "اسم التحدّي حتى 80 حرفاً";
  if (!(digits(d.target) > 0)) return "اكتبي هدف التحدّي برقم أكبر من صفر";
  if (needsProduct(d.metric) && !d.product_id) return "اختاري منتج التحدّي";
  if (d.metric === "product_orders" && !(digits(d.min_qty || "1") >= 1 && digits(d.min_qty || "1") <= 100)) return "أقل كمية في الطلب بين 1 و100";
  const prize = digits(d.prize);
  if (!(prize > 0)) return "اكتبي الجائزة بالليرة رقماً أكبر من صفر";
  if (policies.max_prize != null && prize > policies.max_prize) return `أعلى جائزة مسموحة ${formatMoney(policies.max_prize)}`;
  const join = Date.parse(damascusInstant(d.joinDay, d.joinHour)), start = Date.parse(damascusInstant(d.startDay, d.startHour)), end = Date.parse(damascusInstant(d.endDay, d.endHour));
  if (![join, start, end].every(Number.isFinite)) return "اختاري المواعيد الثلاثة";
  if (join <= now) return "موعد إغلاق الانضمام يجب أن يكون في المستقبل";
  if (end <= start) return "نهاية التحدّي بعد بدايته";
  // Joining may stay open after counting starts, until half the duration at most (the server checks the same).
  if (join > start + (end - start) / 2) return "يُغلق الانضمام عند منتصف مدة التحدّي أو قبله";
  if (end - start > policies.max_days * 86400000) return `مدة التحدّي ${policies.max_days} يوماً على الأكثر`;
  return null;
}
/** The draft as the server takes it. */
export function challengePayload(d: ChallengeDraft) {
  return {
    title: d.title.trim(), metric: d.metric, target: digits(d.target), prize: digits(d.prize), team_id: d.team_id || null,
    product_id: needsProduct(d.metric) ? d.product_id : null, min_qty: d.metric === "product_orders" ? digits(d.min_qty || "1") : 1,
    join_closes_at: damascusInstant(d.joinDay, d.joinHour), starts_at: damascusInstant(d.startDay, d.startHour), ends_at: damascusInstant(d.endDay, d.endHour),
  };
}
/** The lists a page is split into. */
export function challengeGroups(page: ChallengesPage) {
  const live = page.challenges.filter((c) => c.state === "open" || c.state === "reached");
  return { live, drafts: page.challenges.filter((c) => c.state === "draft"), past: page.challenges.filter((c) => c.state === "settled" || c.state === "failed" || c.state === "cancelled") };
}

// ───────────── what the screens are built from ─────────────
const hoursText = (h: number) => (h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${h} ساعات` : `${h} ساعة`);
/** A draft is read with the terms it will be announced under: the second terms close at the target and pay at the next
 * run, whatever close policy or waiting time the administration once set; the value basis is the administration's. An
 * announced challenge keeps the terms it carries. */
export function withPolicies(c: Challenge, policies: Pick<ChallengePolicies, "value_basis"> & Partial<ChallengePolicies>): Challenge {
  if (c.state !== "draft") return c;
  return { ...c, terms: { version: 2, close_policy: c.terms.close_policy ?? "at_target", value_basis: c.terms.value_basis ?? policies.value_basis,
    settle_hours: c.terms.settle_hours ?? 0 } };
}
export type ChallengeMoment = { key: "join" | "run" | "settle"; label: string; value: string; detail?: string; state: "done" | "current" | "next";
  /** The word beside a moment that is happening now. */ tag: string };
/** The three moments, each on its own row with its own time: joining closes, the challenge runs, the results are
 * confirmed. Where the challenge stands now is one of them at most. */
export function challengeMoments(c: Challenge, now: number): ChallengeMoment[] {
  const draft = c.state === "draft", ended = c.state === "settled" || c.state === "failed" || c.state === "cancelled";
  const closed = Date.parse(c.join_closes_at) <= now, started = Date.parse(c.starts_at) <= now, over = Date.parse(c.ends_at) <= now;
  const join = draft ? "next" : ended || c.state === "reached" || closed ? "done" : "current";
  // On the second terms joining may still be open while the challenge counts: both moments are then current.
  const run = draft ? "next" : ended || c.state === "reached" || over ? "done" : started ? "current" : "next";
  const settle = c.state === "settled" ? "done" : c.state === "reached" ? "current" : "next";
  const period = `من ${damascusMoment(c.starts_at)}\nإلى ${damascusMoment(c.ends_at)}`;
  if (c.terms.version === 2) return [
    { key: "join", label: "يُغلق الانضمام", value: damascusMoment(c.join_closes_at), state: join, tag: "الانضمام مفتوح" },
    { key: "run", label: "يُحتسب التحدّي", value: period, detail: "أو حتى بلوغ الهدف، أيهما أسبق", state: run, tag: "جارٍ الآن" },
    { key: "settle", label: "تُصرف الحصص", value: c.state === "settled" && c.closed_at ? damascusMoment(c.closed_at) : c.state === "reached" ? "في دورة المعالجة التالية" : "في دورة المعالجة التالية لبلوغ الهدف",
      detail: "بعد إعادة التحقق من الطلبات، دون مهلة تثبيت", state: settle, tag: "قيد الصرف" },
  ];
  const hours = c.terms.settle_hours;
  const confirmed = c.state === "settled" && c.closed_at ? damascusMoment(c.closed_at)
    : c.state === "reached" && c.settle_due_at ? damascusMoment(c.settle_due_at)
      : hours ? `بعد ${hoursText(hours)} من بلوغ الهدف` : "عند اعتماد النتيجة";
  return [
    { key: "join", label: "يُغلق الانضمام", value: damascusMoment(c.join_closes_at), state: join, tag: "الانضمام مفتوح" },
    { key: "run", label: "يُحتسب التحدّي", value: period, state: run, tag: "جارٍ الآن" },
    { key: "settle", label: "تُعتمد النتائج", value: confirmed, detail: "ثم تُصرف الحصص إلى الأرصدة", state: settle, tag: "قيد الاعتماد" },
  ];
}
/** The line on a card whose team reached the target. */
export function reachedLine(c: Challenge) {
  if (c.terms.version === 2) return "بلغ الفريق الهدف — تُصرف الحصص في دورة المعالجة التالية";
  return c.settle_due_at ? `بلغ الفريق الهدف — تُعتمد النتائج ${damascusMoment(c.settle_due_at)}` : "بلغ الفريق الهدف — تُعتمد النتائج أولاً";
}
export type ReachedStage = { key: "reached" | "verify" | "confirm" | "pay"; label: string; value: string; detail?: string; state: "done" | "current" | "next"; tag?: string };
/** From reaching the target to the shares in the balances, each on its own row. */
export function reachedStages(c: Challenge, now: number): ReachedStage[] {
  const reached: ReachedStage = { key: "reached", label: "بلوغ الهدف", value: c.reached_at ? damascusMoment(c.reached_at) : "تمّ", state: "done" };
  const estimate = "حصتكِ تبقى تقديرية حتى تُقيَّد في رصيدكِ";
  if (c.terms.version === 2) return [reached,
    { key: "verify", label: "إعادة التحقق من الطلبات", value: "في دورة المعالجة التالية", state: "current", tag: "قيد التحقق" },
    { key: "pay", label: "صرف الحصص", value: "في الدورة نفسها، دون مهلة تثبيت", detail: estimate, state: "next" }];
  const clock = challengeClock(c, now), due = c.settle_due_at ? damascusMoment(c.settle_due_at) : "";
  return [reached,
    { key: "confirm", label: "اعتماد النتائج", value: clock ? (clock.left ? `${clock.label} ${clock.left}` : clock.label) : "قيد الاعتماد",
      detail: due ? `${due} بتوقيت دمشق` : undefined, state: "current", tag: "قيد الاعتماد" },
    { key: "pay", label: "صرف الحصص", value: "بعد اعتماد النتائج", detail: estimate, state: "next" }];
}
export type ChallengeReceipt = { rows: [string, string][]; amount: string | null; note: string | null; paid: boolean };
/** Her receipt once the results are confirmed: what she added, the team's total, her percent, the day, and the amount
 * exactly as her part says it. */
export function receiptLines(c: Challenge): ChallengeReceipt | null {
  const part = myPart(c);
  if (!part || c.state !== "settled") return null;
  const rows: [string, string][] = [["مساهمتكِ", part.contribution], ["مجموع الفريق", challengeAmount(c, c.total)]];
  if (part.percent) rows.push(["نسبتكِ", part.percent]);
  if (c.closed_at) rows.push(["يوم الاعتماد", damascusMoment(c.closed_at)]);
  return { rows, amount: part.share, note: part.note, paid: part.paid };
}
/** What «تحديات فريقي» shows a marketer: the live ones, the latest result of the last days as a card of its own, and
 * the older ones folded under «تحديات سابقة». A draft is the supervisor's alone. */
export function marketerCards(page: ChallengesPage, now: number, recentDays = 7) {
  const groups = challengeGroups(page), at = (c: Challenge) => Date.parse(c.closed_at ?? "") || 0;
  const ended = groups.past.filter((c) => c.close_reason !== "draft_discarded").sort((a, b) => at(b) - at(a));
  const result = ended.find((c) => now - at(c) <= recentDays * 86400000) ?? null;
  const past = ended.filter((c) => c !== result);
  return { live: groups.live, result, past, any: groups.live.length > 0 || !!result || past.length > 0 };
}
export const marketersCount = (n: number) => (n === 1 ? "مسوّقة واحدة" : n === 2 ? "مسوّقتان" : n <= 10 ? `${n} مسوّقات` : `${n} مسوّقة`);
/** How the prize would be shared, said before announcing, with the two extreme cases. */
export function sharingLines(sharing: ChallengeCheck["sharing"]) {
  const lines = ["تُوزَّع الجائزة كاملة بحسب مساهمة كل مسوّقة من مجموع مساهمات المنضمات."];
  if (sharing.if_equal != null && sharing.marketers > 0) lines.push(`لو تساوت المساهمات (${marketersCount(sharing.marketers)}): ${formatMoney(sharing.if_equal)} لكل مسوّقة`);
  lines.push("لو ساهمت واحدة فقط: الجائزة كلها");
  return lines;
}
/** Why announcing is not open yet: the administration has not opened prize holding. Closing and paying are fixed in the
 * terms of every challenge, so they wait for no policy. */
export function fundingNotice(page: Pick<ChallengesPage, "fundingEnabled">) {
  return page.fundingEnabled ? null : "لم تفتح الإدارة حجز جوائز التحدّيات بعد. جهّزي مسودتكِ الآن، ويتاح الإعلان حين تفتحه الإدارة.";
}
/** How her own challenge ended, in the supervisor's voice: the prize is hers, so it comes back «إلى رصيدكِ». */
export function sponsorOutcome(c: Challenge) {
  if (c.state === "settled") return "اكتمل الهدف ووُزِّعت الجائزة على المنضمات بحسب مساهماتهن.";
  if (c.state === "failed") return c.close_reason === "no_members" ? "أُغلق الانضمام دون مشاركات، وعادت الجائزة كاملة إلى رصيدكِ."
    : "انتهت المدة قبل بلوغ الهدف، وعادت الجائزة كاملة إلى رصيدكِ.";
  if (c.state === "cancelled") return c.close_reason === "sponsor_before_join" ? "تراجعتِ عن التحدّي قبل انضمام أحد، وعادت الجائزة إلى رصيدكِ."
    : `أوقفت الإدارة التحدّي${c.close_reason ? `: ${c.close_reason}` : ""}. عادت الجائزة إلى رصيدكِ.`;
  return null;
}
/** One member's line in the supervisor's follow-up: what she added, and her share as an estimate or as the ledger
 * holds it. */
export function rowShare(c: Challenge, row: ChallengeRow): { contribution: string; share: string | null; note: string | null } {
  const contribution = row.contribution > 0 ? challengeAmount(c, row.contribution) : c.state === "settled" ? "لا مساهمة" : "لا مساهمة بعد";
  if (c.state === "settled") {
    if (row.share_state === "paid") return { contribution, share: formatMoney(row.share ?? 0), note: "صُرفت إلى رصيدها" };
    if (row.share_state === "held") return { contribution, share: formatMoney(row.share ?? 0), note: "محفوظة لدى الإدارة" };
    if (row.share_state === "released") return { contribution, share: formatMoney(row.share ?? 0), note: "أُعيدت إلى رصيدكِ" };
    return { contribution, share: null, note: null };
  }
  if (c.state === "failed" || c.state === "cancelled" || !(row.contribution > 0) || row.estimated_share == null) return { contribution, share: null, note: null };
  return { contribution, share: `نحو ${formatMoney(row.estimated_share)}`, note: "حصة تقديرية" };
}
const shiftDay = (day: string, by: number) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + by); return d.toISOString().slice(0, 10); };
/** A first draft: counting starts tomorrow at 18:00 Damascus time and runs a week; joining stays open three days, before
 * half the week. */
export function newChallengeDraft(now: number, team_id: string): ChallengeDraft {
  const day = shiftDay(damascusDayOf(new Date(now).toISOString()), 1);
  return { title: "", metric: "orders", target: "", product_id: "", min_qty: "1", prize: "", team_id,
    joinDay: shiftDay(day, 3), joinHour: 18, startDay: day, startHour: 18, endDay: shiftDay(day, 7), endHour: 18 };
}
/** A saved draft as the form holds it. */
export function draftOf(c: Challenge): ChallengeDraft {
  return { title: c.title, metric: c.metric, target: String(c.target || ""), product_id: c.product?.id ?? "", min_qty: String(c.min_qty), prize: String(c.prize || ""), team_id: c.team_id,
    joinDay: damascusDayOf(c.join_closes_at), joinHour: damascusHourOf(c.join_closes_at), startDay: damascusDayOf(c.starts_at), startHour: damascusHourOf(c.starts_at),
    endDay: damascusDayOf(c.ends_at), endHour: damascusHourOf(c.ends_at) };
}
