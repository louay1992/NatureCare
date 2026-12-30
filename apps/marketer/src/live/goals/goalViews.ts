import { formatMoney, formatQty, pointsCount } from "../../design/format.ts";
import type { Goal, GoalVoucher } from "../programme.ts";
import { goalClaimAction, maskMoney } from "../storefront/club.ts";
import { goalDescription, giftAvailable, voucherAvailable } from "./companyRewards.ts";
import { goalVoucher, voucherBadges, voucherStatus } from "../storefront/vouchers.ts";
import { timeLeft, unitsCount, type Challenge } from "./challenge.ts";
import { calendarDay, cardState, daysCount, goalFigures, goalTimeLine, instantDay, ordersCount, type PersonalGoal } from "./model.ts";

export const goalSources = ["company", "team", "personal"] as const;
export type GoalSource = typeof goalSources[number];

export type GoalMeterValues = { current: number; target: number; remaining?: number; currency?: boolean; remainingUnit?: string };

const countUnits = {
  orders: ["طلب", "طلبات", "طلباً"], units: ["قطعة", "قطع", "قطعة"],
  products: ["منتج", "منتجات", "منتجاً"], points: ["نقطة", "نقاط", "نقطة"],
} as const;
type MeterUnit = keyof typeof countUnits | "money";

/** Values used by the drum are explicit, so masked or signed figures can keep their existing text. */
function meterValues(current: number, target: number, remaining: number | null, unit: MeterUnit, hidden = false): GoalMeterValues | undefined {
  const currency = unit === "money";
  if ((currency && hidden) || !Number.isFinite(current) || current < 0 || !Number.isFinite(target) || target <= 0) return;
  const base = { current, target, ...(currency ? { currency: true } : {}) };
  if (remaining == null || !Number.isFinite(remaining) || remaining <= 0) return base;
  if (currency) return { ...base, remaining, remainingUnit: "ل.س" };
  const last = Math.round(remaining) % 100;
  const [one, few, many] = countUnits[unit];
  return { ...base, remaining, remainingUnit: last >= 3 && last <= 10 ? few : last >= 11 ? many : one };
}

const remainingCount = {
  orders: ordersCount,
  units: unitsCount,
  points: pointsCount,
  products: (n: number) => {
    if (n === 1) return "منتج واحد";
    if (n === 2) return "منتجان";
    const last = Math.round(n) % 100;
    return `${formatQty(n)} ${last >= 3 && last <= 10 ? "منتجات" : last >= 11 ? "منتجاً" : "منتج"}`;
  },
};

export function teamGoalMeter(goal: Pick<Challenge, "metric" | "total" | "target">, hidden: boolean): GoalMeterValues | undefined {
  const unit = goal.metric === "sales_value" ? "money" : goal.metric === "product_units" ? "units" : "orders";
  return meterValues(goal.total, goal.target, goal.target - goal.total, unit, hidden);
}

const companyMetrics = {
  orders: { unit: "طلبات مسلَّمة", meterUnit: "orders", art: "orders", rule: "تُحتسب الطلبات المؤهلة بعد تأكيد تسليمها خلال فترة الهدف." },
  repeat: { unit: "طلبات مسلَّمة لزبائن عائدين", meterUnit: "orders", art: "repeat", rule: "يُحتسب الطلب المؤهل عندما يكون للزبونة طلب مسلَّم أقدم." },
  variety: { unit: "منتجات مختلفة", meterUnit: "products", art: "repeat", rule: "يُحتسب كل منتج مختلف مرة واحدة ضمن الطلبات المؤهلة المسلَّمة." },
  units: { unit: "قطع مسلَّمة", meterUnit: "units", art: "orders", rule: "يُحتسب عدد القطع في الطلبات المؤهلة المسلَّمة." },
  team_orders: { unit: "طلبات مسلَّمة للفريق", meterUnit: "orders", art: "team", rule: "يُحتسب مجموع طلبات الفريق المؤهلة. يحدد الهدف شرط المساهمة الفردية." },
  points: { unit: "نقاط مكتسبة من التسليم", meterUnit: "points", art: "points", rule: "تُحتسب نقاط بنود الطلبات المؤهلة المسلَّمة في فترة الهدف. استخدام نقاط المتجر مستقل عن هذا المقياس." },
  improvement: { unit: "طلبات مسلَّمة", meterUnit: "orders", art: "repeat", rule: "يُعرض التقدّم بالطلبات المؤهلة المسلَّمة خلال فترة الهدف." },
} as const;

export function companyPreview(goal: Goal, voucher: GoalVoucher | undefined, now: number, hidden: boolean) {
  const ownSales = goal.seller_role === "supervisor";
  const metric = ownSales && goal.metric === "team_orders" ? {
    ...companyMetrics.orders, unit: "طلباتكِ المسلَّمة",
    rule: "تدخل طلباتكِ الشخصية وحدها في هذا الهدف وفي الحد الأدنى للمساهمة. تُحسب طلبات المسوّقات لهنّ.",
  } : goal.metric && Object.hasOwn(companyMetrics, goal.metric) ? companyMetrics[goal.metric as keyof typeof companyMetrics] : undefined;
  const starts = Date.parse(goal.starts_at ?? "");
  const ends = Date.parse(goal.ends_at);
  const known = typeof goal.target === "number" && Number.isFinite(goal.target) && goal.target > 0 &&
    typeof goal.progress === "number" && Number.isFinite(goal.progress) && goal.progress >= 0;
  const completed = known && goal.progress >= goal.target;
  const upcoming = starts > now;
  const ended = ends <= now;
  const remaining = known && !completed && !ended ? Math.max(0, goal.target - goal.progress) : null;
  const left = Math.ceil((ends - now) / 86400000);
  const today = instantDay(new Date(now).toISOString());
  const endsOn = calendarDay(instantDay(goal.ends_at), today);
  const terms = voucher ?? goalVoucher(goal);
  const action = goalClaimAction(goal, now);
  const state = voucher && voucherAvailable(voucher, now) ? (voucher.received_at ? "قسيمتكِ محفوظة" : "جائزتكِ جاهزة")
    : voucher ? "قسيمة " + voucherBadges[voucherStatus(voucher, now)].label
    : action === "track" ? "طُلِبت الجائزة"
    : goal.winner_available === false ? "اكتمل عدد الفائزات"
    : completed && goal.eligible === false ? "شرط المساهمة لم يتحقق"
    : giftAvailable(goal, now) ? (goal.prize_received_at ? "هديتكِ محفوظة" : "جائزتكِ جاهزة")
    : completed ? "بلغتِ الهدف" : upcoming ? "يبدأ قريباً" : ended ? "انتهت الفترة" : "جارٍ الآن";
  const progressValue = known ? `${formatQty(goal.progress)} من ${formatQty(goal.target)}` : null;
  const progressDetail = progressValue && metric ? { value: progressValue, unit: metric.unit } : undefined;
  const progress = progressDetail ? `${progressDetail.value} · ${progressDetail.unit}` : progressValue;
  const contribution = goal.metric === "team_orders" && typeof goal.contribution === "number" ? `مساهمتكِ ${ordersCount(goal.contribution)}` : undefined;
  const minimum = goal.metric === "team_orders" && typeof goal.minimum_contribution === "number" ? `الحد الأدنى للمساهمة ${ordersCount(goal.minimum_contribution)}` : undefined;
  const reward = terms ? terms.kind === "fixed" ? `قسيمة رصيد · ${formatMoney(Number(terms.value))}`
    : `قسيمة نسبة · ${formatQty(Number(terms.value))}%${terms.cap == null ? "" : ` · حتى ${formatMoney(Number(terms.cap))}`}`
    : goal.prize?.name || goal.reward || undefined;

  return {
    id: goal.id, title: maskMoney(goal.title, hidden), art: metric?.art ?? "orders" as const, state,
    coverLine: known && goal.metric === "orders" ? `سلّمي ${ordersCount(goal.target, true)} خلال الفترة` : undefined,
    meaning: voucher ? voucherBadges[voucherStatus(voucher, now)].meaning
      : goal.winner_available === false && action !== "track" ? "info" as const
      : completed && goal.eligible !== false ? "done" as const : "info" as const,
    progress, progressDetail, fraction: known ? Math.min(1, goal.progress / goal.target) : null,
    meter: known && metric ? meterValues(goal.progress, goal.target, remaining, metric.meterUnit) : undefined,
    remaining: remaining != null && metric ? `المتبقي ${remainingCount[metric.meterUnit](remaining)}` : undefined,
    context: [contribution, minimum].filter(Boolean).join(" · ") || undefined,
    period: upcoming ? `يبدأ ${calendarDay(instantDay(goal.starts_at!), today)}`
      : ended ? `انتهى ${endsOn}` : timeLeft(goal.ends_at, now) ? `${left <= 1 ? "آخر يوم" : `بقي ${daysCount(left)}`} · حتى ${endsOn}` : undefined,
    rule: ownSales && metric && goal.metric !== "team_orders" ? `تُحتسب مبيعاتكِ الشخصية فقط. ${metric.rule}` : metric?.rule,
    reward: reward && goalDescription(reward, hidden),
  };
}

const personalStates = { upcoming: "يبدأ قريباً", running: "جارٍ الآن", paused: "متوقف مؤقتاً", reached: "اكتمل الهدف", ended: "انتهت الفترة" };
export function personalPreview(goal: PersonalGoal, today: string, hidden: boolean) {
  const figures = goalFigures(goal);
  const state = cardState(goal);
  const mask = (text: string) => maskMoney(text, hidden && goal.metric === "profit");
  const progressDetail = goal.metric === "orders"
    ? { value: `${figures.achieved} من ${formatQty(goal.target)}`, unit: "طلبات مسلَّمة" }
    : hidden ? undefined : { value: `${figures.achieved} من ${figures.of}`, unit: "ربح مؤكد" };
  const progress = progressDetail ? `${progressDetail.value} · ${progressDetail.unit}` : "مبالغ التقدّم مخفية";
  return {
    id: goal.id, title: maskMoney(goal.title, hidden), art: "personal" as const, state: personalStates[state],
    meaning: state === "reached" ? "done" as const : "info" as const,
    progress, progressDetail, progressLabel: maskMoney(figures.spoken, hidden), fraction: goal.target > 0 ? goal.percent / 100 : null,
    meter: meterValues(goal.confirmed, goal.target, goal.remaining, goal.metric === "profit" ? "money" : "orders", hidden),
    remaining: !hidden || goal.metric !== "profit" ? figures.remaining : undefined,
    context: figures.expected ? mask(figures.expected) : undefined,
    period: goalTimeLine(goal, today),
  };
}
