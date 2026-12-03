import type { Goal, Programme, Reward } from "../programme.ts";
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
/** Store tags chosen by the admin (docs/club-admin-contract.md, `badge`). Not statuses: they never take a meaning. */
export type OfferBadge = "featured" | "new" | "limited";
export const offerBadges: Record<OfferBadge, { label: string; tone: "gold" | "brand" | "attention" }> = {
  featured: { label: "مميّز", tone: "gold" },
  new: { label: "جديد", tone: "brand" },
  limited: { label: "كمية محدودة", tone: "attention" },
};
/** The offer's tag, ignoring anything the app does not know (an older app reading a newer server). */
export function offerBadge(reward: Pick<Reward, "badge">): OfferBadge | null {
  const badge = reward.badge;
  return badge === "featured" || badge === "new" || badge === "limited" ? badge : null;
}
/** Any amount of money written in a text («25,000 ل.س», «٢٥٬٠٠٠ ل.س»), for masking it while amounts are hidden. */
const MONEY = /[0-9٠-٩][0-9٠-٩,.٬٫]*\s*ل\.س/g;
/** A text with every amount of money masked while amounts are hidden or the wallet is locked (an admin's reward name, a
 * goal's prize, a history line). */
export const maskMoney = (text: string, hidden: boolean) => (hidden ? text.replace(MONEY, "•••• ل.س") : text);
/** The name of a reward (or of a request for it) as shown and read out: while amounts are hidden a cash reward is only
 * «رصيد للمحفظة», and any amount left in another name is masked. Used for every title, row, label and sheet. */
export function rewardLabel(name: string, kind: string | null | undefined, hidden: boolean) {
  if (!hidden) return name;
  return kind === "cash" ? "رصيد للمحفظة" : maskMoney(name, true);
}
/** The honest stock line of a limited offer: the real remaining quantity, or that it ran out. */
export function stockLine(quantity: number) {
  const left = Math.max(0, Math.floor(Number(quantity) || 0));
  return left === 0 ? "نفدت الكمية حالياً" : left === 1 ? "بقيت قطعة واحدة فقط" : left === 2 ? "بقيت قطعتان فقط"
    : left <= 10 ? `بقيت ${left} قطع فقط` : `بقيت ${left} قطعة`;
}
export const rewardStages = {
  pending: "قيد المراجعة",
  preparing: "قيد التجهيز",
  with_captain: "مع الكابتن",
  fulfilled: "تم الاستلام",
  rejected: "أُلغي الاستبدال",
};
/** The latest goal response owns claim_id. A cancelled/rejected award is claimable again
 * when the server clears it; historical rejected claims must not lock the challenge. */
export function goalClaimAction(goal: Goal | undefined, now: number): "claim" | "track" | null {
  if (!goal) return null;
  if (goal.claim_id) return "track";
  const end = Date.parse(goal.ends_at);
  if (!goal.prize || goal.eligible === false || !Number.isFinite(now) || !Number.isFinite(end) ||
      !Number.isFinite(goal.progress) || !Number.isFinite(goal.target) || goal.target <= 0 ||
      goal.progress < goal.target || now >= end + 14 * 86400000) return null;
  return "claim";
}
export function clubRewards(
  data: Programme,
  filter: RewardFilter,
  search = "",
) {
  // Sets for the per-offer lookups: the store can list many offers and is filtered on every keystroke.
  const near = new Set(data.rewards
    .filter((r) => r.quantity > 0 && r.points > data.available)
    .sort((a, b) => a.points - b.points)
    .slice(0, 6)
    .map((r) => r.id));
  const favourites = new Set(data.favourites ?? []);
  const query = search.trim();
  return data.rewards.filter(
    (r) =>
      (!query ||
        (r.name + " " + r.description).includes(query)) &&
      (filter === "all" ||
        (filter === "available" &&
          r.quantity > 0 &&
          r.points <= data.available) ||
        (filter === "near" && near.has(r.id)) ||
        (filter === "favourites" && favourites.has(r.id)) ||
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
