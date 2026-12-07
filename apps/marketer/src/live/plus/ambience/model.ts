// What the card does with the server's decision (marketer_ambience): read it strictly, keep it on the phone, end it on
// time even offline, and play each occasion's entrance once per cycle for this account.
// - Anything the app cannot read (an unknown scene from a later server, a broken field) shows the basic card.
// - The phone's clock is corrected by the server's own `now` from the last answer, so a wrong clock neither ends a scene
//   early nor keeps it past its end.
// - An open-ended scene (weather with no schedule) is kept at most a week without an answer from the server.
import { isSceneId, type SceneId } from "./catalog.ts";

export type Layer = "manual" | "occasion" | "membership" | "weather";
export type Station = { title: string; body: string; image: string | null };
export type Ambience = {
  scene: SceneId;
  layer: Layer;
  /** The occurrence: one entrance per cycle per account. */
  cycle: string;
  until: number | null;
  title: string | null;
  greeting: string | null;
  subtitle: string | null;
  intensity: 1 | 2 | 3 | null;
  story: Station[];
  /** The occasion's year (new year, Hijri new year). */
  year: number | null;
  /** Completed years (membership, founding). */
  years: number | null;
  firstName: string | null;
};
export type Decision = {
  ambience: Ambience | null;
  nextCheck: number | null;
  /** Server time minus phone time when the answer arrived. */
  skew: number;
  receivedAt: number;
};

export const OPEN_ENDED_MS = 7 * 24 * 3600_000;
const MAX_TIMER = 2 ** 31 - 1;
const LAYERS: readonly Layer[] = ["manual", "occasion", "membership", "weather"];
const https = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^\s]*)?$/;

const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null);
const time = (value: unknown) => {
  if (value == null) return null;
  const t = Date.parse(String(value));
  return Number.isFinite(t) ? t : undefined;
};
const int = (value: unknown, min: number, max: number) => {
  const n = typeof value === "number" ? value : typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

function readStory(value: unknown): Station[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 3).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const v = item as Record<string, unknown>;
    const title = text(v.title, 40) ?? "", body = text(v.body, 240) ?? "";
    const image = typeof v.image_url === "string" && v.image_url.length <= 2048 && https.test(v.image_url) ? v.image_url : null;
    return title || body || image ? [{ title, body, image }] : [];
  });
}

/** The server's answer, or null when it cannot be read at all. */
export function readDecision(value: unknown, receivedAt: number): Decision | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1) return null;
  const nextCheck = time(v.next_check), now = time(v.now), until = time(v.until);
  if (nextCheck === undefined) return null;
  const skew = now == null ? 0 : now - receivedAt;
  const base = { nextCheck, skew, receivedAt };
  if (v.scene == null) return { ambience: null, ...base };
  const scene = v.scene, layer = v.layer as Layer, cycle = text(v.cycle, 120);
  if (!isSceneId(scene) || !LAYERS.includes(layer) || !cycle || until === undefined) return { ambience: null, ...base };
  const weather = scene === "snow" || scene === "rain";
  const years = int(v.years, 1, 200);
  if (scene === "membership" && years == null) return { ambience: null, ...base };
  return {
    ambience: {
      scene, layer, cycle, until,
      title: text(v.title, 40), greeting: text(v.greeting, 160), subtitle: text(v.subtitle, 60),
      intensity: weather ? ((int(v.intensity, 1, 3) ?? 2) as 1 | 2 | 3) : null,
      story: scene === "founding" ? readStory(v.story) : [],
      year: int(v.year, 1, 9999), years, firstName: text(v.first_name, 40),
    },
    ...base,
  };
}

/** The scene to show now, or null for the basic card. */
export function liveAmbience(decision: Decision | null | undefined, now = Date.now()): Ambience | null {
  const a = decision?.ambience;
  if (!a) return null;
  const at = now + decision.skew;
  if (a.until !== null) return at < a.until ? a : null;
  return now - decision.receivedAt < OPEN_ENDED_MS ? a : null;
}

/** When to look again on the phone: the end of the scene or the server's next boundary, whichever is first. */
export function nextWake(decision: Decision | null | undefined, now = Date.now()): number | null {
  if (!decision) return null;
  const at = now + decision.skew;
  const marks = [decision.ambience?.until ?? null, decision.nextCheck].filter((t): t is number => t !== null);
  if (decision.ambience && decision.ambience.until === null) marks.push(decision.receivedAt + decision.skew + OPEN_ENDED_MS);
  if (!marks.length) return null;
  return Math.min(MAX_TIMER, Math.max(1000, Math.min(...marks) - at + 250));
}

// ---- the entrance ----
export type Seen = { cycle: string; scene: SceneId; at: number };
export type Entry = { play: boolean; handoff: SceneId | null };
/** Scenes whose settled art gives way to the next one on the same edge, when she saw it before the schedule moved. */
const HANDOFF: Partial<Record<SceneId, SceneId>> = { eid_fitr: "ramadan" };
const HANDOFF_WITHIN = 45 * 24 * 3600_000;

/** Whether this visit plays the entrance (the first eligible visit of the cycle), and from which scene it hands off. */
export function entryFor(ambience: Ambience, seen: Seen | null | undefined, now = Date.now()): Entry {
  if (ambience.layer === "weather") return { play: false, handoff: null };
  if (seen?.cycle === ambience.cycle) return { play: false, handoff: null };
  const from = HANDOFF[ambience.scene];
  const handoff = from && seen?.scene === from && now - seen.at < HANDOFF_WITHIN ? from : null;
  return { play: true, handoff };
}

export function readSeen(value: unknown): Seen | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const cycle = text(v.cycle, 120), at = typeof v.at === "number" && Number.isFinite(v.at) ? v.at : null;
  return cycle && isSceneId(v.scene) && at !== null ? { cycle, scene: v.scene, at } : null;
}
