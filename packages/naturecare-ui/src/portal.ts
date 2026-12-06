// The living portal engine: the floating NatureCare Plus mark (owner's brief 1.2, 3 December 2026). Pure, no React and no
// React Native, so every rule is unit-tested (apps/marketer/tests/portal.test.ts) and the component only plays it.
//
// - Scenes: six families the mark plays on its own (hop, flip, spin, dance, tour, greet), each a set of keyframe tracks
//   for the logo (and a few gestures of the word's own) that start and end at rest. Values are offsets from the resting
//   pose: x/y in dp, rotate in degrees, scale as a factor.
// - The scheduler picks the next scene by weight, never the same family twice in a row, keeps the big ones (flip, tour)
//   apart, and waits a varied gap between scenes. The history lives in memory only: nothing about it is stored or sent.
// - Geometry: where the mark may rest (the logo, the word above it and the touch margin inside the area), a position kept
//   as physical fractions of that area (never mirrored for RTL), the nearest valid place out of reserved zones, and a safe
//   lane for a tour.
// - The gesture machine: a tap opens, a long press arms a drag, a drag moves and commits once, a cancel reverts; a drag
//   let go fast enough is a throw (toss.ts plans it), and a touch on the thrown flower catches it (it is held at once).
// - The follower: the word rides a spring toward its place above the logo (it trails, catches up, sways late and settles),
//   pushed by the logo from below and kept on a short leash.
// Functions marked 'worklet' also run on the UI thread (Reanimated) during a drag.

export type SceneFamily = "hop" | "flip" | "spin" | "dance" | "tour" | "greet" | "fetch";
export type SceneId =
  | "hop.single" | "hop.double"
  | "flip.somersault" | "flip.roll"
  | "spin.turn"
  | "dance.sway" | "dance.bounce"
  | "tour.arc" | "tour.steps"
  | "greet.bow" | "greet.nod"
  | "fetch.walk";
export type Personality = "lively" | "calm" | "still";
/** Curves the component maps to Reanimated easings: `out` arrivals, `inOut` on-screen moves, `rise` a decelerating jump,
 * `fall` gravity on the way down, `settle` a small overshoot, `linear` steady turns. */
export type SceneEase = "out" | "inOut" | "rise" | "fall" | "settle" | "linear";
export type Segment = { to: number; ms: number; ease: SceneEase };
export type TrackName = "x" | "y" | "rotate" | "scaleX" | "scaleY" | "wr" | "gy" | "wx" | "wy" | "arm";
export type Scene = { id: SceneId; family: SceneFamily; total: number; tracks: Partial<Record<TrackName, Segment[]>> };
/** What a scene may use: a lane for a tour (`dx`, `dy` from the resting place), lateral room toward the open side for a
 * roll, the height above the logo centre (`up`, dp) and the open side itself (`dir`: 1 right, -1 left). */
export type SceneRoom = { tour: { dx: number; dy: number } | null; roll: number; up: number; dir: 1 | -1 };

export const SCENE_FAMILIES: readonly SceneFamily[] = ["hop", "flip", "spin", "dance", "tour", "greet", "fetch"];
export const SCENES: readonly SceneId[] = ["hop.single", "hop.double", "flip.somersault", "flip.roll", "spin.turn", "dance.sway", "dance.bounce",
  "tour.arc", "tour.steps", "greet.bow", "greet.nod", "fetch.walk"];
export const familyOf = (id: SceneId) => id.split(".")[0] as SceneFamily;
/** `wx`/`wy` move «PLUS» off its seat (dp) and `arm` reaches the flower's leaf out to it (0 tucked in, 1 holding the
 * word): only the fetch uses them. `gy` is the ground under the flower (dp from its kept place): a tour carries it along the lane, so the ground shadow
 * stays under the flower when it lands on a step higher or lower. Every other scene keeps its own ground. */
export const REST: Record<TrackName, number> = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1, wr: 0, gy: 0, wx: 0, wy: 0, arm: 0 };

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

/** How high (dp, logo centre) and how far sideways each scene reaches, for the room check (pickScene). */
export const SCENE_REACH: Record<SceneId, { up: number; side: number }> = {
  "hop.single": { up: 44, side: 14 }, "hop.double": { up: 34, side: 12 }, "flip.somersault": { up: 64, side: 0 },
  "flip.roll": { up: 26, side: 20 }, "spin.turn": { up: 8, side: 0 }, "dance.sway": { up: 10, side: 10 },
  "dance.bounce": { up: 18, side: 0 }, "tour.arc": { up: 22, side: 32 }, "tour.steps": { up: 14, side: 32 },
  "greet.bow": { up: 2, side: 0 }, "greet.nod": { up: 0, side: 0 }, "fetch.walk": { up: 18, side: 20 },
};

/** The scene, shaped for the room it has. `room.dir` is the open side (1 right, -1 left): a scene that moves sideways
 * sets off that way and its lean follows. `turn` is the direction of a spin or a flip (1 clockwise).
 *
 * Every scene is drawn as a small performance: an anticipation (a crouch, a wind-up, a lean back), the action on a
 * curved path with ease in and out, squash and stretch where it meets the ground, and a measured settle. The word
 * «PLUS» is not scripted here: it follows the logo by a spring (followStep), so it trails a jump and catches up, sways a
 * beat late in a dance and settles above the logo on its own. A scene only adds the word's own small gestures (wr), a
 * delayed lean in a dance or a tip back in a bow. */
export function buildScene(id: SceneId, room: SceneRoom = { tour: null, roll: 0, up: 100, dir: 1 }, turn: 1 | -1 = 1): Scene {
  const d = room.dir;
  switch (id) {
    case "hop.single":
      // An elastic hop: crouch, spring up on an arc toward the open side, stretch on the way up, fall, squash, rebound,
      // then a small hop back home.
      return scene(id, {
        y: [[2, 140], [-44, 270, "rise"], [null, 50], [0, 240, "fall"], [null, 100], [null, 120], [-12, 150, "rise"], [0, 150, "fall"], [0, 160]],
        x: [[0, 140], [d * 14, 560, "linear"], [null, 100], [null, 120], [0, 300, "linear"], [0, 160]],
        scaleY: [[0.86, 140], [1.1, 110], [1, 160], [null, 50], [1.05, 240, "fall"], [0.84, 100], [1.04, 120], [1, 150], [0.95, 150], [1, 160, "settle"]],
        scaleX: [[1.1, 140], [0.93, 110], [1, 160], [null, 50], [0.97, 240, "fall"], [1.14, 100], [0.97, 120], [1, 150], [1.05, 150], [1, 160, "settle"]],
        rotate: [[-d * 3, 140], [d * 7, 270], [null, 50], [-d * 2, 240, "inOut"], [0, 100], [0, 120], [-d * 4, 150], [0, 310, "settle"]],
      });
    case "hop.double":
      // Two hops in another rhythm: a short one out, a higher one back.
      return scene(id, {
        y: [[2, 110], [-24, 200, "rise"], [0, 180, "fall"], [null, 140], [-34, 240, "rise"], [0, 220, "fall"], [null, 90], [0, 200]],
        x: [[0, 110], [d * 12, 380, "linear"], [null, 140], [0, 460, "linear"], [null, 90], [0, 200]],
        scaleY: [[0.9, 110], [1.06, 100], [1, 100], [1.03, 180, "fall"], [0.86, 70], [1, 70], [1.08, 120], [1, 120], [1.04, 220, "fall"], [0.86, 90], [1, 200, "settle"]],
        scaleX: [[1.08, 110], [0.95, 100], [1, 100], [0.98, 180, "fall"], [1.12, 70], [1, 70], [0.93, 120], [1, 120], [0.97, 220, "fall"], [1.13, 90], [1, 200, "settle"]],
        rotate: [[0, 110], [d * 5, 200], [0, 180, "inOut"], [0, 140], [-d * 6, 240], [0, 220, "inOut"], [0, 290]],
      });
    case "flip.somersault":
      // A full somersault: a deep crouch with a lean back, a high jump, one whole turn while airborne, a hard squash on
      // landing and a springy settle, upright as it began.
      return scene(id, {
        y: [[3, 160], [-64, 260, "rise"], [null, 40], [0, 250, "fall"], [null, 100], [null, 140], [0, 220]],
        rotate: [[-turn * 6, 160], [turn * 360, 540, "inOut"], [null, 470]],
        scaleY: [[0.84, 160], [1.08, 110], [1, 150], [null, 40], [1.04, 250, "fall"], [0.82, 100], [1.05, 140], [1, 220, "settle"]],
        scaleX: [[1.12, 160], [0.94, 110], [1, 150], [null, 40], [0.97, 250, "fall"], [1.15, 100], [0.97, 140], [1, 220, "settle"]],
      });
    case "flip.roll": {
      // A cartwheel toward the open side and one back: each a spring off the ground with a whole turn in the air (a wheel
      // would need three times the room to roll a turn, so it never turns on the spot as if skidding), a squash on each
      // landing and a short look between them.
      const dx = d * Math.min(20, Math.max(0, room.roll));
      return scene(id, {
        x: [[-d * 3, 120], [dx, 460, "inOut"], [null, 180], [0, 460, "inOut"], [0, 140]],
        rotate: [[-d * 8, 120], [d * 360, 460, "inOut"], [null, 180], [-d * 5, 460, "inOut"], [0, 140, "settle"]],
        y: [[3, 120], [-26, 230, "rise"], [0, 230, "fall"], [null, 180], [-22, 230, "rise"], [0, 230, "fall"], [0, 140]],
        scaleY: [[0.88, 120], [1.05, 120], [1, 340], [0.88, 70], [1, 110, "settle"], [1.04, 120], [1, 340], [0.88, 70], [1, 70, "settle"]],
        scaleX: [[1.08, 120], [0.96, 120], [1, 340], [1.1, 70], [1, 110, "settle"], [0.97, 120], [1, 340], [1.1, 70], [1, 70, "settle"]],
      });
    }
    case "spin.turn":
      // A turn about its own centre: a wind-up the other way, a turn that speeds up and slows down with a small lift,
      // and a balanced finish.
      return scene(id, {
        rotate: [[-turn * 28, 220], [turn * 368, 680, "inOut"], [turn * 360, 240, "settle"]],
        y: [[0, 220], [-8, 360, "rise"], [0, 360, "fall"], [0, 200]],
        scaleX: [[1, 220], [0.94, 360, "inOut"], [1, 360, "inOut"], [1, 200]],
        scaleY: [[1, 220], [0.94, 360, "inOut"], [1, 360, "inOut"], [1, 200]],
      });
    case "dance.sway":
      // Four side steps with a lean on each, a bob on every beat and a little jump to finish. The word sways a beat late.
      return scene(id, {
        x: [[-d * 10, 300, "inOut"], [d * 10, 320, "inOut"], [-d * 9, 320, "inOut"], [d * 8, 320, "inOut"], [0, 280, "settle"]],
        rotate: [[-d * 9, 300, "inOut"], [d * 9, 320, "inOut"], [-d * 8, 320, "inOut"], [d * 7, 320, "inOut"], [0, 280, "settle"]],
        y: [[-5, 150, "rise"], [0, 150, "fall"], [-5, 160, "rise"], [0, 160, "fall"], [-5, 160, "rise"], [0, 160, "fall"], [-5, 160, "rise"], [0, 160, "fall"], [-10, 140, "rise"], [0, 140, "fall"]],
        scaleY: [[1.03, 150], [0.97, 150], [1.03, 160], [0.97, 160], [1.03, 160], [0.97, 160], [1.03, 160], [0.97, 160], [1.05, 140], [1, 140, "settle"]],
        scaleX: [[0.98, 150], [1.03, 150], [0.98, 160], [1.03, 160], [0.98, 160], [1.03, 160], [0.98, 160], [1.03, 160], [0.97, 140], [1, 140, "settle"]],
        wr: [[0, 140], [d * 5, 320, "inOut"], [-d * 5, 320, "inOut"], [d * 5, 320, "inOut"], [-d * 3, 240, "inOut"], [0, 200, "settle"]],
      });
    case "dance.bounce":
      // Three bouncy beats, tilting one way then the other, the last one higher, then a balanced landing.
      return scene(id, {
        y: [[-12, 170, "rise"], [0, 150, "fall"], [-12, 170, "rise"], [0, 150, "fall"], [-18, 190, "rise"], [0, 170, "fall"], [0, 220]],
        rotate: [[d * 7, 320, "inOut"], [-d * 7, 320, "inOut"], [0, 360, "inOut"], [0, 220]],
        scaleY: [[1.06, 170], [0.88, 150], [1.06, 170], [0.88, 150], [1.08, 190], [0.86, 170], [1, 220, "settle"]],
        scaleX: [[0.95, 170], [1.1, 150], [0.95, 170], [1.1, 150], [0.94, 190], [1.12, 170], [1, 220, "settle"]],
        wr: [[0, 100], [-d * 4, 320, "inOut"], [d * 4, 320, "inOut"], [0, 480, "settle"]],
      });
    case "tour.arc": {
      // A short trip in a safe lane: a crouch, an arc out with a lean into the way, a landing, a look round, an arc home.
      const { dx, dy } = room.tour ?? { dx: 0, dy: 0 };
      const s = Math.sign(dx) || d;
      return scene(id, {
        x: [[0, 120], [dx, 520, "inOut"], [null, 320], [0, 560, "inOut"], [0, 160]],
        gy: [[0, 120], [dy, 520, "inOut"], [null, 320], [0, 560, "inOut"], [0, 160]],
        y: [[2, 120], [dy - 20, 260, "rise"], [dy, 260, "fall"], [null, 320], [Math.min(dy, 0) - 16, 280, "rise"], [0, 280, "fall"], [0, 160]],
        rotate: [[-s * 4, 120], [s * 8, 260], [0, 260, "inOut"], [-s * 6, 160, "inOut"], [s * 4, 160, "inOut"], [-s * 8, 280], [0, 280, "inOut"], [0, 160]],
        scaleY: [[0.92, 120], [1.05, 200], [1, 60], [1.02, 200, "fall"], [0.9, 60], [1, 320, "settle"], [1.04, 220], [1, 60], [1.02, 220, "fall"], [0.9, 60], [1, 160, "settle"]],
        scaleX: [[1.06, 120], [0.96, 200], [1, 60], [0.99, 200, "fall"], [1.1, 60], [1, 320, "settle"], [0.97, 220], [1, 60], [0.99, 220, "fall"], [1.1, 60], [1, 160, "settle"]],
      });
    }
    case "tour.steps": {
      // Two light hops along the lane, a look round, two hops back.
      const { dx, dy } = room.tour ?? { dx: 0, dy: 0 };
      const s = Math.sign(dx) || d;
      return scene(id, {
        x: [[dx / 2, 280, "linear"], [dx, 280, "linear"], [null, 300], [dx / 2, 280, "linear"], [0, 280, "linear"], [0, 180]],
        gy: [[dy / 2, 280, "linear"], [dy, 280, "linear"], [null, 300], [dy / 2, 280, "linear"], [0, 280, "linear"], [0, 180]],
        y: [[dy / 2 - 14, 140, "rise"], [dy / 2, 140, "fall"], [dy - 14, 140, "rise"], [dy, 140, "fall"], [null, 300],
          [dy / 2 - 14, 140, "rise"], [dy / 2, 140, "fall"], [-14, 140, "rise"], [0, 140, "fall"], [0, 180]],
        rotate: [[s * 5, 280], [s * 5, 280], [-s * 6, 150, "inOut"], [s * 4, 150, "inOut"], [-s * 5, 280], [-s * 5, 280], [0, 180, "settle"]],
        scaleY: [[1.05, 140], [0.9, 140], [1.05, 140], [0.9, 140], [1, 300, "settle"], [1.05, 140], [0.9, 140], [1.05, 140], [0.9, 140], [1, 180, "settle"]],
        scaleX: [[0.96, 140], [1.08, 140], [0.96, 140], [1.08, 140], [1, 300, "settle"], [0.96, 140], [1.08, 140], [0.96, 140], [1.08, 140], [1, 180, "settle"]],
      });
    }
    case "greet.bow":
      // A bow: a small rise, a lean toward the screen with a dip, a held beat, back up with a light rebound. The word
      // tips back as if answering it.
      return scene(id, {
        rotate: [[-d * 3, 140], [d * 16, 260, "inOut"], [null, 200], [-d * 4, 200], [0, 260, "settle"]],
        y: [[-2, 140], [5, 260, "inOut"], [null, 200], [-2, 200], [0, 260, "settle"]],
        scaleY: [[1.03, 140], [0.92, 260, "inOut"], [null, 200], [1.03, 200], [1, 260, "settle"]],
        wr: [[0, 200], [-d * 6, 260], [null, 140], [d * 3, 200], [0, 260, "settle"]],
      });
    case "fetch.walk":
      // «PLUS» steps off the flower's head and wanders away to the open side in three hops, swaying as it goes. The
      // flower watches, winds back, leans after it and reaches a leaf out (`arm`), catches it (the word is yanked and
      // leans back), pulls it home while still holding it, and tucks the leaf back in with a small squash and a settle.
      // (Owner, 4 December 2026: «كلمة بلس بتتحرك من فوق راسه وبتمشي بعيد، بيقوم بمد ايده وبيسحبها بيرجع بيحطها مكانها».)
      // The word moves on a spring (followStep), so each hop is big and slow enough to survive it: 14 dp up over 150 ms,
      // a landing, a beat of rest, three times, 38 dp in all. Caught, the word is yanked back against the pull (wr) and
      // the flower strains (a squash) as it draws it home.
      return scene(id, {
        wy: [[-6, 200], [-18, 150, "rise"], [-4, 150, "fall"], [null, 90], [-18, 150, "rise"], [-4, 150, "fall"], [null, 90],
          [-18, 150, "rise"], [-4, 150, "fall"], [null, 90], [null, 340], [0, 400, "inOut"], [0, 260]],
        wx: [[0, 200], [d * 13, 300, "linear"], [null, 90], [d * 26, 300, "linear"], [null, 90], [d * 38, 300, "out"], [null, 90],
          [null, 340], [0, 400, "inOut"], [0, 260]],
        wr: [[0, 200], [d * 6, 150], [-d * 3, 150], [0, 90], [d * 6, 150], [-d * 3, 150], [0, 90], [d * 6, 150], [-d * 3, 150], [0, 90],
          [0, 240], [-d * 6, 100], [-d * 4, 400, "inOut"], [0, 260, "settle"]],
        arm: [[0, 1370], [1, 240, "out"], [null, 100], [null, 400], [0, 200, "inOut"], [0, 60]],
        rotate: [[0, 1000], [-d * 4, 200, "inOut"], [d * 10, 410], [null, 100], [-d * 6, 400, "inOut"], [0, 260, "settle"]],
        scaleY: [[1, 1710], [0.95, 200, "inOut"], [1.02, 200], [1, 260, "settle"]],
        scaleX: [[1, 1710], [1.04, 200, "inOut"], [0.99, 200], [1, 260, "settle"]],
      });
    case "greet.nod":
      // Two quick nods, lighter than a bow, between the bigger scenes.
      return scene(id, {
        rotate: [[d * 8, 150], [-d, 150, "inOut"], [d * 6, 150], [0, 240, "settle"], [0, 150]],
        y: [[2, 150], [0, 150], [2, 150], [0, 240, "settle"], [0, 150]],
        wr: [[0, 90], [d * 4, 160], [-d * 2, 150, "inOut"], [d * 3, 150], [0, 290, "settle"]],
      });
  }
}

/** The scene ids a personality may play (`still` plays none; `calm` has no tour, flip or turn). */
export function scenesFor(personality: Personality): readonly SceneId[] {
  if (personality === "still") return [];
  if (personality === "calm") return ["greet.bow", "greet.nod", "hop.double", "dance.sway"];
  return SCENES;
}

const FAMILY_WEIGHT: Record<SceneFamily, number> = { greet: 3, dance: 2.5, hop: 2.5, spin: 1.5, flip: 1, tour: 1, fetch: 1 };
const BIG: readonly SceneFamily[] = ["flip", "tour", "fetch"];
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
    // Height and sideways room: a scene may use the 16 dp margin, never more (the word is never cut at the top).
    if (SCENE_REACH[id].up > room.up) return false;
    if (family !== "tour" && SCENE_REACH[id].side > room.roll + PORTAL_FRAME.margin) return false;
    if (id === "flip.roll" && room.roll < 14) return false;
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
/** The floating mark: a 44 dp flower (owner, 4 December 2026; its touch target stays 56 dp), «PLUS» on its 12 dp line 4 dp
 * above it (capitals 8.5 dp, 42 dp wide straight), and the 16 dp margin. */
export const PORTAL_FRAME: PortalFrame = { logo: 44, word: 12, gap: 6, wordWidth: 42, margin: 16 };

/** Where «PLUS» sits round the flower's head, in degrees from straight up toward the right (owner, 4 December 2026: on the
 * arc over the head, or over its right at 35° or 50°, a new one at random after each scene). */
export const PLUS_SEATS = [0, 35, 50] as const;
export type PlusSeat = (typeof PLUS_SEATS)[number];
/** A seat other than `current`, at random. */
export function nextSeat(current: number, random: () => number): PlusSeat {
  const others = PLUS_SEATS.filter((seat) => seat !== current);
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))];
}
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

/** Where the mark rests: her kept place, or the nearest place out of a reserved zone over it (a taller top bar over a
 * place she chose on another tab). */
export function restingPoint(spot: PortalSpot, bounds: Bounds, reserved: readonly Rect[], frame: PortalFrame = PORTAL_FRAME): Point {
  const kept = pointOf(spot, bounds);
  return reserved.length ? nearestFree(kept, bounds, reserved, frame) : kept;
}

/** An area with its top in its parent's coordinates. */
export type PortalArea = Size & { y: number };

/** The mark's area under a top bar `extra` dp taller than the usual one (the products entry's brand bar): the frame it
 * has under the usual bar, so her place stays where it is on screen from tab to tab, with the extra height reserved so
 * the mark rests clear of the taller bar. */
export function portalFrame(under: PortalArea, extra: number): { area: PortalArea; reserved: Rect[] } {
  if (!(extra > 0)) return { area: under, reserved: [] };
  return {
    area: { width: under.width, height: under.height + extra, y: under.y - extra },
    reserved: [{ x: 0, y: 0, width: under.width, height: extra }],
  };
}

/** The room a list leaves at its end (or its start) so the resting mark never covers its last (or first) row: from the
 * mark's top to the area's bottom when it rests in the bottom band (padding at the list's end, seen only there); from the
 * area's top to the mark's bottom only when it sits snug against the top (within its own height of it), so a mark a
 * little lower floats over the page instead of leaving an empty band above it. Nothing in the middle (content scrolls
 * out from under it there). Whole dp, plus a breath. */
export function portalInset(point: Point, size: Size, frame: PortalFrame = PORTAL_FRAME): { top: number; bottom: number } {
  const rect = markRect(point, frame);
  const band = size.height * 0.4;
  const breath = 8;
  return {
    top: rect.y < Math.min(band, rect.height) ? Math.ceil(rect.y + rect.height + breath) : 0,
    bottom: rect.y + rect.height > size.height - band ? Math.ceil(size.height - rect.y + breath) : 0,
  };
}

/** Moves the mark to one side, keeping its height (the preference buttons «نقل إلى اليمين / اليسار»). */
export const spotOnSide = (spot: PortalSpot, side: "left" | "right"): PortalSpot => ({ fx: side === "left" ? 0 : 1, fy: spot.fy });

/** The room for a scene at `point`: the open side (the one with more room), a tour lane toward it (32–96 dp, a little
 * up when there is room above) whose whole path stays inside the bounds and clear of reserved zones, the lateral room for
 * a roll, and the height above the logo centre a jump may use (the margin included). */
export function sceneRoom(point: Point, bounds: Bounds, reserved: readonly Rect[], random: () => number, frame: PortalFrame = PORTAL_FRAME): SceneRoom {
  const left = point.x - bounds.minX, right = bounds.maxX - point.x;
  const clear = (dx: number, dy: number) => {
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const p = { x: point.x + dx * t, y: point.y + dy * t - 20 * Math.sin(Math.PI * t) };
      if (p.x < bounds.minX || p.x > bounds.maxX || p.y < bounds.minY - frame.margin || p.y > bounds.maxY) return false;
      if (reserved.some((zone) => overlaps(markRect(p, frame), zone))) return false;
    }
    return true;
  };
  const dir: 1 | -1 = right >= left ? 1 : -1;
  const open = dir > 0 ? right : left;
  const room = Math.min(96, open);
  const up = Math.max(0, Math.round(point.y - bounds.minY + frame.margin));
  let tour: SceneRoom["tour"] = null;
  if (room >= 32) {
    const dx = dir * Math.round(32 + random() * (room - 32));
    const dy = -Math.round(Math.min(24, Math.max(0, point.y - bounds.minY)) * random());
    tour = clear(dx, dy) ? { dx, dy } : clear(dir * 32, 0) ? { dx: dir * 32, dy: 0 } : null;
  }
  const roll = Math.min(28, open);
  return { tour, roll: clear(dir * roll, 0) ? roll : 0, up, dir };
}

// --------------------------------------------------------------------------------------------------------------- gesture

/** "caught": a touch stopped a throw and holds it (a drag needs the press slop, so a wobbling catch never moves her place). */
export type PortalPhase = "rest" | "scene" | "pressed" | "armed" | "caught" | "dragging" | "settling" | "opening" | "tossed";
export type PortalEvent =
  | { type: "sceneStart" } | { type: "sceneEnd" }
  | { type: "pressIn" } | { type: "longPress" } | { type: "move"; distance: number }
  /** `toss`: she let go of a drag fast enough to throw it, and a throw may play now (toss.ts isThrow). */
  | { type: "release"; toss?: boolean } | { type: "cancel" } | { type: "settled" } | { type: "opened" }
  /** A throw asked for without her hand (the preview's gallery, the web journeys): from rest or a scene. */
  | { type: "throw" } | { type: "tossEnd" };
/** stopScene: freeze the scene where it is and fold it into the grab; lift: the picked-up look and a light haptic;
 * open: open Plus from where the mark is now; commit: keep the dropped place (saved once); revert: back to the last kept
 * place; drop: let go without opening or moving; toss: throw it (the kept place stays as it was); catch: stop the throw
 * where the flower is and call «PLUS» back to its head. */
export type PortalEffect = "stopScene" | "lift" | "open" | "commit" | "revert" | "drop" | "toss" | "catch";

/** One step of the gesture machine. A drag and an open never run together, and a release after a drag never opens. A
 * thrown flower never opens either: a touch on it catches it and it is held at once, so she can carry it, drop it back
 * (it goes home) or throw it again. */
export function portalStep(phase: PortalPhase, event: PortalEvent): { phase: PortalPhase; effects: PortalEffect[] } {
  const stay = { phase, effects: [] as PortalEffect[] };
  switch (event.type) {
    case "sceneStart": return phase === "rest" ? { phase: "scene", effects: [] } : stay;
    case "sceneEnd": return phase === "scene" ? { phase: "rest", effects: [] } : stay;
    case "pressIn":
      if (phase === "tossed") return { phase: "caught", effects: ["catch", "lift"] };
      return phase === "rest" || phase === "scene" || phase === "settling" ? { phase: "pressed", effects: phase === "rest" ? [] : ["stopScene"] } : stay;
    case "longPress": return phase === "pressed" ? { phase: "armed", effects: ["lift"] } : stay;
    case "move":
      if (phase === "pressed" && event.distance > PORTAL_MOTION.slop) return { phase: "rest", effects: ["drop"] };
      if (phase === "armed" && event.distance > 2) return { phase: "dragging", effects: [] };
      if (phase === "caught" && event.distance > PORTAL_MOTION.slop) return { phase: "dragging", effects: [] };
      return stay;
    case "release":
      if (phase === "pressed") return { phase: "opening", effects: ["open"] };
      if (phase === "armed" || phase === "caught") return { phase: "rest", effects: ["drop"] };
      if (phase === "dragging") return event.toss ? { phase: "tossed", effects: ["toss"] } : { phase: "settling", effects: ["commit"] };
      return stay;
    case "cancel":
      if (phase === "dragging") return { phase: "settling", effects: ["revert"] };
      if (phase === "pressed" || phase === "armed" || phase === "caught") return { phase: "rest", effects: ["drop"] };
      return stay;
    case "settled": return phase === "settling" ? { phase: "rest", effects: [] } : stay;
    case "opened": return phase === "opening" ? { phase: "rest", effects: [] } : stay;
    case "throw": return phase === "rest" || phase === "scene" ? { phase: "tossed", effects: ["toss"] } : stay;
    case "tossEnd": return phase === "tossed" ? { phase: "rest", effects: [] } : stay;
  }
}

// -------------------------------------------------------------------------------------------------------------- follower

/** The word's spring state: its centre and velocity (dp, dp/s), in the area's coordinates. */
export type Follower = { x: number; y: number; vx: number; vy: number };
/** The spring that carries «PLUS»: stiff enough to keep up, under-damped enough to trail a jump, sway a beat late and
 * overshoot once when the logo stops (damping ratio about 0.6). Past `maxLag` a stiffer band (`band`) holds it too, up
 * to `maxLag + stretch` at the very most, so its trail keeps growing with the hand's speed (as drawn: about 9 dp at
 * 150 dp/s, 18 at 300, 25 at 600, 31 at 1000, 38 at 1500) instead of sitting at one offset. The lean (tiltOf) eases
 * toward `maxTilt` over `string` dp of trail, so it also keeps answering. `minGap` is how close its centre may come to the logo centre from above before the
 * logo pushes it. */
export const FOLLOW = { stiffness: 320, damping: 22, maxLag: 24, band: 500, stretch: 32, string: 30, maxTilt: 16 } as const;

/** Where the word rests for a logo centred at (x, y), turned `angle` degrees about the logo: straight above at 0. The
 * component swings it a little with a spin or a flip (never fully round), so the word moves with the turn and reads. */
export function wordAnchor(x: number, y: number, angle: number, frame?: PortalFrame) {
  "worklet";
  // Resolved here, not as a default parameter: on the UI runtime a default cannot see the worklet's closure.
  const fr = frame ?? PORTAL_FRAME;
  const r = fr.logo / 2 + fr.gap + fr.word / 2;
  const a = (angle * Math.PI) / 180;
  return { x: x + r * Math.sin(a), y: y - r * Math.cos(a) };
}

/** One step of the word's spring toward `target`, in sub-steps of at most 4 ms (stable at any frame rate). The logo,
 * drawn as a `frame.logo` box centred at (x, y) (pass the centre of what is drawn: a stretched logo reaches higher)
 * and moving at `vy` dp/s, pushes the word when they would overlap, so a jump sends it up and it floats down
 * after; past `maxLag` a stiff band holds it and it never strays more than `maxLag + stretch`. Mutates and returns `f`. */
export function followStep(f: Follower, target: Point, logo: { x: number; y: number; vy: number }, dt: number,
  frame?: PortalFrame, spring?: { stiffness: number; damping: number; maxLag: number; band: number; stretch: number }): Follower {
  "worklet";
  // Resolved here, not as default parameters: on the UI runtime a default cannot see the worklet's closure.
  const fr = frame ?? PORTAL_FRAME;
  const sp = spring ?? FOLLOW;
  const total = Math.min(Math.max(dt, 0), 0.05);
  const steps = Math.max(1, Math.ceil(total / 0.004));
  const h = total / steps;
  const minGap = fr.logo / 2 + fr.word / 2 + 1;
  for (let i = 0; i < steps; i++) {
    let ax = sp.stiffness * (target.x - f.x) - sp.damping * f.vx;
    let ay = sp.stiffness * (target.y - f.y) - sp.damping * f.vy;
    // A soft leash: past maxLag a stiffer band pulls it back too, so a faster hand still pulls it a little further.
    const bx = f.x - target.x, by = f.y - target.y;
    const reach = Math.hypot(bx, by);
    if (reach > sp.maxLag) {
      const pull = (sp.band * (reach - sp.maxLag)) / reach;
      ax -= pull * bx; ay -= pull * by;
    }
    f.vx += ax * h; f.vy += ay * h;
    f.x += f.vx * h; f.y += f.vy * h;
    // And a hard end to it, the outward speed dropped there (a stall or a flick never throws it off).
    const ox = f.x - target.x, oy = f.y - target.y;
    const off = Math.hypot(ox, oy);
    const most = sp.maxLag + sp.stretch;
    if (off > most) {
      const k = most / off;
      f.x = target.x + ox * k; f.y = target.y + oy * k;
      const out = (f.vx * ox + f.vy * oy) / off;
      if (out > 0) { f.vx -= (out * ox) / off; f.vy -= (out * oy) / off; }
    }
    // The logo pushes the word out from its centre, last, whichever seat it has, so nothing ever draws one through the
    // other (a gap of 1 dp at the closest; 4 at rest); its speed toward the logo is dropped there.
    const px = f.x - logo.x, py = f.y - logo.y;
    const near = Math.hypot(px, py);
    if (near < minGap) {
      const nx = near > 1e-6 ? px / near : 0, ny = near > 1e-6 ? py / near : -1;
      f.x = logo.x + nx * minGap; f.y = logo.y + ny * minGap;
      const inward = f.vx * nx + (f.vy - logo.vy) * ny;
      if (inward < 0) { f.vx -= inward * nx; f.vy -= inward * ny; }
    }
  }
  // At rest it sits exactly in its place.
  if (Math.abs(f.x - target.x) < 0.02 && Math.abs(f.y - target.y) < 0.02 && Math.abs(f.vx) < 0.5 && Math.abs(f.vy) < 0.5) {
    f.x = target.x; f.y = target.y; f.vx = 0; f.vy = 0;
  }
  return f;
}

/** The word's lean while it trails: like a balloon on a short string, its top tips the way the string pulls (behind the
 * motion). It eases toward `FOLLOW.maxTilt` degrees over the whole trail (about 5° at 9 dp, 8° at 18, 12° at 31, 14° at
 * 38), so a quicker hand always leans it a little more. `dx` is how far it sits beside its place. */
export function tiltOf(dx: number) {
  "worklet";
  return FOLLOW.maxTilt * Math.tanh(dx / FOLLOW.string);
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
