import type { Programme, Reward } from "../programme.ts";

export type PointsFilter = "all" | "earned" | "redeemed" | "expired" | "reversed" | "released" | "adjusted";
/** points is always the size of the movement; gain says whether it added to her balance. */
export type PointsRecord = { id: string; kind: Exclude<PointsFilter, "all">; title: string; points: number; at: string; detail?: string; claim?: string; gain: boolean };

export function pointsHistory(data: Programme, now = Date.now()): PointsRecord[] {
  const records: PointsRecord[] = data.lots.map((lot) => ({ id: "earned." + lot.order_id, kind: "earned", title: `نقاط طلب ${lot.order_no}`, gain: true,
    points: lot.earned, at: lot.earned_at, detail: `المتبقي من الدفعة ${lot.remaining} نقطة` }));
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
export const programmeDate = (iso: string) => Number.isNaN(Date.parse(iso)) ? "—" : damascusDate.format(new Date(iso));
