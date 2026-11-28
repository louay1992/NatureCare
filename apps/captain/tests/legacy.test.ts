import { test } from "node:test";
import assert from "node:assert/strict";
import { legacySession } from "../src/domain/legacy.ts";
const backend = "https://test.supabase.co";
const owner = "11111111-1111-4111-8111-111111111111";
function session(issuer = backend + "/auth/v1", sub = owner) {
  return JSON.stringify({ user: { id: owner }, refresh_token: "test-refresh",
    access_token: "header." + btoa(JSON.stringify({ iss: issuer, sub })) + ".signature" });
}
test("legacy upgrade imports only the existing backend and matching account", () => {
  const raw = session();
  assert.equal(legacySession({ session: raw }, backend), raw);
  assert.equal(legacySession({ session: session("https://other.supabase.co/auth/v1") }, backend), null);
  assert.equal(legacySession({ session: session(undefined, "22222222-2222-4222-8222-222222222222") }, backend), null);
});
test("upgrade cannot resurrect a signed-out or corrupt legacy session", () => {
  assert.equal(legacySession({ signedOut: true, session: session() }, backend), null);
  for (const raw of ["", "null", "{}", "{", "x".repeat(65537)])
    assert.equal(legacySession({ session: raw }, backend), null);
});
