import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CUE_STRIDE, FLOWER_STRIDE, NO_TOSS_ROWS, TOSS, WORD_STRIDE, cueStart, groundOf, isThrow, planToss, releaseVelocity, sampleRows, tossRows, type TossPlan, type TossStart,
  type TossWorld,
} from "../../../packages/naturecare-ui/src/toss.ts";
import { PORTAL_FRAME, boundsOf, portalStep, wordAnchor } from "../../../packages/naturecare-ui/src/portal.ts";

// «رمية Plus» (owner, 6 December 2026): she holds the floating mark and throws it; it flies, hits the walls of the screen
// and falls, «PLUS» flies off farther by the force of the throw, and the flower gets up, gets angry, fetches its word and
// goes back to the place it had.

const R = TOSS.flower.radius;
const WORD_R = PORTAL_FRAME.logo / 2 + PORTAL_FRAME.gap + PORTAL_FRAME.word / 2;
const PHONES: TossWorld[] = [{ width: 320, height: 520 }, { width: 390, height: 700 }, { width: 412, height: 780 }];

function startAt(world: TossWorld, at: { fx: number; fy: number }, velocity: { x: number; y: number }, seat = 0): TossStart {
  const b = boundsOf(world);
  const x = b.minX + at.fx * (b.maxX - b.minX), y = b.minY + at.fy * (b.maxY - b.minY);
  const word = wordAnchor(x, y, seat);
  return { world, flower: { x, y, r: 0 }, word: { x: word.x, y: word.y, vx: 0, vy: 0, r: seat }, velocity, home: { x, y }, seat, wordRadius: WORD_R };
}

function* throws() {
  const angles = [-150, -110, -80, -45, -10, 20, 60, 100, 170];
  const speeds = [950, 1800, 3200];
  const spots = [{ fx: 0, fy: 1 }, { fx: 1, fy: 0.4 }, { fx: 0.5, fy: 0 }];
  for (const world of PHONES) for (const spot of spots) for (const a of angles) for (const s of speeds) {
    const v = { x: s * Math.cos((a * Math.PI) / 180), y: s * Math.sin((a * Math.PI) / 180) };
    yield { world, spot, v, name: `${world.width}×${world.height} from ${spot.fx},${spot.fy} at ${a}° ${s} dp/s`, seat: [0, 35, 50][Math.abs(a) % 3] };
  }
}

const rows = (list: number[], stride: number) => {
  const out: number[][] = [];
  for (let i = 0; i < list.length; i += stride) out.push(list.slice(i, i + stride));
  return out;
};
const wordBox = (r: number) => {
  const a = (r * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return { hx: c * TOSS.word.halfW + s * TOSS.word.halfH, hy: s * TOSS.word.halfW + c * TOSS.word.halfH };
};

test("the release velocity is the finger's last moments, and nothing when it had stopped before lifting", () => {
  const flick = [{ t: 0, x: 100, y: 400 }, { t: 20, x: 130, y: 380 }, { t: 40, x: 170, y: 350 }, { t: 60, x: 220, y: 310 }];
  const v = releaseVelocity(flick, 65);
  assert.ok(Math.abs(v.x - 2000) < 1 && Math.abs(v.y + 1500) < 1, `${v.x},${v.y}`);
  assert.ok(isThrow(v));
  // Moves older than the window do not count (a slow drag that ends in a flick throws by the flick).
  const late = [{ t: 0, x: 0, y: 0 }, { t: 500, x: 10, y: 0 }, { t: 560, x: 70, y: 0 }];
  assert.equal(Math.round(releaseVelocity(late, 570).x), 1000);
  // Stopped before lifting: no throw, however fast the drag was before.
  assert.deepEqual(releaseVelocity(flick, 60 + TOSS.stale + 1), { x: 0, y: 0 });
  assert.deepEqual(releaseVelocity([{ t: 0, x: 0, y: 0 }], 1), { x: 0, y: 0 });
  // Capped: a flick faster than the fastest throw flies as the fastest throw, in its own direction.
  const wild = releaseVelocity([{ t: 0, x: 0, y: 0 }, { t: 10, x: 300, y: 400 }], 12);
  assert.ok(Math.abs(Math.hypot(wild.x, wild.y) - TOSS.maxSpeed) < 1e-6 && Math.abs(wild.x / wild.y - 0.75) < 1e-9);
  assert.equal(isThrow({ x: 600, y: 600 }), false);
  assert.equal(isThrow({ x: 0, y: -TOSS.minSpeed }), true);
});

test("a throw is planned the same way every time (the same frames on every phone)", () => {
  const start = startAt(PHONES[1], { fx: 0, fy: 1 }, { x: 2200, y: -1400 });
  assert.deepEqual(planToss(start), planToss(start));
});

test("in every throw both bodies stay inside the screen, come to rest on the floor and lie apart", () => {
  let count = 0;
  for (const { world, spot, v, name, seat } of throws()) {
    const plan = planToss(startAt(world, spot, v, seat));
    const { ground, floor } = groundOf(world);
    count++;
    assert.equal(plan.clashes, 0, `${name}: every move starts after the one before it ends`);
    for (const [t, x, y, , sx, sy] of rows(plan.flower, FLOWER_STRIDE)) {
      // The flower's edge never leaves the area (a squash may draw its centre a few dp toward the wall it presses).
      assert.ok(x >= R - 7 && x <= world.width - R + 7, `${name}: flower x ${x.toFixed(1)} at ${t.toFixed(0)} ms`);
      assert.ok(y >= R - 13 && y <= floor + 0.01, `${name}: flower y ${y.toFixed(1)} at ${t.toFixed(0)} ms`);
      assert.ok(sx > 0.6 && sx < 1.4 && sy > 0.6 && sy < 1.4, `${name}: squash ${sx.toFixed(2)}×${sy.toFixed(2)}`);
    }
    for (const [t, x, y, r, free] of rows(plan.word, WORD_STRIDE)) {
      // (Seated over the right, it may start a few dp past the edge; that overhang is gone within 90 ms.)
      if (!free || t < 90) continue;
      const box = wordBox(r);
      assert.ok(x - box.hx >= -1.5 && x + box.hx <= world.width + 1.5, `${name}: word x ${x.toFixed(1)} at ${t.toFixed(0)} ms`);
      assert.ok(y - box.hy >= -0.5 - 22 && y + box.hy <= ground + 0.5, `${name}: word y ${y.toFixed(1)} at ${t.toFixed(0)} ms`);
    }
    // Rest: the flower on the floor, the word lying flat (upright or upside down) on the ground, a clear distance apart.
    assert.equal(plan.restFlower.y, floor, name);
    assert.equal(Math.abs(plan.restWord.r) % 180, 0, `${name}: the word lies flat (${plan.restWord.r})`);
    assert.ok(Math.abs(plan.restWord.y + wordBox(plan.restWord.r).hy - ground) < 0.01, `${name}: the word lies on the ground`);
    assert.ok(Math.abs(plan.restWord.x - plan.restFlower.x) >= TOSS.apart - 0.01, `${name}: apart ${Math.abs(plan.restWord.x - plan.restFlower.x).toFixed(1)}`);
    // Nothing flies for ever, and the whole story stays short enough to watch.
    assert.ok(plan.restFlower.t <= TOSS.maxFlight + 2100 && plan.restWord.t <= TOSS.maxFlight + 2500, `${name}: rests at ${plan.restFlower.t}/${plan.restWord.t}`);
    assert.ok(plan.total <= 14000, `${name}: lasts ${plan.total} ms`);
  }
  assert.ok(count >= 200);
});

test("the flower comes home exactly, upright on a whole leaf, and the word is back on its seat before the end", () => {
  for (const { world, spot, v, name, seat } of throws()) {
    const start = startAt(world, spot, v, seat);
    const plan = planToss(start);
    const f = rows(plan.flower, FLOWER_STRIDE);
    const [t, x, y, r, sx, sy] = f[f.length - 1];
    assert.equal(t, plan.total, `${name}: ends with the plan`);
    assert.ok(Math.abs(x - start.home.x) < 1e-6 && Math.abs(y - start.home.y) < 1e-6, `${name}: home at ${x},${y}`);
    assert.equal(r, plan.upright, `${name}: upright`);
    assert.equal(Math.abs(plan.upright) % 45, 0, `${name}: whole leaf`);
    assert.ok(sx === 1 && sy === 1, `${name}: unsquashed`);
    const cues = rows(plan.cues, CUE_STRIDE);
    assert.deepEqual(cues[cues.length - 1].slice(1, 5), [0, 0, 0, 0], `${name}: no leaf, anger, daze or vein at the end`);
    assert.ok(Math.abs(cues[cues.length - 1][5] - start.home.y) < 1e-6, `${name}: its shadow's ground is its place at the end`);
    // The handoff: the frame «PLUS» goes back on its spring it sits exactly on its seat over the flower.
    const word = rows(plan.word, WORD_STRIDE);
    const lastFree = word.filter((row) => row[4] === 1).at(-1)!;
    const firstCarried = word.find((row) => row[4] === 0)!;
    assert.equal(lastFree[0], plan.handoff, `${name}: handoff row`);
    assert.ok(firstCarried[0] > plan.handoff && firstCarried[0] < plan.total, `${name}: carried after the handoff`);
    const out = [0, 0, 0, 0, 0];
    sampleRows(plan.flower, FLOWER_STRIDE, plan.handoff, 0, out);
    const seatAt = wordAnchor(out[0], out[1], seat);
    assert.ok(Math.hypot(lastFree[1] - seatAt.x, lastFree[2] - seatAt.y) < 0.01, `${name}: on its seat at the handoff`);
    assert.ok(Math.abs(((lastFree[3] - seat) % 360 + 360) % 360) < 1e-6, `${name}: turned to its seat (${lastFree[3]})`);
  }
});

test("nothing jumps: the flower and the free word move continuously from the release to the end", () => {
  for (const { world, spot, v, name, seat } of throws()) {
    const plan = planToss(startAt(world, spot, v, seat));
    const f = rows(plan.flower, FLOWER_STRIDE);
    for (let i = 1; i < f.length; i++) {
      const dt = f[i][0] - f[i - 1][0];
      assert.ok(dt >= 0, `${name}: flower time runs forward`);
      const d = Math.hypot(f[i][1] - f[i - 1][1], f[i][2] - f[i - 1][2]);
      // Never faster than the fastest throw (plus the squash's few dp at an impact).
      assert.ok(d <= (TOSS.maxSpeed * 1.25 * Math.max(dt, 1)) / 1000 + 8, `${name}: flower jumps ${d.toFixed(1)} dp in ${dt.toFixed(1)} ms at ${f[i][0].toFixed(0)}`);
      assert.ok(Math.abs(f[i][3] - f[i - 1][3]) <= (1600 * Math.max(dt, 1)) / 1000 + 1, `${name}: flower turns ${Math.abs(f[i][3] - f[i - 1][3]).toFixed(1)}° in ${dt.toFixed(1)} ms`);
    }
    const w = rows(plan.word, WORD_STRIDE);
    for (let i = 1; i < w.length; i++) {
      const dt = w[i][0] - w[i - 1][0];
      assert.ok(dt >= 0, `${name}: word time runs forward`);
      if (!w[i][4]) continue;
      const d = Math.hypot(w[i][1] - w[i - 1][1], w[i][2] - w[i - 1][2]);
      assert.ok(d <= (TOSS.word.maxSpeed * 1.05 * Math.max(dt, 1)) / 1000 + 2, `${name}: word jumps ${d.toFixed(1)} dp in ${dt.toFixed(1)} ms at ${w[i][0].toFixed(0)}`);
    }
    // Both start exactly where they were drawn when she let go.
    const start = startAt(world, spot, v, seat);
    assert.ok(Math.hypot(f[0][1] - start.flower.x, f[0][2] - start.flower.y) < 1e-6, name);
    assert.ok(Math.hypot(w[0][1] - start.word.x, w[0][2] - start.word.y) < 1e-6, name);
  }
});

test("a harder throw sends «PLUS» farther, and it flies farther than the flower before it lands", () => {
  // A wide room, so the walls do not decide it.
  const world = { width: 4000, height: 1400 };
  const { ground, floor } = groundOf(world);
  const from = { fx: 0.05, fy: 0.5 };
  const travel = (speed: number) => {
    const start = startAt(world, from, { x: speed * Math.cos(-0.3), y: speed * Math.sin(-0.3) });
    const plan = planToss(start);
    const firstDown = (list: number[], stride: number, down: (row: number[]) => boolean) => rows(list, stride).find((row) => row[0] > 0 && down(row))!;
    const flowerDown = firstDown(plan.flower, FLOWER_STRIDE, (row) => row[2] >= floor - 0.01);
    const wordDown = firstDown(plan.word, WORD_STRIDE, (row) => row[2] + wordBox(row[3]).hy >= ground - 0.01);
    return { word: plan.restWord.x - start.word.x, wordAir: wordDown[1] - start.word.x, flowerAir: flowerDown[1] - start.flower.x };
  };
  const soft = travel(1000), mid = travel(2000), hard = travel(3400);
  assert.ok(soft.wordAir < mid.wordAir && mid.wordAir < hard.wordAir, `${soft.wordAir} < ${mid.wordAir} < ${hard.wordAir}`);
  assert.ok(soft.word < mid.word && soft.word < hard.word, `${soft.word} < ${mid.word}, ${hard.word}`);
  for (const t of [soft, mid, hard]) assert.ok(t.wordAir > t.flowerAir, `the word flies farther (${t.wordAir.toFixed(0)} vs ${t.flowerAir.toFixed(0)})`);
});

test("the flower hits the walls of the screen: impacts squash it against the wall it meets", () => {
  // Thrown hard to the right from the middle of a phone: it reaches the right wall, is squashed against it and bounces
  // back across to the left wall.
  const world = PHONES[1];
  const plan = planToss(startAt(world, { fx: 0.3, fy: 0.3 }, { x: 3400, y: -700 }));
  const f = rows(plan.flower, FLOWER_STRIDE).filter(([t]) => t <= plan.restFlower.t);
  const right = f.findIndex((row) => row[1] >= world.width - R - 7);
  assert.ok(right > 0, "it reaches the right wall");
  assert.ok(f.some((row) => row[4] < 0.85), "and is pressed flat against it (sx)");
  assert.ok(f.slice(right).some((row) => row[1] <= R + 7), "it bounces back across to the left wall");
  // A light haptic on hard impacts, never two within 110 ms; the first very hard one a little stronger.
  const beats = rows(plan.beats, 2);
  const flight = beats.filter(([t]) => t <= plan.restFlower.t);
  assert.ok(flight.length >= 2, `impacts are felt (${flight.length})`);
  for (let i = 1; i < flight.length; i++) assert.ok(flight[i][0] - flight[i - 1][0] >= 110);
  assert.ok(beats.filter(([, strong]) => strong === 1).length <= 1);
  for (let i = 1; i < beats.length; i++) assert.ok(beats[i][0] >= beats[i - 1][0], "beats in time order");
});

test("the story after the fall: dazed, up, angry with two stamps, a march, the catch, home", () => {
  const world = PHONES[1];
  const start = startAt(world, { fx: 0, fy: 1 }, { x: 2600, y: -1600 });
  const plan = planToss(start);
  const cues = rows(plan.cues, CUE_STRIDE);
  const when = (index: number, test: (v: number) => boolean) => cues.find((row) => test(row[index]))?.[0] ?? -1;
  const dazed = when(3, (v) => v > 0.9), angry = when(2, (v) => v > 0.9), reach = when(1, (v) => v > 0.9);
  assert.ok(dazed > plan.restFlower.t && dazed < angry && angry < reach && reach < plan.handoff && plan.handoff < plan.total, `${dazed} < ${angry} < ${reach} < ${plan.handoff}`);
  // The stars are gone once it is up and angry, and the anger is gone once it has its word back.
  const out = [0, 0, 0, 0, 0];
  sampleRows(plan.cues, CUE_STRIDE, angry, 0, out);
  assert.equal(out[2], 0, "no stars once angry");
  sampleRows(plan.cues, CUE_STRIDE, plan.handoff + 80, 0, out);
  assert.equal(out[1], 0, "calm again with its word");
  // It walks to beside the word (its leaf reaching the rest of the way), never onto it.
  const f = [0, 0, 0, 0, 0];
  sampleRows(plan.flower, FLOWER_STRIDE, reach, 0, f);
  assert.ok(Math.abs(Math.abs(f[0] - plan.restWord.x) - TOSS.reach) < 0.5, `stops ${Math.abs(f[0] - plan.restWord.x).toFixed(1)} dp from the word`);
  // Two stamps between getting up and marching: two landings on the floor while angry.
  const g = groundOf(world);
  const flower = rows(plan.flower, FLOWER_STRIDE).filter(([t]) => t >= angry && t <= reach);
  let landings = 0;
  for (let i = 1; i < flower.length; i++) if (flower[i - 1][2] < g.floor - 1.5 && flower[i][2] >= g.floor - 0.5) landings++;
  assert.ok(landings >= 2, `stamps and steps (${landings})`);
});

test("the shadow's ground: the floor through the story, then the kept place by the time it lands there", () => {
  for (const { world, spot, v, name, seat } of throws()) {
    const start = startAt(world, spot, v, seat);
    const plan = planToss(start);
    const { floor } = groundOf(world);
    const cues = rows(plan.cues, CUE_STRIDE);
    const out = [0, 0, 0, 0, 0];
    for (const [t, , , , , ground] of cues) {
      sampleRows(plan.flower, FLOWER_STRIDE, t, 0, out);
      // Never above the flower (its shadow would float over it) and never below the floor.
      assert.ok(out[1] <= ground + 0.5, `${name}: the flower above its ground at ${t} (${out[1].toFixed(1)} vs ${ground.toFixed(1)})`);
      assert.ok(ground <= floor + 1e-6 && ground >= Math.min(floor, start.home.y) - 1e-6, `${name}: ground ${ground.toFixed(1)} at ${t}`);
    }
    // On the floor until it is home again: only the last hop takes it up to the place.
    const handoff = cues.find(([t]) => t >= plan.handoff)!;
    assert.ok(Math.abs(handoff[5] - floor) < 1e-6, `${name}: on the floor when it gets its word`);
  }
});

test("the red flush comes on in a beat with the vein and leaves in a beat as the word is seated (no muddy fade held)", () => {
  for (const { world, spot, v, name, seat } of throws()) {
    const plan = planToss(startAt(world, spot, v, seat));
    const cues = rows(plan.cues, CUE_STRIDE);
    // Rows are 60 per second: a cross-fade between green and red shows olive in between, so it may last a few frames.
    const between = cues.filter((row) => row[2] > 0.15 && row[2] < 0.8).length;
    assert.ok(between <= 8, `${name}: ${between} frames half-flushed`);
    const out = [0, 0, 0, 0, 0];
    sampleRows(plan.cues, CUE_STRIDE, plan.handoff - 80, 0, out);
    assert.ok(out[1] >= 0.8, `${name}: still angry while it lifts the word (${out[1].toFixed(2)})`);
    sampleRows(plan.cues, CUE_STRIDE, plan.handoff + 80, 0, out);
    assert.ok(out[1] === 0 && out[3] === 0, `${name}: calm, no vein, once the word is on its seat`);
  }
});

test("a home well above the floor is reached by a leap, and the place itself never changes", () => {
  const world = PHONES[2];
  const start = startAt(world, { fx: 0.8, fy: 0.15 }, { x: -2400, y: 600 });
  const plan = planToss(start);
  const f = rows(plan.flower, FLOWER_STRIDE);
  const after = f.filter(([t]) => t > plan.handoff);
  const highest = Math.min(...after.map((row) => row[2]));
  assert.ok(highest < start.home.y, `it leaps up past its place (${highest.toFixed(0)} vs ${start.home.y.toFixed(0)})`);
  assert.deepEqual(f.at(-1)!.slice(1, 3), [start.home.x, start.home.y]);
});

test("sampleRows reads between rows and from any starting row", () => {
  const list = [0, 0, 10, 100, 10, 20, 200, 20, 30];
  const out = [0, 0];
  assert.equal(sampleRows(list, 3, 50, 0, out), 0);
  assert.deepEqual(out, [5, 15]);
  assert.equal(sampleRows(list, 3, 150, 2, out), 1);
  assert.deepEqual(out, [15, 25]);
  sampleRows(list, 3, 999, 0, out);
  assert.deepEqual(out, [20, 30]);
  sampleRows(list, 3, -5, 2, out);
  assert.deepEqual(out, [0, 10]);
});

test("the plan crosses to the UI thread as typed rows, and its cues are mounted before they show", () => {
  assert.equal(NO_TOSS_ROWS.f.length + NO_TOSS_ROWS.w.length + NO_TOSS_ROWS.c.length + NO_TOSS_ROWS.b.length, 0);
  for (const c of throws()) {
    const plan = planToss(startAt(c.world, c.spot, c.v, c.seat));
    const typed = tossRows(plan);
    for (const [key, list] of [["f", plan.flower], ["w", plan.word], ["c", plan.cues], ["b", plan.beats]] as const) {
      assert.ok(typed[key] instanceof Float64Array, `${c.name}: ${key}`);
      assert.deepEqual(Array.from(typed[key]), list, `${c.name}: ${key}`);
    }
    assert.equal(typed.total, plan.total);
    // The same samples from either form.
    for (const t of [0, 16, plan.total / 3, plan.total]) {
      const a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0];
      sampleRows(plan.flower, FLOWER_STRIDE, t, 0, a);
      sampleRows(typed.f, FLOWER_STRIDE, t, 0, b);
      assert.deepEqual(a, b, `${c.name} at ${t}`);
    }
    // No cue shows before cueStart, and the story is still going when it starts.
    const start = cueStart(plan.cues);
    assert.ok(start >= 0 && start < plan.total, `${c.name}: cues start at ${start}`);
    for (let i = 0; i < plan.cues.length && plan.cues[i] < start; i += CUE_STRIDE) {
      for (let k = 1; k <= 4; k++) assert.ok(plan.cues[i + k] <= 0.001, `${c.name}: cue ${k} at ${plan.cues[i]} before ${start}`);
    }
  }
});

test("the gesture machine: a fast release of a drag throws, a touch catches it held, its end brings it back to rest", () => {
  assert.deepEqual(portalStep("dragging", { type: "release", toss: true }), { phase: "tossed", effects: ["toss"] });
  assert.deepEqual(portalStep("dragging", { type: "release" }), { phase: "settling", effects: ["commit"] });
  // Only a drag throws: a tap and a long press without a move never do.
  assert.deepEqual(portalStep("pressed", { type: "release", toss: true }), { phase: "opening", effects: ["open"] });
  assert.deepEqual(portalStep("armed", { type: "release", toss: true }), { phase: "rest", effects: ["drop"] });
  // Caught mid-throw: held at once (never opens Plus), so a drag carries it and a release drops it home. A finger that
  // only wobbles while it catches (under the press slop) is still a catch: let go, it goes home and her place stays.
  assert.deepEqual(portalStep("tossed", { type: "pressIn" }), { phase: "caught", effects: ["catch", "lift"] });
  assert.deepEqual(portalStep("caught", { type: "move", distance: 5 }), { phase: "caught", effects: [] });
  assert.deepEqual(portalStep("caught", { type: "release" }), { phase: "rest", effects: ["drop"] });
  assert.deepEqual(portalStep("caught", { type: "release", toss: true }), { phase: "rest", effects: ["drop"] });
  assert.deepEqual(portalStep("caught", { type: "cancel" }), { phase: "rest", effects: ["drop"] });
  assert.deepEqual(portalStep("caught", { type: "longPress" }), { phase: "caught", effects: [] });
  assert.deepEqual(portalStep("caught", { type: "move", distance: 11 }), { phase: "dragging", effects: [] });
  assert.deepEqual(portalStep("armed", { type: "move", distance: 3 }), { phase: "dragging", effects: [] });
  assert.deepEqual(portalStep("tossed", { type: "tossEnd" }), { phase: "rest", effects: [] });
  // No scene, cancel or settle interrupts a throw.
  for (const event of [{ type: "sceneStart" }, { type: "cancel" }, { type: "settled" }, { type: "release" }, { type: "longPress" }] as const) {
    assert.deepEqual(portalStep("tossed", event), { phase: "tossed", effects: [] }, event.type);
  }
  assert.deepEqual(portalStep("rest", { type: "tossEnd" }), { phase: "rest", effects: [] });
  // The gallery's throw: from rest or a scene, never while she holds it.
  assert.deepEqual(portalStep("rest", { type: "throw" }), { phase: "tossed", effects: ["toss"] });
  assert.deepEqual(portalStep("scene", { type: "throw" }), { phase: "tossed", effects: ["toss"] });
  for (const phase of ["pressed", "armed", "caught", "dragging", "settling", "opening", "tossed"] as const) {
    assert.deepEqual(portalStep(phase, { type: "throw" }), { phase, effects: [] }, phase);
  }
});

test("a throw's sounds tell its story in order, each knock by its strength, and name only kit sounds", async () => {
  const { TOSS_SOUNDS, SOUND_STRIDE } = await import("../../../packages/naturecare-ui/src/toss.ts");
  const { soundIds } = await import("../../../packages/naturecare-ui/src/sound.ts");
  for (const id of TOSS_SOUNDS) assert.ok((soundIds as readonly string[]).includes(id), id);
  const plan = planToss(startAt(PHONES[1], { fx: 0, fy: 1 }, { x: 2200, y: -1400 }));
  assert.equal(plan.sounds.length % SOUND_STRIDE, 0);
  const rows: { t: number; id: string; k: number }[] = [];
  for (let i = 0; i < plan.sounds.length; i += SOUND_STRIDE) rows.push({ t: plan.sounds[i], id: TOSS_SOUNDS[plan.sounds[i + 1]], k: plan.sounds[i + 2] });
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].t >= rows[i - 1].t, "time-ordered");
  for (const row of rows) { assert.ok(row.k >= 0 && row.k <= 1); assert.ok(row.t >= 0 && row.t <= plan.total); }
  const first = (id: string) => rows.findIndex((row) => row.id === id);
  // The story: it knocks about, falls, is dazed, gets up, flares, picks its word up, seats it and goes home last.
  assert.ok(first("toss_hit") >= 0 && first("toss_hit") < first("toss_fall"));
  const order = ["toss_fall", "toss_dizzy", "toss_rise", "toss_angry", "toss_pickup", "toss_seat", "toss_home"].map(first);
  assert.ok(order.every((at) => at >= 0), "every scene is heard");
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.equal(rows[rows.length - 1].id, "toss_home");
  assert.ok(rows.some((row) => row.id === "toss_walk"));
  // Knocks never closer than 110 ms on the same body.
  for (const id of ["toss_hit", "toss_word"]) {
    const times = rows.filter((row) => row.id === id).map((row) => row.t);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 110);
  }
});
