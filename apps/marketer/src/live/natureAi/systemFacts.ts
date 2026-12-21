import { normalize } from "./message.ts";
import { terminal, sellable } from "./followup.ts";
import type { Product, Order } from "../model.ts";
import type { SupervisorSession } from "../supervisor/data.ts";
import type { GroupSummary } from "./expansion.ts";

// Only closed-vocabulary operations reach the existing authenticated read APIs.
// This object is never forwarded to the external model or interpreted as a mutation.
export type Fact = {
  kind:
    | "members"
    | "pendingMembers"
    | "capacity"
    | "teams"
    | "teamActivity"
    | "orders"
    | "catalogue"
    | "pricing"
    | "goals"
    | "wallet"
    | "assistantUnits";
  metric?:
    | "total"
    | "active"
    | "delivered"
    | "late"
    | "new"
    | "open"
    | "returned"
    | "cancelled"
    | "locked"
    | "unpriced"
    | "overview";
  days?: 1 | 7 | 30;
};
const count = /(?:^| )(?:كم|كَم|قديش|شقد|اديش|عدد|احصائيه|احصائيات)(?: |$)/;
const team = /فريق|فرق[ي ]|مسوق(?:ه|ات|ين|اتي)|مسوقه عندي|عضوات|اعضاء|المجموعه تبعي/;
const orders = /طلباتي|طلب(?:ات|يه|ي|ا)?(?: |$)|اوردرات|اوردر/;
const current = /^(?:و ?)?(?:كم|قديش|شقد|عدد|هدول|طيب|وال|وكم|وكمان|والم)/;
function range(q: string): Fact["days"] {
  return /شهر|30 يوم|ثلاثين يوم/.test(q)
    ? 30
    : /اسبوع|7 ايام|سبعه ايام/.test(q)
      ? 7
      : /اليوم|هاليوم|هلنهار/.test(q)
        ? 1
        : undefined;
}
export function systemFact(raw: string, previous?: Fact): Fact | undefined {
  const q = normalize(raw);
  const continuation =
    !!previous &&
    current.test(q) &&
    !/عندي|عنا|طلباتي|محفظتي|رصيدي|مبيعاتي|منتج|اصناف|تسعير|اهدافي|هدفي/.test(q) &&
    (!orders.test(q) || /^(?:و|طيب)|انضمام/.test(q));
  const days = range(q) ?? (continuation ? previous.days : undefined);
  const teamContext =
    team.test(q) ||
    (continuation &&
      ["members", "pendingMembers", "capacity", "teams", "teamActivity"].includes(previous.kind));
  const numeric = count.test(q) || /^(?:وكم|وشقد|وقديش|والعدد)/.test(q);
  const delivered = /مسلم|تسليم|سلموا|سلمت/.test(q) && !/غير مسلم|مو مسلم|لم (?:يتم )?تسليم|ما تسلم/.test(q);
  const late = /ما رد|متاخر|لم يرد|بلا رد/.test(q);
  const active = /نشط|ناشط|اشتغل|شارك|باعوا|باعو/.test(q);
  const newcomer = /جديد|انضم|انضاف/.test(q);
  const mutation =
    /(?:^| )(?:ضيفي|ضفي|احذفي|الغي|الغاء|احذف|عدلي|انقلي|غيري|وافقي|ارفعي|ارسلي|ابعتي|ثبتي|فكي|سجلي)(?: |$)/.test(
      q,
    );
  if (mutation || /(?:^| )(?:اسماء|ارقام|هواتف|تلفونات|واتساب|اسم|رقم)(?: |$)/.test(q)) return;
  if (numeric && /(?:رصيد المساعد|رصيدي معك|وحدات(?:ي| المساعد)|كم وحده.*(?:بقي|ضل|عندي|متاح))/.test(q))
    return { kind: "assistantUnits" };
  if (
    (numeric || /كم|قديش|شقد|شو/.test(q)) &&
    /رصيدي|رصيد المحفظه|رصيد قابل|مبلغ متاح|رصيد متاح|محفظتي/.test(q) &&
    !/طلب (?:قبض|سحب)|ارسل|تحويل|كيف/.test(q)
  )
    return { kind: "wallet" };
  if (teamContext && (numeric || continuation || /سعه|طاقه|مقاعد|بانتظار|طلبات الانضمام/.test(q))) {
    if (/سعه|طاقه|مقاعد|كم بقدر ضيف/.test(q)) return { kind: "capacity" };
    if (/انضمام|طلبات قبول|غير مقبول/.test(q) || (/بانتظار|معلق/.test(q) && !orders.test(q)))
      return { kind: "pendingMembers" };
    if (/كم فريق|عدد فرق|فرق عندي/.test(q)) return { kind: "teams" };
    if (delivered || late || newcomer || (active && days) || orders.test(q)) {
      return {
        kind: "teamActivity",
        metric: delivered ? "delivered" : late ? "late" : newcomer ? "new" : active ? "active" : "total",
        days: days ?? 7,
      };
    }
    if (team.test(q) || previous?.kind === "members" || previous?.kind === "pendingMembers")
      return { kind: "members" };
  }
  if ((orders.test(q) || (continuation && previous?.kind === "orders")) && (numeric || continuation)) {
    return {
      kind: "orders",
      metric: delivered
        ? "delivered"
        : late
          ? "late"
          : /مرتجع|رجع/.test(q)
            ? "returned"
            : /ملغي|ملغيه/.test(q)
              ? "cancelled"
              : /مفتوح|قيد|معلق|ما تسلم|غير مسلم|مو مسلم|لسا/.test(q)
                ? "open"
                : "total",
      days,
    };
  }
  if (
    numeric &&
    /^(?:(?:كم|قديش|شقد|اديش|عدد) )?(?:(?:كل|عنا|عندي|موجود|المعرض|الكتالوج) )*(?:المنتجات|منتجات|منتج|الاصناف|اصناف|صنف|عبوه|عبوات)(?: (?:عنا|عندي|متاح|متاحه|منشور|منشوره|بالكتالوج|بالمعرض|في المعرض|في الكتالوج|حاليا))*$/.test(
      q,
    )
  )
    return { kind: "catalogue" };
  if (numeric && /مسعر|تسعير|ربح|ارباح/.test(q) && /منتج|اصناف|مثبت|محفوظ|غير مسعر/.test(q)) {
    return {
      kind: "pricing",
      metric: /غير مسعر|ما سعرت|مو مسعر|بلا ربح|بدون ربح/.test(q)
        ? "unpriced"
        : /مثبت|تثبيت/.test(q)
          ? "locked"
          : "total",
    };
  }
  if (!teamContext && /^(?:شو |كيف |بدي )?(?:ادائي|مبيعاتي|ملخص مبيعاتي|تحليل مبيعاتي)(?: |$)/.test(q))
    return { kind: "orders", metric: "overview", days: days ?? 7 };
  if (
    /كم هدف|عدد اهداف|تقدم(?:ي)? (?:بالهدف|بالاهداف)|قديش بقي.*هدف|قديش ضل.*هدف|شو (?:وضع|صار).*هدف|اهدافي|هدفي/.test(
      q,
    )
  )
    return { kind: "goals" };
}
const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
export function rosterFact(f: Fact, session: SupervisorSession, selected?: string) {
  if (session?.state !== "active" || !Array.isArray(session.teams)) throw Error("unverified_team");
  const t = session.teams.find((x) => x.id === selected);
  if (!t) throw Error("unverified_team");
  if (f.kind === "teams") return "عندك " + session.teams.length + " فريق بإشرافك حالياً.";
  if (!whole(t.active_members) || !whole(t.pending_members) || !whole(t.capacity))
    throw Error("invalid_count");
  const teamName = t.name ? " بفريق «" + t.name + "»" : " بالفريق الحالي";
  if (f.kind === "pendingMembers")
    return "عندك " + t.pending_members + " طلب انضمام بانتظار الموافقة" + teamName + ".";
  if (f.kind === "capacity")
    return (
      "سعة الفريق " +
      t.capacity +
      " مسوّقة، المقبولات " +
      t.active_members +
      "، وطلبات الانضمام المعلّقة " +
      t.pending_members +
      "."
    );
  return (
    "عندك " +
    t.active_members +
    " مسوّقة مقبولة" +
    teamName +
    "." +
    (t.pending_members ? " وفي " + t.pending_members + " طلب انضمام معلّق." : "")
  );
}
export function teamActivityFact(f: Fact, g: GroupSummary | undefined, suppressed?: boolean) {
  if (suppressed || !g || g.members < 5) return "العينة أصغر من خمس مسوّقات. ما فيني أعرض إحصاءات النشاط.";
  const values = {
    delivered: g.delivered,
    late: g.late,
    new: g.newcomers,
    active: g.active,
    total: g.orders,
  };
  const key =
    f.metric === "delivered" || f.metric === "late" || f.metric === "new" || f.metric === "active"
      ? f.metric
      : "total";
  if (!whole(values[key])) throw Error("invalid_count");
  return (
    values[key] +
    " " +
    {
      delivered: "طلب مسلّم",
      late: "طلب لم يردّ زبونه",
      new: "مسوّقة انضمّت",
      active: "مسوّقة شاركت بطلبات",
      total: "طلب مسجّل",
    }[key] +
    " خلال آخر " +
    (f.days ?? 7) +
    " أيام كاملة بتوقيت دمشق (حتى نهاية مبارح؛ الحالة الحالية للطلبات)."
  );
}
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Damascus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dateKey = (date: Date) => dateFormatter.format(date);
export function orderFact(
  f: Fact,
  rows: Pick<Order, "id" | "status" | "created_at" | "delivered_at">[],
  now = Date.now(),
) {
  if (
    !Array.isArray(rows) ||
    rows.some((r) => !r.id || typeof r.status !== "string" || !Number.isFinite(Date.parse(r.created_at))) ||
    new Set(rows.map((r) => r.id)).size !== rows.length
  )
    throw Error("invalid_orders");
  const start = f.days ? dateKey(new Date(now - (f.days - 1) * 86400000)) : undefined;
  const latest = dateKey(new Date(now));
  const metric = f.metric ?? "total";
  const deliveryDate = !!start && metric === "delivered";
  const missingDeliveryDates =
    deliveryDate &&
    rows.some((r) => r.status === "delivered" && !Number.isFinite(Date.parse(r.delivered_at ?? "")));
  const inPeriod = rows.filter((r) => {
    if (!start) return true;
    const at = deliveryDate ? r.delivered_at : r.created_at;
    if (!at || !Number.isFinite(Date.parse(at))) return false;
    const day = dateKey(new Date(at));
    return day >= start && day <= latest;
  });
  const matches = inPeriod.filter(
    (r) =>
      metric === "total" ||
      (metric === "open" ? !terminal(r.status) : r.status === (metric === "late" ? "no_answer" : metric)),
  );
  const label =
    metric === "open"
      ? "طلب مفتوح"
      : metric === "delivered"
        ? "طلب مسلّم"
        : metric === "late"
          ? "طلب لم يردّ زبونه"
          : metric === "returned"
            ? "طلب مرتجع"
            : metric === "cancelled"
              ? "طلب ملغي"
              : "طلب مسجّل";
  const capped =
    rows.length >= 100 &&
    (!start ||
      deliveryDate ||
      (rows.some((r) => dateKey(new Date(r.created_at)) >= start) &&
        !rows.some((r) => dateKey(new Date(r.created_at)) < start)));
  const partial = capped || missingDeliveryDates;
  const period =
    f.days === 1
      ? deliveryDate
        ? " اليوم بتوقيت دمشق"
        : " مسجّل اليوم بتوقيت دمشق"
      : f.days
        ? (deliveryDate ? " بآخر " : " مسجّل بآخر ") + f.days + " أيام بما فيها اليوم"
        : " بسجلك";
  if (metric === "overview") {
    const delivered = inPeriod.filter((r) => r.status === "delivered").length;
    const open = inPeriod.filter((r) => !terminal(r.status)).length;
    const returned = inPeriod.filter((r) => r.status === "returned").length;
    return (
      "ضمن سجلّك الشخصي" +
      period +
      ": " +
      inPeriod.length +
      " طلب، " +
      delivered +
      " مسلّم، " +
      open +
      " مفتوح، " +
      returned +
      " مرتجع." +
      (partial ? " الأرقام من آخر 100 طلب فقط وقد تكون ناقصة." : " الحالات الحالية للطلبات.")
    );
  }
  return (
    "عندك " +
    (partial ? "على الأقل " : "") +
    matches.length +
    " " +
    label +
    period +
    "." +
    (capped ? " حسب آخر 100 طلب فقط؛ للعدد الكامل راجعي سجل الطلبات." : " حسب الحالة الحالية للطلبات.") +
    (missingDeliveryDates ? " بعض الطلبات المسلّمة بلا تاريخ تسليم موثّق، وما حسبتها ضمن الفترة." : "")
  );
}
export function catalogueFact(rows: Product[], index: ReadonlyMap<string, Product>) {
  return (
    "بالمعرض المحمّل لهالحساب " +
    rows.length +
    " بطاقة منتج، و" +
    [...index.values()].filter((p) => sellable(p)).length +
    " خيار قابل للبيع بحسب الكتالوج الظاهر. التوفّر الفعلي حسب المنطقة والكمية."
  );
}
export function pricingFact(
  f: Fact,
  preferences: Record<string, [number, boolean, string]>,
  index: ReadonlyMap<string, Product>,
) {
  const rows = [...index.values()].filter((p) => sellable(p));
  const n = rows.filter((p) =>
    f.metric === "unpriced"
      ? !Object.hasOwn(preferences, p.id)
      : f.metric === "locked"
        ? preferences[p.id]?.[1] === true
        : Object.hasOwn(preferences, p.id),
  ).length;
  return (
    "عندك " +
    n +
    " خيار " +
    (f.metric === "unpriced" ? "بدون ربح محفوظ" : f.metric === "locked" ? "ربحه مثبّت" : "ربحه محفوظ") +
    " ضمن الخيارات القابلة للبيع بالمعرض الحالي."
  );
}
