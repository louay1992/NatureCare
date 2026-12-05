import type { Order } from "../model.ts";

export const homeCardTitles = {
  tracking: "متابعة التوصيل المباشرة",
  orders: "آخر طلباتي",
  sales: "المبيعات اليومية",
  goal: "هدفي الشهري",
  balance: "رصيدي المالي",
} as const;
export type PersonalCard = keyof typeof homeCardTitles;
export const personalCards = Object.keys(homeCardTitles) as PersonalCard[];
export type HomeLayout = { cards: PersonalCard[]; goal: number | null };
export const defaultHomeLayout: HomeLayout = { cards: ["tracking"], goal: null };

export function decodeHomeLayout(input: unknown): HomeLayout {
  if (typeof input !== "object" || input === null) return defaultHomeLayout;
  const data = input as Partial<HomeLayout>;
  const cards = Array.isArray(data.cards) ? [...new Set(data.cards.filter((key) => personalCards.includes(key)))] : [];
  const goal = data.goal;
  return { cards, goal: typeof goal === "number" && Number.isInteger(goal) && goal >= 1 && goal <= 10000 ? goal : null };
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
