// The level celebration's rules: when the popup for a new club tier is due, what it says, what the share card says and
// how the plant replays inside it. Pure functions, no React; the popup lives in TierCelebration.tsx.
//
// Once only, per marketer, on this phone: the memory (stored in the vault, so it survives restarts) is the tier last
// celebrated, or the tier she held when this phone first saw the club, with the server crossing it belonged to
// (marketer_programme().tier_up, written by the club_tier_push migration). A tier above the memory is due; falling
// below lowers the memory so a regained tier is due again; a newer server crossing of the same tier (she fell back and
// regained while the app was closed) is due again; the starting tier is never a celebration.
import { BLOOM_AT, GARDEN_TIMING, pointsWord, reachedCount, sortTiers, type GardenTier, type PlantScript } from "./garden.ts";
import { programmeDateFull } from "./pointsHistory.ts";

export type TierUp = { id: number; tier_id: number; at: string };
export type CelebrationMemory = { tier: number; crossing: number | null };
export type CelebrationInput = {
  tiers: readonly GardenTier[] | undefined;
  levelPoints: number;
  tierUp?: TierUp | null;
  memory: CelebrationMemory | null;
  now: number;
  /** The tier of a push she tapped (`celebrate` in its url). */
  requested?: number | null;
};
/** `due`: the tier to celebrate now (the memory is stored only once the popup is shown). `memory`: what to store
 * when nothing is due (a first visit, a fall back, a crossing adopted). */
export type CelebrationDecision = { due: GardenTier | null; memory: CelebrationMemory | null };

/** A server crossing this old is not celebrated on a phone that has never seen her club (a reinstall). */
export const CELEBRATION_FRESH_DAYS = 7;
/** From the pollen burst to the popup: the petals finish opening (bloom - burstAfter = 440 ms) and rest ~0.56 s. */
export const CELEBRATE_AFTER_BLOOM = GARDEN_TIMING.bloom - GARDEN_TIMING.burstAfter + 560;
/** With reduced motion the flower is shown open at once; the popup follows after a calm pause. */
export const CELEBRATE_AFTER_STILL = 420;

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;
export function readTierUp(value: unknown): TierUp | null {
  const v = value as Partial<TierUp> | null;
  return v && isCount(v.id) && isCount(v.tier_id) && typeof v.at === "string" && !Number.isNaN(Date.parse(v.at))
    ? { id: v.id, tier_id: v.tier_id, at: v.at } : null;
}
export function readMemory(value: unknown): CelebrationMemory | null {
  const v = value as Partial<CelebrationMemory> | null;
  return v && isCount(v.tier) ? { tier: v.tier, crossing: isCount(v.crossing) ? v.crossing : null } : null;
}

export function celebrationDue({ tiers, levelPoints, tierUp, memory, now, requested }: CelebrationInput): CelebrationDecision {
  const sorted = sortTiers(tiers);
  const current = sorted[reachedCount(Number.isFinite(levelPoints) ? levelPoints : 0, sorted) - 1];
  if (!current) return { due: null, memory };
  const rank = (id: number) => sorted.findIndex((t) => t.id === id);
  const celebrable = current.threshold > 0;
  const crossing = tierUp && tierUp.tier_id === current.id ? tierUp : null;
  const known = memory && rank(memory.tier) >= 0 ? memory : null;
  if (!known) {
    const fresh = crossing && now - Date.parse(crossing.at) <= CELEBRATION_FRESH_DAYS * 86400000;
    if (celebrable && (fresh || requested === current.id)) return { due: current, memory };
    return { due: null, memory: { tier: current.id, crossing: crossing?.id ?? null } };
  }
  const was = rank(known.tier), is = rank(current.id);
  if (is < was) return { due: null, memory: { tier: current.id, crossing: known.crossing } };
  if (is > was) return celebrable ? { due: current, memory } : { due: null, memory: { tier: current.id, crossing: known.crossing } };
  if (crossing && known.crossing == null) return { due: null, memory: { tier: current.id, crossing: crossing.id } };
  if (crossing && known.crossing != null && crossing.id > known.crossing && celebrable) return { due: current, memory };
  return { due: null, memory };
}

/** The memory once the popup for `tier` has been shown. */
export function celebrated(tier: GardenTier, tierUp: TierUp | null | undefined, memory: CelebrationMemory | null): CelebrationMemory {
  return { tier: tier.id, crossing: tierUp && tierUp.tier_id === tier.id ? tierUp.id : memory?.crossing ?? null };
}

export function celebrationCopy(tiers: readonly GardenTier[] | undefined, tier: GardenTier) {
  const sorted = sortTiers(tiers);
  const next = sorted[sorted.findIndex((t) => t.id === tier.id) + 1];
  const body = tier.benefits?.trim() || "مستوى تقدير جديد في NatureCare Plus، يليق بإنجازكِ.";
  const nextLine = next ? `القادم: ${next.title} · عند ${pointsWord(next.threshold)}` : "وصلتِ إلى أعلى مستوى تقدير";
  return {
    eyebrow: "أزهر مستوى جديد",
    title: tier.title,
    body,
    next: nextLine,
    label: `أزهر مستوى جديد: ${tier.title}. ${nextLine.replace(" · ", " ")}`,
  };
}

/** The image she shares: the achievement and the day only (Damascus clock), never balances, money or phone numbers. */
export function shareCardCopy(tier: GardenTier, now: number) {
  const headline = `أزهر مستوى ${tier.title} في NatureCare Plus`;
  return { headline, date: programmeDateFull(new Date(now).toISOString()), message: `${headline} 🌸`, filename: "NatureCare-level.png" };
}

/** One replay of the plant in the popup: the seed sprouts, grows to a full bud, opens on linear time (the petal geometry
 * eases it) and bursts with gold pollen; the open flower holds, then fades out (`fade`) to a visible `floor` where the
 * seed takes its place and fades in (`fadeIn`): the plant never vanishes between replays. The first replay fades in from
 * hidden with the seed (`firstIn`). After `plays` replays (under half a minute) the open flower rests: moving content
 * never runs on indefinitely. */
export function celebrationLoop() {
  const T = GARDEN_TIMING;
  const grow = { at: 240, ms: 1500 };
  const open = grow.at + grow.ms;
  const script: PlantScript = {
    from: 0,
    steps: [{ at: grow.at, to: BLOOM_AT, ms: grow.ms, curve: "out" }, { at: open, to: 1, ms: T.bloom, curve: "linear" }],
    burst: open + T.burstAfter,
  };
  const hold = 1600, fade = 240;
  return { script, hold, fade, fadeIn: 200, firstIn: 160, floor: 0.15, cycle: script.burst! + T.burst + hold + fade, plays: 4 };
}
