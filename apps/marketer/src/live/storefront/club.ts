import type { Programme, Reward } from "../programme.ts";
export type RewardFilter =
  "all" | "available" | "near" | "product" | "sales" | "cash" | "favourites";
export const rewardFilters: Record<RewardFilter, string> = {
  all: "الكل",
  available: "برصيدي الآن",
  near: "قريبة مني",
  product: "منتجات NatureCare",
  sales: "أدوات البيع",
  cash: "رصيد مالي",
  favourites: "مفضّلتي",
};
export const rewardStages = {
  pending: "قيد المراجعة",
  preparing: "قيد التجهيز",
  with_captain: "مع الكابتن",
  fulfilled: "تم الاستلام",
  rejected: "أُلغي الاستبدال",
};
export function clubRewards(
  data: Programme,
  filter: RewardFilter,
  search = "",
) {
  const near = data.rewards
    .filter((r) => r.quantity > 0 && r.points > data.available)
    .sort((a, b) => a.points - b.points)
    .slice(0, 6)
    .map((r) => r.id);
  return data.rewards.filter(
    (r) =>
      (!search.trim() ||
        (r.name + " " + r.description).includes(search.trim())) &&
      (filter === "all" ||
        (filter === "available" &&
          r.quantity > 0 &&
          r.points <= data.available) ||
        (filter === "near" && near.includes(r.id)) ||
        (filter === "favourites" && data.favourites?.includes(r.id)) ||
        r.category === filter ||
        (r.kind === filter && r.category !== "sales")),
  );
}
export function clubLevel(data: Programme) {
  const tiers = [...(data.tiers ?? [])].sort(
      (a, b) => a.threshold - b.threshold || a.id - b.id,
    ),
    points = data.level_points ?? 0,
    current = [...tiers].reverse().find((t) => t.threshold <= points),
    next = tiers.find((t) => t.threshold > points);
  return {
    current,
    next,
    points,
    progress: next
      ? Math.max(
          0,
          Math.min(
            1,
            (points - (current?.threshold ?? 0)) /
              (next.threshold - (current?.threshold ?? 0)),
          ),
        )
      : current
        ? 1
        : 0,
  };
}
export const rewardProgress = (available: number, reward?: Reward | null) =>
  reward && reward.points > 0
    ? Math.max(0, Math.min(1, available / reward.points))
    : 0;
export const validRecipient = (name: string, phone: string, address: string) =>
  name.trim().length >= 2 &&
  name.trim().length <= 120 &&
  /^\+?[0-9]{8,15}$/.test(phone) &&
  address.trim().length >= 5 &&
  address.trim().length <= 500;
