// What the home's hero stage shows (owner's brief, 8 December 2026): every panel's content computed from what the app
// already has (her orders, the catalogue, her wallet, her points), apart from its drawing so it can be tested. A panel
// with nothing true to say is left out rather than drawn empty: no invented zero, no placeholder.
import type { Catalog, Order, Product } from "../model.ts";
import type { Programme, Goal, GoalVoucher } from "../programme.ts";
import type { WalletStatement } from "./walletRecords.ts";
import { deliveredProfit } from "./orderHistory.ts";
import { arrivalsOnly } from "./catalogue.ts";
import { liveOffer } from "./offers.ts";
import { isDaily } from "./dealOffers.ts";
import { daysCount, deliveredCount, ordersCount } from "../goals/model.ts";

const DAY = 86_400_000;
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Damascus", hour: "2-digit", hourCycle: "h23" });
/** The day in Damascus as YYYY-MM-DD. */
export function damascusDay(value: Date | number): string {
  const parts = new Map(calendar.formatToParts(new Date(value)).map(({ type, value: text }) => [type, text]));
  return [parts.get("year"), parts.get("month"), parts.get("day")].join("-");
}
const dayStart = (key: string) => Date.parse(key + "T00:00:00Z");
const when = (value?: string | null) => { const t = Date.parse(value ?? ""); return Number.isFinite(t) ? t : NaN; };

// ───────────── The welcome ─────────────
/** «صباح الخير» until noon in Damascus, «نهارك سعيد» in the afternoon, «مساء الخير» from six. */
export function greetingOf(now: number): string {
  const hour = Number(clock.format(new Date(now)));
  return hour >= 4 && hour < 12 ? "صباح الخير" : hour >= 12 && hour < 18 ? "نهارك سعيد" : "مساء الخير";
}
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "";

/** One true sentence about her day for the welcome, the most useful first. */
export function welcomeLine({ moving, cartCount, todayOrders }: { moving: number; cartCount: number; todayOrders: number }): string {
  if (moving > 0) return `${moving === 1 ? "طلب واحد" : moving === 2 ? "طلبان" : ordersCount(moving)} في الطريق إلى ${moving === 1 ? "زبونتك" : "زبوناتك"} الآن.`;
  if (cartCount > 0) return `سلتك فيها ${cartCount === 1 ? "منتج واحد" : cartCount === 2 ? "منتجان" : `${cartCount} ${cartCount <= 10 ? "منتجات" : "منتجاً"}`} بانتظار إكمال الطلب.`;
  if (todayOrders > 0) return `سجّلتِ اليوم ${ordersCount(todayOrders)}. استمري!`;
  return "جاهزة لطلب جديد؟ الكتالوج بانتظارك.";
}

// ───────────── Orders ─────────────
export const movingStatuses = ["new", "assigned", "in_delivery"];
export const followStatuses = ["no_answer", "closed", "other"];
export type OrderGroup = { key: "moving" | "follow" | "delivered" | "stopped"; label: string; count: number };
/** Her orders in four groups (on their way, waiting for her, delivered, cancelled or returned) and the latest two. */
export function ordersSummary(orders: Order[]) {
  const count = (statuses: string[]) => orders.filter((order) => statuses.includes(order.status)).length;
  const groups: OrderGroup[] = [
    { key: "moving", label: "في الطريق", count: count(movingStatuses) },
    { key: "follow", label: "تحتاج متابعة", count: count(followStatuses) },
    { key: "delivered", label: "مسلّمة", count: count(["delivered"]) },
    { key: "stopped", label: "ملغاة ومرتجعة", count: count(["cancelled", "returned"]) },
  ];
  const latest = [...orders].sort((a, b) => when(b.created_at) - when(a.created_at)).slice(0, 2);
  return { groups, latest, total: orders.length };
}

// ───────────── Sales, with today's figures merged in ─────────────
export type SalesDay = { key: string; orders: number; sales: number };
/** The last seven days of delivered sales (by delivery date in Damascus), the week before for comparison, and today's
 *  registered orders with their expected profit (the strip that sat under the old card, owner's decision). */
export function salesWeek(orders: Order[], now: number) {
  const today = damascusDay(now);
  const start = dayStart(today);
  const days: SalesDay[] = Array.from({ length: 7 }, (_, i) => ({ key: new Date(start - (6 - i) * DAY).toISOString().slice(0, 10), orders: 0, sales: 0 }));
  const byKey = new Map(days.map((day) => [day.key, day]));
  const weekStart = new Date(start - 6 * DAY).toISOString().slice(0, 10);
  const priorStart = new Date(start - 13 * DAY).toISOString().slice(0, 10);
  let prior = 0;
  for (const order of orders) {
    if (order.status !== "delivered") continue;
    const at = when(order.delivered_at ?? order.status_at);
    if (!Number.isFinite(at)) continue;
    const key = damascusDay(at);
    const amount = Math.max(0, (order.items_total ?? order.total - order.delivery_fee) - Number((order as { refunded_total?: number }).refunded_total ?? 0));
    const day = byKey.get(key);
    if (day) { day.orders += 1; day.sales += amount; }
    else if (key >= priorStart && key < weekStart) prior += amount;
  }
  const week = days.reduce((total, day) => total + day.sales, 0);
  const todays = orders.filter((order) => damascusDay(when(order.created_at) || 0) === today && Number.isFinite(when(order.created_at)));
  const todayProfit = todays.filter((order) => !["cancelled", "returned"].includes(order.status)).reduce((total, order) => total + deliveredProfit(order), 0);
  const change = prior > 0 ? Math.round(((week - prior) / prior) * 100) : null;
  return { days, week, prior, change, todayOrders: todays.length, todayProfit };
}
export const deliveredWords = (n: number) => deliveredCount(n);

// ───────────── The monthly goal ─────────────
/** How far the month's goal is, what is left, the days left in the month and where her pace leads by its end. */
export function goalPace(orders: Order[], goal: number, now: number) {
  const today = damascusDay(now);
  const month = today.slice(0, 7);
  const delivered = orders.filter((order) => order.status === "delivered" && damascusDay(when(order.delivered_at ?? order.status_at) || 0).startsWith(month)
    && Number.isFinite(when(order.delivered_at ?? order.status_at))).length;
  const [year, monthNo, dayNo] = today.split("-").map(Number);
  const length = new Date(Date.UTC(year, monthNo, 0)).getUTCDate();
  const daysLeft = length - dayNo;
  const forecast = Math.round((delivered / Math.max(1, dayNo)) * length);
  const share = goal > 0 ? delivered / goal : 0;
  return { delivered, goal, share, percent: Math.round(share * 100), remaining: Math.max(0, goal - delivered), daysLeft, forecast, reached: delivered >= goal };
}
export const daysWords = (n: number) => daysCount(n);

// ───────────── Points and rank ─────────────
/** Her club tier from her level points, the next one and the share of the way to it. */
export function tierProgress(programme: Pick<Programme, "tiers" | "level_points" | "available" | "expiring" | "next_expiry">) {
  const tiers = [...(programme.tiers ?? [])].sort((a, b) => a.threshold - b.threshold);
  const points = Number(programme.level_points ?? 0);
  const current = [...tiers].reverse().find((tier) => tier.threshold <= points) ?? null;
  const next = tiers.find((tier) => tier.threshold > points) ?? null;
  const from = current?.threshold ?? 0;
  const share = next ? Math.max(0, Math.min(1, (points - from) / Math.max(1, next.threshold - from))) : 1;
  return {
    available: Number(programme.available ?? 0), tier: current?.title ?? null, next: next?.title ?? null,
    toNext: next ? Math.max(0, next.threshold - points) : 0, share,
    expiring: Number(programme.expiring ?? 0), expiresAt: programme.next_expiry ?? null,
  };
}

// ───────────── The administration's goals and vouchers ─────────────
export type RewardFocus =
  | { kind: "claim"; goal: Goal }
  | { kind: "goal"; goal: Goal; share: number; daysLeft: number }
  | { kind: "voucher"; voucher: GoalVoucher; daysLeft: number };
/** The reward closest to her: one ready to collect, else the running goal nearest its target, else a voucher. */
export function rewardFocus(programme: Pick<Programme, "goals" | "vouchers"> | null | undefined, now: number): RewardFocus | null {
  if (!programme) return null;
  const running = (programme.goals ?? []).filter((goal) => goal.winner_available !== false && (when(goal.ends_at) > now || goal.progress >= goal.target));
  const ready = running.find((goal) => goal.target > 0 && goal.progress >= goal.target && !goal.claim_id && goal.eligible !== false && (!!goal.prize || !goal.voucher_kind));
  if (ready) return { kind: "claim", goal: ready };
  const open = running.filter((goal) => goal.target > 0 && goal.progress < goal.target && when(goal.ends_at) > now)
    .map((goal) => ({ goal, share: goal.progress / goal.target }))
    .sort((a, b) => b.share - a.share)[0];
  if (open) return { kind: "goal", goal: open.goal, share: open.share, daysLeft: Math.max(0, Math.ceil((when(open.goal.ends_at) - now) / DAY)) };
  const voucher = (programme.vouchers ?? []).filter((item) => item.status === "active" && when(item.expires_at) > now)
    .sort((a, b) => when(a.expires_at) - when(b.expires_at))[0];
  if (voucher) return { kind: "voucher", voucher, daysLeft: Math.max(0, Math.ceil((when(voucher.expires_at) - now) / DAY)) };
  return null;
}

// ───────────── Point campaigns, offers, arrivals ─────────────
/** The point campaign ending soonest on a product of the catalogue. */
export function campaignFocus(catalog: Catalog, now: number) {
  let best: { product: Product; title: string; extra: number; endsAt: number } | null = null;
  for (const product of catalog.products) {
    for (const campaign of product.point_campaigns ?? []) {
      const end = when(campaign.ends_at);
      if (!(end > now) || !(campaign.extra_points > 0)) continue;
      if (!best || end < best.endsAt) best = { product, title: campaign.title, extra: campaign.extra_points, endsAt: end };
    }
  }
  return best;
}

/** The offer to show: today's 24-hour offer first, else the discount ending soonest. */
export function dealFocus(catalog: Catalog, now: number) {
  const offered = catalog.products.map((product) => ({ product, live: liveOffer(product, now) })).filter((item) => !!item.live);
  if (!offered.length) return null;
  const daily = offered.find((item) => isDaily(item.product));
  const pick = daily ?? [...offered].sort((a, b) => (when(a.live?.offer.ends_at) || Infinity) - (when(b.live?.offer.ends_at) || Infinity))[0];
  const live = pick.live!;
  const regular = Number(live.regular ?? pick.product.regular_price ?? 0);
  const percent = regular > pick.product.price ? Math.round((1 - pick.product.price / regular) * 100) : null;
  const end = when(live.offer.ends_at);
  return { product: pick.product, title: live.offer.title || pick.product.name, daily: !!daily, endsAt: Number.isFinite(end) ? end : null, percent, count: offered.length };
}

/** Products first published lately («وصل حديثاً»), up to three. */
export const arrivals = (catalog: Catalog) => arrivalsOnly(catalog).products.slice(0, 3);

// ───────────── Wallet ─────────────
export type PickupFocus = { state: "pending" | "paid" | "rejected"; amount: number; at: number };
/** Her latest withdrawal worth showing: one still under review, or one decided in the last three days. */
export function pickupFocus(wallet: Pick<WalletStatement, "withdrawals"> | null | undefined, now: number): PickupFocus | null {
  const rows = [...(wallet?.withdrawals ?? [])].sort((a, b) => when(b.requested_at) - when(a.requested_at));
  const pending = rows.find((row) => row.status === "pending");
  if (pending) return { state: "pending", amount: Number(pending.amount), at: when(pending.requested_at) };
  const decided = rows.find((row) => (row.status === "paid" || row.status === "rejected") && now - when(row.decided_at ?? row.requested_at) < 3 * DAY);
  return decided ? { state: decided.status as "paid" | "rejected", amount: Number(decided.amount), at: when(decided.decided_at ?? decided.requested_at) } : null;
}

// ───────────── What sells, who to call ─────────────
/** Her most sold product this month (pieces on orders not cancelled or returned), with its catalogue entry. */
export function bestSeller(orders: Order[], catalog: Catalog, now: number) {
  const month = damascusDay(now).slice(0, 7);
  const pieces = new Map<string, number>();
  for (const order of orders) {
    if (["cancelled", "returned"].includes(order.status) || !damascusDay(when(order.created_at) || 0).startsWith(month)) continue;
    for (const item of order.items) {
      if (!item.product_id) continue;
      pieces.set(item.product_id, (pieces.get(item.product_id) ?? 0) + item.qty - Number(item.returned_qty ?? 0));
    }
  }
  const ranked = [...pieces].filter(([id, qty]) => qty > 0 && catalog.products.some((product) => product.id === id)).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [id, qty] = ranked[0];
  return { product: catalog.products.find((product) => product.id === id)!, pieces: qty, orders: orders.filter((o) => o.items.some((item) => item.product_id === id) && !["cancelled", "returned"].includes(o.status)).length };
}

/** A customer whose delivered order is 25 to 45 days old with nothing newer: time to offer the same again. */
export function repeatCandidate(orders: Order[], now: number) {
  const latestByPhone = new Map<string, number>();
  for (const order of orders) {
    const at = when(order.created_at);
    if (Number.isFinite(at)) latestByPhone.set(order.customer_phone, Math.max(latestByPhone.get(order.customer_phone) ?? 0, at));
  }
  const candidates = orders.filter((order) => {
    if (order.status !== "delivered") return false;
    const delivered = when(order.delivered_at ?? order.status_at);
    const age = (now - delivered) / DAY;
    return age >= 25 && age <= 45 && (latestByPhone.get(order.customer_phone) ?? 0) <= when(order.created_at);
  }).sort((a, b) => Math.abs((now - when(a.delivered_at)) / DAY - 30) - Math.abs((now - when(b.delivered_at)) / DAY - 30));
  const order = candidates[0];
  if (!order) return null;
  return { order, days: Math.round((now - when(order.delivered_at ?? order.status_at)) / DAY), product: order.items[0]?.name ?? "" };
}

// ───────────── Countdowns ─────────────
/** «02:14:09» under a day, «3 أيام» beyond. */
export function countdown(endsAt: number, now: number): string {
  const left = Math.max(0, endsAt - now);
  if (left >= DAY) return daysCount(Math.floor(left / DAY));
  const s = Math.floor(left / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

// ───────────── The order of the panels ─────────────
/** Panels that carry something happening now move ahead of the rest when she keeps «الأهم أولاً» on; the others keep
 *  the order she chose. Never ahead of the welcome. */
export function stageOrder<T extends { key: string; urgent: boolean }>(panels: T[], smart: boolean): T[] {
  if (!smart) return panels;
  return [...panels.filter((panel) => panel.urgent), ...panels.filter((panel) => !panel.urgent)];
}
