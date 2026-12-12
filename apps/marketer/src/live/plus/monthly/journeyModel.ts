import type { MonthlyActivity, MonthlyTask } from "./api";
import { formatMoney, formatQty, pointsCount } from "../../../design/format.ts";
import { rewardTermsText, rewardVoucherLabels, type RewardVoucherKind } from "../rewardVoucherModel.ts";

type Reward = NonNullable<MonthlyActivity["reward"]>;
type Step = MonthlyActivity["steps"][number];
export const ticketNumber = (position: number) => String(position).padStart(2, "0");

export function stepState(step: Step, activity: MonthlyActivity) {
  if (step.state === "done") return "مكتملة";
  if (activity.status === "scratch" && activity.next?.position === step.position) return "جاهزة للكشف";
  if (activity.status === "active" && step.state === "current") return "الحالية";
  if (activity.status === "ready" && step.position === 1) return "تبدأ عند الاشتراك";
  return "مقفلة";
}

export function visibleStepTitle(step: Step, activity: MonthlyActivity) {
  if (activity.status === "active" && step.position === activity.task?.position) return activity.task.title;
  return step.state === "done" && step.opened ? step.title : null;
}

function quantity(n: number, product: boolean) {
  if (n === 1) return product ? "قطعة واحدة" : "طلب واحد";
  if (n === 2) return product ? "قطعتان" : "طلبان";
  const few = n >= 3 && n <= 10;
  return formatQty(n) + (product ? few ? " قطع" : " قطعة" : few ? " طلبات" : " طلب");
}

export function taskProgress(task: MonthlyTask, hidden: boolean) {
  const { metric, confirmed, pending, target } = task;
  const singleOrder = metric === "value";
  const product = metric === "product" || metric === "product_province";
  const format = (n: number) => singleOrder ? hidden ? "••••" : formatMoney(n) : quantity(n, product);
  const percent = target > 0 ? Math.min(100, Math.floor(100 * confirmed / target)) : 0;
  // A value mission compares the best *single* order. Two smaller orders never add up.
  const remaining = Math.max(0, target - confirmed);
  const hint = singleOrder ? "أعلى صافي لطلب واحد" : remaining ? "المتبقي للتأكيد · " + format(remaining) : "اكتمل المطلوب";
  const waiting = pending > 0
    ? (singleOrder ? "أعلى طلب معلّق · " : "") + format(pending) + " بانتظار التسليم أو التحصيل" : "";
  const rule = singleOrder ? "يجب أن يبلغ صافي منتجات طلب واحد الحد المطلوب بعد الخصم والمرتجعات. لا تُجمع قيم الطلبات."
    : product ? "تُحسب القطع المدفوعة من المنتج المحدّد بعد طرح المرتجعات."
    : metric === "offers" ? "يكفي أن يتضمن الطلب أحد العروض المحدّدة. يُحسب الطلب مرة واحدة."
    : metric === "province" ? "تُحسب الطلبات المسلّمة في المحافظة المحدّدة." : "يُحسب كل طلب مؤهّل مرة واحدة في النشاط.";
  return { percent, hint, waiting, rule, singleOrder, confirmed: format(confirmed), target: format(target) };
}

// A pre-expansion campaign may have reward_value=1 even when it grants thousands of points.
export function prizeAmount(prize: Pick<Reward, "kind" | "points" | "value">) {
  return !prize.kind || prize.kind === "points" ? prize.points : prize.value ?? 0;
}

export function prizeText(kind: string | undefined, value: number, hidden: boolean) {
  if (!kind || kind === "points") return hidden ? "•••• نقطة" : pointsCount(value);
  if (kind === "cash") return hidden ? "•••• ل.س" : formatMoney(value);
  if (kind === "invoice_percent") return "خصم " + formatQty(value) + "٪";
  if (kind === "product_amount" && !hidden) return "خصم " + formatMoney(value);
  if (kind === "product_credit" && !hidden) return "رصيد " + formatMoney(value);
  return Object.hasOwn(rewardVoucherLabels, kind) ? rewardVoucherLabels[kind as RewardVoucherKind] : "قسيمة جائزة";
}

export function prizeTerms(reward: Reward, hidden: boolean) {
  const { terms, kind } = reward;
  if (!kind || !Object.hasOwn(rewardVoucherLabels, kind) || !terms) return "";
  const conditions = rewardTermsText({
    id: reward.id ?? "", kind: kind as RewardVoucherKind, title: reward.label, value: reward.value ?? 0,
    terms, issued_at: "", expires_at: "", state: "active",
  }, n => hidden ? "••••" : formatMoney(n));
  const channels = terms.channels?.map(channel => channel === "customer" ? "طلبات الزبائن" : "الطلبات الشخصية").join(" و");
  const days = terms.valid_days;
  const duration = days === 1 ? "يوم واحد" : days === 2 ? "يومان" : formatQty(days) + (days >= 3 && days <= 10 ? " أيام" : " يوماً");
  return [conditions, kind !== "product_delivery" && channels ? "تسري على " + channels + "." : "",
    terms.provinces?.length ? "تسري ضمن المحافظات المشمولة فقط." : "",
    "مدة الصلاحية " + duration + " من الإصدار. تُستخدم مرة واحدة ولا تُجمع مع عروض المنتجات.",
  ].filter(Boolean).join(" ");
}

export function receiptText(reward: Reward, hidden: boolean) {
  if (reward.kind === "product_delivery") return "أضفنا قسيمة المنتج إلى «قسائمي». افتحيها واطلبي استلام الجائزة لتحديد عنوان التوصيل المجاني.";
  if (reward.kind === "cash") return "أُضيفت " + prizeText("cash", reward.value ?? 0, hidden) + " إلى رصيدكِ المالي.";
  if (reward.kind && reward.kind !== "points") return "أضفنا القسيمة إلى «قسائمي» في Plus. راجعي شروطها وصلاحيتها قبل استخدامها.";
  return "سُجّلت " + prizeText("points", prizeAmount(reward), hidden) + " في كشف نقاطكِ.";
}
