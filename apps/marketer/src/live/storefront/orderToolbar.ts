// «طلباتي»: the words of the compact top section (owner's request, 6 December 2026). One toolbar row holds the search and
// the filters button; the summary at the top of the list says how many orders show and how they are sorted; each active
// filter is a chip that removes itself. The sort is how the list reads, not a filter: it never counts on the button.
import { formatDay } from "../../design/format.ts";
import { recentDays } from "./calendar.ts";
import { fold } from "./catalogue.ts";
import { defaultOrderFilters, orderDate, orderSortLabels, type OrderFilters, type OrderSort } from "./orderHistory.ts";

/** `spoken` names what the × does, `edit` what the chip's name does (it opens the sheet on that filter). */
export type OrderFilterChip = { key: "area" | "dates"; label: string; spoken: string; edit: string };

const day = (key: string) => key.replaceAll("-", "/");

function datesLabel(from: string, until: string, now: Date) {
  const today = recentDays(1, now), week = recentDays(7, now);
  if (from === today.from && until === today.until) return "اليوم";
  if (from === week.from && until === week.until) return "آخر 7 أيام";
  if (from && until) return from === until ? day(from) : `${day(from)} – ${day(until)}`;
  return from ? `من ${day(from)}` : `حتى ${day(until)}`;
}

/** The applied filters as chips, in the sheet's order: the area, then the dates. */
export function activeOrderFilters(filters: OrderFilters, regions: readonly (readonly [string, string])[], now: Date = new Date()): OrderFilterChip[] {
  const chips: OrderFilterChip[] = [];
  if (filters.area) {
    const label = regions.find(([id]) => id === filters.area)?.[1] ?? "منطقة محفوظة";
    chips.push({ key: "area", label, spoken: `إزالة فلتر المنطقة: ${label}`, edit: `تعديل فلتر المنطقة: ${label}` });
  }
  if (filters.from || filters.until) {
    const label = datesLabel(filters.from, filters.until, now);
    chips.push({ key: "dates", label, spoken: `إزالة فلتر التاريخ: ${label}`, edit: `تعديل فلتر التاريخ: ${label}` });
  }
  return chips;
}

/** One chip's filter gone («all»: every filter), the sort kept. */
export function clearOrderFilter(filters: OrderFilters, key: OrderFilterChip["key"] | "all"): OrderFilters {
  if (key === "area") return { ...filters, area: "" };
  if (key === "dates") return { ...filters, from: "", until: "" };
  return { ...defaultOrderFilters, sort: filters.sort };
}

/** The filters button's spoken name, with how many filters are on. */
export function filtersLabel(active: number) {
  if (active <= 0) return "تصفية وترتيب";
  return active === 1 ? "تصفية وترتيب، فلتر واحد مفعّل" : active === 2 ? "تصفية وترتيب، فلتران مفعّلان" : `تصفية وترتيب، ${active} فلاتر مفعّلة`;
}

export const sortLabel = (sort: OrderSort) => `الترتيب: ${orderSortLabels[sort]}`;

function counted(n: number, one: string, two: string, few: string, many: string) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v === 1) return one;
  if (v === 2) return two;
  const tail = v % 100;
  return `${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} ${tail >= 3 && tail <= 10 ? few : many}`;
}

/** «لا طلبات»، «طلب واحد»، «طلبان»، «5 طلبات»، «11 طلباً». */
export const deliveriesCount = (n: number) => (Math.round(n) <= 0 ? "لا تسليمات" : counted(n, "تسليم واحد", "تسليمين", "تسليمات", "تسليماً"));
export const tasksCount = (n: number) => counted(n, "مهمة واحدة", "مهمتان", "مهام", "مهمة");
export const ordersCount = (n: number) => (Math.round(n) <= 0 ? "لا طلبات" : counted(n, "طلب واحد", "طلبان", "طلبات", "طلباً"));

/** The sheet's primary button: what applying it will show. */
export const applyLabel = (n: number) => (Math.round(n) <= 0 ? "تطبيق التصفية · لا نتائج" : `عرض ${counted(n, "طلب واحد", "طلبين", "طلبات", "طلباً")}`);

const rangeBackwards = "تاريخ البداية بعد تاريخ النهاية. اختاري بداية قبل النهاية أو في يومها.";
/** What is wrong with the sheet's dates, said while she picks them (null when nothing is): a start after the end, or a
 *  day that cannot be read. One day (the same start and end) is a range. */
export function dateRangeProblem(from: string, until: string): string | null {
  try {
    const start = orderDate(from), end = orderDate(until);
    return start && end && start > end ? rangeBackwards : null;
  } catch (problem) {
    return (problem as Error).message;
  }
}

/** The sheet's button: the count it will show, or, while the dates are wrong, the problem in a few words and no press. */
export function applyButton(count: number | undefined, problem: string | null): { title: string; disabled: boolean } {
  if (problem) return { title: problem === rangeBackwards ? "تاريخ البداية بعد النهاية" : problem.replace(/[.،]\s*$/, ""), disabled: true };
  return { title: count == null ? "تطبيق التصفية" : applyLabel(count), disabled: false };
}

/** The search hint that fits the field's width (points, divided by the text scale): the full one, then shorter ones. */
export function searchPlaceholder(width: number, scale = 1) {
  const room = width / Math.max(1, scale);
  if (room >= 215) return "رقم الطلب أو اسم الزبون أو رقمه";
  if (room >= 150) return "رقم الطلب أو اسم الزبون";
  // Measured (a width of 0 is the first frame, before layout): too narrow even for «ابحثي عن طلب».
  if (width > 0 && room < 100) return "ابحثي";
  return "ابحثي عن طلب";
}

/** Where the toolbar stands while the list scrolls (idea 1, owner's decision of 6 December 2026). It hides after a
 *  deliberate scroll down (24 points past where that scroll began, and only once the list is past the toolbar's own
 *  height), and returns on a scroll up of 12 points, or whenever the list is back within that height. */
export type ToolbarScroll = { hidden: boolean; anchor: number; last: number; dir: -1 | 0 | 1 };

export function toolbarScroll(state: ToolbarScroll, y: number, room: number): ToolbarScroll {
  if (y <= room) return { hidden: false, anchor: y, last: y, dir: 0 };
  const dir = y > state.last ? 1 : y < state.last ? -1 : state.dir;
  const anchor = dir !== state.dir ? state.last : state.anchor;
  let hidden = state.hidden;
  if (dir === 1 && !hidden && y - Math.max(anchor, room) > 24) hidden = true;
  if (dir === -1 && hidden && anchor - y > 12) hidden = false;
  return { hidden, anchor, last: y, dir };
}

/** What the screen shows of the scrolling, for the view it belongs to: the toolbar tucked away, and the hairline under
 *  the rail once the list has slid more than 4 points under it. The list reports its offset about 30 times a second
 *  while she scrolls, and a fresh object each time re-rendered the whole orders screen (and every card on it) at that
 *  rate, which is what made the scroll stutter. These two flags change about twice in a gesture, so the same object
 *  comes back while neither flips and the view is the same, and React skips the render. */
export type ToolbarFlags = { view: number; tucked: boolean; raised: boolean };

export function toolbarFlags(prev: ToolbarFlags, view: number, scroll: ToolbarScroll, y: number): ToolbarFlags {
  const tucked = scroll.hidden, raised = y > 4;
  return prev.view === view && prev.tucked === tucked && prev.raised === raised ? prev : { view, tucked, raised };
}

/** A one-tap filter offered in the rail's filter slot while no filter is on (idea 2). */
export type OrderPreset = { key: "week" | "area-follow"; label: string; spoken: string; filters: OrderFilters; group?: string };

/** «آخر 7 أيام», and «متابعة في» her busiest area (the orders needing follow-up there), each only when it finds orders.
 *  `count` counts what a preset would show (the search applies too). The sort she chose is kept. */
export function orderPresets(current: OrderFilters, area: readonly [string, string] | undefined,
  count: (filters: OrderFilters, group?: string) => number, now: Date = new Date()): OrderPreset[] {
  if (current.area || current.from || current.until) return [];
  const presets: OrderPreset[] = [];
  const week = { ...current, ...recentDays(7, now) };
  if (count(week) > 0) presets.push({ key: "week", label: "آخر 7 أيام", spoken: "تطبيق فلتر: آخر 7 أيام", filters: week });
  if (area) {
    const there = { ...current, area: area[0] };
    if (count(there, "follow") > 0) presets.push({ key: "area-follow", label: `متابعة في ${area[1]}`, spoken: `تطبيق فلتر: تحتاج متابعة في ${area[1]}`, filters: there, group: "follow" });
  }
  return presets;
}

type Placed = { area_id?: string | null; area?: string | null; created_at: string };

/** The area most of her orders go to; a tie goes to the area of the newest order. */
export function topArea(orders: readonly Placed[]): [string, string] | undefined {
  const tally = new Map<string, { name: string; count: number; latest: string }>();
  for (const order of orders) {
    if (!order.area_id || !order.area) continue;
    const entry = tally.get(order.area_id) ?? { name: order.area, count: 0, latest: "" };
    entry.count += 1;
    if (order.created_at > entry.latest) entry.latest = order.created_at;
    tally.set(order.area_id, entry);
  }
  let best: [string, { name: string; count: number; latest: string }] | undefined;
  for (const pair of tally) if (!best || pair[1].count > best[1].count || (pair[1].count === best[1].count && pair[1].latest > best[1].latest)) best = pair;
  return best ? [best[0], best[1].name] : undefined;
}

/** Her last searches (idea 4): newest first, three at most. A single letter is typing, not a search; the same words in
 *  another letter form or case replace the older one. */
export function rememberSearch(list: readonly string[], query: string, max = 3): string[] {
  const text = query.trim().replace(/\s+/g, " ");
  if (text.length < 2) return [...list];
  return [text, ...list.filter((item) => fold(item) !== fold(text))].slice(0, max);
}

/** Customers she orders for again and again (two orders or more), busiest first, a tie to the most recent; names already
 *  among her recent searches are left out. */
export function frequentCustomers(orders: readonly { customer_name: string; created_at: string }[], exclude: readonly string[], max = 3): string[] {
  const skip = new Set(exclude.map(fold));
  const tally = new Map<string, { name: string; count: number; latest: string }>();
  for (const order of orders) {
    const name = order.customer_name?.trim();
    if (!name || skip.has(fold(name))) continue;
    const entry = tally.get(fold(name)) ?? { name, count: 0, latest: "" };
    entry.count += 1;
    if (order.created_at > entry.latest) entry.latest = order.created_at;
    tally.set(fold(name), entry);
  }
  return [...tally.values()].filter((entry) => entry.count >= 2)
    .sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest)).slice(0, max).map((entry) => entry.name);
}

/** The card's «آخر حالة · date» in compact density, glued with no-break spaces so it never splits into a label on one
 * line and a stray date on the next. Beside the name only while the badge column has room for the whole phrase (measured
 * at 390 points with the default text); with larger text or on a narrow phone it takes its own line under the name. */
export function cardMoment(moment: { label: string; date?: string | null }, width: number, scale: number) {
  const day = moment.date ? formatDay(moment.date) : "";
  const text = `${moment.label} · ${day || "غير متاح"}`.replace(/ /g, "\u00A0");
  return { text, below: !(width > 0 && width / scale >= 340) };
}
