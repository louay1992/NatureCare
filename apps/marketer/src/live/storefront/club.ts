import type { Goal, Programme, Reward } from "../programme.ts";
export type RewardFilter =
  "all" | "available" | "near" | "product" | "sales" | "cash" | "voucher" | "favourites";
export const rewardFilters: Record<RewardFilter, string> = {
  all: "الكل",
  available: "برصيدي الآن",
  near: "قريبة مني",
  product: "منتجات NatureCare",
  sales: "أدوات البيع",
  cash: "رصيد مالي",
  voucher:"قسائم",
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
// Any amount of money an admin may write in free text, for masking it while amounts are hidden: Latin or Arabic digits
// with their separators (and thousands written «25 000»), a multiplier (ألف، مليون…), and the unit before or after the
// figure in its usual spellings (ل.س، ل. س، ل س، ليرة، ليرات، SYP، S.P.). A figure with a multiplier counts as money even
// without a unit («25 ألف»). Points, order numbers and dates have none of these and stay as they are.
const DIGIT = "[0-9٠-٩]";
const FIGURE = `${DIGIT}(?:[0-9٠-٩,.٬٫]|\\s(?=[0-9٠-٩]{3}(?![0-9٠-٩])))*`;
const MULTIPLIER = "(?:\\s*(?:ألف|آلاف|الف|ألوف|مليون|ملايين|مليار|مليارات))";
const UNIT = "(?:ل\\s?\\.?\\s?س\\.?|ليرات(?:\\s+سورية)?|ليرة(?:\\s+سورية)?|ليره|SYP|S\\.\\s?P\\.?)[\\u064B-\\u065F]*";
// Letters (not the short vowels or tanween, so «ليرةً» still ends a word).
const LETTER = "[\\u0621-\\u064A\\u0671-\\u06D3A-Za-z]";
// The amount, with the character before it kept: it starts a text or follows a non-letter («مجلس 5» stays), and a unit
// or multiplier ends its word («3 لسنة» stays).
const MONEY = new RegExp(`(^|[^\\u0621-\\u064A\\u0671-\\u06D3A-Za-z])(?:${UNIT}\\s*${FIGURE}${MULTIPLIER}?(?!${LETTER})|${FIGURE}${MULTIPLIER}?\\s*${UNIT}(?!${LETTER})|${FIGURE}${MULTIPLIER}(?!${LETTER}))`, "gu");
/** How a masked amount reads, everywhere amounts are hidden. */
export const MASKED_MONEY = "•••• ل.س";
/** A text with every amount of money masked while amounts are hidden or the wallet is locked (an admin's reward name, a
 * description, terms, a goal's prize, a note, a history line). */
export const maskMoney = (text: string, hidden: boolean) => (hidden ? text.replace(MONEY, `$1${MASKED_MONEY}`) : text);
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
  if (!goal.prize || goal.winner_available === false || goal.eligible === false || !Number.isFinite(now) || !Number.isFinite(end) ||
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
        (filter === "voucher" && r.kind==="voucher") ||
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
