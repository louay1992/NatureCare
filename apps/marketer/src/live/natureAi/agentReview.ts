import { salesDay } from "./salesCoach.ts";
import { normalize } from "./message.ts";
import { sellable, type Group, type Board } from "./followup.ts";
import { orderStatusLabel, type Product, type OrderEvent } from "../model.ts";
import { formatMoney } from "../../design/format.ts";
import {
  eligible,
  impact,
  recommend,
  samples,
  ruleSet,
  plans,
  decode,
  type Snapshot,
} from "../storefront/guidedPricing.ts";

export type ReviewPlan = {
  orders: boolean;
  coach?: true;
  pricing: boolean;
  days: 1 | 7 | 30;
  goal: 0 | 1 | 2;
  noLoss: boolean;
  compose: boolean;
  compare: boolean;
  deep: boolean;
  focus?: string;
  refs?: string[];
  step: number;
  onlyNew: boolean;
  short?: boolean;
  category?: string;
  items?: string[];
};
export type ReviewCard = { title: string; detail: string; order?: string; amount?: string };
export type Report = {
  days: number;
  at: string;
  from: string;
  total: number;
  previous: number;
  counts: Record<string, number>;
  highlights: {
    id: string;
    order_no: number;
    created_at: string;
    status: string;
    status_at?: string;
    reason?: string | null;
  }[];
};
export function reads(plan: ReviewPlan): Group[] {
  return [
    ...(plan.orders ? ["orders" as const] : []),
    ...(plan.pricing || plan.compose ? ["sales" as const] : []),
  ];
}
// A return to a named subject may reuse constraints, never old answers or values.
export function resumeTopic(q: string, recent: (ReviewPlan | undefined)[]) {
  const text = normalize(q);
  if (!/نرجع|رجعيني|كملي|تابعي|ارجعي|مثل قبل|متل قبل/.test(text)) return;
  const orders = /طلبات|اوردر/.test(text);
  const pricing = /تسعير|ارباح|ربح|خطه/.test(text);
  if (orders === pricing) return;
  const hit = recent
    .slice(-8)
    .reverse()
    .find((p) => p && (orders ? p.orders : p.pricing));
  if (!hit) return;
  return {
    ...hit,
    orders,
    pricing,
    focus: undefined,
    refs: undefined,
    compose: false,
    deep: false,
    compare: false,
  };
}
// Keep intent and transient order references only. Never carry the previous answer into a read.
export function reviewPlan(raw: string, prior?: ReviewPlan): ReviewPlan | undefined {
  const q = normalize(raw);
  if (
    /فريق|مسوق|عضوات|قبض|سحب|تحويل|محفظ|الغي|احذف|ارسلي|ابعتي|ثبتي|واتساب|تكرار|كرري|رقم|عنوان|اسماء|هاتف|تلغ|موبايل|زبونه اسمها|شخص تاني|تانيه|غيري سعر|سعر الشركه|بالمية|بالميه|الانضمام|كلمه سر/.test(
      q,
    )
  )
    return;
  if (/كم طلب|قديش عدد|شقد عدد|كم منتج|كم قطعه/.test(q)) return;
  const salesPlan =
    /خطه (?:ال)?(?:بيع|مبيعات|للبيع)|(?:ال)?خطه (?:اليوم|يوميه) (?:للبيع|للمبيعات)|شو (?:اعمل|اشتغل) (?:اليوم )?لازيد مبيعات/.test(
      q,
    );
  const requestedCoach =
    salesPlan || /(?:^| )(?:ادائي|مبيعاتي|بيعي الشخصي)(?: |$)|تحليل (?:ال)?مبيعات/.test(q);
  const daily = /تقرير (?:نهايه )?اليوم|ملخص يومي|حصيله اليوم/.test(q);
  const explicitOrder =
    requestedCoach ||
    daily ||
    /^(?:طلباتي|طلباتي بس|الطلبات|اوردراتي)$/.test(q) ||
    (/(?:طلباتي|طلبات هال|طلبات اليوم|طلباتي السابقه|الطلبات|للطلبات|الطلبيات|طلبياتي|اوردراتي|اوردرات|طلبات البيع|طلبات سابقه|طلباتي القديمه|my orders|order history)/.test(
      q,
    ) &&
      /راجع|شيك|شوف|شفلي|وين وصل|شو صار|لمحه|نظره|جرد|كشف|لخص|تفاصيل|احكي|حلل|دقق|قيم|اطلع|وضع|ملخص|سابق|قديم|تقرير|اعرض|متابع|قارن|اعطيني|عطيني|فرجيني|اليوم|اسبوع|شهر|review|summari|history|check|show/.test(
        q,
      ));
  const explicitPrice =
    /(?:ربح|ارباح|اسعاري|تسعير|(?:ا?سعار|سعر) (?:منتجاتي|المنتجات|البضاعه)|profits?|pricing|margin)/.test(
      q,
    ) &&
    /ضبط|ظبط|رتب|زبط|حطيلي|وازن|سعرلي|خططي|نظم|قترح|زيد ربحي|لازم سعر|عاين|اختار|اختاري|انسب|افضل|احسن|تحسين|حسن|ساعد|خطط|خطه|اقتراح|اقترح|استراتيجي|رفع|حدد|تسعير المنتجات|سعر منتجاتي|دقق|راجع.*(?:تسعير|اسعار)|optimi[sz]e|adjust|best|set my|audit/.test(
      q,
    );
  const pricingHint =
    /بيع (?:ال)?سريع|اسعار تنافسيه|متوازن|ربح اعلي|الخطط الست|بدون ما ينقص|استثني النقص|غير المسعره فقط|الكل حتي المسعر|مع التخفيض|بلا تقريب|قربي/.test(
      q,
    );
  const orderHint =
    /راجع(?:ي)?(?:هن|هم)|عنهن|عنهم|حالاتهن|الفتره السابقه|تاخر|تتبع|سجل الحركه|الطلب (?:الاول|التاني|الثاني|الثالث|الرابع|الخامس)|اخر اسبوع|اخر شهر|اليوم فقط/.test(
      q,
    );
  const follow =
    prior &&
    !explicitOrder &&
    !explicitPrice &&
    (/(?:نرجع|رجعيني|كملي|تابعي|ارجعي|مثل قبل|متل قبل)/.test(q) ||
      pricingHint ||
      orderHint ||
      /^(?:و|طيب |ممكن )?(?:بحث اعمق|فصلي|قارنيهن|قارنيهم|اختصري|تفاصيل اكتر|اعطيني تفاصيل|نص للمتابعه|اكتبيلي رد للمتابعه|هالاسبوع|هالشهر|اليوم بس|شو بتنصحيني|الاول|التاني|الثاني|الثالث|الرابع|الخامس)(?: |$)/.test(
        q,
      ));
  const orders = explicitOrder || !!(follow && prior.orders && !pricingHint);
  const pricing = explicitPrice || !!(follow && prior.pricing && !orderHint);
  if (!orders && !pricing) return;
  const coach = requestedCoach || !!(follow && prior.coach && orders);
  const days =
    !salesPlan && /اليوم|يومي|(?:^| )1 يوم/.test(q) && !/خطه اليوم/.test(q)
      ? 1
      : /اسبوع|(?:7|سبع|سبعه) ايام/.test(q)
        ? 7
        : /شهر|30 يوم/.test(q)
          ? 30
          : follow
            ? prior.days
            : coach
              ? 7
              : 30;
  const ordinal = ["الاول", "الثاني", "الثالث", "الرابع", "الخامس"].findIndex((w) =>
    q.split(" ").includes(w),
  );
  const pick = /التاني/.test(q) ? 1 : ordinal;
  const focus =
    follow && orders
      ? pick >= 0
        ? prior.refs?.[pick]
        : /تاخر|تتبع|سجل الحركه/.test(q)
          ? prior.focus
          : undefined
      : undefined;
  if (follow && orders && pick >= 0 && !focus) return;
  const step = /بلا تقريب/.test(q)
    ? 0
    : Number(q.match(/قربي (?:الي |ل)?(10|25|50|100)(?: |$)/)?.[1] ?? (follow ? prior.step : 0));
  return {
    orders,
    pricing,
    days,
    ...(coach ? { coach: true as const } : {}),
    goal: /بيع (?:ال)?سريع|تنافس|ارخص/.test(q)
      ? 0
      : /ربح اعلي|اعلي ربح|اكبر ربح/.test(q)
        ? 2
        : /توازن|متوازن/.test(q)
          ? 1
          : follow
            ? prior.goal
            : 1,
    short: /اختصري|باختصار|بالمختصر|الخلاصه بس/.test(q),
    noLoss: !/مع التخفيض/.test(q) && (/بدون ما ينقص|استثني النقص/.test(q) || !!(follow && prior.noLoss)),
    onlyNew: !/الكل حتي المسعر/.test(q) && (/غير المسعره فقط/.test(q) || !!(follow && prior.onlyNew)),
    compose: orders && /نص|رد للمتابعه|رساله/.test(q),
    compare: coach || /قارن|مقارنه|الفتره السابقه|الخطط الست/.test(q),
    deep: /تفاصيل|اعمق|فصلي|راجع(?:ي)?(?:هن|هم)|تاخر/.test(q),
    focus,
    category: follow ? prior.category : undefined,
    items: follow ? prior.items : undefined,
    step,
  };
}
const time = (at: string) =>
  new Date(at).toLocaleString("ar-SY", {
    timeZone: "Asia/Damascus",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const status = (s: string) => (s === "postponed" ? "مؤجّل" : s === "rejected" ? "مرفوض" : orderStatusLabel(s));
const reasons: Record<string, string> = {
  price: "الكابتن بانتظار تسعير",
  contact: "ما وصل ردّ من الزبونة",
  appointment: "راجعي الموعد",
  payment: "الدفعة بانتظار التأكيد",
};
export function orderResult(p: ReviewPlan, r: Report) {
  const entries = Object.entries(r.counts);
  if (
    r.days !== p.days ||
    !count(r.total) ||
    !count(r.previous) ||
    !Number.isFinite(Date.parse(r.at)) ||
    !Number.isFinite(Date.parse(r.from)) ||
    !entries.every(([, n]) => count(n)) ||
    entries.reduce((s, [, n]) => s + n, 0) !== r.total ||
    r.highlights.length !== Math.min(r.total, 5) ||
    new Set(r.highlights.map((h) => h.id)).size !== r.highlights.length ||
    r.highlights.some(
      (h) =>
        !h.id ||
        !count(h.order_no) ||
        !Object.hasOwn(r.counts, h.status) ||
        !(Date.parse(h.created_at) >= Date.parse(r.from) && Date.parse(h.created_at) <= Date.parse(r.at)),
    )
  )
    throw Error("invalid_report");
  const period = p.days === 1 ? "اليوم" : "بآخر " + p.days + " يوم مع اليوم";
  const text =
    (r.total
      ? "عندك " +
        r.total +
        " طلب مسجّل " +
        period +
        ".\n" +
        entries.map(([key, n]) => n + " · " + status(key)).join(" · ")
      : "ما عندك طلبات مسجّلة " + period + ".") +
    (p.compare
      ? "\nبالفترة السابقة الكاملة (" + p.days + " يوم) كان عندك " + r.previous + " طلب. اليوم لسه ما خلص."
      : "");
  const cards = r.highlights.slice(0, p.short ? 0 : p.deep ? 5 : 3).map((h) => ({
    title: "طلب " + h.order_no + " · " + status(h.status),
    detail: [h.reason && reasons[h.reason], "سُجّل " + time(h.created_at)].filter(Boolean).join(" · "),
    order: h.id,
  }));
  return {
    text: p.coach ? text + "\n\n" + salesDay(r, p.short) : text,
    cards,
    source: "طلباتي · الحالة عند " + time(r.at) + " بتوقيت دمشق",
    refs: cards.map((c) => c.order),
  };
}
export function eventResult(events: OrderEvent[]) {
  const valid = events
    .filter((e) => Number.isFinite(Date.parse(e.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return valid.slice(0, 5).map((e) => ({ title: status(e.status), detail: time(e.at) }));
}
export function pricingResult(
  p: ReviewPlan,
  d: Snapshot,
  index: ReadonlyMap<string, Product>,
  hidden: boolean,
) {
  decode(d);
  const units = Array.from(index.values()).filter(
    (row) =>
      (!p.category || row.category_id === p.category) &&
      (!p.items || p.items.includes(row.id)) &&
      sellable(row) &&
      (!p.onlyNew || !Object.hasOwn(d.prefs, row.id)),
  );
  const movable = units.filter((row) => eligible(row) && !d.prefs[row.id]?.[1]);
  const pick = recommend(d.book, p.goal, movable, p.step);
  const source = "التسعير · نسخة " + d.book.revision + " · المعرض المحمّل · " + time(new Date().toISOString());
  if (!pick) {
    const summary = "ما لقيت خيارات متاحة للتعديل ضمن هالنطاق. المثبّت والعروض بيضلّوا متل ما هنن.";
    return {
      text: summary,
      stats: [],
      cards: [],
      source,
    };
  }
  const params = {
    choice: pick.choice,
    step: p.step,
    policy: ruleSet(d, units),
    allow: new Set<string>(),
    avoidLoss: p.noLoss,
    decision: "keep" as const,
    op: "plan" as const,
  };
  const { counts: c, rows, flagged, apply } = impact(units, d, params);
  const label = (v: typeof pick.choice) =>
    v.plan.name + " · " + (v.method === "percent" ? "نسبة" : "مبلغ ثابت");
  const info = [
    "لهدف «" +
      ["سعر تنافسي", "توازن بين السعر والربح", "ربح أعلى للقطعة"][p.goal] +
      "» بقترح " +
      label(pick.choice) +
      ".",
    (p.onlyNew ? "غير المسعّرة فقط" : p.category || p.items ? "الخيارات المحدّدة" : "كل الخيارات المتاحة") +
      (p.step ? " · تقريب إلى " + p.step : " · بلا تقريب"),
    "بيتغيّر " + apply.length + " خيار.",
    flagged ? "راجعي تنبيهات السعر على " + flagged + " خيار." : "",
    "معاينة فقط. ما حفظت أي تغيير.",
  ];
  const text = info.filter(Boolean).join("\n");
  const stats = [
    { label: "تسعير جديد", value: c.new },
    { label: "بلا تغيير", value: c.same },
    { label: "زيادة الربح", value: c.up },
    { label: "انخفاض الربح", value: c.down },
    { label: "مثبّت", value: c.locked },
    { label: "عروض", value: c.offer },
    ...(c.invalid ? [{ label: "خارج الحدود", value: c.invalid }] : []),
    ...(p.noLoss ? [{ label: "استثناء النقص", value: c.avoided }] : []),
  ];
  const byId = new Map(rows.map((row) => [row.p.id, row]));
  const preview = rows
    .filter(
      (l) => l.group !== "locked" && l.group !== "avoided" && l.group !== "offer" && l.group !== "invalid",
    )
    .map((l) => l.p);
  const cards: ReviewCard[] = hidden
    ? []
    : samples(preview, pick.choice).map((row) => {
        const line = byId.get(row.id)!;
        return {
          title: row.name,
          amount: line.group === "avoided" ? undefined : formatMoney(line.q!.sale),
          detail:
            "الشركة " +
            formatMoney(row.price) +
            " · الربح السابق " +
            (line.prev === null ? "غير محفوظ" : formatMoney(line.prev)) +
            (line.group === "avoided"
              ? " · مستثنى من التخفيض"
              : "\nالربح المقترح " + formatMoney(line.amount!) + (line.q?.capped ? " · عند السقف" : "")),
        };
      });
  if (p.compare || p.deep)
    for (const choice of plans(d.book)) {
      const { counts, apply } = impact(units, d, { ...params, choice });
      cards.push({
        title: label(choice),
        detail:
          "تغيير " +
          apply.length +
          " · زيادة " +
          counts.up +
          " · انخفاض " +
          counts.down +
          " · جديد " +
          counts.new,
      });
    }
  const proposal =
    hidden || !apply.length
      ? undefined
      : {
          revision: d.book.revision,
          guidance: d.guidance.revision,
          method: pick.choice.method,
          slot: pick.choice.slot,
          step: p.step,
          noLoss: p.noLoss,
          onlyNew: p.onlyNew,
          ids: units.filter(eligible).map((u) => u.id),
        };
  return { text, stats, cards: p.short ? [] : cards, source, proposal };
}
export function reviewedArticle(
  articles: Board["articles"],
  topic: string | undefined,
  query: string,
  now = Date.now(),
) {
  const tokens = normalize(query)
    .split(" ")
    .filter((w) => w.length >= 3);
  return articles
    .filter((a) => a.topic === topic && Date.parse(a.until) > now && a.source && a.text)
    .map((a) => ({ a, score: tokens.filter((w) => normalize(a.text).includes(w)).length }))
    .sort((a, b) => b.score - a.score || b.a.version - a.a.version)[0]?.a;
}
