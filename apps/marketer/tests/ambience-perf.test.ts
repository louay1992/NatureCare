// The cost side of the card's seasonal scene (apps/marketer/src/live/plus/ambience): an unchanged answer re-renders
// nothing, the scene starts on a settled screen, a settled visit mounts only what shows, the weather's clock steps at most
// about 60 times a second, every layer is sized to its drawing with the picture unchanged, and an idle layer sends nothing.
import assert from "node:assert/strict";
import test from "node:test";
import { readDecision, type Decision } from "../src/live/plus/ambience/model.ts";
import {
  accumulate, MAX_FRAME_MS, mergeDecision, partsToMount, RAIN_STEP_MS, sameDecision, sceneLive, screenSettled, SKEW_TOLERANCE_MS, SNOW_STEP_MS,
  transformString, visibleAtRest,
} from "../src/live/plus/ambience/plan.ts";
import { layerBox, markupBounds, partBoxes, pathBounds, snap } from "../src/live/plus/ambience/box.ts";
import * as shared from "../../../packages/naturecare-ui/src/ambience/index.js";
import type { Frame, Part, SceneArt } from "../../../packages/naturecare-ui/src/ambience/index";

const SCENE_ART = shared.SCENE_ART as Record<string, SceneArt>;
const frame = shared.frame as (part: Part, p: number) => Frame;
const settledVisible = shared.settledVisible as ((part: Part, evening?: boolean, parent?: number) => boolean) | undefined;
const at = Date.parse("2026-12-08T10:00:00Z");
const answer = (extra: Record<string, unknown>) => ({ v: 1, now: "2026-12-08T10:00:00Z", next_check: "2026-12-09T00:00:00Z", until: "2026-12-10T00:00:00Z",
  scene: "ramadan", layer: "occasion", cycle: "ramadan-2027", title: "رمضان كريم", ...extra });
const read = (extra: Record<string, unknown>, received = at) => readDecision(answer(extra), received) as Decision;
const walk = (parts: readonly Part[], visit: (part: Part, parent: Part | null) => void, parent: Part | null = null) =>
  parts.forEach((part) => { visit(part, parent); walk(part.parts ?? [], visit, part); });

test("an answer that changes nothing keeps the scene's object and is not announced", () => {
  const first = read({});
  // 30 s later: the same scene, the server's clock a few hundred milliseconds off by the network.
  const again = read({ now: "2026-12-08T10:00:30.400Z" }, at + 30_000);
  const merged = mergeDecision(first, again);
  assert.equal(merged.changed, false);
  assert.equal(merged.decision.ambience, first.ambience, "the card's props stay equal");
  assert.equal(merged.decision.receivedAt, at + 30_000, "the newest arrival time is kept (an open-ended scene stays alive)");
  assert.ok(sameDecision(first, again));
});

test("an answer that changes what the card shows or schedules is announced", () => {
  const first = read({});
  for (const extra of [{ scene: "eid_fitr", cycle: "eid-2027" }, { until: "2026-12-11T00:00:00Z" }, { next_check: "2026-12-08T12:00:00Z" },
    { title: "تقبّل الله" }, { cycle: "ramadan-2028" }, { scene: null }]) {
    const next = read(extra);
    assert.equal(mergeDecision(first, next).changed, true, JSON.stringify(extra));
  }
  // The server's clock moved by more than the network's jitter (a corrected phone clock).
  const skewed = read({ now: new Date(at + SKEW_TOLERANCE_MS + 500).toISOString() });
  assert.equal(mergeDecision(first, skewed).changed, true);
  assert.equal(mergeDecision(null, first).changed, true);
  assert.equal(mergeDecision(undefined, first).changed, true);
});

test("the scene starts only once Plus has arrived and its programme is current, empty or failed", () => {
  assert.equal(screenSettled(false, { fetched: true, failed: false }), false, "still arriving");
  assert.equal(screenSettled(true, { fetched: false, failed: false }), false, "the programme is still loading (a session copy is not current)");
  assert.equal(screenSettled(true, { fetched: true, failed: false }), true);
  assert.equal(screenSettled(true, { fetched: false, failed: true }), true, "a failed read does not keep the scene waiting");
  const open = { still: false, covered: false, appActive: true, rankBusy: false, gate: true };
  assert.equal(sceneLive(open), true);
  for (const key of ["still", "covered", "rankBusy"] as const) assert.equal(sceneLive({ ...open, [key]: true }), false, key);
  assert.equal(sceneLive({ ...open, appActive: false }), false);
  assert.equal(sceneLive({ ...open, gate: false }), false);
});

test("a settled visit mounts only the parts that show at rest, and nothing that shows is left out", () => {
  let dropped = 0, total = 0;
  for (const [id, scene] of Object.entries(SCENE_ART)) {
    for (const evening of [false, true]) {
      const all = new Set<Part>(), kept = new Set<Part>();
      const mount = (parts: readonly Part[], settled: boolean, into: Set<Part>, parent = 1) => {
        for (const part of partsToMount(parts, evening, settled, parent, settledVisible ? (p, o) => settledVisible(p, evening, o) : visibleAtRest)) {
          into.add(part);
          mount(part.parts ?? [], settled, into, parent * (part.opacity?.length ? part.opacity[part.opacity.length - 1][1] : 1));
        }
      };
      mount(scene.parts, false, all);
      mount(scene.parts, true, kept);
      total += all.size;
      dropped += all.size - kept.size;
      // Every part left out shows nothing at p = 1: transparent (with its parents), scaled to nothing, or holding only
      // parts that show nothing.
      const shows = (part: Part, parentOpacity: number): boolean => {
        if (part.when && (part.when === "evening") !== evening) return false;
        const f = frame(part, 1);
        const opacity = parentOpacity * f.opacity;
        if (opacity <= 0.001 || Math.abs(f.sx) < 1e-4 || Math.abs(f.sy) < 1e-4) return false;
        return !!(part.svg || part.text || part.draw) || (part.parts ?? []).some((child) => shows(child, opacity));
      };
      const check = (parts: readonly Part[], parentOpacity: number) => parts.forEach((part) => {
        if (!all.has(part)) return;
        if (!kept.has(part)) assert.equal(shows(part, parentOpacity), false, `${id}/${part.id} is left out of a settled visit but shows`);
        else check(part.parts ?? [], parentOpacity * frame(part, 1).opacity);
      });
      check(scene.parts, 1);
    }
  }
  assert.ok(dropped > 0, "some parts only play during the entrance");
  console.log(`settled visits mount ${total - dropped} of ${total} layers (day and evening, 13 scenes)`);
});

test("the weather's clock steps at most once per 60-Hz frame for rain and 30 times a second for snow, losing no time", () => {
  const run = (hz: number, step: number, seconds = 2) => {
    let waited = 0, steps = 0, moved = 0;
    const gap = 1000 / hz;
    for (let i = 0; i < hz * seconds; i++) {
      const a = accumulate(waited, gap);
      if (a < step) { waited = a; continue; }
      waited = 0; steps++; moved += a;
    }
    return { perSecond: steps / seconds, moved: moved + waited, elapsed: hz * seconds * gap };
  };
  const rate = (hz: number, step: number) => Math.round(run(hz, step).perSecond);
  assert.deepEqual([60, 90, 120, 144].map((hz) => rate(hz, RAIN_STEP_MS)), [60, 90, 60, 72], "rain: never more than a 90-Hz display, half of 120 Hz");
  assert.deepEqual([60, 90, 120, 144].map((hz) => rate(hz, SNOW_STEP_MS)), [30, 30, 30, 29], "snow: about 30 steps a second");
  for (const hz of [60, 90, 120, 144]) for (const step of [RAIN_STEP_MS, SNOW_STEP_MS]) {
    const r = run(hz, step);
    assert.ok(Math.abs(r.moved - r.elapsed) < 1e-6, `${hz} Hz keeps the weather's speed`);
  }
  // A stalled frame or a resume never jumps the field.
  assert.equal(accumulate(0, 900), MAX_FRAME_MS);
  assert.equal(accumulate(5, undefined), 21);
  // The fastest flake (9 + 16 + 4 pt/s) moves at most about a point per snow step.
  const fastest = 29, longestStep = (SNOW_STEP_MS + 1000 / 60) / 1000;
  assert.ok(fastest * longestStep < 1.4, `a snow step moves a flake ${(fastest * longestStep).toFixed(2)} pt at most`);
});

test("an idle layer's frame compares equal and every value parses (fixed decimals, never an exponent)", () => {
  const f = { tx: 1e-9, ty: -3.333333, rotate: -5.379e-7, sx: 1, sy: 0.99999999, opacity: 1 };
  const s = transformString(f, 1, 31);
  assert.equal(s, "translateX(0.00px) translateY(-3.33px) rotate(-0.000deg) scaleX(1.0000) scaleY(1.0000)");
  assert.doesNotMatch(s, /e[-+]?\d/);
  // Reanimated's angle and number guards (common/utils/guards.ts).
  for (const [, key, value] of s.matchAll(/(\w+)\(([^)]+)\)/g)) {
    if (key === "rotate") assert.match(value, /^-?\d+(\.\d+)?(deg|rad)$/);
    else assert.ok(!Number.isNaN(parseFloat(value)), value);
  }
  assert.equal(transformString({ ...f, tx: 2e-9 }, 1, 31), s, "an unchanged frame sends nothing");
  assert.equal(transformString(f, 1, 2 | 8), "translateY(-3.33px) scaleX(1.0000)", "only the parts that move");
  assert.equal(transformString(f, 1, 0), "");
  // Over every scene's entrance, on a 120-Hz grid, every string parses.
  for (const scene of Object.values(SCENE_ART)) walk(scene.parts, (part) => {
    for (let k = 0; k <= 312; k++) {
      const t = transformString(frame(part, k / 312), 1, 31);
      assert.doesNotMatch(t, /e[-+]?\d|NaN|Infinity/);
    }
  });
});

test("path bounds follow every command, relative ones and arcs included", () => {
  assert.deepEqual(pathBounds("M10 10L20 30H5V2Z"), { x0: 5, y0: 2, x1: 20, y1: 30 });
  assert.deepEqual(pathBounds("M10 10l5 5h-10v-20z"), { x0: 5, y0: -5, x1: 15, y1: 15 });
  // A half circle of radius 5 from (0, 0) to (10, 0): its whole circle is counted.
  const arc = pathBounds("M0 0A5 5 0 0 1 10 0");
  assert.ok(arc.x0 <= 0 && arc.x1 >= 10 && arc.y0 <= -5 && arc.y1 >= 5);
  // A clip takes from the bounds (each strip of the unrolling flag carries the whole flag).
  const clipped = markupBounds('<defs><clipPath id="c"><rect x="0" y="10" width="20" height="2"/></clipPath></defs><g clip-path="url(#c)"><rect x="0" y="0" width="20" height="30" fill="red"/></g>');
  assert.deepEqual(clipped, { x0: 0, y0: 10, x1: 20, y1: 12 });
  // Definitions draw nothing; a group's transform moves what it holds; a stroke widens it.
  const moved = markupBounds('<defs><radialGradient id="g"><stop offset="0"/></radialGradient></defs><g transform="translate(10 20) scale(2)"><circle cx="1" cy="1" r="1" fill="url(#g)"/></g>');
  assert.deepEqual(moved, { x0: 10, y0: 20, x1: 14, y1: 24 });
  const stroked = markupBounds('<path d="M10 10H20" stroke="#fff" stroke-width="0.5"/>');
  assert.deepEqual(stroked, { x0: 9, y0: 9, x1: 21, y1: 11 });
});

test("every layer and Svg is sized to its drawing: inside the grid, holding the shared reading of what it draws", () => {
  const markup = shared.markupBounds as ((svg: string) => [number, number, number, number]) | undefined;
  let gridArea = 0, svgArea = 0, svgs = 0;
  for (const [id, scene] of Object.entries(SCENE_ART)) walk(scene.parts, (part) => {
    const own = partBoxes(part);
    for (const box of [own.svg, own.draw]) {
      if (!box) continue;
      svgs++;
      gridArea += 128 * 100;
      svgArea += box[2] * box[3];
      assert.ok(box[0] >= 0 && box[1] >= 0 && box[0] + box[2] <= 128 + 1e-9 && box[1] + box[3] <= 100 + 1e-9, `${id}/${part.id} stays on the grid`);
    }
    // The shared reader samples the drawing and widens it by at least 2 units: shrunk by that, it lies inside this box
    // (clipped to the grid), unless this reader followed a clip path.
    if (part.svg && own.svg && markup && !part.svg.includes("clip-path")) {
      const [x0, y0, x1, y1] = markup(part.svg);
      const inner = [Math.max(0, x0 + 2), Math.max(0, y0 + 2), Math.min(128, x1 - 2), Math.min(100, y1 - 2)];
      if (inner[2] > inner[0] && inner[3] > inner[1]) {
        const [bx, by, bw, bh] = own.svg;
        assert.ok(bx <= inner[0] + 1e-6 && by <= inner[1] + 1e-6 && bx + bw >= inner[2] - 1e-6 && by + bh >= inner[3] - 1e-6,
          `${id}/${part.id}: ${own.svg.map((v) => v.toFixed(2))} holds ${inner.map((v) => v.toFixed(2))}`);
      }
    }
    // The layer holds its own drawing and every child's.
    const layer = layerBox(part);
    if (!layer) return;
    for (const box of [own.svg, own.draw, ...(part.parts ?? []).map((child) => layerBox(child))]) {
      if (!box) continue;
      assert.ok(layer[0] <= box[0] + 1e-9 && layer[1] <= box[1] + 1e-9 && layer[0] + layer[2] >= box[0] + box[2] - 1e-9 && layer[1] + layer[3] >= box[1] + box[3] - 1e-9,
        `${id}/${part.id}'s layer holds its drawing and children`);
    }
  });
  console.log(`${svgs} Svgs: ${(svgArea / 1e3).toFixed(1)}k grid units² instead of ${(gridArea / 1e3).toFixed(1)}k (${(gridArea / svgArea).toFixed(1)}× less to raster)`);
  assert.ok(gridArea / svgArea > 5);
});

test("a layer placed at its box turns about the same point: the picture is the same pixel for pixel", () => {
  const apply = (m: number[], x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const mul = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  // translate → rotate → scale about an origin, like a View's transform with transformOrigin.
  const about = (f: Frame, ox: number, oy: number) => {
    const r = (f.rotate * Math.PI) / 180;
    let m = [1, 0, 0, 1, ox, oy];
    m = mul(m, [1, 0, 0, 1, f.tx, f.ty]);
    m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]);
    m = mul(m, [f.sx, 0, 0, f.sy, 0, 0]);
    return mul(m, [1, 0, 0, 1, -ox, -oy]);
  };
  let checked = 0;
  for (const scene of Object.values(SCENE_ART)) walk(scene.parts, (part) => {
    const box = layerBox(part);
    if (!box) return;
    const b = snap(box, 2.625);
    const [ox, oy] = part.origin ?? [64, 50];
    for (const p of [0, 0.3, 0.6, 1]) {
      const f = frame(part, p);
      const grid = about(f, ox, oy);
      const local = about(f, ox - b[0], oy - b[1]);
      for (const [x, y] of [[b[0], b[1]], [b[0] + b[2], b[1] + b[3]], [ox, oy]]) {
        const [gx, gy] = apply(grid, x, y);
        const [lx, ly] = apply(local, x - b[0], y - b[1]);
        assert.ok(Math.abs(gx - (lx + b[0])) < 1e-9 && Math.abs(gy - (ly + b[1])) < 1e-9);
        checked++;
      }
    }
  });
  assert.ok(checked > 100);
  // Snapped to whole device pixels: its edges sit on the pixel grid and it still holds the box.
  for (const ratio of [1, 2, 2.625, 3]) {
    const s = snap([3.3, 61.77, 40.1, 38.9], ratio);
    for (const edge of [s[0], s[1], s[0] + s[2], s[1] + s[3]]) assert.ok(Math.abs(edge * ratio - Math.round(edge * ratio)) < 1e-6);
    assert.ok(s[0] <= 3.3 && s[1] <= 61.77 && s[0] + s[2] >= 43.4 - 1e-9 && s[1] + s[3] >= 100.67 - 1e-9);
  }
});
