// What the money pages say (the approved design, 29 December 2026), worked out once and apart from how it is drawn. No amount is decided
// here: every figure is the server's; this only takes what waits off what he owes, puts movements under their days, and names a period.
import type { CountForms } from "./arabic.ts";
import { balanceSplit } from "./carrier-accounts.ts";
import { damascusDay, shiftDay, type CustodyRow } from "./operations34.ts";
import type { PaymentRequestRow, PaymentRequestsBalance } from "./payment-requests.ts";

const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);

export const MOVES: CountForms = { one: "حركة واحدة", two: "حركتان", few: "حركات", many: "حركة" };
export interface AccountFigures {
  /** What is on him for his delivery orders. */ custody: number;
  /** The part of it he settled and that waits for a yes. */ waiting: number;
  /** What is left to settle; under zero when the administration owes him. */ owed: number;
  /** His other account, for the shipping companies; null when he has none. */ shipping: number | null;
  state: "owes" | "waits" | "clear" | "theirs";
}
export function accountFigures(o: { balance: number; scopes?: { delivery: number; shipping: number; shipping_officer: boolean } | null }, requests: PaymentRequestsBalance | null | undefined): AccountFigures {
  const split = balanceSplit(o), custody = split ? split.delivery : Number(o.balance) || 0;
  // One hold for two balances (an older server) says nothing about which one it is on.
  const held = custody > 0 && requests ? Number(split ? requests.pending_delivery ?? 0 : requests.pending) || 0 : 0;
  const waiting = Math.min(held, Math.max(0, custody)), owed = (cents(custody) - cents(waiting)) / 100;
  return { custody, waiting, owed, shipping: split ? split.shipping : null, state: custody < 0 ? "theirs" : owed > 0 ? "owes" : waiting > 0 ? "waits" : "clear" };
}

/** The last thing the administration refused, while it still asks something of him. */
export function refusedNow(rows: PaymentRequestRow[], now: number = Date.now()): PaymentRequestRow | null {
  const last = rows.filter((r) => r.status === "rejected").sort((a, b) => Date.parse(b.decided_at || b.created_at) - Date.parse(a.decided_at || a.created_at))[0];
  if (!last) return null;
  const at = Date.parse(last.decided_at || last.created_at);
  return now - at > 3 * 86_400_000 || rows.some((r) => r.id !== last.id && r.kind === last.kind && Date.parse(r.created_at) > at) ? null : last;
}

/** Movements under their Damascus days, newest first as they come, and what each day did to the custody. */
export function groupDays<T extends { at: string; amount: number }>(rows: T[]): { day: string; rows: T[]; net: number }[] {
  const out: { day: string; rows: T[]; net: number }[] = [];
  for (const row of rows) {
    const day = damascusDay(row.at);
    if (out.at(-1)?.day !== day) out.push({ day, rows: [], net: 0 });
    out.at(-1)!.rows.push(row);
  }
  for (const g of out) g.net = g.rows.reduce((n, x) => n + cents(x.amount), 0) / 100;
  return out;
}

export type Period = "today" | "week" | "month" | "custom";
export type Span = { from: string; to: string };
export function periodRange(p: Period, custom: Span, today: string): Span {
  if (p === "today") return { from: today, to: today };
  if (p === "week") return { from: shiftDay(today, -6), to: today };
  if (p === "month") return { from: today.slice(0, 8) + "01", to: today };
  return custom;
}
const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const weekday = (day: string) => weekdays[new Date(day + "T12:00:00Z").getUTCDay()];
export const dayDate = (day: string) => { const [, m, d] = day.split("-").map(Number); return `${d}/${m}`; };
/** «اليوم», «أمس», «الاثنين 7/12». */
export const dayWords = (day: string, today: string) => day === today ? "اليوم" : day === shiftDay(today, -1) ? "أمس" : `${weekday(day)} ${dayDate(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : "/" + day.slice(0, 4)}`;
export function periodWords({ from, to }: Span, today: string) {
  if (from === to) return dayWords(from, today);
  const year = from.slice(0, 4) === to.slice(0, 4) && to.slice(0, 4) === today.slice(0, 4) ? () => "" : (day: string) => "/" + day.slice(0, 4);
  return `${dayDate(from)}${year(from)} إلى ${dayDate(to)}${year(to)}`;
}

export const spanDays = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000) + 1;
/** A tap on the calendar: the first day, then the last; one before the first begins again from it. A year at most. */
export function pickDay(was: { from: string | null; to: string | null }, day: string): { from: string | null; to: string | null } {
  if (!was.from || was.to) return { from: day, to: null };
  if (day < was.from) return { from: day, to: null };
  return { from: was.from, to: spanDays(was.from, day) > 366 ? shiftDay(was.from, 365) : day };
}
export function quickRanges(today: string): (Span & { label: string })[] {
  const week = shiftDay(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 1) % 7)), last = shiftDay(today.slice(0, 8) + "01", -1);
  return [{ label: "أمس", from: shiftDay(today, -1), to: shiftDay(today, -1) }, { label: "هذا الأسبوع", from: week, to: today },
    { label: "الشهر الماضي", from: last.slice(0, 8) + "01", to: last }, { label: "آخر 30 يوماً", from: shiftDay(today, -29), to: today }];
}
/** The days of a month in weeks that begin on Saturday; null where a week has a day of another month. */
export function calendarOf(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number), before = (new Date(month + "-01T12:00:00Z").getUTCDay() + 1) % 7, count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(before).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function monthAfter(month: string, by: number) {
  const [y, m] = month.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export const monthNames = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];

type Named = Partial<Pick<CustodyRow, "title" | "order_no" | "request_no" | "deposit_no" | "reward_no" | "exchange_no" | "party" | "peer_reference" | "scope">>;
/** «تحصيل طلب 3011»: what it was, by the number he knows it by. */
export function movementTitle(r: Named) {
  const title = String(r.title ?? "").trim(), no = r.exchange_no ?? r.order_no ?? r.request_no ?? r.deposit_no ?? r.reward_no;
  return no == null || new RegExp(`(^|\\D)${no}(\\D|$)`).test(title) ? title : `${title} ${no}`;
}
/** With whom, by which reference, and that it is of his other account. A reference keeps its own direction in the line. */
export function movementAbout(r: Named) {
  return [r.party, r.peer_reference && "\u2068" + r.peer_reference + "\u2069", r.scope === "shipping" && "من حساب الشحن"].filter(Boolean).join("، ");
}
/** What he types to find a movement, as the server looks for it: plain digits, and the receipt's «NC-C-1216» as the movement's own number. */
export const logQuery = (text: string) => text.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/^nc-c-(?=\d)/i, "");
/** «لريم», «للإدارة»: a name after «ل». */
export const toWhom = (name: string) => (/^ال/.test(name.trim()) ? "لل" + name.trim().slice(2) : "ل" + name.trim());
/** The name he calls her by: the first one, whole where it is made of two words. */
export function calledBy(name: string) {
  const words = name.trim().split(/\s+/);
  return words.slice(0, /^(أبو|أبي|أم|عبد|ابن)$/.test(words[0]) ? 2 : 1).join(" ");
}
/** «الطابق 2»: a short number stays beside the word before it when the line is broken. */
export const keepNumbers = (text: string) => text.replace(/ (?=\d{1,4}(?!\d))/g, "\u00a0");
