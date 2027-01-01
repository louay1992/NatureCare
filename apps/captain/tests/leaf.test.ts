import test from "node:test";
import assert from "node:assert/strict";
import { LEAF, leaf, gutter, isBig } from "../../../packages/naturecare-ui/src/leaf/shape.ts";
import { barOutline, fromRight, lensUnder, litLeaves, railPlan } from "../../../packages/naturecare-ui/src/leaf/bar.ts";
import { SPRING, settled, springOf } from "../../../packages/naturecare-ui/src/leaf/spring.ts";
import { amountParts, besideTools, tied } from "../../../packages/naturecare-ui/src/leaf/figures.ts";

test("a leaf has three round corners and a sharp one at the bottom left", () => {
  for (const size of Object.keys(LEAF) as (keyof typeof LEAF)[]) {
    const shape = leaf(size);
    assert.ok(shape.borderBottomLeftRadius < shape.borderRadius / 2, size);
    assert.ok(shape.borderBottomLeftRadius > 0, size);
  }
});

test("the chosen name of a line that runs from the right is found by the names before it, however wide the line is", () => {
  assert.equal(fromRight([60, 80, 70], 0, 18, 4), 18);
  assert.equal(fromRight([60, 80, 70], 2, 18, 4), 18 + 60 + 4 + 80 + 4);
  assert.equal(fromRight([60, undefined, 70], 2, 18, 4), undefined, "a name before it is not measured yet");
  assert.equal(fromRight([60, 80], -1, 18, 4), undefined, "none is chosen");
});

/** The points a path of arcs and straight lines passes through, one every point or so. */
function walk(path: string) {
  const parts = path.match(/[MAHVZ][^MAHVZ]*/g)!;
  const points: { x: number; y: number }[] = [];
  let x = 0, y = 0;
  for (const part of parts) {
    const n = part.slice(1).trim().split(/[ ,]+/).filter(Boolean).map(Number);
    if (part[0] === "M") [x, y] = n;
    else if (part[0] === "H" || part[0] === "V") {
      const to = part[0] === "H" ? { x: n[0], y } : { x, y: n[0] };
      for (let i = 1; i <= 40; i++) points.push({ x: x + ((to.x - x) * i) / 40, y: y + ((to.y - y) * i) / 40 });
      ({ x, y } = to);
    } else if (part[0] === "A") {
      const [r, , , large, sweep, tx, ty] = n;
      // The centre of the arc, from its two ends.
      const mx = (x + tx) / 2, my = (y + ty) / 2, dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
      const h = Math.sqrt(Math.max(0, r * r - (d / 2) ** 2)), side = large !== sweep ? 1 : -1;
      const cx = mx - (side * h * dy) / d, cy = my + (side * h * dx) / d;
      let a = Math.atan2(y - cy, x - cx), b = Math.atan2(ty - cy, tx - cx);
      if (sweep && b < a) b += 2 * Math.PI;
      if (!sweep && b > a) b -= 2 * Math.PI;
      for (let i = 1; i <= 40; i++) { const t = a + ((b - a) * i) / 40; points.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }); }
      [x, y] = [tx, ty];
    }
  }
  return points;
}

test("the bottom bar keeps the same free ring round the flower at every width", () => {
  for (const width of [296, 336, 366, 406, 520]) {
    const flower = { x: width / 2 + 3, y: -8, r: 35 }, points = walk(barOutline(width, 68, flower));
    const near = Math.min(...points.map((p) => Math.hypot(p.x - flower.x, p.y - flower.y)));
    assert.ok(Math.abs(near - 39) < 0.1, `${width}: ${near}`);
    // It never leaves its own box, and its upper edge is flat on both sides of the flower.
    for (const p of points) assert.ok(p.x > -0.1 && p.x < width + 0.1 && p.y > -0.1 && p.y < 68.1, `${width}: ${p.x},${p.y}`);
    assert.ok(points.some((p) => p.y === 0 && p.x < flower.x - 50) && points.some((p) => p.y === 0 && p.x > flower.x + 50), String(width));
  }
});

test("the bar that stands at the side of a wide screen holds all its places at any height, and gives up its words before its touch", () => {
  const tall = (p: ReturnType<typeof railPlan>, n: number) => p.pad * 2 + n * (p.tab + p.gap) + p.heart;
  for (const n of [3, 4]) for (const words of [true, false]) for (let room = 270; room <= 1200; room += 7) {
    const p = railPlan(words, n, room);
    assert.ok(tall(p, n) <= Math.max(room, tall(railPlan(false, n, 0), n)), `${n} in ${room}: ${tall(p, n)}`);
    assert.ok(p.tab >= 48 && p.flower >= 50 && p.heart >= p.flower, `${n} in ${room}`);
    assert.ok(words || !p.words, "a bar of icons alone never grows words");
  }
  assert.deepEqual([railPlan(true, 4, 900).tab, railPlan(true, 4, 900).words], [66, true]);
  // A phone on its side: 360 points high, less its own edges.
  assert.equal(railPlan(true, 4, 308).words, false);
  assert.ok(tall(railPlan(true, 4, 308), 4) <= 308);
});

test("the flower of the day lights its leaves by what is delivered", () => {
  assert.equal(litLeaves(0, 9), 0);
  assert.equal(litLeaves(0, 0), 0);
  // The first delivery always shows, however long the day.
  assert.equal(litLeaves(1, 200), 1);
  assert.equal(litLeaves(4, 8), 12);
  assert.equal(litLeaves(8, 8), 24);
  assert.equal(litLeaves(9, 8), 24);
});

test("a spring of the design settles in about its own time, and swings only where it may", () => {
  for (const name of Object.keys(SPRING) as (keyof typeof SPRING)[]) {
    const { stiffness, damping, mass } = springOf(name), [response, ratio] = SPRING[name];
    let x = 1, v = 0, most = 0;
    for (let t = 0; t < response * 1.6; t += 0.0005) { v += ((-stiffness * x - damping * v) / mass) * 0.0005; x += v * 0.0005; most = Math.min(most, x); }
    assert.ok(Math.abs(x) < 0.02, `${name}: ${x}`);
    assert.ok(ratio === 1 ? most > -0.001 : most < 0 && most > -0.06, `${name}: ${most}`);
  }
});

test("the margin of the page and the point where letters are large", () => {
  assert.equal(gutter(320), 14);
  assert.equal(gutter(360), 18);
  assert.equal(isBig(1.15), false);
  assert.equal(isBig(1.3), true);
});

test("a figure is never left alone at the head of the next line", () => {
  assert.equal(tied("جادة الشطا، بناء 9، الطابق 2"), "جادة الشطا، بناء\u00a09، الطابق\u00a02");
  assert.equal(tied("بعد 9 دقائق"), "بعد\u00a09\u00a0دقائق");
  assert.equal(tied("المزة، بجانب الحديقة"), "المزة، بجانب الحديقة");
});
test("the two names in the head of an order's page stand whole beside its tools, on every width and with every size of letters", () => {
  // Measured in the browser at 16 points: «الطلب» 42.7 wide, «عند الزبون» in bold 78.7; the arrow, two tools and the margins take the rest of the line.
  const names = ["الطلب", "عند الزبون"], wide = (size: number, letters: number) => (121.4 / 16) * size * letters;
  for (let page = 320; page <= 440; page++) for (const letters of [1, 1.15, 1.3]) {
    const usual = page <= 374 ? 11 : 14, { size, air } = besideTools(names, page, letters, usual), room = page - (page <= 345 ? 188 : 198);
    // What may be hidden at the end is a part of the air before the first name, never one of its letters.
    assert.ok(wide(size, letters) + 4 * air + 4 - air <= room + 0.5, `${page} at ${letters}: ${size} in ${room}`);
    assert.ok(size * letters >= 12, `${page} at ${letters}: readable`);
  }
  assert.deepEqual(besideTools(names, 390, 1, 14), { size: 16, air: 14 }, "a usual phone keeps the names as they were drawn");
});
test("the currency is cut from its figures, and from nothing else", () => {
  assert.deepEqual(amountParts("87,500\u00a0ل.س"), ["87,500", "\u00a0ل.س"]);
  assert.deepEqual(amountParts("كان 250,000\u00a0ل.س وصار 215,000\u00a0ل.س الآن"), ["كان 250,000", "\u00a0ل.س", " وصار 215,000", "\u00a0ل.س", " الآن"]);
  assert.deepEqual(amountParts("•••• ل.س"), ["••••", " ل.س"]);
  for (const plain of ["السعر بعملة ل.س فقط", "طلب 3020", ""]) assert.deepEqual(amountParts(plain), [plain]);
});

test("a window ends its way in its place, without passing it", () => {
  let before = 0;
  for (let t = 0; t <= 1.0001; t += 0.01) { const now = settled(t); assert.ok(now >= before && now <= 1, String(t)); before = now; }
  assert.deepEqual([settled(0), settled(1), settled(1.4)], [0, 1, 1]);
  assert.ok(settled(0.25) > 0.45, "most of the way is behind it early");
});

test("the light of the bar goes with a finger that slides along it, and only leans past the two ends", () => {
  const mids = [330, 260, 110, 40], lens = 70;
  assert.deepEqual(lensUnder(260, mids, lens), { near: 1, left: 225 }, "under the finger, in the middle of its place");
  assert.equal(lensUnder(200, mids, lens).near, 1, "over the flower it belongs to the nearer side");
  assert.equal(lensUnder(170, mids, lens).near, 2);
  const right = lensUnder(600, mids, lens), left = lensUnder(-300, mids, lens);
  assert.equal(right.near, 0);
  assert.ok(right.left > 295 && right.left < 335, "it leans past the last place and goes no further");
  assert.equal(left.near, 3);
  assert.ok(left.left < 5 && left.left > -35);
});
