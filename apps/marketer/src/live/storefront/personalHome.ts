import type { Order } from "../model.ts";

// The panels she may show on the home's hero stage (owner's brief, 8 December 2026). The server keeps her choice and
// its order (marketer_home_preferences; the list matches its check), and whether panels with something happening now
// come first («الأهم أولاً», `smart`). A panel with nothing true to say stays hidden even when chosen.
export const homeCardTitles = {
  tracking: "متابعة التوصيل المباشرة",
  orders: "آخر طلباتي",
  sales: "مبيعاتي",
  goal: "هدفي الشهري",
  balance: "رصيدي المالي",
  points: "نقاطي ورتبتي",
  rewards: "مكافآت الإدارة",
  campaigns: "حملات النقاط",
  deals: "عروض اليوم",
  pickup: "طلب القبض",
  bestseller: "الأكثر مبيعاً عندي",
  repeat: "تذكير إعادة الطلب",
  occasion: "المناسبات",
  invest: "استثماري",
  arrivals: "وصل حديثاً",
} as const;
export type PersonalCard = keyof typeof homeCardTitles;
export const personalCards = Object.keys(homeCardTitles) as PersonalCard[];
/** One line under each panel's name in «تخصيص بطاقات الرئيسية». */
export const homeCardHints: Record<PersonalCard, string> = {
  tracking: "طلبك في الطريق، مرحلة بمرحلة",
  orders: "طلباتك حسب حالتها وآخر طلبين",
  sales: "طلبات اليوم وربحه، ومبيعات الأسبوع",
  goal: "حلقة التقدّم والأيام المتبقية وتوقّع آخر الشهر",
  balance: "المتاح والمحجوز للقبض والمتوقّع",
  points: "رصيد النقاط والطريق إلى الرتبة التالية",
  rewards: "أهداف الإدارة والقسائم والمكافأة الجاهزة",
  campaigns: "نقاط إضافية على منتج حتى موعد محدد",
  deals: "عرض الـ 24 ساعة والخصومات بعدّاد حي",
  pickup: "حالة طلب القبض حتى الصرف",
  bestseller: "منتجك الأول هذا الشهر مع مشاركته",
  repeat: "زبونة حان موعد طلبها التالي",
  occasion: "تهنئة المناسبة الحالية",
  invest: "قيمة محفظة استثماراتك وأرباحها",
  arrivals: "منتجات نُشرت حديثاً في الكتالوج",
};
export type HomeLayout = { cards: PersonalCard[]; goal: number | null; smart: boolean };
/** Every panel but the monthly goal, which needs her target first. */
export const defaultHomeLayout: HomeLayout = { cards: personalCards.filter((card) => card !== "goal"), goal: null, smart: true };

export function decodeHomeLayout(input: unknown): HomeLayout {
  if (typeof input !== "object" || input === null) return defaultHomeLayout;
  const data = input as Partial<HomeLayout>;
  const cards = Array.isArray(data.cards) ? [...new Set(data.cards.filter((key) => personalCards.includes(key)))] : [];
  const goal = data.goal;
  return {
    cards, goal: typeof goal === "number" && Number.isInteger(goal) && goal >= 1 && goal <= 10000 ? goal : null,
    smart: data.smart !== false,
  };
}

const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" });
function damascusDay(value: Date) {
  const parts = new Map(calendar.formatToParts(value).map(({ type, value: text }) => [type, text]));
  return [parts.get("year"), parts.get("month"), parts.get("day")].join("-");
}

export type SalesDay = { key: string; orders: number; sales: number };
export function deliveredSales(orders: Order[], now = new Date()) {
  const today = damascusDay(now);
  const month = today.slice(0, 7);
  const midnightUtc = Date.parse(today + "T00:00:00Z");
  const days: SalesDay[] = Array.from({ length: 7 }, (_, index) => ({
    key: new Date(midnightUtc - (6 - index) * 86_400_000).toISOString().slice(0, 10),
    orders: 0,
    sales: 0,
  }));
  const byDate = new Map(days.map((day) => [day.key, day]));
  let deliveredThisMonth = 0;
  for (const order of orders) {
    if (order.status !== "delivered") continue;
    const when = Date.parse(order.delivered_at ?? order.status_at ?? "");
    if (!Number.isFinite(when)) continue;
    const key = damascusDay(new Date(when));
    if (key <= today && key.startsWith(month)) deliveredThisMonth += 1;
    const day = byDate.get(key);
    if (day) {
      day.orders += 1;
      day.sales += Math.max(0, (order.items_total ?? order.total - order.delivery_fee) - Number(order.refunded_total ?? 0));
    }
  }
  return { days, deliveredThisMonth };
}
