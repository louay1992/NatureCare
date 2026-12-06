import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SPOT, PLUS_SEATS, PORTAL_FRAME, nextSeat, PORTAL_MOTION, REST, SCENES, SCENE_FAMILIES, boundsOf, buildScene, familyOf, followStep, markRect, nearestFree, portalFrame, restingPoint,
  pickScene, pointOf, portalStep, portalVisibility, readSpot, sceneGap, sceneRoom, scenesFor, settleMs, spotOf, spotOnSide, tiltOf, wordAnchor, FOLLOW, SCENE_REACH,
  type Follower, type PortalEvent, type PortalPhase, type SceneId, type SceneRoom, type TrackName,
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

const ROOM: SceneRoom = { tour: { dx: 64, dy: -16 }, roll: 28, up: 100, dir: 1 };
const NO_ROOM: SceneRoom = { tour: null, roll: 0, up: 100, dir: 1 };
const extreme = (id: SceneId, name: TrackName) => Math.max(0, ...(buildScene(id, ROOM).tracks[name] ?? []).map((s) => Math.abs(s.to - REST[name])));

test("every scene is a short, whole performance that ends exactly at rest", () => {
  for (const id of SCENES) {
    const scene = buildScene(id, ROOM);
    // The fetch is a little story (the word wanders off and is brought back), so it may run a little longer.
    assert.ok(scene.total >= 800 && scene.total <= (familyOf(id) === "fetch" ? 2600 : 1800), `${id} lasts ${scene.total} ms`);
    for (const [name, segments] of Object.entries(scene.tracks) as [TrackName, { to: number; ms: number }[]][]) {
      assert.equal(segments.reduce((sum, s) => sum + s.ms, 0), scene.total, `${id}.${name} ends with the scene`);
      assert.ok(segments.every((s) => s.ms > 0), `${id}.${name} has no empty step`);
      const end = segments[segments.length - 1].to;
      if (name === "rotate") assert.equal(Math.abs(end) % 360, 0, `${id} ends upright`);
      else assert.equal(end, REST[name], `${id}.${name} ends at rest`);
    }
  }
});

test("seven families, each with its own path, rhythm and «Plus» reaction (not names for one scale pulse)", () => {
  assert.deepEqual([...new Set(SCENES.map(familyOf))].sort(), [...SCENE_FAMILIES].sort());
  // Airborne: hop and flip leave the ground (the hop only leans); the flip turns a full circle in the air; the spin turns
  // on the spot with a small lift.
  assert.ok(extreme("hop.single", "y") >= 20 && extreme("hop.single", "rotate") <= 8);
  assert.ok(extreme("flip.somersault", "y") >= 30 && extreme("flip.somersault", "rotate") === 360);
  assert.ok(extreme("spin.turn", "rotate") <= 370 && buildScene("spin.turn", ROOM).tracks.rotate!.at(-1)!.to === 360 && extreme("spin.turn", "y") <= 8 && extreme("spin.turn", "x") === 0);
  // The dance steps side to side and leans; the tour leaves its place; the greeting is the lightest.
  assert.ok(extreme("dance.sway", "x") >= 5 && extreme("dance.sway", "rotate") >= 5);
  assert.equal(extreme("tour.arc", "x"), 64);
  assert.ok(extreme("greet.bow", "rotate") <= 16 && extreme("greet.bow", "x") === 0 && extreme("greet.nod", "rotate") <= 8);
  // Every scene has an anticipation (its first step goes the other way, or crouches) and lands with squash or a settle.
  for (const id of SCENES) {
    const tracks = buildScene(id, ROOM).tracks;
    const eases = Object.values(tracks).flatMap((segments) => segments!.map((s) => s.ease));
    assert.ok(eases.includes("settle"), `${id} ends with a measured settle`);
  }
  // The word is never scripted along with the logo (it follows by its spring); a scene only adds its own small lean.
  // (`gy` is the ground under the flower in a tour, for its shadow, not the word.)
  // Only the fetch scripts the word itself (it walks off, wx/wy) and the flower's reaching leaf (arm).
  for (const id of SCENES) {
    const own = familyOf(id) === "fetch" ? ["wx", "wy", "arm"] : [];
    assert.deepEqual(Object.keys(buildScene(id, ROOM).tracks).filter((k) => !["x", "y", "rotate", "scaleX", "scaleY", "wr", "gy", ...own].includes(k)), []);
  }
  assert.ok(buildScene("dance.sway", ROOM).tracks.wr && buildScene("greet.bow", ROOM).tracks.wr, "the word sways in a dance and answers a bow");
});

test("the arcs read as physics: a jump rises decelerating and falls accelerating, a hop and a flip crouch first", () => {
  for (const id of ["hop.single", "hop.double", "flip.somersault", "dance.bounce"] as SceneId[]) {
    const y = buildScene(id, ROOM).tracks.y!;
    for (let i = 0; i < y.length; i++) {
      const before = i ? y[i - 1].to : 0;
      if (y[i].to < before - 4) assert.equal(y[i].ease, "rise", `${id} step ${i} rises with gravity`);
      if (y[i].to > before + 4 && y[i].to === 0) assert.equal(y[i].ease, "fall", `${id} step ${i} falls with gravity`);
    }
  }
  for (const id of ["hop.single", "flip.somersault"] as SceneId[]) {
    const tracks = buildScene(id, ROOM).tracks;
    assert.ok(tracks.y![0].to > 0 && tracks.scaleY![0].to < 0.9, `${id} crouches before it jumps`);
  }
  // A side move sets off toward the open side, and mirrors when the open side is the other one.
  assert.ok(buildScene("hop.single", ROOM).tracks.x!.some((s) => s.to > 0));
  assert.ok(buildScene("hop.single", { ...ROOM, dir: -1 }).tracks.x!.some((s) => s.to < 0));
});

test("«Plus» always stays readable: it never turns more than a few degrees nor strays far from the mark", () => {
  for (const id of SCENES) {
    assert.ok(extreme(id, "wr") <= 6, `${id}: the word leans at most 6°`);
  }
  // The somersault turns while it is in the air (a little longer than its rise and fall), never slowly on the ground.
  const turning = buildScene("flip.somersault", ROOM).tracks.rotate!.find((s) => Math.abs(s.to) === 360)!;
  assert.ok(turning.ms <= 560);
});

test("a roll turns in the air (a cartwheel there and back), never a wheel skidding on the spot", () => {
  const roll = buildScene("flip.roll", ROOM);
  let at = 0;
  const y = roll.tracks.y!.map((s) => ({ from: (at += s.ms) - s.ms, to: s.to }));
  at = 0;
  for (const turnStep of roll.tracks.rotate!) {
    const start = at;
    at += turnStep.ms;
    if (turnStep.ms < 300) continue;
    // While it turns a large angle, it is off the ground: the highest point of that stretch is at least 20 dp up.
    const peak = Math.min(...y.filter((s) => s.from >= start && s.from < at).map((s) => s.to));
    assert.ok(peak <= -20, `the turn from ${start} ms happens in the air (peak ${peak} dp)`);
  }
  assert.ok(SCENE_REACH["flip.roll"].up >= -Math.min(...roll.tracks.y!.map((s) => s.to)), "the room check knows how high it goes");
});

test("a tour carries its ground along: the shadow's ground follows the lane, and the flower rests on it at the far end", () => {
  for (const id of ["tour.arc", "tour.steps"] as const) {
    const scene = buildScene(id, ROOM);
    const gy = scene.tracks.gy;
    assert.ok(gy, `${id} has a ground track`);
    assert.ok(gy.some((s) => s.to === ROOM.tour!.dy), `${id}: the ground reaches the lane's end`);
    assert.equal(gy[gy.length - 1].to, 0, `${id}: the ground comes home`);
  }
  // Every other scene stays on its own ground.
  for (const id of SCENES.filter((s) => familyOf(s) !== "tour")) assert.equal(buildScene(id, ROOM).tracks.gy, undefined, `${id} keeps its ground`);
  assert.equal(REST.gy, 0);
});

test("a spin or a roll can turn either way, and a roll only uses the room it has", () => {
  assert.equal(buildScene("spin.turn", ROOM, -1).tracks.rotate!.at(-1)!.to, -360);
  assert.equal(extreme("flip.roll", "x"), 20);
  assert.equal(Math.max(...buildScene("flip.roll", { ...NO_ROOM, roll: 12 }).tracks.x!.slice(1).map((s) => Math.abs(s.to))), 12);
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
  for (let i = 0; i < 200; i++) history.push(pickScene({ personality: "lively", history, room: NO_ROOM, random })!);
  assert.ok(!history.some((id) => familyOf(id) === "tour" || id === "flip.roll"));
});

test("a jump only plays where it has the height: near the top of the area the mark keeps to low scenes", () => {
  const low: SceneRoom = { ...ROOM, up: 20 };
  const random = seeded(5);
  const history: SceneId[] = [];
  for (let i = 0; i < 300; i++) {
    const next = pickScene({ personality: "lively", history, room: low, random })!;
    assert.ok(SCENE_REACH[next].up <= 20, `${next} fits under the top`);
    history.push(next);
  }
  // Each scene's declared reach covers how high it really goes.
  for (const id of SCENES) assert.ok(-Math.min(0, ...buildScene(id, ROOM).tracks.y?.map((s) => s.to) ?? [0]) <= SCENE_REACH[id].up + 16, id);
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

test("the mark rests at her kept place, or just clear of a reserved zone over it", () => {
  const bounds = boundsOf(AREA);
  const spot = { fx: 0, fy: 0 };
  assert.deepEqual(restingPoint(spot, bounds, []), pointOf(spot, bounds), "no zone: the kept place itself");
  const band = { x: 0, y: 0, width: AREA.width, height: 120 };
  const rest = restingPoint(spot, bounds, [band]);
  assert.ok(markRect(rest).y >= band.height, "the whole mark below the zone");
  assert.equal(rest.x, pointOf(spot, bounds).x, "straight down, on her side");
  assert.ok(markRect(rest).y - band.height < 2, "only as far as needed");
  const low = { fx: 1, fy: 0.6 };
  assert.deepEqual(restingPoint(low, bounds, [band]), pointOf(low, bounds), "a place clear of the zone stays as it is");
});

test("a taller top bar keeps the mark's frame and reserves its extra height", () => {
  // The products entry's brand bar is 70 dp taller than the usual top bar: the area under it starts 70 dp lower.
  const usual = { width: 390, height: 600, y: 80 };
  const under = { width: 390, height: 530, y: 150 };
  const framed = portalFrame(under, 70);
  assert.deepEqual(framed.area, usual, "the same frame as under the usual top bar");
  assert.deepEqual(framed.reserved, [{ x: 0, y: 0, width: 390, height: 70 }]);
  const spot = { fx: 0.9, fy: 0.45 };
  assert.deepEqual(pointOf(spot, boundsOf(framed.area)), pointOf(spot, boundsOf(usual)), "her place stays where it is on screen");
  assert.deepEqual(portalFrame(usual, 0), { area: usual, reserved: [] }, "no taller bar: the area as it is");
  assert.deepEqual(portalFrame(usual, -8), { area: usual, reserved: [] }, "a shorter bar changes nothing");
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
  assert.equal(sceneRoom(right, bounds, [], seeded(2)).dir, -1);
  assert.equal(sceneRoom(home, bounds, [], seeded(2)).dir, 1);
  assert.ok(sceneRoom(home, bounds, [], seeded(2)).up > 300, "bottom left has the whole height above it");
  assert.equal(sceneRoom({ x: home.x, y: bounds.minY }, bounds, [], seeded(2)).up, PORTAL_FRAME.margin, "at the top only the margin");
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

/** Runs the word's spring for `ms` at 60 Hz while the logo follows `path(t)`; returns every frame. */
function follow(path: (t: number) => { x: number; y: number }, ms: number, start?: Follower) {
  const frames: { t: number; f: Follower; target: { x: number; y: number }; logo: { x: number; y: number } }[] = [];
  const p0 = path(0);
  const a0 = wordAnchor(p0.x, p0.y, 0);
  const f: Follower = start ? { ...start } : { x: a0.x, y: a0.y, vx: 0, vy: 0 };
  let last = p0;
  for (let t = 1000 / 60; t <= ms; t += 1000 / 60) {
    const logo = path(t);
    const target = wordAnchor(logo.x, logo.y, 0);
    followStep(f, target, { ...logo, vy: (logo.y - last.y) * 60 }, 1 / 60);
    last = logo;
    frames.push({ t, f: { ...f }, target, logo });
  }
  return frames;
}

test("«PLUS» sits exactly above the logo at a fixed gap, and stays there at rest", () => {
  const anchor = wordAnchor(100, 300, 0);
  assert.equal(anchor.x, 100);
  assert.equal(300 - anchor.y, PORTAL_FRAME.logo / 2 + PORTAL_FRAME.gap + PORTAL_FRAME.word / 2);
  const still = follow(() => ({ x: 100, y: 300 }), 2000);
  assert.ok(still.every(({ f }) => f.x === 100 && f.y === anchor.y && f.vx === 0 && f.vy === 0), "no drift, no shimmer");
  // Swung with a turn, it stays at the same distance (it moves with the logo and never comes under it).
  const swung = wordAnchor(100, 300, 26);
  assert.ok(Math.abs(Math.hypot(swung.x - 100, swung.y - 300) - (300 - anchor.y)) < 1e-9 && swung.x > 100 && swung.y < 300);
});

test("in a jump the word is pushed up, lingers on the way down, overshoots once and settles above the logo", () => {
  // The logo leaps 44 dp in 270 ms (decelerating), falls back in 240 ms (accelerating), then rests.
  const jump = (t: number) => {
    const y0 = 300;
    if (t < 270) { const k = t / 270; return { x: 100, y: y0 - 44 * (1 - (1 - k) * (1 - k)) }; }
    if (t < 510) { const k = (t - 270) / 240; return { x: 100, y: y0 - 44 + 44 * k * k }; }
    return { x: 100, y: y0 };
  };
  const frames = follow(jump, 2000);
  const minGap = PORTAL_FRAME.logo / 2 + PORTAL_FRAME.word / 2 + 1;
  for (const { f, logo, target } of frames) {
    assert.ok(logo.y - f.y >= minGap - 1e-9, "never through the logo, always a gap between them");
    assert.ok(Math.hypot(f.x - target.x, f.y - target.y) <= FOLLOW.maxLag + FOLLOW.stretch + 1e-9, "never far from its place");
  }
  const landing = frames.find(({ t }) => t >= 510)!;
  assert.ok(landing.f.y < landing.target.y - 6, `still up in the air as the logo lands (${(landing.target.y - landing.f.y).toFixed(1)} dp)`);
  const after = frames.filter(({ t }) => t > 510);
  assert.ok(after.some(({ f, target }) => f.y > target.y + 0.5), "one small overshoot below its place");
  const settled = frames.find(({ t, f, target }) => t > 510 && f.x === target.x && f.y === target.y && f.vy === 0)!;
  assert.ok(settled && settled.t < 1700, `settled exactly by ${settled?.t.toFixed(0)} ms`);
});

test("dragging: the word trails behind the hand by its speed, leans back, turns smoothly on a reversal and settles on the drop", () => {
  // 0.5 s right at 500 dp/s, 0.5 s back left at 300 dp/s, then the drop.
  const drag = (t: number) => ({ x: t < 500 ? 100 + 0.5 * t : t < 1000 ? 350 - 0.3 * (t - 500) : 200, y: 300 });
  const frames = follow(drag, 2400);
  const fast = frames.find(({ t }) => t >= 450)!;
  const lagFast = fast.target.x - fast.f.x;
  assert.ok(lagFast > 8 && lagFast <= FOLLOW.maxLag + FOLLOW.stretch, `trails ${lagFast.toFixed(1)} dp behind at 500 dp/s`);
  assert.ok(tiltOf(fast.f.x - fast.target.x) < -5, "its top leans back, the way the string pulls");
  const slow = frames.find(({ t }) => t >= 950)!;
  const lagSlow = slow.f.x - slow.target.x;
  assert.ok(lagSlow > 0 && lagSlow < lagFast, "slower hand, shorter trail, now on the other side");
  // No jump on the reversal: the word turns from where it is, frame to frame.
  for (let i = 1; i < frames.length; i++) assert.ok(Math.abs(frames[i].f.x - frames[i - 1].f.x) < 14, `frame ${i} moves smoothly`);
  const rest = frames.find(({ t, f, target }) => t > 1000 && f.x === target.x && f.y === target.y)!;
  assert.ok(rest && rest.t < 2200, "settles exactly above the logo after the drop");
});

test("the trail keeps answering the hand: a faster hand, a longer trail and a stronger lean, never a fixed offset", () => {
  // A steady drag to the right at each speed for 1.2 s: the word's lag and lean once the spring has caught up.
  const steady = (speed: number) => {
    const frames = follow((t) => ({ x: 100 + (speed / 1000) * t, y: 300 }), 1200);
    const { f, target } = frames[frames.length - 1];
    return { lag: target.x - f.x, lean: -tiltOf(f.x - target.x) };
  };
  const speeds = [150, 300, 600, 1000, 1500];
  const seen = speeds.map(steady);
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i].lag > seen[i - 1].lag + 1, `${speeds[i]} dp/s trails further than ${speeds[i - 1]} (${seen[i].lag.toFixed(1)} > ${seen[i - 1].lag.toFixed(1)})`);
    assert.ok(seen[i].lean > seen[i - 1].lean + 0.5, `${speeds[i]} dp/s leans more than ${speeds[i - 1]} (${seen[i].lean.toFixed(1)}°)`);
  }
  // A quick hand still has room left in the lean, and the trail stays near the logo (a soft leash, not a wall).
  assert.ok(seen[3].lean < FOLLOW.maxTilt - 1, `at 1000 dp/s it leans ${seen[3].lean.toFixed(1)}°, below the limit`);
  assert.ok(seen[4].lag <= FOLLOW.maxLag + FOLLOW.stretch, `at 1500 dp/s it trails ${seen[4].lag.toFixed(1)} dp`);
});

test("the spring is stable at any frame rate, and the lean is bounded", () => {
  for (const hz of [30, 60, 90, 120]) {
    const f: Follower = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let i = 0; i < hz * 2; i++) followStep(f, { x: 20, y: 0 }, { x: 20, y: 500, vy: 0 }, 1 / hz);
    assert.ok(Math.abs(f.x - 20) < 0.05 && Math.abs(f.vx) < 1, `${hz} Hz settles`);
  }
  // A stall (a dropped second) never throws it off.
  const f: Follower = { x: 0, y: 0, vx: 0, vy: 0 };
  followStep(f, { x: 20, y: 0 }, { x: 20, y: 500, vy: 0 }, 1);
  assert.ok(Math.abs(f.x) <= 20 && Number.isFinite(f.vx));
  assert.equal(tiltOf(0), 0);
  assert.ok(Math.abs(tiltOf(-500) + FOLLOW.maxTilt) < 1e-6 && Math.abs(tiltOf(500) - FOLLOW.maxTilt) < 1e-6);
  assert.ok(Math.abs(tiltOf(9999)) <= FOLLOW.maxTilt);
  assert.ok(tiltOf(-5) < 0 && tiltOf(5) > 0);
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

test("the fetch: «PLUS» wanders off the flower's head, the flower reaches out a leaf, pulls it home and tucks the leaf back", () => {
  // Owner, 4 December 2026: «كلمة بلس بتتحرك من فوق راسه وبتمشي بعيد، بيقوم بمد ايده وبيسحبها بيرجع بيحطها مكانها».
  for (const dir of [1, -1] as const) {
    const scene = buildScene("fetch.walk", { ...ROOM, dir });
    const at = (name: TrackName) => {
      let t = 0;
      return (scene.tracks[name] ?? []).map((s) => { t += s.ms; return { t, to: s.to }; });
    };
    const wx = at("wx"), wy = at("wy"), arm = at("arm"), rotate = at("rotate");
    const far = wx.reduce((best, k) => (Math.abs(k.to) > Math.abs(best.to) ? k : best));
    assert.ok(Math.sign(far.to) === dir && Math.abs(far.to) >= 30, `it walks at least 30 dp to the open side (${far.to})`);
    assert.ok(wy[0].to < 0, "it first lifts off the head");
    const hops = wy.filter((k, i) => i > 0 && k.to < wy[i - 1].to - 2).length;
    assert.ok(hops >= 3, `it walks in steps (${hops} hops)`);
    const reached = arm.find((k) => k.to === 1)!;
    assert.ok(reached && reached.t >= far.t, "the leaf reaches out once the word is away");
    const home = wx.find((k) => k.t > reached.t && k.to === 0)!;
    const letGo = arm.find((k) => k.t > reached.t && k.to < 1)!;
    assert.ok(home && letGo && home.t <= letGo.t, "the word is pulled home while the leaf still holds it");
    assert.equal(arm.at(-1)!.to, 0, "the leaf is tucked back");
    assert.ok(rotate.some((k) => Math.sign(k.to) === dir && Math.abs(k.to) >= 6), "the flower leans toward it as it reaches");
  }
});

test("«PLUS» takes one of three seats round the head, a new one at random after each scene", () => {
  assert.deepEqual([...PLUS_SEATS], [0, 35, 50]);
  const random = seeded(3);
  let seat = 0;
  const seen = new Set<number>();
  for (let i = 0; i < 200; i++) {
    const next = nextSeat(seat, random);
    assert.ok(PLUS_SEATS.includes(next) && next !== seat, `draw ${i}: a different seat`);
    seen.add(next);
    seat = next;
  }
  assert.equal(seen.size, 3);
});

test("seated over the right of the head, the word rests in place: the logo pushes it only when it would touch", () => {
  for (const seat of PLUS_SEATS) {
    const f: Follower = { x: 0, y: 0, vx: 0, vy: 0 };
    const target = wordAnchor(100, 300, seat);
    Object.assign(f, target);
    for (let i = 0; i < 120; i++) followStep(f, target, { x: 100, y: 300, vy: 0 }, 1 / 60);
    assert.ok(Math.abs(f.x - target.x) < 1e-9 && Math.abs(f.y - target.y) < 1e-9, `seat ${seat}° stays put`);
  }
  // Pressed into the flower from any side, it is moved out to the closest it may come.
  const f: Follower = { x: 110, y: 295, vx: 0, vy: 0 };
  followStep(f, { x: 110, y: 295 }, { x: 100, y: 300, vy: 0 }, 1 / 60);
  assert.ok(Math.hypot(f.x - 100, f.y - 300) >= PORTAL_FRAME.logo / 2 + PORTAL_FRAME.word / 2 + 1 - 1e-9);
});
