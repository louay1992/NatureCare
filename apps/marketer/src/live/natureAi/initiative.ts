import { cents, type Product } from "../model.ts";
import { sellable } from "./followup.ts";
import { liveOffer } from "../storefront/offers.ts";
import { normalize } from "./message.ts";
import { formatMoney } from "../../design/format.ts";
import { goalAmount } from "../goals/model.ts";

export const levels = { quiet: "هادئة", balanced: "متوازنة", active: "نشيطة", manual: "عند الطلب" };
export const families = { order: "متابعة الطلب", price: "حماية الربح", goal: "أهدافي", offer: "العروض" };
export type Level = keyof typeof levels;
type Family = keyof typeof families;
type Base = { id: string; tag: string };
export type Trigger = Base &
  (
    | { kind: "order"; no: number; at: string }
    | {
        kind: "price" | "offer";
        price: number;
        base: number;
        cap: number;
        profit: number;
        locked: boolean;
        end: string | null;
      }
    | {
        kind: "goal";
        metric: "profit" | "orders";
        confirmed: number;
        pending: number;
        before: number | null;
        target: number;
        days: number;
        primary: boolean;
        end: string;
      }
  );
export type Feed = {
  level: Level;
  night: boolean;
  revision: number;
  muted: Family[];
  events: Trigger[];
  until: string;
  at: string;
  sleeping: boolean;
  report?: { confirmed: number; delivered: number; waiting: number };
};
export type Action = "report" | "home" | "settings" | "desk" | "configure" | "verify" | "later" | "dismiss";
export type Step = {
  event: Trigger;
  title: string;
  why: string;
  next: string;
  details: string;
  message?: string;
  rank: number;
};
const valid = (v: number) => Number.isFinite(v) && v >= 0;
export function pricingChange(base: number, amount: number, price: number, cap: number) {
  if (![base, amount, price, cap].every(valid) || !base || !price || price === base) return;
  const old = cents(base + amount),
    margin = cents(old - price);
  return {
    old,
    margin,
    keepPrice: margin >= 0 && margin <= cap,
    keepMargin: amount <= cap ? cents(price + amount) : null,
  };
}
export function stepFor(t: Trigger, products: ReadonlyMap<string, Product>, now: number): Step | undefined {
  if (!t?.id || !t.tag) return;
  if (t.kind === "order") {
    if (!Number.isSafeInteger(t.no) || !Number.isFinite(Date.parse(t.at))) return;
    return {
      event: t,
      rank: 0,
      title: "الطلب " + t.no + " بحاجة لمتابعتك",
      why: "ما ردّت الزبونة، وفي متابعة مفتوحة بإيدك.",
      next: "راجعي الرسالة",
      details:
        "من " +
        new Date(t.at).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" }) +
        " · سجّلي نتيجة التواصل من الطلب بعد ما تردّ عليكِ. فتح واتساب ما بيسكّر المهمة.",
      message: "مرحبا، عم تابع معك طلبك من ناتشر كير. بأي وقت بيناسبك يرجع يتصل فيكي فريق التوصيل؟",
    };
  }
  if (t.kind === "goal") {
    if (
      !["profit", "orders"].includes(t.metric) ||
      ![t.confirmed, t.pending, t.target].every(valid) ||
      !t.target ||
      !(t.days > 0) ||
      Date.parse(t.end + "T21:00:00Z") <= now ||
      !Number.isFinite(Date.parse(t.end))
    )
      return;
    const left = cents(Math.max(0, t.target - t.confirmed)),
      done = left === 0;
    const show = (v: number) => (t.metric === "orders" && v === 2 ? "طلبين" : goalAmount(t, v));
    const old = t.before != null && valid(t.before) && t.before !== t.confirmed ? t.before : null;
    const delta =
      old == null
        ? ""
        : (t.confirmed < old ? "نزل المؤكّد من " : "زاد المؤكّد من ") +
          show(old) +
          " إلى " +
          show(t.confirmed) +
          ". ";
    const gap = cents(left - t.pending);
    const timing =
      t.days === 1
        ? "اليوم آخر يوم. قبل أي عرض تأكّدي إنّ التسليم بيلحق المهلة."
        : "باقي " + t.days + " أيام. تأكّدي من مهلة التوصيل قبل الوعد.";
    const tip =
      gap <= 0
        ? "المعلّق ممكن يكفي إذا تأكّد بالمهلة. ابدئي بالمتابعات المفتوحة قبل حملة جديدة."
        : "حتى لو تأكّد المعلّق، بيبقى " +
          show(gap) +
          ". جرّبي ستوري «بدّك هدية ضمن ميزانيتك؟ خبريني شو المناسبة ومنشوف خيارات مع التوصيل».";
    return {
      event: t,
      rank: done ? 8 : old !== null ? 2 : t.primary ? 3 : 4,
      title: done ? "وصلتي لهدفك، يعطيكي العافية!" : "باقيلك " + show(left) + " على هدفك",
      why:
        delta +
        "المؤكّد " +
        show(t.confirmed) +
        " من " +
        show(t.target) +
        "، والمعلّق " +
        show(t.pending) +
        " لحاله.",
      next: done ? "راجعي النتيجة" : "خطة اليوم",
      details: done ? "اكتمل الشرط. أي مكافأة بتظهر بعد تأكيد إصدارها." : timing + " " + tip,
    };
  }
  const p = products.get(t.id);
  if (!p || p.price !== t.price || p.max_profit !== t.cap || typeof t.locked !== "boolean") return;
  const change = pricingChange(t.base, t.profit, t.price, t.cap);
  if (!change) return;
  if (t.kind === "offer") {
    if (!p.offer || !t.end || Date.parse(t.end) <= now || !Number.isFinite(Date.parse(t.end))) return;
    return {
      event: t,
      rank: 6,
      title: "راجعي عرض " + p.name,
      why:
        "تغيّر سعر نفس الخيار. العرض بينتهي " +
        new Date(t.end).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" }) +
        "، راجعي الكمية والمنطقة.",
      details:
        "قارني المجموع بعد التوصيل مع ميزانية الزبونة. لا تستخدمي عرضاً قديماً، وتأكدي من إذنها قبل أي متابعة.",
      next: "تفاصيل العرض",
    };
  }
  if (t.kind !== "price" || p.offer) return;
  const { old, margin, keepPrice, keepMargin } = change;
  const current =
    keepMargin === null
      ? "الربح المحفوظ بيتجاوز السقف الحالي. افتحي التسعير."
      : "لحفظ ربح " + formatMoney(t.profit) + " بيصير البيع بـ" + formatMoney(keepMargin) + ".";
  return {
    event: t,
    rank: 1,
    title: (t.locked ? "راجعي التصميم قبل المشاركة" : "سعر الشركة تغيّر") + " · " + p.name,
    why:
      "من " +
      formatMoney(t.base) +
      " إلى " +
      formatMoney(t.price) +
      ". " +
      (t.locked
        ? "ربحك مثبّت وما غيّرناه."
        : keepPrice
          ? "إذا بعتي بالسعر السابق " + formatMoney(old) + "، الربح بيصير " + formatMoney(margin) + "."
          : "السعر السابق خارج المجال المسموح."),
    next: "قارني السعرين",
    details:
      current +
      " للقطعة قبل الأجرة وأي حسم على السلّة. راجعي أي تصميم فيه السعر السابق " +
      formatMoney(old) +
      " قبل المشاركة. ما حفظنا أي تغيير.",
  };
}
export function prioritiesFor(
  feed: Feed,
  products: ReadonlyMap<string, Product>,
  now: number,
  home = false,
  offset = 0,
) {
  if (
    !feed ||
    !Object.hasOwn(levels, feed.level) ||
    !(Date.parse(feed.until) > now) ||
    !Array.isArray(feed.events) ||
    !Array.isArray(feed.muted)
  )
    return [];
  if (home && (feed.sleeping || feed.level === "manual")) return [];
  const seen = new Set<string>();
  const steps: Step[] = [];
  for (const t of feed.events) {
    if (!t || feed.muted.includes(t.kind) || seen.has(t.tag)) continue;
    const step = stepFor(t, products, now);
    if (
      !step ||
      (home &&
        ((feed.level === "quiet" && step.rank > 0) ||
          (feed.level === "balanced" && step.rank > 4) ||
          step.rank === 8))
    )
      continue;
    steps.push(step);
    seen.add(t.tag);
  }
  return steps.sort((a, b) => a.rank - b.rank).slice(home ? 0 : offset, home ? 1 : offset + 3);
}
// Only opaque event versions and deadlines belong on the device. A server
// revision change produces a new tag. A repeat never extends the original hour.
export type SeenDay = { tag: string; until: number };
export function displayDay(saved: unknown, tag: string, now: number, expires: number) {
  const recent: SeenDay[] = Array.isArray(saved)
    ? saved
        .filter(
          (t) =>
            t &&
            typeof t.tag === "string" &&
            Number.isFinite(t.until) &&
            t.until > now &&
            t.until <= expires &&
            t.until <= now + 3600000,
        )
        .slice(-23)
        .map(({ tag, until }) => ({ tag, until }))
    : [];
  const compact = recent.some((t) => t.tag === tag);
  if (!compact) recent.push({ tag, until: Math.min(expires, now + 3600000) });
  return { compact, recent };
}

// Within the active period, the next quiet boundary is 21:00 Damascus.
// Server time is authoritative for the local day; the device may be travelling.
export function displayDuration(feed: Feed, event: Trigger, now: number) {
  const at = Date.parse(feed.at);
  if (!Number.isFinite(at) || feed.sleeping || feed.level === "manual") return 0;
  let end = Math.min(now + 120000, Date.parse(feed.until));
  if (event.kind === "offer" && event.end) end = Math.min(end, Date.parse(event.end));
  if (event.kind === "goal") end = Math.min(end, Date.parse(event.end + "T21:00:00Z"));
  if (feed.night) {
    const local = new Date(at + 3 * 3600000);
    if (local.getUTCHours() < 8 || local.getUTCHours() >= 21) return 0;
    end = Math.min(end, local.setUTCHours(21, 0, 0, 0) - 3 * 3600000);
  }
  return Number.isFinite(end) ? Math.max(0, end - now) : 0;
}
export function sameStep(t: Trigger, feed: Feed, revision: number) {
  return (
    feed.revision === revision &&
    feed.events.some((e) => e.tag === t.tag && e.id === t.id && e.kind === t.kind)
  );
}
export function destination(raw: string) {
  const q = normalize(raw);
  if (!q) return;
  const order = q.match(/(?:طلب(?:ي|يه)?|رقم)\s*(\d{1,12})(?:\s|$)/);
  if (order) return { ref: Number(order[1]) } as const;
  if (/ارباح|ربح/.test(q)) return "gain";
  if (/هدف|اهداف|تحدي/.test(q)) return "goal";
  if (/طلب|توصيل/.test(q)) return "orders";
  if (/مخزون|توفر|توافر/.test(q)) return "watches";
  if (/سعر|تسعير/.test(q)) return "pricing";
  if (/اعلان|تمويل/.test(q)) return "ads";
  if (/زبون/.test(q)) return "contacts";
  if (/اشعار|متابع/.test(q)) return "actions";
  if (/مكافا|قسيم|نقاط/.test(q)) return "plus";
  if (/رصيد|محفظ/.test(q)) return "wallet";
  if (/منتج|معرض|كتالوج/.test(q)) return "products";
  return "unknown";
}
export function fundingDecision(
  net: number,
  keep: number,
  estimate: number,
  capacity: "ready" | "busy" | "unknown",
) {
  if (![net, keep, estimate].every(valid) || estimate === 0 || capacity === "unknown")
    return "بيانات التغطية أو التكاليف ناقصة. جرّبي محتوى مجاني.";
  if (capacity === "busy") return "التغطية ما بتكفي الطلب المتوقّع مع الحملات الحالية. أجّلي التمويل.";
  const limit = cents(net - keep);
  return limit <= 0 || estimate > limit
    ? "التمويل ما بيحافظ على الربح المطلوب. جرّبي ريل مجاني."
    : "الحدّ النظري للتكلفة لكل طلب مسلّم " +
        formatMoney(limit) +
        "، والباقي المتوقّع " +
        formatMoney(cents(net - estimate)) +
        ". هاد تقدير، راجعي الشروط قبل القرار.";
}
// No individual scores or inferred reasons for a seller's inactivity.
export function teamFocus(g: {
  members: number;
  active: number;
  orders: number;
  late: number;
  newcomers: number;
}) {
  if (g.members < 5) return;
  if (g.late > 0)
    return {
      lesson:
        "أول دقيقتين لنتأكّد إنّ مسار التوصيل شغّال. بعدها منجرّب رسالة واحدة لتأكيد الوقت، ومنختم بتسجيل نتيجة الاتصال. إذا العطل عام منبلّغ الدعم ومنوقّف التمرين.",
      invite:
        "نتدرّب سوا على متابعة طلب تعذّر تسليمه؟ حضّروا مثال بلا اسم أو رقم، ومنجرّب سؤال عن الموعد الأنسب.",
      measure:
        "نقطة البداية " + g.late + " بانتظار رد. راجعي المتابعات المفتوحة مع عدد الطلبات المسجّلة بنفس المدّة.",
    };
  if (g.newcomers > 0)
    return {
      lesson: "منختار منتج متاح، منجرّب عرض واحد شامل التوصيل، وبعدها منمشي بمسودة أول طلب من دون تأكيده.",
      invite:
        "يا أهلاً بالجديدات. مين بتحب نتمرّن على أول طلب؟ منبلّش بسؤال عن المنطقة والميزانية ومنراجع الإجمالي سوا.",
      measure:
        "حالياً " +
        g.active +
        " من " +
        g.members +
        " سجّلوا طلبات. هاد مؤشر لكامل الفريق، ما بيحدّد تجربة كل جديدة.",
    };
  return {
    lesson: g.orders
      ? "منجرّب ردّين على اعتراض السعر. منختم بعرض فيه خيار واحد والتكلفة كاملة."
      : "نتأكّد أول شي إنّ استقبال الطلبات مفتوح. إذا في عطل منرفعه للدعم، وإذا المسار سليم منجرّب أول عرض.",
    invite: "خلّينا نجرّب عرض مناسب للميزانية. كل وحدة بتحب تشارك تختار منتج متاح ونراجع سعره مع التوصيل.",
    measure: "سجّل الفريق " + g.orders + " طلب. قارني المسجّل والمسلّم كل واحد لحاله.",
  };
}
// Catalogue rank is a signal for an editorial idea only. Neither a regional
// stock promise nor a reason to run a paid campaign.
export function sellingIdea(products: ReadonlyMap<string, Product>, now: number) {
  let best: Product | undefined,
    score = Infinity;
  for (const p of products.values()) {
    if (!sellable(p, now) || !p.name?.trim()) continue;
    const rank =
      Number.isSafeInteger(p.popular_rank) && (p.popular_rank ?? 0) > 0 ? p.popular_rank! : Infinity;
    const value = liveOffer(p, now) ? 0 : rank;
    if (value < score) {
      best = p;
      score = value;
    }
  }
  if (!best) return;
  return {
    id: best.id,
    name: best.name,
    why:
      score === 0
        ? "عليه عرض ظاهر بالمعرض. تأكّدي من مدّته وحدّ الكمية."
        : "من الأكثر طلباً بحسب ترتيب المعرض. هاد ترتيب عام، وممكن منطقتك تختلف.",
    story: "فكرة لستوري «عم تفكّري بـ" + best.name + "؟ خبريني منطقتك وبراجعلك الخيارات والكلفة مع التوصيل».",
  };
}
