// «طلباتي»: the words of the compact top section (owner's request, 6 December 2026). One toolbar row holds the search and
// the filters button; the summary at the top of the list says how many orders show and how they are sorted; each active
// filter is a chip that removes itself. The sort is how the list reads, not a filter: it never counts on the button.
import { recentDays } from "./calendar.ts";
import { defaultOrderFilters, orderSortLabels, type OrderFilters, type OrderSort } from "./orderHistory.ts";

export type OrderFilterChip = { key: "area" | "dates"; label: string; spoken: string };

const day = (key: string) => key.replaceAll("-", "/");

function datesLabel(from: string, until: string, now: Date) {
  const today = recentDays(1, now), week = recentDays(7, now);
  if (from === today.from && until === today.until) return "اليوم";
  if (from === week.from && until === week.until) return "آخر ٧ أيام";
  if (from && until) return from === until ? day(from) : `${day(from)} – ${day(until)}`;
  return from ? `من ${day(from)}` : `حتى ${day(until)}`;
}

/** The applied filters as chips, in the sheet's order: the area, then the dates. */
export function activeOrderFilters(filters: OrderFilters, regions: readonly (readonly [string, string])[], now: Date = new Date()): OrderFilterChip[] {
  const chips: OrderFilterChip[] = [];
  if (filters.area) {
    const label = regions.find(([id]) => id === filters.area)?.[1] ?? "منطقة محفوظة";
    chips.push({ key: "area", label, spoken: `إزالة فلتر المنطقة: ${label}` });
  }
  if (filters.from || filters.until) {
    const label = datesLabel(filters.from, filters.until, now);
    chips.push({ key: "dates", label, spoken: `إزالة فلتر التاريخ: ${label}` });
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
export const ordersCount = (n: number) => (Math.round(n) <= 0 ? "لا طلبات" : counted(n, "طلب واحد", "طلبان", "طلبات", "طلباً"));

/** The sheet's primary button: what applying it will show. */
export const applyLabel = (n: number) => (Math.round(n) <= 0 ? "تطبيق التصفية · لا نتائج" : `عرض ${counted(n, "طلب واحد", "طلبين", "طلبات", "طلباً")}`);

/** The search hint that fits the field's width (points, divided by the text scale): the full one, then shorter ones. */
export function searchPlaceholder(width: number, scale = 1) {
  const room = width / Math.max(1, scale);
  if (room >= 215) return "رقم الطلب أو اسم الزبون أو رقمه";
  if (room >= 150) return "رقم الطلب أو اسم الزبون";
  // Measured (a width of 0 is the first frame, before layout): too narrow even for «ابحثي عن طلب».
  if (width > 0 && room < 100) return "ابحثي";
  return "ابحثي عن طلب";
}
