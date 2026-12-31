// Collection fees of the shipping companies (server: captain_shipping_fees / captain_save_shipping_fees). A company charges a
// fixed fee by amount band, never a percentage: "from 0 to 100,000 SYP: 1,500; from 100,001 to 250,000: 3,500; …". The first
// band starts at 0, each next one right after the previous end, and only the last may stay open ("and above"). The officer
// keeps one band list per company and may add an exception for one of his areas. Pure, so it is tested without a screen.
import { latinDigits } from "./shipping.ts";

export type FeeTier = { from: number; to: number | null; fee: number };
export type FeeArea = { area_id: string; name: string; province: string | null };
export type FeeException = FeeArea & { tiers: FeeTier[]; updated_at: string | null; updated_by_admin: boolean };
/** One company the officer ships with: its bands, the areas he serves with it, and the area exceptions. */
export type FeeSchedule = {
  company_id: string; company: string; tiers: FeeTier[]; updated_at: string | null; updated_by_admin: boolean;
  areas: FeeArea[] | null; exceptions: FeeException[];
};

/** A band as the captain types it: the end ("" = and above, only on the last band) and the fee. Its start is derived. */
export type DraftRow = { key: string; to: string; fee: string };
export type DraftIssue = { row: number; field: "to" | "fee"; message: string };

/** As many as the server takes. */
export const MAX_BANDS = 20;

let seq = 0;
const key = () => "t" + ++seq;
const group = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** A typed amount in pounds: Arabic digits and thousands separators accepted; NaN when empty or not a number. */
export function parseAmount(text: string): number {
  // Thousands separators go first: latinDigits reads «٬» and «،» as a decimal point («٫» stays the decimal point).
  const clean = latinDigits(text.replace(/[\s,٬،]/g, ""));
  return /^\d{1,12}(\.\d{1,2})?$/.test(clean) ? Number(clean) : NaN;
}

export const draftFromTiers = (tiers: FeeTier[]): DraftRow[] =>
  tiers.map((t) => ({ key: key(), to: t.to === null ? "" : group(t.to), fee: group(t.fee) }));

/** Where band `i` starts: 0 for the first, the previous end + 1 after it (NaN while the previous end is not typed). */
export function rowFrom(rows: DraftRow[], i: number): number {
  if (i === 0) return 0;
  const prev = parseAmount(rows[i - 1].to);
  return Number.isInteger(prev) ? prev + 1 : NaN;
}

/** Appends a band; the open last band then needs an end, typed by the captain. */
export const addRow = (rows: DraftRow[]): DraftRow[] => [...rows, { key: key(), to: "", fee: "" }];

/** Removes a band; the next band then starts where the removed one started. Removing the last band reopens the new last. */
export function removeRow(rows: DraftRow[], i: number): DraftRow[] {
  const next = rows.filter((_, j) => j !== i);
  if (i === rows.length - 1 && next.length) next[next.length - 1] = { ...next[next.length - 1], to: rows[i].to };
  return next;
}

/** The band list to send, or the first problem of each field (shown under that field). */
export function tiersFromDraft(rows: DraftRow[]): { tiers: FeeTier[]; issues: DraftIssue[] } {
  const tiers: FeeTier[] = [], issues: DraftIssue[] = [];
  rows.forEach((r, i) => {
    const from = rowFrom(rows, i), last = i === rows.length - 1;
    const to = r.to.trim() === "" ? null : parseAmount(r.to), fee = parseAmount(r.fee);
    if (to === null && !last) issues.push({ row: i, field: "to", message: "اكتب نهاية هذه الشريحة. الأخيرة وحدها تبقى مفتوحة" });
    else if (to !== null && (!Number.isInteger(to))) issues.push({ row: i, field: "to", message: "اكتب النهاية مبلغاً صحيحاً بالليرة" });
    else if (to !== null && Number.isFinite(from) && to < from) issues.push({ row: i, field: "to", message: `النهاية يجب أن تزيد على ${group(from - 1)}` });
    if (Number.isNaN(fee)) issues.push({ row: i, field: "fee", message: "اكتب رسوم التحصيل" });
    tiers.push({ from: Number.isFinite(from) ? from : 0, to: to === null || Number.isNaN(to) ? null : to, fee: Number.isNaN(fee) ? 0 : fee });
  });
  return { tiers, issues };
}

export const sameTiers = (a: FeeTier[], b: FeeTier[]) =>
  a.length === b.length && a.every((t, i) => t.from === b[i].from && t.to === b[i].to && t.fee === b[i].fee);

/** What a band covers, as its name on the page. */
export function bandTitle(rows: DraftRow[], i: number): string {
  if (i === 0) return rows.length === 1 && !rows[0].to.trim() ? "كل المبالغ" : "من البداية";
  const from = rowFrom(rows, i);
  return Number.isFinite(from) ? "فوق " + group(from - 1) : "فوق الشريحة السابقة";
}
/** Whether saving the draft would change anything: a company without fees starts with an empty band, which is not a change. */
export function draftChanged(rows: DraftRow[], saved: FeeTier[]): boolean {
  if (!saved.length) return rows.some((r) => r.to.trim() || r.fee.trim());
  const { tiers, issues } = tiersFromDraft(rows);
  return issues.length > 0 || !sameTiers(tiers, saved);
}

/** The fee of an amount (the same rule as the server); null when no band covers it. */
export function feeFor(tiers: FeeTier[], amount: number): number | null {
  const t = tiers.find((t) => amount >= t.from && (t.to === null || amount < t.to + 1));
  return t ? t.fee : null;
}

const bands = (n: number) => (n === 1 ? "شريحة واحدة" : n === 2 ? "شريحتان" : n <= 10 ? `${n} شرائح` : `${n} شريحة`);

/** One line for a company: how many bands and the range of fees. */
export function tierSummary(tiers: FeeTier[]): string {
  if (!tiers.length) return "لم تُحدَّد بعد";
  const fees = tiers.map((t) => t.fee), lo = Math.min(...fees), hi = Math.max(...fees);
  return lo === hi ? `${bands(tiers.length)}، ${group(lo)} لكل طلب` : `${bands(tiers.length)}، من ${group(lo)} إلى ${group(hi)}`;
}
