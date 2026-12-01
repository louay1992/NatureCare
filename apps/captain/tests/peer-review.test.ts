import test from "node:test";
import assert from "node:assert/strict";
import { peerReviewBlock } from "../src/review/review-guard.ts";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("fixture review accepts only explicitly marked loopback previews", () => {
  for (const supabaseUrl of ["http://127.0.0.1:8787", "http://localhost:8787", "http://[::1]:8787"]) {
    assert.equal(peerReviewBlock({ preview: true, supabaseUrl }), null);
  }
  for (const value of [undefined, null, {}, { preview: false, supabaseUrl: "http://localhost" },
    { preview: true, supabaseUrl: "https://production.supabase.co" },
    { preview: true, supabaseUrl: "http://127.0.0.1.example.test" },
    { preview: true, supabaseUrl: "http://localhost@production.example.test" },
    { preview: true, supabaseUrl: "http://name:secret@localhost" },
    { preview: true, supabaseUrl: "file://localhost/local" }, { preview: true, supabaseUrl: "invalid" }]) {
    assert.equal(typeof peerReviewBlock(value), "string");
  }
});

test("the frozen shared config is preserved while an isolated acceptance export receives its own endpoint", () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const script = 'const e=require("./app.config.js").expo;console.log(JSON.stringify({url:e.extra.delivery.supabaseUrl,preview:e.extra.delivery.preview,updates:e.updates,version:e.android.versionCode}))';
  const read = (overrides: Record<string, string>) => JSON.parse(execFileSync(process.execPath, ["-e", script], {
    // Config fixtures must not inherit the production job's Firebase requirement.
    cwd, env: { ...process.env, CAPTAIN_REQUIRE_FIREBASE: "0", CAPTAIN_PREVIEW: "0", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "0", CAPTAIN_ACCEPTANCE_API_URL: "", ...overrides },
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }));
  const production = read({});
  assert.equal(production.preview, false);
  assert.match(production.url, /^https:\/\//);
  assert.deepEqual(production.updates, { enabled: false });
  const review = read({ CAPTAIN_PREVIEW: "1", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1", CAPTAIN_ACCEPTANCE_API_URL: "http://127.0.0.1:8787" });
  assert.equal(review.url, "http://127.0.0.1:8787");
  assert.equal(review.preview, true);
  assert.ok(review.version > production.version);
  assert.throws(() => read({ EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1", CAPTAIN_ACCEPTANCE_API_URL: "http://127.0.0.1:8787" }), /Command failed/);
  assert.throws(() => read({ CAPTAIN_PREVIEW: "1", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "1", CAPTAIN_ACCEPTANCE_API_URL: "https://outside.example.test" }), /Command failed/);
});
