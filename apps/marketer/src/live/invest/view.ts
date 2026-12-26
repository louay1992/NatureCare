// What the investment screens draw, derived from the server's values only. Pure, no React (tests/invest-view.test.ts).
import { damascusDay, dateKey, parseDay } from "../storefront/calendar.ts";
import { PROGRESS } from "./labels.ts";
import type { Campaign, Deposit, Entry, EntryDirection, EntryGroup, Position, Progress, Settlement, StatementFilter } from "./types.ts";

export const MASK = "••••";

// ---- Statement filters -----------------------------------------------------------------------------------------
export type Period = "all" | "today" | "week" | "month";
export const PERIODS: readonly (readonly [Period, string])[] = [["all", "كل الفترات"], ["today", "اليوم"], ["week", "آخر 7 أيام"], ["month", "آخر 30 يوماً"]];
export type StatementChoice = { group: EntryGroup | "all"; direction: EntryDirection | "all"; period: Period };
export const NO_FILTER: StatementChoice = { group: "all", direction: "all", period: "all" };
export const filtered = (choice: StatementChoice) => choice.group !== "all" || choice.direction !== "all" || choice.period !== "all";

/** The `p_filter` object of `invest_statement`: Damascus days, inclusive; null for «all». */
export function statementFilter(choice: StatementChoice, now: Date = new Date()): StatementFilter {
  const to = damascusDay(now);
  let from: string | null = null;
  if (choice.period !== "all") {
    const start = parseDay(to)!;
    start.setUTCDate(start.getUTCDate() - (choice.period === "today" ? 0 : choice.period === "week" ? 6 : 29));
    from = dateKey(start);
  }
  return { group: choice.group === "all" ? null : choice.group, direction: choice.direction === "all" ? null : choice.direction, from, to: from ? to : null };
}

/** Rows as read page after page: a row already held is replaced, never doubled; the newest stay first. */
export function mergeRows<T extends { id: string }>(held: T[], page: T[], offset: number): T[] {
  if (offset === 0) return page;
  const seen = new Set(held.map((row) => row.id));
  return [...held, ...page.filter((row) => !seen.has(row.id))];
}

export type DayGroup<T> = { day: string; rows: T[] };
/** Entries under the Damascus day they happened on, in the order the server sent them. */
export function byDay<T extends { at: string }>(rows: T[]): DayGroup<T>[] {
  const out: DayGroup<T>[] = [];
  for (const row of rows) {
    const date = new Date(row.at);
    const day = Number.isFinite(date.getTime()) ? damascusDay(date) : "";
    const last = out[out.length - 1];
    if (last && last.day === day) last.rows.push(row);
    else out.push({ day, rows: [row] });
  }
  return out;
}
/** «اليوم»، «أمس» or the date itself (2026/12/04). */
export function dayTitle(day: string, now: Date = new Date()): string {
  if (!day) return "بلا تاريخ";
  const today = damascusDay(now);
  if (day === today) return "اليوم";
  const before = parseDay(today)!;
  before.setUTCDate(before.getUTCDate() - 1);
  return day === dateKey(before) ? "أمس" : day.replace(/-/g, "/");
}

/** A signed entry amount: the sign comes from the server's direction, never from the kind. */
export const entrySign = (entry: Pick<Entry, "direction">) => (entry.direction === "in" ? 1 : -1);

// ---- Participation progress (four states) ------------------------------------------------------------------------
export type ProgressPart = { key: keyof Progress; label: string; hint: string; count: number; share: number };
export type ProgressModel = { total: number; parts: ProgressPart[]; settledShare: number; current: keyof Progress | null };
/** The four states of the funded pieces. `current` is the earliest state that still holds pieces (what she waits for). */
export function progressModel(progress: Progress | null | undefined): ProgressModel {
  const counts = PROGRESS.map((item) => Math.max(0, Number(progress?.[item.key]) || 0));
  const total = counts.reduce((sum, n) => sum + n, 0);
  const parts = PROGRESS.map((item, index) => ({ ...item, count: counts[index], share: total ? counts[index] / total : 0 }));
  const open = parts.find((part) => part.key !== "settled" && part.count > 0);
  return { total, parts, settledShare: total ? counts[3] / total : 0, current: total ? (open?.key ?? "settled") : null };
}

export type SettlementDay = { day: string; pieces: number; principal: number; profit: number; rows: Settlement[] };
/** Settlements under their Damascus day, principal and profit summed apart (never added together). */
export function settlementDays(settlements: Settlement[] | null | undefined): SettlementDay[] {
  const out: SettlementDay[] = [];
  for (const row of settlements ?? []) {
    let day = out.find((item) => item.day === row.day);
    if (!day) { day = { day: row.day, pieces: 0, principal: 0, profit: 0, rows: [] }; out.push(day); }
    day.pieces += row.pieces; day.principal = cents(day.principal + row.principal); day.profit = cents(day.profit + row.profit); day.rows.push(row);
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}
const cents = (n: number) => Math.round(n * 100) / 100;

/** What the position's unit is called and how many it holds: pieces for selected and basket, shares for collective. */
export const positionUnits = (position: Pick<Position, "model" | "pieces" | "shares">) =>
  position.model === "collective" ? { unit: "shares" as const, count: position.shares ?? 0 } : { unit: "pieces" as const, count: position.pieces ?? 0 };

// ---- Deposits: the tracking steps ----------------------------------------------------------------------------------
export type Step = { label: string; state: "done" | "current" | "todo" | "problem" };
/**
 * The journey of a deposit request as steps. Nothing here adds balance: only `confirmed` does, on the server.
 * Cash: sent → with the captain → received. Sham Cash: request → her transfer → verification → approved.
 */
export function depositSteps(deposit: Pick<Deposit, "channel" | "status" | "financial">): Step[] {
  const labels = deposit.channel === "shamcash" ? ["رقم الطلب", "تحويلكِ", "التحقق", "الاعتماد"] : ["إرسال الطلب", "استلام الكابتن", deposit.financial ? "الإضافة للرصيد المالي" : "الإضافة للمحفظة"];
  const at: Record<string, number> = deposit.channel === "shamcash"
    ? { awaiting_transfer: 1, needs_info: 2, pending_review: 2, confirmed: 4, rejected: 2, cancelled: 1 }
    : { pending: 1, confirmed: 3, declined: 1, cancelled: 1 };
  const index = at[deposit.status] ?? 1;
  const failed = ["declined", "rejected", "cancelled"].includes(deposit.status);
  return labels.map((label, i) => ({ label, state: i < index ? "done" : i === index ? (failed ? "problem" : "current") : "todo" }));
}

/** What she can do next on a deposit, in one word: the screen picks its one main action from it. */
export type DepositNext = "submit" | "answer" | "wait" | "none";
export function depositNext(deposit: Pick<Deposit, "channel" | "status" | "can">): DepositNext {
  if (deposit.channel === "shamcash" && deposit.status === "needs_info") return "answer";
  if (deposit.channel === "shamcash" && deposit.status === "awaiting_transfer" && deposit.can?.submit !== false) return "submit";
  if (["pending", "pending_review"].includes(deposit.status)) return "wait";
  return "none";
}

// ---- Campaigns ---------------------------------------------------------------------------------------------------
/** Subscription progress as a share of the campaign's shares (0..1), from the server's counts. */
export function subscription(campaign: Pick<Campaign, "shares_total" | "subscribed_shares" | "my_shares">) {
  const total = Math.max(0, campaign.shares_total || 0);
  const taken = Math.min(total, Math.max(0, campaign.subscribed_shares || 0));
  const mine = Math.min(taken, Math.max(0, campaign.my_shares || 0));
  return { total, taken, mine, share: total ? taken / total : 0, mineShare: total ? mine / total : 0, full: total > 0 && taken >= total };
}
/** A share of the batch as a percentage with at most two decimals: 0.1 → «10%». */
export const percent = (share: number) => `${String(Math.round(share * 10000) / 100)}%`;

/** A motion shows the result of a confirmed event once: the key of what was last shown for this record. */
export const seenKey = (owner: string, record: string) => `invest.seen.${owner}.${record}`;
/** Whether the settled count grew since it was last shown here (a confirmed change to draw once, never on a re-read). */
export const settledGrew = (previous: number | null | undefined, now: number) => previous != null && now > previous;

/** A confirmation is marked (the drawn check, the success signal) only while it is news: within an hour of the
 * server's own confirmation time. An old deposit opened on a new phone is simply a receipt. */
export const CONFIRMATION_NEWS_MS = 60 * 60 * 1000;
export function recentConfirmation(at: string | null | undefined, now: number): boolean {
  const time = at ? Date.parse(at) : Number.NaN;
  return Number.isFinite(time) && now - time >= -5 * 60 * 1000 && now - time <= CONFIRMATION_NEWS_MS;
}
