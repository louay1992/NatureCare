// Captain 3.5.4 review fixes: expected outcomes are not reported as faults, and the production app never
// enables over-the-air JavaScript, whatever the build environment says.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { expectedFailure } from "../src/domain/errors.ts";

test("expected outcomes are not faults; real failures still are", () => {
  for (const code of ["401", "403", "42501", "PGRST301", "PGRST202", "42883", "P0001", "PT403"])
    assert.equal(expectedFailure({ code, message: "x" }), true, code);
  assert.equal(expectedFailure({ code: "P0001", message: "غير مسموح" }), true);
  assert.equal(expectedFailure({ code: "XX000", message: "boom" }, 500), true, "already reported by the fetch layer");
  assert.equal(expectedFailure({ code: "XX000", message: "boom", details: '{"code":"revision_changed"}' }, 400), true);
  assert.equal(expectedFailure({ message: "TypeError: Network request failed" }), true);
  assert.equal(expectedFailure({ code: "22P02", message: "invalid input syntax for type uuid" }, 400), false);
  assert.equal(expectedFailure({ code: "42703", message: "column does not exist" }, 400), false);
  assert.equal(expectedFailure({ code: "XX000", message: "boom", details: "free text" }, 400), false);
});

test("the production config never turns on over-the-air updates", () => {
  const require = createRequire(import.meta.url);
  const path = require.resolve("../app.config.js");
  const previous = process.env.CAPTAIN_OTA_URL;
  process.env.CAPTAIN_OTA_URL = "https://example.invalid/manifest";
  try {
    delete require.cache[path];
    const config = require(path);
    const expo = (config.expo ?? config) as { updates?: { enabled?: boolean; url?: string }; android?: { versionCode?: number } };
    assert.deepEqual(expo.updates, { enabled: false });
    assert.equal(expo.android?.versionCode, process.env.CAPTAIN_PREVIEW === "1" ? 37091 : 37000);
  } finally {
    if (previous === undefined) delete process.env.CAPTAIN_OTA_URL; else process.env.CAPTAIN_OTA_URL = previous;
    delete require.cache[path];
  }
});
