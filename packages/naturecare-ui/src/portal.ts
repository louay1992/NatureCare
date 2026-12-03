// The living portal engine: the floating NatureCare Plus mark (owner's brief 1.2, 3 December 2026). Pure, no React and no
// React Native, so every rule is unit-tested (apps/marketer/tests/portal.test.ts) and the component only plays it.
//
// - Scenes: six families the mark plays on its own (hop, flip, spin, dance, tour, greet), each a set of keyframe tracks
//   for the logo and for the word «Plus» that start and end at rest. Values are offsets from the resting pose: x/y in dp,
//   rotate in degrees, scale as a factor, shadow as a factor of the resting shadow.
// - The scheduler picks the next scene by weight, never the same family twice in a row, keeps the big ones (flip, tour)
//   apart, and waits a varied gap between scenes. The history lives in memory only: nothing about it is stored or sent.
// - Geometry: where the mark may rest (the logo, the word above it and the touch margin inside the area), a position kept
//   as physical fractions of that area (never mirrored for RTL), the nearest valid place out of reserved zones, and a safe
//   lane for a tour.
// - The gesture machine: a tap opens, a long press arms a drag, a drag moves and commits once, a cancel reverts.
// - The follower: the word trails the logo by its velocity within a few dp and degrees, less near an edge.
// Functions marked 'worklet' also run on the UI thread (Reanimated) during a drag.

export type SceneFamily = "hop" | "flip" | "spin" | "dance" | "tour" | "greet";
export type SceneId =
  | "hop.single" | "hop.double"
  | "flip.somersault" | "flip.roll"
  | "spin.turn"
  | "dance.sway" | "dance.bounce"
  | "tour.arc" | "tour.steps"
  | "greet.bow" | "greet.nod";
export type Personality = "lively" | "calm" | "still";
/** Curves the component maps to Reanimated easings: `out` arrivals, `inOut` on-screen moves, `rise` a decelerating jump,
 * `fall` gravity on the way down, `settle` a small overshoot, `linear` steady turns. */
export type SceneEase = "out" | "inOut" | "rise" | "fall" | "settle" | "linear";
export type Segment = { to: number; ms: number; ease: SceneEase };
export type TrackName = "x" | "y" | "rotate" | "scaleX" | "scaleY" | "shadow" | "wx" | "wy" | "wr";
export type Scene = { id: SceneId; family: SceneFamily; total: number; tracks: Partial<Record<TrackName, Segment[]>> };
/** What a scene may use: a lane for a tour (`dx`, `dy` from the resting place) and lateral room for a roll. */
export type SceneRoom = { tour: { dx: number; dy: number } | null; roll: number };

export const SCENE_FAMILIES: readonly SceneFamily[] = ["hop", "flip", "spin", "dance", "tour", "greet"];
export const SCENES: readonly SceneId[] = ["hop.single", "hop.double", "flip.somersault", "flip.roll", "spin.turn", "dance.sway", "dance.bounce",
  "tour.arc", "tour.steps", "greet.bow", "greet.nod"];
export const familyOf = (id: SceneId) => id.split(".")[0] as SceneFamily;
export const REST: Record<TrackName, number> = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1, shadow: 1, wx: 0, wy: 0, wr: 0 };

/** Timing of the portal (ms) and its limits (dp, degrees). Design starting points from the brief, tuned in the preview. */
export const PORTAL_MOTION = {
  press: 110,
  longPress: 350,
  slop: 10,
  lift: 140,
  liftScale: 1.04,
  settleMin: 250,
  settleMax: 450,
  open: 420,
  close: 360,
  reducedFade: 160,
  stagger: 50,
  /** The word's lag behind the logo while dragging, and its tilt. */
  maxLag: 22,
  maxTilt: 4,
  /** Quiet after scrolling or typing before a scene may play again. */
  quietAfter: 2500,
  firstScene: [2500, 4500] as const,
  gap: { lively: [8000, 16000] as const, calm: [14000, 24000] as const },
} as const;

// ---------------------------------------------------------------------------------------------------------------- scenes

type Step = [to: number | null, ms: number, ease?: SceneEase];

/** A track from steps; `null` holds the current value. */
function track(name: TrackName, steps: Step[]): Segment[] {
  let value = REST[name];
  return steps.map(([to, ms, ease = "out"]) => {
    if (to !== null) value = to;
    return { to: value, ms, ease };
  });
}

/** Pads every track with a hold so all end together, and returns the scene. */
function scene(id: SceneId, raw: Partial<Record<TrackName, Step[]>>): Scene {
  const tracks: Partial<Record<TrackName, Segment[]>> = {};
  let total = 0;
  for (const [name, steps] of Object.entries(raw) as [TrackName, Step[]][]) {
    tracks[name] = track(name, steps);
    total = Math.max(total, steps.reduce((sum, [, ms]) => sum + ms, 0));
  }
  for (const [name, segments] of Object.entries(tracks) as [TrackName, Segment[]][]) {
    const length = segments.reduce((sum, s) => sum + s.ms, 0);
    if (length < total) segments.push({ to: segments[segments.length - 1].to, ms: total - length, ease: "linear" });
  }
  return { id, family: familyOf(id), total, tracks };
}

/** The scene, shaped for the room it has. `turn` is the direction of a spin or a roll (1 clockwise / to the right). */
export function buildScene(id: SceneId, room: SceneRoom = { tour: null, roll: 0 }, turn: 1 | -1 = 1): Scene {
  switch (id) {
    case "hop.single":
      // Crouch, spring up and stretch, fall, squash on landing, settle. The shadow shrinks in the air.
      return scene(id, {
        y: [[0, 110], [-24, 250, "rise"], [0, 210, "fall"], [null, 90], [0, 200]],
        scaleY: [[0.9, 110], [1.06, 140, "out"], [1, 110], [null, 210], [0.92, 90, "out"], [1, 200, "settle"]],
        scaleX: [[1.07, 110], [0.96, 140, "out"], [1, 110], [null, 210], [1.06, 90, "out"], [1, 200, "settle"]],
        shadow: [[1.06, 110], [0.62, 250, "rise"], [1, 210, "fall"], [1.08, 90], [1, 200]],
        // The word starts late, lags on the way up and bounces lightly after the landing.
        wy: [[0, 180], [-6, 260, "rise"], [4, 230, "fall"], [-2, 120, "out"], [0, 170, "settle"]],
      });
    case "hop.double":
      // Two smaller hops in a different rhythm: short, then a little higher.
      return scene(id, {
        y: [[0, 90], [-12, 170, "rise"], [0, 140, "fall"], [null, 70], [-17, 200, "rise"], [0, 170, "fall"], [null, 60], [0, 160]],
        scaleY: [[0.94, 90], [1.03, 170], [1, 140], [0.95, 70, "out"], [1.04, 200], [1, 170], [0.94, 60, "out"], [1, 160, "settle"]],
        scaleX: [[1.04, 90], [0.98, 170], [1, 140], [1.04, 70, "out"], [0.97, 200], [1, 170], [1.04, 60, "out"], [1, 160, "settle"]],
        shadow: [[1.03, 90], [0.8, 170, "rise"], [1, 140, "fall"], [1.04, 70], [0.74, 200, "rise"], [1, 170, "fall"], [1.04, 60], [1, 160]],
        wy: [[0, 150], [-4, 170, "rise"], [2, 150, "fall"], [-5, 200, "rise"], [3, 170, "fall"], [0, 220, "settle"]],
      });
    case "flip.somersault":
      // A full somersault in the air: crouch, jump, turn once while airborne, land upright with a squash. The mark spends
      // under a third of a second turning, so it is never on its edge or hidden long enough to lose it.
      return scene(id, {
        y: [[0, 130], [-34, 260, "rise"], [0, 240, "fall"], [null, 90], [0, 210]],
        rotate: [[0, 150], [turn * 360, 440, "inOut"], [null, 290]],
        scaleY: [[0.88, 130], [1, 120], [null, 380], [0.9, 90, "out"], [1, 160, "settle"]],
        scaleX: [[1.08, 130], [1, 120], [null, 380], [1.07, 90, "out"], [1, 160, "settle"]],
        shadow: [[1.08, 130], [0.5, 260, "rise"], [1, 240, "fall"], [1.1, 90], [1, 160]],
        // The word follows the path on its own and stays readable: it never turns with the mark.
        wy: [[0, 200], [-10, 260, "rise"], [5, 260, "fall"], [-2, 120], [0, 160, "settle"]],
        wr: [[0, 260], [turn * -4, 220, "inOut"], [turn * 3, 200, "inOut"], [0, 200, "settle"]],
      });
    case "flip.roll": {
      // A sideways roll over a short distance and back, turning like a wheel each way.
      const dx = turn * Math.min(28, Math.max(0, room.roll));
      return scene(id, {
        x: [[0, 90], [dx, 420, "inOut"], [null, 160], [0, 420, "inOut"], [0, 120]],
        rotate: [[turn * -6, 90], [turn * 360, 420, "inOut"], [null, 160], [0, 420, "inOut"], [0, 120]],
        y: [[2, 90], [-4, 210, "rise"], [0, 210, "fall"], [null, 160], [-4, 210, "rise"], [0, 210, "fall"], [0, 120]],
        wx: [[0, 120], [turn * -8, 380, "inOut"], [turn * 4, 220, "inOut"], [turn * 7, 380, "inOut"], [0, 210, "settle"]],
      });
    }
    case "spin.turn":
      // One measured turn about its centre on the spot: a short wind-up the other way, the turn, a slow finish. The word
      // swings round a short arc above it and comes back, its letters kept upright.
      return scene(id, {
        rotate: [[turn * -14, 160, "out"], [turn * 360, 640, "inOut"], [null, 180]],
        scaleX: [[1, 160], [0.94, 240, "inOut"], [1, 400, "settle"], [1, 180]],
        scaleY: [[1, 160], [0.94, 240, "inOut"], [1, 400, "settle"], [1, 180]],
        wx: [[0, 200], [turn * 14, 300, "inOut"], [turn * -10, 300, "inOut"], [0, 180, "settle"]],
        wy: [[0, 200], [5, 300, "inOut"], [5, 300, "inOut"], [0, 180, "settle"]],
        wr: [[0, 200], [turn * 5, 300, "inOut"], [turn * -4, 300, "inOut"], [0, 180, "settle"]],
      });
    case "dance.sway":
      // Two steps to each side with a lean, a small lift on each beat, and a balanced finish.
      return scene(id, {
        x: [[-7, 220, "inOut"], [7, 300, "inOut"], [-6, 300, "inOut"], [5, 280, "inOut"], [0, 260, "settle"]],
        rotate: [[-6, 220, "inOut"], [6, 300, "inOut"], [-5, 300, "inOut"], [4, 280, "inOut"], [0, 260, "settle"]],
        scaleX: [[1.04, 110], [1, 110], [1.04, 150], [1, 150], [1.04, 150], [1, 150], [1.03, 140], [1, 140], [1, 260]],
        scaleY: [[1.04, 110], [1, 110], [1.04, 150], [1, 150], [1.04, 150], [1, 150], [1.03, 140], [1, 140], [1, 260]],
        // The word sways a beat late, then a little jump at the end.
        wx: [[0, 120], [5, 260, "inOut"], [-6, 300, "inOut"], [5, 300, "inOut"], [-3, 220, "inOut"], [0, 160]],
        wr: [[0, 120], [4, 260, "inOut"], [-4, 300, "inOut"], [4, 300, "inOut"], [0, 220, "inOut"], [0, 160]],
        wy: [[0, 1180], [-7, 100, "rise"], [0, 80, "fall"]],
      });
    case "dance.bounce":
      // Three bouncy beats, tilting one way then the other, ending with a little lift and a balanced landing.
      return scene(id, {
        y: [[-7, 160, "rise"], [0, 130, "fall"], [-7, 160, "rise"], [0, 130, "fall"], [-10, 180, "rise"], [0, 150, "fall"], [0, 210]],
        rotate: [[5, 290, "inOut"], [-5, 290, "inOut"], [0, 330, "inOut"], [0, 210]],
        scaleY: [[1.04, 160], [0.95, 130, "out"], [1.04, 160], [0.95, 130, "out"], [1.05, 180], [0.94, 150, "out"], [1, 210, "settle"]],
        scaleX: [[0.97, 160], [1.05, 130, "out"], [0.97, 160], [1.05, 130, "out"], [0.96, 180], [1.06, 150, "out"], [1, 210, "settle"]],
        shadow: [[0.85, 160], [1.05, 130], [0.85, 160], [1.05, 130], [0.8, 180], [1.06, 150], [1, 210]],
        wy: [[0, 90], [-5, 160, "rise"], [2, 130, "fall"], [-5, 160, "rise"], [2, 130, "fall"], [-9, 180, "rise"], [0, 260, "settle"]],
        wr: [[0, 90], [-3, 290, "inOut"], [3, 290, "inOut"], [0, 440, "settle"]],
      });
    case "tour.arc": {
      // Leaves its place along a short curve to a nearby point in a safe lane, pauses, and comes back.
      const { dx, dy } = room.tour ?? { dx: 0, dy: 0 };
      return scene(id, {
        x: [[dx * 0.5, 280, "inOut"], [dx, 280, "out"], [null, 260], [dx * 0.5, 260, "inOut"], [0, 300, "settle"]],
        y: [[dy - 14, 280, "rise"], [dy, 280, "fall"], [null, 260], [dy - 10, 260, "rise"], [0, 300, "fall"]],
        rotate: [[Math.sign(dx) * 6, 280, "inOut"], [0, 280, "out"], [null, 260], [Math.sign(dx) * -5, 260, "inOut"], [0, 300, "settle"]],
        shadow: [[0.75, 280], [1, 280], [null, 260], [0.8, 260], [1, 300]],
        // The word trails the path the way it trails a drag, then catches up on the way home.
        wx: [[-Math.sign(dx) * 10, 300, "inOut"], [Math.sign(dx) * 4, 300, "inOut"], [0, 240, "settle"], [Math.sign(dx) * 9, 260, "inOut"], [0, 280, "settle"]],
        wy: [[6, 300, "inOut"], [-3, 300, "inOut"], [0, 240, "settle"], [5, 260, "inOut"], [0, 280, "settle"]],
      });
    }
    case "tour.steps": {
      // Two light hops along the lane, a short look round, two hops back.
      const { dx, dy } = room.tour ?? { dx: 0, dy: 0 };
      return scene(id, {
        x: [[dx * 0.5, 230, "inOut"], [dx, 230, "inOut"], [null, 220], [dx * 0.5, 230, "inOut"], [0, 230, "inOut"], [0, 160]],
        y: [[dy * 0.5 - 12, 115, "rise"], [dy * 0.5, 115, "fall"], [dy - 12, 115, "rise"], [dy, 115, "fall"], [null, 220],
          [dy * 0.5 - 12, 115, "rise"], [dy * 0.5, 115, "fall"], [-10, 115, "rise"], [0, 115, "fall"], [0, 160]],
        rotate: [[0, 460], [-5, 110, "inOut"], [5, 110, "inOut"], [0, 460, "inOut"], [0, 160]],
        wx: [[-Math.sign(dx) * 8, 240, "inOut"], [-Math.sign(dx) * 6, 230], [0, 230, "settle"], [Math.sign(dx) * 8, 240, "inOut"], [Math.sign(dx) * 5, 220], [0, 140, "settle"]],
        wy: [[4, 240], [2, 230], [0, 230, "settle"], [4, 240], [2, 220], [0, 140, "settle"]],
      });
    }
    case "greet.bow":
      // A short bow (a lean and a dip), a light rebound and back upright. The word tips back as if returning it.
      return scene(id, {
        rotate: [[-9, 220, "out"], [null, 150], [3, 180, "out"], [0, 250, "settle"]],
        y: [[3, 220, "out"], [null, 150], [-2, 180, "out"], [0, 250, "settle"]],
        scaleY: [[0.96, 220], [null, 150], [1.02, 180], [1, 250, "settle"]],
        wr: [[0, 120], [6, 220, "out"], [null, 120], [-3, 180, "out"], [0, 260, "settle"]],
        wy: [[0, 120], [2, 220, "out"], [null, 120], [-2, 180, "out"], [0, 260, "settle"]],
      });
    case "greet.nod":
      // Two quick nods, lighter than a bow, to break up the bigger scenes.
      return scene(id, {
        rotate: [[-6, 140, "out"], [1, 140, "inOut"], [-5, 140, "out"], [0, 220, "settle"], [0, 160]],
        y: [[2, 140], [0, 140], [2, 140], [0, 220, "settle"], [0, 160]],
        wr: [[0, 90], [4, 150, "out"], [-2, 150, "inOut"], [3, 150, "out"], [0, 300, "settle"]],
      });
  }
}

/** The scene ids a personality may play (`still` plays none; `calm` has no tour, flip or turn). */
export function scenesFor(personality: Personality): readonly SceneId[] {
  if (personality === "still") return [];
  if (personality === "calm") return ["greet.bow", "greet.nod", "hop.double", "dance.sway"];
  return SCENES;
}

const FAMILY_WEIGHT: Record<SceneFamily, number> = { greet: 3, dance: 2.5, hop: 2.5, spin: 1.5, flip: 1, tour: 1 };
const BIG: readonly SceneFamily[] = ["flip", "tour"];
const LIGHT: readonly SceneFamily[] = ["greet", "hop", "dance"];

/** The next scene, or null when none may play. Rules: never the family just played; a flip or a tour never within three
 * scenes of another one; the first scene of a session is a light one; a variant just played in its family waits its turn;
 * a tour needs a lane and a roll needs lateral room. */
export function pickScene({ personality, history, room, random }: {
  personality: Personality; history: readonly SceneId[]; room: SceneRoom; random: () => number;
}): SceneId | null {
  const last = history[history.length - 1];
  const recentBig = history.slice(-3).some((id) => BIG.includes(familyOf(id)));
  const candidates = scenesFor(personality).filter((id) => {
    const family = familyOf(id);
    if (last && familyOf(last) === family) return false;
    if (!history.length && !LIGHT.includes(family)) return false;
    if (recentBig && BIG.includes(family)) return false;
    if (family === "tour" && !room.tour) return false;
    if (id === "flip.roll" && room.roll < 20) return false;
    return true;
  });
  if (!candidates.length) return null;
  // A variant played last time in its family yields to its sibling when it has one.
  const fresh = candidates.filter((id) => {
    const siblings = candidates.filter((other) => familyOf(other) === familyOf(id));
    const lastOfFamily = [...history].reverse().find((other) => familyOf(other) === familyOf(id));
    return siblings.length < 2 || lastOfFamily !== id;
  });
  const pool = fresh.length ? fresh : candidates;
  const weights = pool.map((id) => FAMILY_WEIGHT[familyOf(id)] / pool.filter((other) => familyOf(other) === familyOf(id)).length);
  let pick = random() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < pool.length; i++) {
    pick -= weights[i];
    if (pick < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** The wait before the next scene: a little sooner after the mark appears, then a varied gap by personality. */
export function sceneGap(personality: Personality, random: () => number, first = false): number | null {
  if (personality === "still") return null;
  const [min, max] = first ? PORTAL_MOTION.firstScene : PORTAL_MOTION.gap[personality];
  return Math.round(min + random() * (max - min));
}

// -------------------------------------------------------------------------------------------------------------- geometry

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };
/** The mark's parts around the logo centre: the logo, the word above it and the gap between them. */
export type PortalFrame = { logo: number; word: number; gap: number; wordWidth: number; margin: number };
export const PORTAL_FRAME: PortalFrame = { logo: 52, word: 16, gap: 3, wordWidth: 44, margin: 16 };
/** Where the logo centre may be. */
export type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
/** A kept position: physical fractions of the bounds, 0 on the left and the top. Never mirrored for RTL. */
export type PortalSpot = { fx: number; fy: number };
/** Bottom left, above the navigation bar (the brief's starting point). */
export const DEFAULT_SPOT: PortalSpot = { fx: 0, fy: 1 };

/** How far the mark reaches from the logo centre: the word above, the logo's half and its shadow below, and the
 * wider of the logo and the word sideways. */
export function extentsOf(frame: PortalFrame = PORTAL_FRAME) {
  const half = frame.logo / 2;
  return { left: Math.max(half, frame.wordWidth / 2), right: Math.max(half, frame.wordWidth / 2), top: half + frame.gap + frame.word, bottom: half + 4 };
}

/** The logo centre's range inside an area of `size`, keeping the whole mark `frame.margin` away from every edge. */
export function boundsOf(size: Size, frame: PortalFrame = PORTAL_FRAME): Bounds {
  const e = extentsOf(frame);
  const minX = frame.margin + e.left, maxX = size.width - frame.margin - e.right;
  const minY = frame.margin + e.top, maxY = size.height - frame.margin - e.bottom;
  return { minX, maxX: Math.max(minX, maxX), minY, maxY: Math.max(minY, maxY) };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const unit = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? clamp(value, 0, 1) : null;

/** A stored spot, or null when nothing usable is there (an older or damaged value). */
export function readSpot(raw: unknown): PortalSpot | null {
  if (!raw || typeof raw !== "object") return null;
  const fx = unit((raw as Record<string, unknown>).fx), fy = unit((raw as Record<string, unknown>).fy);
  return fx === null || fy === null ? null : { fx, fy };
}

export function pointOf(spot: PortalSpot, bounds: Bounds): Point {
  return { x: bounds.minX + spot.fx * (bounds.maxX - bounds.minX), y: bounds.minY + spot.fy * (bounds.maxY - bounds.minY) };
}

export function spotOf(point: Point, bounds: Bounds): PortalSpot {
  const w = bounds.maxX - bounds.minX, h = bounds.maxY - bounds.minY;
  return { fx: w > 0 ? clamp((point.x - bounds.minX) / w, 0, 1) : 0, fy: h > 0 ? clamp((point.y - bounds.minY) / h, 0, 1) : 1 };
}

export function clampPoint(point: Point, bounds: Bounds): Point {
  "worklet";
  return { x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)), y: Math.min(bounds.maxY, Math.max(bounds.minY, point.y)) };
}

/** The mark's rectangle with its logo centre at `point`. */
export function markRect(point: Point, frame: PortalFrame = PORTAL_FRAME): Rect {
  const e = extentsOf(frame);
  return { x: point.x - e.left, y: point.y - e.top, width: e.left + e.right, height: e.top + e.bottom };
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The closest place to `point` inside the bounds where the mark covers no reserved zone (the order button, a floating
 * bar). When no place is free, the clamped point. */
export function nearestFree(point: Point, bounds: Bounds, reserved: readonly Rect[], frame: PortalFrame = PORTAL_FRAME): Point {
  const start = clampPoint(point, bounds);
  const free = (p: Point) => !reserved.some((zone) => overlaps(markRect(p, frame), zone));
  if (free(start)) return start;
  const e = extentsOf(frame);
  const candidates: Point[] = [];
  for (const zone of reserved) {
    candidates.push(
      { x: zone.x - e.right - 1, y: start.y }, { x: zone.x + zone.width + e.left + 1, y: start.y },
      { x: start.x, y: zone.y - e.bottom - 1 }, { x: start.x, y: zone.y + zone.height + e.top + 1 },
    );
  }
  const valid = candidates.map((p) => clampPoint(p, bounds)).filter(free);
  if (!valid.length) return start;
  return valid.reduce((best, p) => (Math.hypot(p.x - start.x, p.y - start.y) < Math.hypot(best.x - start.x, best.y - start.y) ? p : best));
}

/** The room a list leaves at its end (or its start) so the resting mark never covers its last (or first) row: from the
 * mark's top to the area's bottom when it rests in the bottom band, from the area's top to the mark's bottom when it
 * rests in the top band, nothing in the middle (content scrolls out from under it there). Whole dp, plus a breath. */
export function portalInset(point: Point, size: Size, frame: PortalFrame = PORTAL_FRAME): { top: number; bottom: number } {
  const rect = markRect(point, frame);
  const band = size.height * 0.4;
  const breath = 8;
  return {
    top: rect.y < band ? Math.ceil(rect.y + rect.height + breath) : 0,
    bottom: rect.y + rect.height > size.height - band ? Math.ceil(size.height - rect.y + breath) : 0,
  };
}

/** Moves the mark to one side, keeping its height (the preference buttons «نقل إلى اليمين / اليسار»). */
export const spotOnSide = (spot: PortalSpot, side: "left" | "right"): PortalSpot => ({ fx: side === "left" ? 0 : 1, fy: spot.fy });

/** The room for a scene at `point`: a tour lane (toward the side with more room, 32–96 dp, a little up when there is
 * room above) whose whole path stays inside the bounds and clear of reserved zones, and the lateral room for a roll. */
export function sceneRoom(point: Point, bounds: Bounds, reserved: readonly Rect[], random: () => number, frame: PortalFrame = PORTAL_FRAME): SceneRoom {
  const left = point.x - bounds.minX, right = bounds.maxX - point.x;
  const clear = (dx: number, dy: number) => {
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const p = { x: point.x + dx * t, y: point.y + dy * t - 14 * Math.sin(Math.PI * t) };
      if (p.x < bounds.minX || p.x > bounds.maxX || p.y < bounds.minY || p.y > bounds.maxY) return false;
      if (reserved.some((zone) => overlaps(markRect(p, frame), zone))) return false;
    }
    return true;
  };
  const dir = right >= left ? 1 : -1;
  const room = Math.min(96, dir > 0 ? right : left);
  let tour: SceneRoom["tour"] = null;
  if (room >= 32) {
    const dx = dir * Math.round(32 + random() * (room - 32));
    const up = point.y - bounds.minY;
    const dy = -Math.round(Math.min(24, up) * random());
    tour = clear(dx, dy) ? { dx, dy } : clear(dir * 32, 0) ? { dx: dir * 32, dy: 0 } : null;
  }
  const roll = Math.min(28, Math.max(left, right));
  return { tour, roll: clear(Math.sign(right - left || 1) * roll, 0) ? roll : 0 };
}

// --------------------------------------------------------------------------------------------------------------- gesture

export type PortalPhase = "rest" | "scene" | "pressed" | "armed" | "dragging" | "settling" | "opening";
export type PortalEvent =
  | { type: "sceneStart" } | { type: "sceneEnd" }
  | { type: "pressIn" } | { type: "longPress" } | { type: "move"; distance: number }
  | { type: "release" } | { type: "cancel" } | { type: "settled" } | { type: "opened" };
/** stopScene: freeze the scene where it is and fold it into the grab; lift: the picked-up look and a light haptic;
 * open: open Plus from where the mark is now; commit: keep the dropped place (saved once); revert: back to the last kept
 * place; drop: let go without opening or moving. */
export type PortalEffect = "stopScene" | "lift" | "open" | "commit" | "revert" | "drop";

/** One step of the gesture machine. A drag and an open never run together, and a release after a drag never opens. */
export function portalStep(phase: PortalPhase, event: PortalEvent): { phase: PortalPhase; effects: PortalEffect[] } {
  const stay = { phase, effects: [] as PortalEffect[] };
  switch (event.type) {
    case "sceneStart": return phase === "rest" ? { phase: "scene", effects: [] } : stay;
    case "sceneEnd": return phase === "scene" ? { phase: "rest", effects: [] } : stay;
    case "pressIn":
      return phase === "rest" || phase === "scene" || phase === "settling" ? { phase: "pressed", effects: phase === "rest" ? [] : ["stopScene"] } : stay;
    case "longPress": return phase === "pressed" ? { phase: "armed", effects: ["lift"] } : stay;
    case "move":
      if (phase === "pressed" && event.distance > PORTAL_MOTION.slop) return { phase: "rest", effects: ["drop"] };
      if (phase === "armed" && event.distance > 2) return { phase: "dragging", effects: [] };
      return stay;
    case "release":
      if (phase === "pressed") return { phase: "opening", effects: ["open"] };
      if (phase === "armed") return { phase: "rest", effects: ["drop"] };
      if (phase === "dragging") return { phase: "settling", effects: ["commit"] };
      return stay;
    case "cancel":
      if (phase === "dragging") return { phase: "settling", effects: ["revert"] };
      if (phase === "pressed" || phase === "armed") return { phase: "rest", effects: ["drop"] };
      return stay;
    case "settled": return phase === "settling" ? { phase: "rest", effects: [] } : stay;
    case "opened": return phase === "opening" ? { phase: "rest", effects: [] } : stay;
  }
}

// -------------------------------------------------------------------------------------------------------------- follower

/** The word's lag behind its anchor, clamped to `limit` dp in the direction it trails. */
export function lagOf(dx: number, dy: number, limit: number) {
  "worklet";
  const length = Math.hypot(dx, dy);
  if (length <= limit || length === 0) return { dx, dy };
  const k = limit / length;
  return { dx: dx * k, dy: dy * k };
}

/** The word's lean: it tips the way it trails (left of the logo when the logo moves right), at most `PORTAL_MOTION.maxTilt`. */
export function tiltOf(dx: number, limit: number) {
  "worklet";
  if (limit <= 0) return 0;
  const t = Math.max(-1, Math.min(1, dx / limit));
  return t * 4;
}

/** The lag allowed at `point`: the full lag in the open, less near an edge so the word never leaves the area. */
export function lagRoom(point: Point, bounds: Bounds) {
  "worklet";
  const room = Math.min(point.x - bounds.minX, bounds.maxX - point.x, point.y - bounds.minY + 12, bounds.maxY - point.y + 12);
  return Math.max(6, Math.min(22, room + 6));
}

/** The settle after a drop: longer after a fast drag, within the brief's 250–450 ms. `speed` in dp per second. */
export const settleMs = (speed: number) => Math.round(clamp(PORTAL_MOTION.settleMin + Math.abs(speed) / 12, PORTAL_MOTION.settleMin, PORTAL_MOTION.settleMax));

// ------------------------------------------------------------------------------------------------------------ visibility

export type PortalSurface = "home" | "products" | "orders" | "account" | "layer" | "plus";
export type PortalVisibility = "shown" | "quiet" | "hidden";
/** Where the mark is: shown on the four main tabs; hidden on any screen opened over them (product, cart, checkout, an
 * order, the wallet, settings), inside Plus (its mark becomes the header), under the keyboard, a sheet or the
 * notification centre and while the app is locked; quiet (no scene) while she scrolls or types. */
export function portalVisibility(ctx: { surface: PortalSurface; keyboard: boolean; overlay: boolean; locked: boolean; interacting: boolean }): PortalVisibility {
  if (ctx.surface === "layer" || ctx.surface === "plus" || ctx.keyboard || ctx.overlay || ctx.locked) return "hidden";
  return ctx.interacting ? "quiet" : "shown";
}
