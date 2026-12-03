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

/** Durations (ms), tunable in one place. Entrances 0.8–1.4 s, the upgrade 1.6–2.2 s. */
export const RANK_TIMING = {
  scene: {
    firstLeaf: 1150, dewDrop: 1250, breeze: 1150,
    bloom: 1250, orbit: 1250, awaken: 1300,
    complete: 1250, rhythm: 1200, seal: 1100,
    crowning: 1400, signature: 1350, unfolding: 1300,
  } satisfies Record<SceneId, number>,
  upgrade: 1900,
  /** A touch: the reaction there and back. */
  touch: 380,
  /** The light that runs along the edge on a touch. */
  sweep: 520,
  /** Touching mid-scene: the remaining motion closes in this time. */
  settle: 180,
  /** Reduced motion: the whole badge fades in instead. */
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
