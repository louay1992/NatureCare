// «مساحة نائبة المشرفة» in the marketer's account (supervisor brief, section 6): her own post and money only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
const space = read("live/screens/DeputySpace.tsx");
const account = read("live/screens/Account.tsx");

test("the account shows the deputy space under her amounts setting", () => {
  assert.match(account, /<DeputySpaceSection active=\{active\} hidden=\{hideAmounts \|\| amountsLocked\}/);
});

test("the deputy space reads her own post only and offers no team management", () => {
  const calls = [...space.matchAll(/rpc<[^>]+>\("([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(calls, ["marketer_deputy_space"]);
  for (const action of ["supervisor_deputy", "supervisor_member", "supervisor_team"]) assert.doesNotMatch(space, new RegExp(action));
});

test("a marketer who never held the post sees nothing", () => {
  assert.match(space, /if \(!s \|\| \(!s\.post && !s\.history\.length\)\) return null;/);
});

test("every amount of the space follows «إخفاء المبالغ»", () => {
  const tiles = [...space.matchAll(/<MetricTile [^>]*\/>/g)].map((m) => m[0]);
  assert.equal(tiles.length, 3);
  for (const tile of tiles) assert.match(tile, /hidden=\{hidden\}/);
});

test("the post says its rate and when it applies, and the history says how each post ended", () => {
  for (const words of ["من حصة المشرفة", "للطلبات المنشأة من تلك اللحظة", "سجل المناصب", "أنهتها المشرفة", "ألغتها المشرفة قبل بدئها"])
    assert.ok(space.includes(words), words);
});
