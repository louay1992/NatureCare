// The NatureCare flower (owner, 3 December 2026): the company's own logo, traced once, drawn without its circle. These
// checks keep the traced data whole: inside its grid, every outline closed, the white lines kept as holes, and the backing
// one outline that covers the leaves without reaching past them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PETALS, FLOWER_PIECE_CENTRES, FLOWER_PIECES, FLOWER_RELIEF, flowerDetail, FLOWER_VIEWBOX } from "../../../packages/naturecare-ui/src/flower.ts";

const points = (d: string) => {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  return { xs: n.filter((_, i) => i % 2 === 0), ys: n.filter((_, i) => i % 2 === 1) };
};
const box = (d: string) => {
  const { xs, ys } = points(d);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

test("both paths are plain move, line, curve and close commands inside the 1000 grid", () => {
  assert.equal(FLOWER_VIEWBOX, "0 0 1000 1000");
  for (const d of [FLOWER_PETALS, FLOWER_BACKING]) {
    assert.match(d, /^M[\d\s.CLMZ-]+Z$/);
    const b = box(d);
    assert.ok(b.minX >= 0 && b.minY >= 0 && b.maxX <= 1000 && b.maxY <= 1000, JSON.stringify(b));
    assert.equal((d.match(/M/g) ?? []).length, (d.match(/Z/g) ?? []).length, "every outline is closed");
  }
});

test("the leaves keep their white lines as holes and fill the grid evenly", () => {
  const outlines = (FLOWER_PETALS.match(/M/g) ?? []).length;
  assert.ok(outlines > 8, `the eight leaves and the holes of their lines (${outlines} outlines)`);
  const b = box(FLOWER_PETALS);
  assert.ok(b.maxX - b.minX > 940 && b.maxY - b.minY > 940, "the flower fills its grid");
  assert.ok(Math.abs((b.minX + b.maxX) / 2 - 500) < 15 && Math.abs((b.minY + b.maxY) / 2 - 500) < 15, "and is centred in it");
});

test("the backing is one outline that covers the leaves and stays within a hair of their edge", () => {
  assert.equal((FLOWER_BACKING.match(/M/g) ?? []).length, 1);
  const leaves = box(FLOWER_PETALS);
  const back = box(FLOWER_BACKING);
  for (const [a, b] of [[back.minX, leaves.minX], [back.minY, leaves.minY], [leaves.maxX, back.maxX], [leaves.maxY, back.maxY]] as const) {
    assert.ok(a <= b && b - a <= 8, `within 8 of 1000 (${a}, ${b})`);
  }
});

test("the green is the logo's own", () => {
  assert.match(FLOWER_GREEN, /^#[0-9A-F]{6}$/);
});

// The mark in relief (owner, 4 December 2026, on the blue order card: «غير مفرغ ويوجد خطوط بيضاء بين أوراقه» and «تجسيم
// ثلاثي الأبعاد محسن»). The logo is 24 separate pieces; each is drawn on its own so it can carry its own volume, and the
// lines between them are left open: they show what is behind the mark, never a painted surface.
const area = (d: string) => {
  const { xs, ys } = points(d);
  let a = 0;
  for (let i = 0; i < xs.length; i++) { const j = (i + 1) % xs.length; a += xs[i] * ys[j] - xs[j] * ys[i]; }
  return Math.abs(a / 2);
};

test("the leaves split into the logo's 24 pieces, which rebuild the traced outline exactly", () => {
  assert.equal(FLOWER_PIECES.length, 24);
  assert.equal(FLOWER_PIECES.join(""), FLOWER_PETALS);
  for (const piece of FLOWER_PIECES) assert.match(piece, /^M[^M]+Z$/, "one closed outline each");
});

test("three rings of eight: the outer leaves, the inner leaves and the small pieces at the heart", () => {
  const sizes = FLOWER_PIECES.map(area).sort((a, b) => b - a);
  const outer = sizes.slice(0, 8), inner = sizes.slice(8, 16), heart = sizes.slice(16);
  assert.ok(Math.min(...outer) > Math.max(...inner), "every outer leaf is larger than every inner one");
  assert.ok(Math.min(...inner) > 4 * Math.max(...heart), "and the heart's pieces are small");
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test("the relief is the logo's own green, lit at the crest and deepening to the edge and the side", () => {
  const { crest, body, edge, side } = FLOWER_RELIEF;
  for (const tone of [crest, body, edge, side]) assert.match(tone, /^#[0-9A-F]{6}$/);
  assert.equal(body, FLOWER_GREEN);
  assert.ok(luminance(crest) > luminance(body) && luminance(body) > luminance(edge) && luminance(edge) > luminance(side));
});

const source = (path: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", path), "utf8");

test("the floating mark and its flight are cut out: no surface is painted between the leaves", () => {
  assert.match(source("packages/naturecare-ui/src/Flower.tsx"), /backing = null/, "the flower is open unless a backing is asked for");
  for (const path of ["apps/marketer/src/live/plus/portal/PlusPortal.tsx", "apps/marketer/src/live/plus/portal/PortalFlight.tsx"]) {
    assert.doesNotMatch(source(path), /backing=\{c\.surface\}/, path);
  }
});

// At the phone's real sizes (56 dp floating, 40 dp in the header) the logo's lines are under a dp wide, so the detail that
// would fill them steps back (independent review, 4 December 2026): the rim thins and goes, and each piece draws in a
// hair towards its own centre so a line stays at least about one dp of real gap. The thickness is the outer silhouette.
test("every piece has its centre inside its own bounds, where it draws in from", () => {
  assert.equal(FLOWER_PIECE_CENTRES.length, FLOWER_PIECES.length);
  FLOWER_PIECES.forEach((piece, i) => {
    const b = box(piece);
    const [x, y] = FLOWER_PIECE_CENTRES[i];
    assert.ok(x > b.minX && x < b.maxX && y > b.minY && y < b.maxY, `piece ${i}`);
  });
});

test("the detail steps back as the flower gets smaller, and the lines open up", () => {
  const big = flowerDetail(120), mark = flowerDetail(56), header = flowerDetail(40);
  assert.deepEqual(big, { rim: 5, inset: 1 });
  assert.ok(mark.rim < big.rim && header.rim === 0, "the rim thins, then goes");
  assert.ok(big.inset > mark.inset && mark.inset > header.inset && header.inset >= 0.97, "pieces draw in a hair, never more than 3%");
});

test("the leaves' thickness is drawn from the outer silhouette, never inside the lines", () => {
  const flower = source("packages/naturecare-ui/src/Flower.tsx");
  const side = flower.slice(flower.indexOf("export function FlowerSide"), flower.indexOf("export function NatureCareFlower"));
  assert.match(side, /FLOWER_BACKING/);
  assert.doesNotMatch(side, /pieces\(/);
  // Clipped to what lies outside the flower's own outline, so the silhouette never shows through the open lines.
  assert.match(side, /<ClipPath/);
  assert.match(side, /clipRule="evenodd"/);
});

test("the shadow never tints the open lines: it is clipped to what lies outside the flower too", () => {
  const flower = source("packages/naturecare-ui/src/Flower.tsx");
  const shade = flower.slice(flower.indexOf("export function FlowerShade"), flower.indexOf("export function FlowerSide"));
  assert.match(shade, /<ClipPath/);
  assert.match(shade, /OUTSIDE/);
});
