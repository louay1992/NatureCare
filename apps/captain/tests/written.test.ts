import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { selectWritten } from "../../../packages/naturecare-ui/src/written.ts";

// React Native's own `selectTextOnFocus` selects when the field is next laid out. On Android that can be after the first
// figure: it was selected in its turn and the second one replaced it, so 35 pieces were written down as 5.
test("the number is selected at the moment he touches the field, and only then", () => {
  const seen: unknown[] = [];
  const box = { setSelection: (from: number, to: number) => seen.push([from, to]) };
  const { onFocus } = selectWritten(() => seen.push("then"));
  onFocus({ currentTarget: box } as never);
  assert.equal(seen.length, 2);
  assert.equal((seen[0] as number[])[0], 0);
  assert.ok((seen[0] as number[])[1] >= 20, "covers the longest amount a field takes");
  assert.equal(seen[1], "then", "what the field itself does on focus still happens");
});

test("in a browser the field is selected after the press has put its cursor", async () => {
  let picked = 0;
  selectWritten().onFocus({ currentTarget: { select: () => { picked += 1; } } } as never);
  assert.equal(picked, 0);
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(picked, 1);
});

test("no field of the captain or of the kit asks React Native to select on focus", () => {
  const bad: string[] = [];
  for (const root of ["../src", "../../../packages/naturecare-ui/src"]) {
    const from = new URL(root + "/", import.meta.url);
    for (const file of fs.readdirSync(from, { recursive: true, encoding: "utf8" })) {
      if (/\.tsx$/.test(file) && fs.readFileSync(new URL(file, from), "utf8").includes("selectTextOnFocus")) bad.push(file);
    }
  }
  assert.deepEqual(bad, []);
});
