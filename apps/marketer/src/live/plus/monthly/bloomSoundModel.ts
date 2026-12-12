import type { StorefrontOptions } from "../../storefront/preferences";
import type { BloomClip } from "./bloomClips";

export type BloomPreferences = Pick<StorefrontOptions, "sound" | "soundStyle" | "haptics">;
export type BloomChoice = {
  level?: "full" | "moments";
  muted?: boolean;
  style?: BloomPreferences["soundStyle"];
  volume?: number;
  haptics?: boolean;
  reduceMotion?: boolean;
};

// Only overrides live in the account's vault. An untouched control follows the app.
export function readBloomChoice(raw: BloomChoice | null): BloomChoice {
  const volume = raw?.volume;
  return {
    level: raw?.level === "moments" || raw?.level === "full" ? raw.level : undefined,
    muted: raw?.muted === true,
    style: raw?.style === "dhahab" || raw?.style === "zumurrud" ? raw.style : undefined,
    volume: typeof volume === "number" && Number.isFinite(volume) ? Math.max(10, Math.min(100, Math.round(volume))) : undefined,
    haptics: raw?.haptics !== false,
    reduceMotion: raw?.reduceMotion === true,
  };
}

export function bloomSettings(app: BloomPreferences, local: BloomChoice) {
  const level = local.muted || app.sound === "off" ? "off" : app.sound === "moments" ? "moments" : local.level ?? "full";
  return {
    level,
    style: local.style ?? app.soundStyle,
    volume: local.volume ?? 80,
    haptics: app.haptics && local.haptics !== false,
    reduceMotion: !!local.reduceMotion,
  } as const;
}

export type BloomTouch = "active" | "dial0" | "dial1" | "edge" | "open" | "petals" | "sweep" | "notch" | "tap" | "soft" | "wait";
const paper = ["paper0", "paper1", "paper2", "paper3"] as const;
const steps = ["step1", "step2", "step3", "step4"] as const;
export type BloomCue = BloomTouch | typeof paper[number] | typeof steps[number] | "award0" | "award1" | "award2" | "award3" | "on";

export function stepCue(done: number, total: number) {
  // Scale long campaigns into the same musical progression. Only the finale resolves.
  return done >= total ? steps[3] : steps[Math.min(2, Math.floor(3 * Math.max(0, done - 1) / Math.max(1, total - 1)))];
}

export function awardCue(kind?: string) {
  return !kind || kind === "points" ? "award0" : kind === "cash" ? "award1" : kind === "product_delivery" ? "award2" : "award3";
}

export function bloomClip(cue: BloomCue, style: BloomPreferences["soundStyle"]): BloomClip {
  if (cue === "notch" || cue === "tap" || cue === "soft" || cue === "wait" ||
      cue === "paper0" || cue === "paper1" || cue === "paper2" || cue === "paper3") return cue;
  return `${style === "dhahab" ? "g" : "e"}${cue}`;
}

export const celebration = (cue: BloomCue) => cue.startsWith("step") || cue.startsWith("award");

export function audible(level: BloomPreferences["sound"], cue: BloomCue) {
  return level === "full" || level === "moments" && celebration(cue);
}

// A threshold crossing and its immediate reveal must never suppress one another.
// All paper strokes, however, share a single limit even as their timbres rotate.
export function createBloomGate() {
  const last = new Map<string, number>();
  let index = 0;
  return {
    pass(cue: BloomCue, time: number) {
      const group = cue.startsWith("paper") ? "paper" : cue;
      const gap = group === "paper" ? 69 : group === "notch" ? 51 : group === "open" ? 240 : group === "sweep" ? 120 : 55;
      if (time - (last.get(group) ?? -Infinity) < gap) return false;
      last.set(group, time);
      return true;
    },
    nextPaper() { return paper[index++ % paper.length]; },
  };
}
