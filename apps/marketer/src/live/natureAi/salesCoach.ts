import type { Report } from "./agentReview.ts";
import type { GroupSummary } from "./expansion.ts";
import { teamFocus } from "./initiative.ts";

type Participation = Pick<GroupSummary, "members" | "active" | "orders">;
export type TeamRead = {
  suppressed?: boolean;
  teamId?: string;
  period?: number;
  at?: string;
  start?: string;
  end?: string;
  summary?: GroupSummary;
  previous?: (Participation & { start: string; end: string }) | null;
};

const count = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
const valid = (g: Participation) =>
  [g.active, g.orders, g.members].every(count) &&
  g.members >= 5 &&
  g.active <= Math.min(g.members, g.orders) &&
  g.active > 0 === g.orders > 0;

const stamp = (s?: string) => (typeof s === "string" ? Date.parse(s) : NaN);
const zone = "Asia/Damascus";
const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { timeZone: zone });
const fraction = (g: Participation) => g.active + " من " + g.members;

// Compare only the two complete windows in a single authenticated read. Never
// reconstruct a missing period by subtraction or from cached conversation turns.
export function teamCoaching(data: TeamRead, period: number, teamId?: string, now = Date.now()) {
  const g = data.summary;
  if (data.suppressed || (g && g.members < 5))
    return { text: "العينة أصغر من خمس مسوّقات. ما فيني أعرض أرقام الفريق.", source: "فريقي" };
  const at = stamp(data.at),
    start = stamp(data.start),
    end = stamp(data.end);
  const span = period * 86400000;
  if (
    !teamId ||
    data.teamId !== teamId ||
    data.period !== period ||
    ![7, 30].includes(period) ||
    !Number.isFinite(at) ||
    !Number.isFinite(now) ||
    Math.abs(now - at) > 300000 ||
    end - start !== span ||
    day(end) !== day(at) ||
    day(at) !== day(now) ||
    new Date(end).toLocaleTimeString("en-GB", { timeZone: zone, hourCycle: "h23" }) !== "00:00:00" ||
    end % 1000 ||
    !g ||
    !valid(g) ||
    ![g.delivered, g.late, g.newcomers].every(count) ||
    g.delivered + g.late > g.orders ||
    g.newcomers > g.members
  )
    throw Error("unverified_team_period");
  const prior = data.previous;
  const lines = [
    "خلال آخر " +
      period +
      " يوم كامل لحدّ مبارح، تسجّل " +
      g.orders +
      " طلب. من هالطلبات " +
      g.delivered +
      " مسلّم حالياً و" +
      g.late +
      " بلا رد.",
    "شاركت " + fraction(g) + " مسوّقات مقبولات حالياً.",
  ];
  if (prior && valid(prior) && stamp(prior.end) === start && start - stamp(prior.start) === span) {
    const points = Math.round(1000 * (g.active / g.members - prior.active / prior.members)) / 10;
    const change =
      points === 0
        ? "نسبة المشاركة متقاربة."
        : (points > 0 ? "ارتفعت" : "انخفضت") + " المشاركة " + Math.abs(points) + " نقطة مئوية.";
    lines.push("بالفترة اللي قبلها شاركت " + fraction(prior) + " وسجّلوا " + prior.orders + " طلب. " + change);
    if (g.members !== prior.members) lines.push("تغيّر عدد العضوات، وهالشي ممكن يأثّر بالمقارنة.");
  } else lines.push("ما في مقارنة موثوقة مع الفترة السابقة.");
  const focus = teamFocus(g)!;
  lines.push("جرّبي اليوم هالتمرين مع الفريق. " + focus.lesson);
  if (g.late) lines.push("خدي إذن قبل أي متابعة، وإذا الزبونة رفضت منوقّف.");
  lines.push(focus.measure);
  return {
    text: lines.join("\n"),
    source: "فريقي · حسب تاريخ تسجيل الطلب · " + day(start) + " – " + day(end - 1) + " · بتوقيت دمشق",
    prompts: [
      period === 7 ? "حلّلي أداء فريقي آخر شهر" : "حلّلي أداء فريقي آخر أسبوع",
      "حضّري رسالة تشجيع لفريقي",
    ],
  };
}

// Use order status at read time. Neither revenue nor conversion follows from
// orders alone. No external model, names, prices, or automatic follow-up.
export function salesDay(r: Report, short = false) {
  const counts = r.counts;
  const priority = r.highlights.find((h) => h.reason);
  const first = !r.total
    ? "تأكّدي إنّ استقبال الطلبات مفتوح، واختاري منتج واحد متاح بمنطقتك."
    : priority?.reason === "price"
      ? "راجعي طلب تعديل السعر المعلّق قبل ما تعطي الزبونة إجمالي جديد."
      : priority?.reason === "payment"
        ? "راجعي حالة الدفعة المعلّقة من تفاصيل الطلب قبل أي متابعة."
        : priority?.reason === "appointment"
          ? "راجعي الموعد المتّفق عليه للطلب المؤجّل، ولا تغيّريه من دون تأكيد."
          : counts.no_answer
            ? "راجعي طلبات بلا رد. تابعي بوجود إذن بس، وإذا الزبونة رفضت وقّفي."
            : counts.returned || counts.cancelled
              ? "راجعي سبب الإرجاع أو الإلغاء إذا كان مسجّل، بلا ما تفترضي السبب."
              : "اختاري عبوة متاحة وراجعي سعر الزبونة مع التوصيل قبل ما تعرضيها.";
  const opening = r.total
    ? "من طلبات الفترة " +
      (counts.delivered ?? 0) +
      " حالتها مسلّمة هلّق. هاد حسب تاريخ التسجيل، مو تاريخ التسليم."
    : "ما في طلبات بهالفترة لنقيّم التسليم.";
  if (short) return opening + "\nأول خطوة اليوم، " + first;
  return [
    opening,
    "خطّة البيع لليوم",
    "١. " + first,
    "٢. حضّري ستوري لمنتج متاح. اسألي المهتمّة عن ميزانيتها ومنطقتها، وبعدين اعرضي خيار واحد مع تكلفة التوصيل.",
    "٣. بنهاية اليوم راجعي عدد الطلبات الجديدة من «طلباتي اليوم». سجّلي أكتر سؤال تكرّر لنتمرّن عليه بكرا.",
  ].join("\n");
}
