// How much of its line a piece takes (`flex: 1`, `flexBasis`) React Native measures once, and never again while the piece stands there; a browser
// measures it every time. So a piece that had a width of its own a moment before, or a share in per cent of a line that the turned phone makes
// longer, kept the old one on the phone alone: his wages filled the whole page, and the card beside them was gone. Such a piece takes `evenShare()`,
// or a `width`, which are measured again every time.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const walk = (at: string): string[] => statSync(path.join(root, at)).isFile() ? [at] : readdirSync(path.join(root, at)).flatMap((name) => walk(path.join(at, name)));
const files = ["apps/captain/src", "packages/naturecare-ui/src/leaf", "packages/naturecare-ui/src/telecom", "packages/naturecare-ui/src/RingCard.tsx", "packages/naturecare-ui/src/CopyCode.tsx"].flatMap(walk).filter((file) => /\.tsx?$/.test(file));

const sometimes = [/\bflex: [^,}]*\?/, /(?:\?|&&) \{ flex: /, /\? .* : \{ flex: /, /flexBasis: [^,}]*\?/, /(?:\?|&&) \{[^}]*flexBasis: /, /flexBasis: (?:["'`]\d|basis)/];
/** Said once, when the piece is put there, and never changed. */
const forGood = /flex: fill \? 1 : undefined|flex \? \{ flex: 1 \} : null/;

test("a piece that is an equal part of its line only at times is measured again every time", () => {
  const found = files.flatMap((file) => readFileSync(path.join(root, file), "utf8").split("\n").flatMap((line, i) => sometimes.some((one) => one.test(line)) && !forGood.test(line) ? [`${path.basename(file)}:${i + 1}`] : []));
  assert.deepEqual(found, []);
});

test("an equal part of the line begins at nothing and grows into its share", () => {
  const { evenShare } = phone().kit() as unknown as { evenShare: (share?: number) => Record<string, number> };
  assert.deepEqual(evenShare(), { width: 0, minWidth: 0, flexGrow: 1, flexShrink: 1 });
  assert.equal(evenShare(1.25).flexGrow, 1.25);
});
