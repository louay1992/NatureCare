// What the device keeps for her (src/marks.ts, src/area.ts, src/launch.ts): read back safely whatever is in the storage.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

const app = phone();
const { readMarks, toggled, lookedAt, MAX_RECENT } = app.use<typeof import("../src/marks.ts")>("apps/customer/src/marks");
const { readArea } = app.use<typeof import("../src/area.ts")>("apps/customer/src/area");
const { readLast } = app.use<typeof import("../src/launch.ts")>("apps/customer/src/launch");

test("a mark is put on and taken off, the newest first", () => {
  const none = readMarks(null);
  const two = toggled(toggled(none, "a"), "b");
  assert.deepEqual(two.saved, ["b", "a"]);
  assert.deepEqual(toggled(two, "b").saved, ["a"]);
});

test("what she looked at last leads, once, and the list stays short", () => {
  let m = readMarks(null);
  for (let i = 0; i < 20; i++) m = lookedAt(m, `p${i}`);
  m = lookedAt(m, "p15");
  assert.equal(m.recent.length, MAX_RECENT);
  assert.deepEqual(m.recent.slice(0, 3), ["p15", "p19", "p18"]);
});

test("a broken or foreign value in the storage is an empty memory, never an error", () => {
  for (const raw of ["{", "[]", "7", '{"saved":"x","recent":[1,{}],"visits":"many"}']) assert.deepEqual(readMarks(raw), { saved: [], recent: [], visits: 0 }, raw);
  for (const raw of [null, "{", '{"province":"p"}', '{"province":1,"area":"a","name":"n","provinceName":"x"}']) assert.equal(readArea(raw), null, String(raw));
  for (const raw of [null, "{", '{"code":"../x","name":"n"}', '{"code":"SARA25"}']) assert.equal(readLast(raw), null, String(raw));
  assert.deepEqual(readLast('{"code":"SARA25","name":"معرض سارة","extra":1}'), { code: "SARA25", name: "معرض سارة" });
});
