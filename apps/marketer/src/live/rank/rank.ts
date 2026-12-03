// «اللقب الحي»: the marketer's rank from the club data. Pure, no React.
//
// The rank is the highest club tier (public.marketer_club_tiers) that her level points reach. Level points are her net
// achievement points inside the rolling `level_days` window (naturecare_private.club_level_points); they never mix
// with the redeemable balance, the reserved points or the expected points, so redeeming never lowers the rank. Ranks
// are not roles: they carry no permission.
//
// Titles and thresholds are edited by the administration, so the botanical symbol follows the tier's POSITION in
// threshold order (then id), never a title or a number: the first tier is the twig, the highest of four or more is the
// medal, and the tiers between them are the flower and the wreath.

export type RankTier = { id: number; title: string; threshold: number; benefits: string };
export type RankSymbol = "twig" | "flower" | "wreath" | "medal";
export const RANK_SYMBOLS: readonly RankSymbol[] = ["twig", "flower", "wreath", "medal"];

export type Rank = {
  tier: RankTier;
  /** 0-based position of the tier in threshold order. */
  position: number;
  count: number;
  symbol: RankSymbol;
  next: RankTier | null;
  nextSymbol: RankSymbol | null;
  /** Level points still needed for the next tier (0 at the top). */
  remaining: number;
  /** 0..1 from this tier's threshold to the next one; 1 at the top. */
  progress: number;
  points: number;
  days: number;
  top: boolean;
  tiers: RankTier[];
};

/** The tiers in threshold order (then id); a tier without a usable threshold is ignored. */
export function rankTiers(tiers: readonly RankTier[] | null | undefined): RankTier[] {
  return [...(tiers ?? [])]
    .filter((t) => t && Number.isFinite(t.threshold) && Number.isFinite(t.id))
    .sort((a, b) => a.threshold - b.threshold || a.id - b.id);
}

/** The symbol of the tier at `position` among `count` tiers. */
export function symbolAt(position: number, count: number): RankSymbol {
  if (count <= 1 || position <= 0) return "twig";
  if (count <= 4) return RANK_SYMBOLS[Math.min(position, 3)];
  if (position >= count - 1) return "medal";
  // Between the twig and the medal, spread the flower and the wreath over the middle tiers in order.
  return position <= (count - 2) / 2 ? "flower" : "wreath";
}

type RankSource = { tiers?: readonly RankTier[] | null; level_points?: number | null; level_days?: number | null };

export function rankOf(data: RankSource | null | undefined): Rank | null {
  const tiers = rankTiers(data?.tiers);
  if (!tiers.length) return null;
  const raw = Number(data?.level_points);
  const points = Number.isFinite(raw) ? raw : 0;
  let position = 0;
  tiers.forEach((t, i) => { if (t.threshold <= points) position = i; });
  // Net points below the first threshold (reversed after a return) keep the entry rank: the first tier is held by all.
  const tier = tiers[position];
  const next = tiers[position + 1] ?? null;
  const days = Number.isFinite(Number(data?.level_days)) && Number(data?.level_days) > 0 ? Number(data?.level_days) : 30;
  const span = next ? next.threshold - tier.threshold : 0;
  const progress = next ? (span > 0 ? Math.max(0, Math.min(1, (points - tier.threshold) / span)) : 0) : 1;
  return {
    tier, position, count: tiers.length, symbol: symbolAt(position, tiers.length),
    next, nextSymbol: next ? symbolAt(position + 1, tiers.length) : null,
    remaining: next ? Math.max(0, Math.ceil(next.threshold - points)) : 0,
    progress, points, days, top: !next, tiers,
  };
}

/** What a screen reader says for the badge. */
export const rankA11yLabel = (rank: { tier: Pick<RankTier, "title"> }) => `رتبتك ${rank.tier.title}، عرض التفاصيل`;
/** A stable key of the rank shown (tier and position), for memoising. */
export const rankKey = (rank: Rank | null | undefined) => (rank ? `${rank.tier.id}:${rank.position}:${rank.tier.title}` : "");

/** The rank an upgrade starts from: the tier she last saw (its title may have been edited or removed since; the symbol
 * follows the position it held). */
export type RankFrom = { title: string; symbol: RankSymbol; position: number };
export function previousRank(rank: Pick<Rank, "tiers" | "count">, from: { from: number; fromPosition: number }): RankFrom {
  const tier = rank.tiers.find((t) => t.id === from.from);
  return { title: tier?.title ?? "", symbol: symbolAt(from.fromPosition, rank.count), position: from.fromPosition };
}
/** One growth step (twig → flower → wreath → medal) plays as a transformation; anything else dissolves and replays. */
export const adjacentSymbols = (from: RankSymbol, to: RankSymbol) => RANK_SYMBOLS.indexOf(to) - RANK_SYMBOLS.indexOf(from) === 1;
