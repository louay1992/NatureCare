// Review of PR 2: a light sync that finds nothing new no longer rewrites the copy on the phone (8.5 MB), so the copy's own
// time can be up to CATALOGUE_MAX_AGE older than the last time the server confirmed it. Offline, «طلباتي» shows that time
// as the last update. A tiny stamp beside the copy says when the server last confirmed it unchanged; it counts only for
// the very copy it names, and only once that copy was written.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { confirmedKey, confirmedStamp, keptAt } from "../src/live/workspaceSync.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("the stamp names the copy it confirms, and only a written copy is stamped", () => {
  assert.equal(confirmedKey("u1"), "workspace-confirmed.u1");
  assert.deepEqual(confirmedStamp({ at: 1_000, written: true }, 61_000), { copy: 1_000, at: 61_000 });
  assert.equal(confirmedStamp({ at: 1_000, written: false }, 61_000), null, "a copy whose write failed (the web's limit) or is still on its way");
  assert.equal(confirmedStamp(undefined, 61_000), null, "nothing written this launch");
});

test("an offline launch shows when the server last confirmed the copy", () => {
  const kept = { at: 1_000 };
  assert.equal(keptAt(kept, { copy: 1_000, at: 900_000 }), 900_000);
  assert.equal(keptAt(kept, { copy: 2_000, at: 900_000 }), 1_000, "a stamp of another copy is ignored");
  assert.equal(keptAt(kept, { copy: 1_000, at: 500 }), 1_000, "never older than the copy itself");
  for (const bad of [null, undefined, 5, "x", {}, { copy: "1000", at: 9 }, { copy: 1_000, at: Number.NaN }, { copy: 1_000, at: "9" }])
    assert.equal(keptAt(kept, bad), 1_000, JSON.stringify(bad));
});

test("App stamps an unchanged sync, reads the stamp with the copy and forgets it with the account", () => {
  const app = read("live/App.tsx");
  const save = app.slice(app.indexOf("const save = ("), app.indexOf("if (!keepLocal) {", app.indexOf("const save = (")));
  const unchanged = save.slice(save.indexOf("if (unchangedWorkspace("));
  assert.match(unchanged, /^if \(unchangedWorkspace\(saved\?\.record, record\)\) \{\s*const stamp = confirmedStamp\(saved, Date\.now\(\)\);\s*if \(stamp\) void vault\.set\(confirmedKey\(user\), stamp\)/);
  assert.match(save, /\.then\(\(\) => \{ entry\.written = true; \}\)/, "a copy counts as written once the vault took it");
  assert.match(app, /keptAt\(kept, stamp\)/, "the copy read on the phone carries the confirmed time");
  const logout = app.slice(app.indexOf("async function logout()"), app.indexOf("async function loginWithBiometric()"));
  assert.ok(logout.includes("vault.remove(confirmedKey(current))"));
});
