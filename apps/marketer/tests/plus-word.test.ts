// «PLUS» around the floating flower (owner, 4 December 2026: option «ب», the word on an arc over the flower, «ولكن يجب
// تحسين كلمة plus واختيار خط مناسب لموضعها وجعلها ثلاثية الابعاد ومتناغمة مع اللوغو»). The letters and their layouts
// are pure (packages/naturecare-ui/src/plusWord.ts); the relief and its use are checked on the components' source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PLUS_CAP_UNITS, PLUS_INK, PLUS_LETTERS, plusLayout } from "../../../packages/naturecare-ui/src/plusWord.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const source = (path: string) => readFileSync(join(root, path), "utf8");
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test("four capitals of Cinzel Black, each its own drawing, in reading order", () => {
  assert.deepEqual(PLUS_LETTERS.map((l) => l.char), ["P", "L", "U", "S"]);
  for (const l of PLUS_LETTERS) assert.ok(l.d.startsWith("M") && l.width > 0, `${l.char} is drawn`);
  for (let i = 1; i < 4; i++) assert.ok(PLUS_LETTERS[i].x > PLUS_LETTERS[i - 1].x, "left to right, as Latin reads, in RTL too");
  assert.ok(PLUS_CAP_UNITS > 500 && PLUS_CAP_UNITS < 1000);
  assert.match(source("packages/naturecare-ui/src/plusWord.ts"), /Cinzel/);
  assert.match(source("apps/marketer/assets/fonts/LICENSE-Cinzel.txt"), /SIL Open Font License/);
});

test("straight (the Plus header): on one line, centred on the word's middle, upright", () => {
  const line = plusLayout(10, 0, 38);
  for (const l of line) { near(l.y, 0); near(l.rotate, 0); }
  const s = 10 / PLUS_CAP_UNITS;
  for (let i = 0; i < 4; i++) near(line[i].x, (PLUS_LETTERS[i].x - PLUS_INK.width / 2) * s);
  assert.ok(line[0].x < 0 && line[3].x > 0);
});

test("on the arc (the floating mark): every letter's middle on one circle round the flower, leaning with it", () => {
  const r = 38.5;
  const arc = plusLayout(9.5, 1, r);
  // The circle's centre is r below the word's middle: the flower's centre when the word rests over it.
  for (const l of arc) near(Math.hypot(l.x, l.y - r), r, 1e-6);
  assert.ok(arc[0].rotate < 0 && arc[3].rotate > 0, "the ends lean out along the arc");
  assert.ok(arc[0].y > 0 && arc[3].y > 0, "and sit lower than its top");
  assert.ok(Math.abs(arc[0].rotate) < 45, "a gentle arc, never a ring");
});

test("between the two it bends smoothly, so the flight straightens the word on its way to the header", () => {
  const a = plusLayout(10, 0, 38), b = plusLayout(10, 1, 38), m = plusLayout(10, 0.5, 38);
  for (let i = 0; i < 4; i++) {
    near(m[i].x, (a[i].x + b[i].x) / 2);
    near(m[i].y, (a[i].y + b[i].y) / 2);
    near(m[i].rotate, (a[i].rotate + b[i].rotate) / 2);
  }
});

test("in relief and made of the flower's own material (markRelief, tests/mark-tint.test.ts)", () => {
  const word = source("packages/naturecare-ui/src/PlusWord.tsx");
  assert.match(word, /export function PlusLetter/);
  assert.match(word, /markRelief\(null, dark\)\.word/, "by default the company's greens for the surface");
  for (const layer of ["halo", "shade", "side", "face"]) assert.match(word, new RegExp(`\\b${layer}\\b`), `draws its ${layer}`);
});

test("the floating mark carries the word on its arc, the header straight, and the flight bends it between them", () => {
  assert.match(source("apps/marketer/src/live/plus/portal/PlusPortal.tsx"), /<PlusWord cap=\{WORD_CAP\} bend=\{1\} radius=\{WORD_ARC\}/);
  assert.match(source("apps/marketer/src/live/plus/PlusMark.tsx"), /<PlusWord cap=\{cap\} halo=\{null\}/);
  const flight = source("apps/marketer/src/live/plus/portal/PortalFlight.tsx");
  assert.match(flight, /plusLayout\(WORD_CAP, /);
  assert.match(flight, /<PlusLetter /);
});
