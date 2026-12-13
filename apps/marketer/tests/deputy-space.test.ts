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
  const words = space + read("live/screens/deputySpaceView.ts");
  for (const w of ["من حصة المشرفة", "للطلبات المنشأة من تلك اللحظة", "سجل المناصب", "أنهتها المشرفة", "ألغتها المشرفة قبل بدئها"])
    assert.ok(words.includes(w), w);
});

test("a waiting rate change says the new rate, when it starts, and that the current rate holds until then", async () => {
  const { nextLine } = await import("../src/live/screens/deputySpaceView.ts");
  const at = (iso: string) => `«${iso.slice(0, 10)}»`;
  assert.equal(nextLine({ rate: 30, effective_at: "2026-12-14T10:00:00Z" }, { rate: 20 }, at),
    "تتغيّر نسبتكِ إلى 30٪ في «2026-12-14» للطلبات المنشأة من تلك اللحظة، وتبقى 20٪ على ما قبلها.");
});

test("each post reads as a period with its rates, its money and how it ended", async () => {
  const { periodLine, ratesLine, periodEnd } = await import("../src/live/screens/deputySpaceView.ts");
  const at = (iso: string) => `«${iso.slice(0, 10)}»`;
  assert.equal(periodLine({ started_at: "2026-12-01T08:00:00Z", ended_at: null }, at), "منذ «2026-12-01» حتى الآن");
  assert.equal(periodLine({ started_at: "2026-12-01T08:00:00Z", ended_at: "2026-12-09T08:00:00Z" }, at), "من «2026-12-01» إلى «2026-12-09»");
  assert.equal(ratesLine([{ kind: "promote", rate: 20, state: "ended" }, { kind: "rate", rate: 25, state: "ended" }, { kind: "rate", rate: 30, state: "cancelled" }]),
    "20٪ ثم 25٪");
  assert.equal(periodEnd({ close_reason: "removed", close_note: "تنظيم الفريق" }), "أنهتها المشرفة · السبب: تنظيم الفريق");
  assert.equal(periodEnd({ close_reason: "transferred", close_note: null }), "انتهت بانتقالكِ إلى فريق آخر");
  assert.equal(periodEnd({ close_reason: null, close_note: null }), "");
});
