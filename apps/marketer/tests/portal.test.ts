import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SPOT, PORTAL_FRAME, PORTAL_MOTION, REST, SCENES, SCENE_FAMILIES, boundsOf, buildScene, familyOf, lagOf, lagRoom, markRect, nearestFree,
  pickScene, pointOf, portalStep, portalVisibility, readSpot, sceneGap, sceneRoom, scenesFor, settleMs, spotOf, spotOnSide, tiltOf,
  type PortalEvent, type PortalPhase, type SceneId, type SceneRoom, type TrackName,
} from "../../../packages/naturecare-ui/src/portal.ts";

// The living NatureCare Plus portal (owner's brief 1.2, 3 December 2026): a mark that plays scenes on its own, is picked up
// and moved with «Plus» trailing it, and never gets in the way of an order.

/** A seeded random source, so every run sees the same sequence. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROOM: SceneRoom = { tour: { dx: 64, dy: -16 }, roll: 28 };
const extreme = (id: SceneId, name: TrackName) => Math.max(0, ...(buildScene(id, ROOM).tracks[name] ?? []).map((s) => Math.abs(s.to - REST[name])));

test("every scene is a short, whole performance that ends exactly at rest", () => {
  for (const id of SCENES) {
    const scene = buildScene(id, ROOM);
    assert.ok(scene.total >= 800 && scene.total <= 1800, `${id} lasts ${scene.total} ms`);
    for (const [name, segments] of Object.entries(scene.tracks) as [TrackName, { to: number; ms: number }[]][]) {
      assert.equal(segments.reduce((sum, s) => sum + s.ms, 0), scene.total, `${id}.${name} ends with the scene`);
      assert.ok(segments.every((s) => s.ms > 0), `${id}.${name} has no empty step`);
      const end = segments[segments.length - 1].to;
      if (name === "rotate") assert.equal(Math.abs(end) % 360, 0, `${id} ends upright`);
      else assert.equal(end, REST[name], `${id}.${name} ends at rest`);
    }
  }
});

test("six families, each with its own path, rhythm and «Plus» reaction (not names for one scale pulse)", () => {
  assert.deepEqual([...new Set(SCENES.map(familyOf))].sort(), [...SCENE_FAMILIES].sort());
  // Airborne: hop and flip leave the ground; the flip also turns a full circle in the air; the spin turns on the spot.
  assert.ok(extreme("hop.single", "y") >= 20 && extreme("hop.single", "rotate") === 0);
  assert.ok(extreme("flip.somersault", "y") >= 30 && extreme("flip.somersault", "rotate") === 360);
  assert.ok(extreme("spin.turn", "rotate") === 360 && extreme("spin.turn", "y") === 0);
  // The dance steps side to side and leans; the tour leaves its place; the greeting is the lightest.
  assert.ok(extreme("dance.sway", "x") >= 5 && extreme("dance.sway", "rotate") >= 5);
  assert.equal(extreme("tour.arc", "x"), 64);
  assert.ok(extreme("greet.bow", "rotate") <= 10 && extreme("greet.bow", "x") === 0);
  // Every scene gives the word its own reaction.
  for (const id of SCENES) {
    const tracks = buildScene(id, ROOM).tracks;
    assert.ok(tracks.wx || tracks.wy || tracks.wr, `${id} moves «Plus» too`);
  }
});

test("«Plus» always stays readable: it never turns more than a few degrees nor strays far from the mark", () => {
  for (const id of SCENES) {
    assert.ok(extreme(id, "wr") <= 6, `${id}: the word leans at most 6°`);
    assert.ok(extreme(id, "wx") <= 16 && extreme(id, "wy") <= 12, `${id}: the word stays near its anchor`);
  }
  // The flip turns in under half a second, so the mark is never on its edge long enough to lose it.
  const turning = buildScene("flip.somersault").tracks.rotate!.find((s) => s.to !== 0)!;
  assert.ok(turning.ms <= 450);
});

test("a spin or a roll can turn either way, and a roll only uses the room it has", () => {
  assert.equal(buildScene("spin.turn", ROOM, -1).tracks.rotate!.at(-1)!.to, -360);
  assert.equal(extreme("flip.roll", "x"), 28);
  assert.equal(Math.max(...buildScene("flip.roll", { tour: null, roll: 12 }).tracks.x!.map((s) => Math.abs(s.to))), 12);
});

test("the scheduler never repeats a family back to back and keeps flips and tours apart", () => {
  const random = seeded(7);
  const history: SceneId[] = [];
  for (let i = 0; i < 600; i++) {
    const next = pickScene({ personality: "lively", history, room: ROOM, random })!;
    assert.ok(next, "a lively mark always has a next scene");
    if (history.length) assert.notEqual(familyOf(next), familyOf(history.at(-1)!), `pick ${i}`);
    if (["flip", "tour"].includes(familyOf(next))) assert.ok(!history.slice(-3).some((id) => ["flip", "tour"].includes(familyOf(id))), `pick ${i}: big scenes apart`);
    history.push(next);
  }
  const counts = Object.fromEntries(SCENE_FAMILIES.map((f) => [f, history.filter((id) => familyOf(id) === f).length]));
  for (const family of SCENE_FAMILIES) assert.ok(counts[family] > 20, `${family} plays across the session (${counts[family]})`);
  assert.ok(counts.greet > counts.flip && counts.dance > counts.tour, "light scenes come more often than big ones");
  for (const id of SCENES) assert.ok(history.includes(id), `${id} is in the rotation`);
});

test("the first scene is a light one; a tour needs a lane and a roll needs room", () => {
  for (let seed = 1; seed < 60; seed++) {
    const first = pickScene({ personality: "lively", history: [], room: ROOM, random: seeded(seed) })!;
    assert.ok(["greet", "hop", "dance"].includes(familyOf(first)), first);
  }
  const random = seeded(3);
  const history: SceneId[] = [];
  for (let i = 0; i < 200; i++) history.push(pickScene({ personality: "lively", history, room: { tour: null, roll: 0 }, random })!);
  assert.ok(!history.some((id) => familyOf(id) === "tour" || id === "flip.roll"));
});

test("«هادئة» keeps to light scenes, «ثابتة» plays none, and the gaps vary by personality", () => {
  assert.deepEqual([...scenesFor("calm")].map(familyOf).filter((f) => ["flip", "tour", "spin"].includes(f)), []);
  assert.equal(pickScene({ personality: "still", history: [], room: ROOM, random: seeded(1) }), null);
  const random = seeded(11);
  for (let i = 0; i < 100; i++) {
    const lively = sceneGap("lively", random)!;
    const calm = sceneGap("calm", random)!;
    const first = sceneGap("lively", random, true)!;
    assert.ok(lively >= 8000 && lively <= 16000);
    assert.ok(calm >= 14000 && calm <= 24000);
    assert.ok(first >= 2500 && first <= 4500);
  }
  assert.equal(sceneGap("still", random), null);
});

const AREA = { width: 390, height: 600 };

test("the mark starts bottom left, 16 dp in, and a kept spot is physical fractions that survive a new screen size", () => {
  const bounds = boundsOf(AREA);
  const home = pointOf(DEFAULT_SPOT, bounds);
  const rect = markRect(home);
  assert.equal(rect.x, PORTAL_FRAME.margin);
  assert.equal(AREA.height - (rect.y + rect.height), PORTAL_FRAME.margin);
  const spot = spotOf({ x: 250, y: 300 }, bounds);
  const wide = boundsOf({ width: 740, height: 360 });
  const moved = pointOf(spot, wide);
  assert.ok(moved.x > 370 && moved.y > 100 && moved.y < 300, "the same relative place on a landscape screen");
  assert.deepEqual(spotOf(pointOf(spot, bounds), bounds), spot);
  assert.deepEqual(spotOf({ x: -50, y: 9999 }, bounds), { fx: 0, fy: 1 }, "outside the area: clamped in");
});

test("a damaged kept spot is ignored, and the side buttons keep the height", () => {
  assert.equal(readSpot(null), null);
  assert.equal(readSpot({ fx: "a", fy: 1 }), null);
  assert.deepEqual(readSpot({ fx: 2, fy: -1 }), { fx: 1, fy: 0 });
  assert.deepEqual(spotOnSide({ fx: 0.3, fy: 0.4 }, "right"), { fx: 1, fy: 0.4 });
  assert.deepEqual(spotOnSide({ fx: 0.7, fy: 0.4 }, "left"), { fx: 0, fy: 0.4 });
});

test("a drop on a reserved zone moves to the nearest free place, never across the screen", () => {
  const bounds = boundsOf(AREA);
  const zone = { x: 150, y: 520, width: 90, height: 80 };
  const dropped = { x: 170, y: 560 };
  const free = nearestFree(dropped, bounds, [zone]);
  const rect = markRect(free);
  assert.ok(!(rect.x < zone.x + zone.width && zone.x < rect.x + rect.width && rect.y < zone.y + zone.height && zone.y < rect.y + rect.height));
  assert.ok(Math.hypot(free.x - dropped.x, free.y - dropped.y) < 120);
  assert.deepEqual(nearestFree({ x: 60, y: 300 }, bounds, [zone]), { x: 60, y: 300 }, "a free place stays as it is");
});

test("a tour finds a safe lane toward the open side, and none where there is no room", () => {
  const bounds = boundsOf(AREA);
  const home = pointOf(DEFAULT_SPOT, bounds);
  for (let seed = 1; seed < 40; seed++) {
    const room = sceneRoom(home, bounds, [], seeded(seed));
    assert.ok(room.tour, "bottom left has room to the right");
    assert.ok(room.tour!.dx >= 32 && room.tour!.dx <= 96 && room.tour!.dy <= 0);
  }
  const right = pointOf({ fx: 1, fy: 0.5 }, bounds);
  assert.ok(sceneRoom(right, bounds, [], seeded(2)).tour!.dx < 0, "at the right edge it tours to the left");
  const blocked = sceneRoom(home, bounds, [{ x: 60, y: 0, width: 330, height: 600 }], seeded(2));
  assert.equal(blocked.tour, null, "a reserved lane gives no tour");
  assert.equal(sceneRoom({ x: 40, y: 50 }, boundsOf({ width: 90, height: 120 }), [], seeded(2)).tour, null, "a tiny area gives no tour");
});

function run(events: PortalEvent[], from: PortalPhase = "rest") {
  let phase = from;
  const effects: string[] = [];
  for (const event of events) {
    const step = portalStep(phase, event);
    phase = step.phase;
    effects.push(...step.effects);
  }
  return { phase, effects };
}

test("a short tap opens Plus; a press that moves before the long press lets go without opening", () => {
  assert.deepEqual(run([{ type: "pressIn" }, { type: "release" }]), { phase: "opening", effects: ["open"] });
  assert.deepEqual(run([{ type: "pressIn" }, { type: "move", distance: PORTAL_MOTION.slop + 1 }, { type: "release" }]), { phase: "rest", effects: ["drop"] });
  assert.deepEqual(run([{ type: "pressIn" }, { type: "move", distance: 4 }, { type: "release" }]).effects, ["open"], "a tremor is still a tap");
});

test("a long press arms the drag; held still and let go, nothing opens and nothing moves", () => {
  assert.deepEqual(run([{ type: "pressIn" }, { type: "longPress" }, { type: "release" }]), { phase: "rest", effects: ["lift", "drop"] });
  assert.deepEqual(run([{ type: "pressIn" }, { type: "longPress" }, { type: "move", distance: 30 }, { type: "release" }, { type: "settled" }]),
    { phase: "rest", effects: ["lift", "commit"] }, "a drag commits once and never opens");
});

test("a cancelled drag goes back to the kept place; a press during a scene stops it where it is", () => {
  assert.deepEqual(run([{ type: "pressIn" }, { type: "longPress" }, { type: "move", distance: 30 }, { type: "cancel" }]), { phase: "settling", effects: ["lift", "revert"] });
  assert.deepEqual(run([{ type: "sceneStart" }, { type: "pressIn" }, { type: "release" }]), { phase: "opening", effects: ["stopScene", "open"] });
  assert.deepEqual(run([{ type: "pressIn" }, { type: "longPress" }, { type: "move", distance: 30 }, { type: "release" }, { type: "pressIn" }]).effects,
    ["lift", "commit", "stopScene"], "picked up again while settling, from where it is");
});

test("nothing starts over an interaction: no scene while pressed or dragged, no second open", () => {
  assert.equal(run([{ type: "pressIn" }, { type: "sceneStart" }]).phase, "pressed");
  assert.equal(run([{ type: "pressIn" }, { type: "longPress" }, { type: "move", distance: 30 }, { type: "sceneStart" }]).phase, "dragging");
  assert.deepEqual(run([{ type: "pressIn" }, { type: "release" }, { type: "pressIn" }, { type: "release" }]).effects, ["open"]);
});

test("the word trails within a few dp and leans at most 4°, less near an edge", () => {
  assert.deepEqual(lagOf(3, 4, 22), { dx: 3, dy: 4 });
  const far = lagOf(-60, 0, 22);
  assert.equal(far.dx, -22);
  assert.equal(tiltOf(-22, 22), -4);
  assert.equal(tiltOf(-5, 22) < 0 && tiltOf(5, 22) > 0, true);
  assert.equal(tiltOf(100, 22), 4);
  const bounds = boundsOf(AREA);
  assert.equal(lagRoom({ x: 195, y: 300 }, bounds), 22);
  assert.ok(lagRoom({ x: bounds.minX + 2, y: 300 }, bounds) < 12, "near the edge the word stays close");
  assert.equal(settleMs(0), 250);
  assert.equal(settleMs(99999), 450);
});

test("the mark shows on the four main tabs only, hides for keyboards, sheets and locks, and rests while she scrolls", () => {
  const base = { keyboard: false, overlay: false, locked: false, interacting: false };
  for (const surface of ["home", "products", "orders", "account"] as const) assert.equal(portalVisibility({ ...base, surface }), "shown");
  assert.equal(portalVisibility({ ...base, surface: "layer" }), "hidden");
  assert.equal(portalVisibility({ ...base, surface: "plus" }), "hidden");
  assert.equal(portalVisibility({ ...base, surface: "home", keyboard: true }), "hidden");
  assert.equal(portalVisibility({ ...base, surface: "home", overlay: true }), "hidden");
  assert.equal(portalVisibility({ ...base, surface: "home", locked: true }), "hidden");
  assert.equal(portalVisibility({ ...base, surface: "orders", interacting: true }), "quiet");
});
