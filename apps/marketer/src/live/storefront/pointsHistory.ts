import type { Programme, Reward } from "../programme.ts";
import { pointsCount } from "../../design/format.ts";

export type PointsFilter = "all" | "earned" | "redeemed" | "expired" | "reversed" | "released" | "adjusted";
/** points is always the size of the movement; gain says whether it added to her balance. */
export type PointsRecord = { id: string; kind: Exclude<PointsFilter, "all">; title: string; points: number; at: string; detail?: string; claim?: string; gain: boolean };

export function pointsHistory(data: Programme, now = Date.now()): PointsRecord[] {
  const records: PointsRecord[] = data.lots.map((lot) => ({ id: "earned." + lot.order_id, kind: "earned", title: `نقاط طلب ${lot.order_no}`, gain: true,
    points: lot.earned, at: lot.earned_at, detail: `المتبقي من الدفعة ${pointsCount(lot.remaining)}` }));
  for (const lot of data.lots) {
    if (lot.reversed_at) records.push({ id: "reversed." + lot.order_id, kind: "reversed", title: `عكس نقاط طلب ${lot.order_no}`, gain: false,
      points: lot.earned, at: lot.reversed_at, detail: "مرتجع مسجّل في دفتر النقاط" });
    else if (lot.expires_at && Date.parse(lot.expires_at) <= now && lot.remaining > 0) records.push({
      id: "expired." + lot.order_id, kind: "expired", title: `انتهاء نقاط طلب ${lot.order_no}`, gain: false, points: lot.remaining, at: lot.expires_at,
    });
  }
  for (const claim of data.claims) { records.push({ id: "claim." + claim.id, kind: "redeemed", title: claim.reward_name, gain: false,
    points: claim.cost, at: claim.created_at, claim: claim.id,
    detail: claim.state === "rejected" ? "أُلغي طلب الاستبدال" : claim.state === "fulfilled" ? "اكتمل الاستبدال" : "حجز نقاط لطلب استبدال قيد التنفيذ" });
    if(claim.state==="rejected"&&claim.decided_at)records.push({id:"released."+claim.id,kind:"released",title:`تحرير حجز ${claim.reward_name}`,gain:true,points:claim.cost,at:claim.decided_at,claim:claim.id,detail:"أُعيدت النقاط إلى دفعاتها؛ المتاح يخضع للصلاحية وتسوية العجز."});
  }
  for (const a of data.point_adjustments ?? []) {
    const gain = a.points > 0;
    records.push({ id: "adjusted." + a.id, kind: "adjusted", gain, points: Math.abs(a.points), at: a.created_at, detail: a.reason,
      title: gain ? "نقاط مضافة من الإدارة" : "نقاط مخصومة من الإدارة" });
    if (gain && a.expires_at && Date.parse(a.expires_at) <= now && Number(a.remaining) > 0) records.push({
      id: "expired." + a.id, kind: "expired", gain: false, title: "انتهاء نقاط مضافة", points: Number(a.remaining), at: a.expires_at });
  }
  return records.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function nearestReward(rewards: Reward[]) {
  return rewards.filter((reward) => reward.quantity > 0).slice().sort((a, b) => a.points - b.points)[0];
}

export function goalProgress(progress: number, target: number) {
  return target > 0 ? Math.max(0, Math.min(100, progress * 100 / target)) : 0;
}

const damascusDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
// No-break spaces keep a date and its time on one line: «· 2027» or «14:20» is never orphaned.
const NB = "\u00A0";
/** «1 كانون الثاني 2027» on the Damascus clock; the year only when it is not the current one. */
export function programmeDateOnly(iso: string, now = Date.now()) {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "—";
  const p = damascusParts(at);
  return `${p.d} ${months[p.m - 1]}${p.y === damascusParts(now).y ? "" : ` ${p.y}`}`.replace(/ /g, NB);
}
/** «2 كانون الأول 2026» on the Damascus clock, always with the year (a share card is read later and elsewhere). */
export function programmeDateFull(iso: string) {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "—";
  const p = damascusParts(at);
  return `${p.d} ${months[p.m - 1]} ${p.y}`.replace(/ /g, NB);
}
/** «1 كانون الأول · 23:48» on the Damascus clock, kept on one line; the year only when it is not the current one. */
export function programmeDate(iso: string, now = Date.now()) {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "—";
  return `${programmeDateOnly(iso, now)}${NB}·${NB}${damascusParts(at).time}`;
}

// ---- Points history grouped by day (Damascus) ---------------------------------------------------------------------
// Latin digits and Syrian month names, built by hand: Hermes' Intl for ar-SY is not stable between devices.
const months = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
/** Year, month, day and time of an instant on the Damascus clock. */
function damascusParts(at: number) {
  const parts: Record<string, string> = {};
  for (const p of damascusDate.formatToParts(new Date(at))) parts[p.type] = p.value;
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day), time: `${parts.hour === "24" ? "00" : parts.hour}\u2060:\u2060${parts.minute}` };
}
/** The time of a record on the Damascus clock (its day is the group header). */
export const programmeTime = (iso: string) => Number.isNaN(Date.parse(iso)) ? "—" : damascusParts(Date.parse(iso)).time;
const dayNumber = (p: { y: number; m: number; d: number }) => Date.UTC(p.y, p.m - 1, p.d) / 86400000;
/** «اليوم», «أمس», or the weekday and date (the year only when it is not the current one). */
export function programmeDay(iso: string, now = Date.now()) {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "—";
  const p = damascusParts(at), today = damascusParts(now), gap = dayNumber(today) - dayNumber(p);
  if (gap === 0) return "اليوم";
  if (gap === 1) return "أمس";
  const weekday = weekdays[new Date(dayNumber(p) * 86400000).getUTCDay()];
  return `${weekday} ${p.d} ${months[p.m - 1]}${p.y === today.y ? "" : ` ${p.y}`}`;
}
export type PointsDay = { key: string; label: string; records: PointsRecord[] };
/** Consecutive records of one Damascus day, in one pass over a list already sorted newest first. */
export function historyDays(records: PointsRecord[], now = Date.now()): PointsDay[] {
  const days: PointsDay[] = [];
  for (const record of records) {
    const at = Date.parse(record.at);
    const p = Number.isNaN(at) ? null : damascusParts(at);
    const key = p ? `${p.y}-${p.m}-${p.d}` : "unknown";
    const last = days[days.length - 1];
    if (last?.key === key) last.records.push(record);
    else days.push({ key, label: p ? programmeDay(record.at, now) : "تاريخ غير معروف", records: [record] });
  }
  return days;
}
/** How a movement reads: gains in success, admin deductions and reversals in danger, spending and expiry in ink. */
export function recordTone(record: Pick<PointsRecord, "kind" | "gain">): "success" | "danger" | "ink" {
  if (record.gain) return "success";
  return record.kind === "adjusted" || record.kind === "reversed" ? "danger" : "ink";
}
/** The amount as one spoken phrase, never a bare number. */
export function recordAmountLabel(record: Pick<PointsRecord, "kind" | "gain" | "points">) {
  const verb = record.gain ? (record.kind === "released" ? "أُعيدت" : "أُضيفت")
    : record.kind === "expired" ? "انتهت" : record.kind === "redeemed" ? "حُجزت" : "خُصمت";
  return `${verb} ${pointsCount(record.points)}`;
}
