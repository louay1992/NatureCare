/** The team challenge never supplies an individual goal denominator. */
export type MemberGoal = {
  id: string; title: string; metric: "units" | "points" | "variety" | "orders" | "repeat" | "improvement";
  target: number; progress: number; starts_at?: string; ends_at: string;
};
export type ChallengeSummary = {
  title: string; metric: string; contribution: number; total: number; target: number; ends_at?: string;
};
export type BestProduct = {
  id?: string; name: string; qty: number; delivered?: number; returned?: number; image?: string | null;
};
export type Month = { month: string; value: number; count: number };
export type Comparison = {
  since: string; end_at: string; previous_since: string; count: number; previous_count: number;
  delivered: number; previous_delivered: number; value: number; previous_value: number;
  months?: Month[]; challenge?: ChallengeSummary | null; goals?: MemberGoal[]; best: BestProduct[];
};

export const units: Record<MemberGoal["metric"], string> = {
  units: "قطعة", points: "نقطة", variety: "منتج مختلف", orders: "طلب", repeat: "طلب متكرّر", improvement: "طلب إضافي",
};

export function goalView(done: number, target: number) {
  if (!Number.isFinite(done) || done < 0 || !Number.isFinite(target) || target <= 0) return null;
  const ratio = done / target;
  // Do not announce a rounded 100% just before the threshold.
  const raw = Math.floor(ratio * 1000 + 1e-8) / 10;
  const pct = done < target ? Math.min(raw, 99.9) : raw;
  return { share: Math.min(1, ratio), percent: (pct === 0 && done > 0 ? "<0.1" : String(pct)) + "%",
    left: Math.max(0, target - done), reached: done >= target };
}

export const reportDate = (iso: string) => new Date(iso).toLocaleDateString("ar-SY-u-nu-latn", {
  timeZone: "Asia/Damascus", day: "numeric", month: "long", year: "numeric",
});
export const reportTime = (iso: string) => new Date(iso).toLocaleTimeString("ar-SY-u-nu-latn", {
  timeZone: "Asia/Damascus", hour: "2-digit", minute: "2-digit", hour12: false,
});
