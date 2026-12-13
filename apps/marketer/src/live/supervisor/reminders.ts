// «تذكير» on the supervisor's inbox (brief §8; supabase/migrations/20261214002100_supervisor_reminders.sql). An item that
// waits on the seller (a pending price, a late order) can
//  * remind the seller: a notice and a push to her, at most once every two hours for the same item;
//  * carry a follow-up the supervisor sets for herself, at a time she picks; it reaches «إشعاراتي» when due.
// The server ends both once the item no longer waits, checks her team and the item again, and moves nobody's decision.
import type { FollowUp, InboxItem } from "./data";

type Waiting = Extract<InboxItem, { kind: "pricing" | "late_order" }>;
const waits = (item: InboxItem): item is Waiting => item.kind === "pricing" || item.kind === "late_order";

const HOUR = 3600000;
// Syria keeps UTC+3 all year (since October 2022), so Damascus days are computed without a time-zone table.
const DAMASCUS = 3 * HOUR;

/** The day and time in Damascus, as `dayTime` in data.ts writes them (that module loads the app's transport). */
function dayTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ar-SY-u-nu-latn", { timeZone: "Asia/Damascus", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** The time of day in Damascus, such as «9:30 ص». */
function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ar-SY-u-nu-latn", { timeZone: "Asia/Damascus", hour: "numeric", minute: "2-digit" });
}

const times = (n: number) => (n === 2 ? "مرتين" : n <= 10 ? `${n} مرات` : `${n} مرة`);

export type ReminderView = { canRemind: boolean; line: string };

/** Whether she may remind the seller now, and what she already sent. */
export function reminderView(item: InboxItem, now: number): ReminderView | null {
  if (!waits(item)) return null;
  const r = item.reminder ?? null;
  if (!r) return { canRemind: true, line: "" };
  const canRemind = !(Date.parse(r.next_at) > now);
  const sent = r.count > 1 ? `ذكّرتِها ${times(r.count)}، آخرها ${dayTime(r.at)}` : `ذكّرتِها ${dayTime(r.at)}`;
  return { canRemind, line: canRemind ? sent : `${sent} · التذكير التالي بعد ${clock(r.next_at)}` };
}

export type FollowChoice = { key: "1h" | "3h" | "tomorrow"; label: string; at: string };

/** «ذكّريني»: in an hour, in three hours, or tomorrow at ten in Damascus. */
export function followUpChoices(now: number): FollowChoice[] {
  const local = new Date(now + DAMASCUS);
  const tomorrow = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1, 10) - DAMASCUS;
  return [
    { key: "1h", label: "بعد ساعة", at: new Date(now + HOUR).toISOString() },
    { key: "3h", label: "بعد ٣ ساعات", at: new Date(now + 3 * HOUR).toISOString() },
    { key: "tomorrow", label: "غداً ١٠ صباحاً", at: new Date(tomorrow).toISOString() },
  ];
}

export type FollowUpView = { state: "none" | "waiting" | "due"; id: string | null; line: string };

/** The follow-up in force on an item: when it is due, or that it is due now. */
export function followUpView(item: InboxItem, now: number): FollowUpView | null {
  if (!waits(item)) return null;
  const f: FollowUp | null = item.follow_up ?? null;
  if (!f) return { state: "none", id: null, line: "" };
  if (f.state === "due" || Date.parse(f.due_at) <= now) return { state: "due", id: f.id, line: `حان موعد متابعتكِ (${dayTime(f.due_at)})` };
  return { state: "waiting", id: f.id, line: `موعد متابعتكِ: ${dayTime(f.due_at)}` };
}

/** «تابعي اليوم»: the items whose follow-up is due before midnight in Damascus, those already due included. */
export function followUpsToday(inbox: InboxItem[], now: number): number {
  const local = new Date(now + DAMASCUS);
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) - DAMASCUS;
  return inbox.filter((item) => waits(item) && !!item.follow_up && Date.parse(item.follow_up.due_at) < end).length;
}
