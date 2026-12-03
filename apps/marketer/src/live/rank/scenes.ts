// The entrance scenes of each rank and how they rotate. Pure, no React. The scene is presentation only: it never
// decides the rank.
import type { RankSymbol } from "./rank.ts";

export type SceneId =
  | "firstLeaf" | "dewDrop" | "breeze"
  | "bloom" | "orbit" | "awaken"
  | "complete" | "rhythm" | "seal"
  | "crowning" | "signature" | "unfolding";

export const RANK_SCENES: Record<RankSymbol, readonly [SceneId, SceneId, SceneId]> = {
  twig: ["firstLeaf", "dewDrop", "breeze"],
  flower: ["bloom", "orbit", "awaken"],
  wreath: ["complete", "rhythm", "seal"],
  medal: ["crowning", "signature", "unfolding"],
};

const TITLES: Record<SceneId, string> = {
  firstLeaf: "أول ورقة", dewDrop: "قطرة الندى", breeze: "نسمة البداية",
  bloom: "التفتح", orbit: "مدار البتلات", awaken: "صحوة الزهرة",
  complete: "الإكليل المكتمل", rhythm: "إيقاع الإتقان", seal: "الختم النباتي",
  crowning: "تتويج الإنجاز", signature: "توقيع السفيرة", unfolding: "الوسام المتفتح",
};
export const sceneTitle = (scene: SceneId) => TITLES[scene];

/** Durations (ms), tunable in one place. The tempo is part of each rank's signature (poses.ts): the twig light and
 * quick (≈0.7 s), the flower soft (≈0.9 s), the wreath measured (≈1 s), the medal slow and weighty (≈1.1 s). The
 * upgrade 1.6–2.2 s. */
export const RANK_TIMING = {
  scene: {
    firstLeaf: 700, dewDrop: 740, breeze: 660,
    bloom: 900, orbit: 920, awaken: 880,
    complete: 1000, rhythm: 1040, seal: 960,
    crowning: 1150, signature: 1100, unfolding: 1120,
  } satisfies Record<SceneId, number>,
  upgrade: 1900,
  /** A touch: the reaction there and back. */
  touch: 380,
  /** The light that runs along the edge on a touch. */
  sweep: 520,
  /** Touching mid-scene: the remaining motion closes in this time. */
  settle: 180,
  /** A tap at rest: «رتبتي» opens this long after the press, so the touch reaction is seen before the sheet covers it. */
  opens: 120,
  /** Reduced motion: the motif and the name fade in over the core on a first appearance; also the quiet appearance of a
   * motif that waited when the scene went elsewhere. */
  fade: 200,
};

/** The next scene for a rank: any of its scenes except the last one played, so it never repeats directly. */
export function nextScene(symbol: RankSymbol, last: SceneId | null | undefined, random: () => number = Math.random): SceneId {
  const all = RANK_SCENES[symbol];
  const pool = last && all.includes(last) ? all.filter((s) => s !== last) : [...all];
  const pick = Math.floor(Math.max(0, Math.min(0.999999, random())) * pool.length);
  return pool[pick];
}

export const isScene = (value: unknown): value is SceneId => typeof value === "string" && Object.hasOwn(TITLES, value);
