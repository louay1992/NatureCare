// Per-account device memory of the living rank badge. Pure, no React; persisted by rankMemoryStore.ts.
//
// - `ack`: the rank she last acknowledged on this device, and the highest one ever celebrated (`peak`). The first
//   trusted rank is only recorded (never an upgrade, even when it is high), a climb above the peak is a real upgrade
//   that plays once and is then acknowledged, and a drop (rolling window, points reversed after a return) is recorded
//   quietly so «رتبتي» can explain it. Climbing back to a rank already celebrated never celebrates it again.
// - `scenes`: the last entrance scene per rank, so the rotation never repeats the same scene directly.
// - How often the entrance plays (`scenePlays`): the owner's rule, kept in one place, with the session it counts in.
// This memory is presentation only: the rank itself always comes from the server data.
import { RANK_SCENES, isScene, type SceneId } from "./scenes.ts";
import { previousRank, symbolAt, type Rank, type RankFrom, type RankSymbol } from "./rank.ts";

export type RankAck = { tier: number; position: number; peak: number; peakTier: number };
export type RankMemory = { v: 1; ack: RankAck | null; scenes: Record<string, SceneId> };
export type RankUpgrade = { from: number; fromPosition: number; to: number; toPosition: number };
type RankRef = Pick<Rank, "tier" | "position">;

export const memoryKey = (account: string) => "rank.memory." + account;
export const emptyMemory = (): RankMemory => ({ v: 1, ack: null, scenes: {} });

const whole = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0;

export function readMemory(raw: unknown): RankMemory {
  if (!raw || typeof raw !== "object") return emptyMemory();
  const value = raw as Partial<RankMemory>;
  const a = value.ack as Partial<RankAck> | null | undefined;
  const ack = a && whole(a.tier) && whole(a.position) && whole(a.peak) && whole(a.peakTier) && a.peak! >= a.position!
    ? { tier: a.tier!, position: a.position!, peak: a.peak!, peakTier: a.peakTier! } : null;
  if (a && !ack) return emptyMemory();
  const scenes: Record<string, SceneId> = {};
  if (value.scenes && typeof value.scenes === "object" && !Array.isArray(value.scenes))
    for (const [tier, scene] of Object.entries(value.scenes)) if (isScene(scene)) scenes[tier] = scene;
  return { v: 1, ack, scenes };
}

/** How the rank now compares with the rank she last acknowledged on this device. */
export function rankShift(memory: RankMemory, rank: RankRef): "first" | "same" | "up" | "down" {
  const ack = memory.ack;
  if (!ack) return "first";
  if (rank.position > ack.position) return "up";
  if (rank.position < ack.position) return "down";
  return "same";
}

/** A confirmed upgrade still to celebrate: above everything celebrated before, from the rank she last saw. */
export function pendingUpgrade(memory: RankMemory, rank: RankRef): RankUpgrade | null {
  const ack = memory.ack;
  if (!ack || rank.position <= ack.peak) return null;
  return { from: ack.tier, fromPosition: ack.position, to: rank.tier.id, toPosition: rank.position };
}

/** What a badge shows until a confirmed upgrade plays: the rank she last saw, so the new rank never appears at rest
 * before its upgrade. Once the upgrade has played (acknowledged) nothing is held. A tier removed since has no name to
 * show, so nothing is held then. */
export function heldRank(memory: RankMemory, rank: Pick<Rank, "tier" | "position" | "tiers" | "count">): RankFrom | null {
  const upgrade = pendingUpgrade(memory, rank);
  if (!upgrade) return null;
  const from = previousRank(rank, upgrade);
  return from.title ? from : null;
}

/** Record the rank shown now (after the upgrade played, or quietly on a first load or a drop). */
export function acknowledge(memory: RankMemory, rank: RankRef): RankMemory {
  const peakUp = !memory.ack || rank.position >= memory.ack.peak;
  return { ...memory, ack: { tier: rank.tier.id, position: rank.position,
    peak: peakUp ? rank.position : memory.ack!.peak, peakTier: peakUp ? rank.tier.id : memory.ack!.peakTier } };
}

/** What a page does with the rank it shows. Only the page on screen records anything (a first load, a drop, a climb
 * back to a rank already celebrated): «حسابي» stays mounted while hidden and may hold an older snapshot than the club,
 * and two pages recording different ranks would undo each other forever. A real upgrade is reported to play, and
 * recorded only once it has been seen (`acknowledge` after the play). Nothing to record returns the same memory. */
export function reconcile(memory: RankMemory, rank: RankRef, active: boolean): { memory: RankMemory; upgrade: RankUpgrade | null } {
  const upgrade = pendingUpgrade(memory, rank);
  if (!active || upgrade) return { memory, upgrade };
  return { memory: rankShift(memory, rank) === "same" ? memory : acknowledge(memory, rank), upgrade: null };
}

/** She held a higher rank before on this device: «رتبتي» explains the rolling window. */
export const wasHigher = (memory: RankMemory, rank: RankRef) => !!memory.ack && memory.ack.peak > rank.position;

/** The last scene played for a tier, if it belongs to that tier's symbol (titles and positions are editable). Without a
 * symbol, the default ladder (tier ids 1–4 in order) is assumed. */
export function lastScene(memory: RankMemory, tier: number, symbol: RankSymbol = symbolAt(tier - 1, 4)): SceneId | null {
  const scene = memory.scenes[String(tier)];
  return scene && RANK_SCENES[symbol].includes(scene) ? scene : null;
}

export const rememberScene = (memory: RankMemory, tier: number, scene: SceneId): RankMemory =>
  ({ ...memory, scenes: { ...memory.scenes, [String(tier)]: scene } });

// ---- how often the entrance scene plays ----
/** One app launch (the process): the placements whose entrance has played since the app opened. It lives in memory and
 * is never stored, so opening the app again is a new session; coming back from the background is not. */
export type RankSession = Set<string>;
export const newRankSession = (): RankSession => new Set();
/** What may start a scene: a placement appearing (a page visit), a tap (the scene replays in «رتبتي»), an upgrade. */
export type SceneCause = "appearance" | "tap" | "upgrade";
const placeKey = (account: string, place: string) => `${account}\n${place}`;

/** The owner's decision (3 December 2026) on how often the scene plays, in one place: in full on the first appearance
 * of each placement («حسابي», the club) after the app opens, then the badge shows settled at once for the rest of the
 * session; a tap replays it, and an upgrade plays once whatever the session has seen (it counts as that placement's
 * play). The rotation (`lastScene`) stays stored, so a scene never repeats directly even across sessions. */
export function scenePlays(session: RankSession, account: string, place: string, cause: SceneCause): boolean {
  return cause !== "appearance" || !session.has(placeKey(account, place));
}
/** The placement's entrance, or an upgrade in it, has played in this session. */
export function markPlayed(session: RankSession, account: string, place: string): void {
  session.add(placeKey(account, place));
}
