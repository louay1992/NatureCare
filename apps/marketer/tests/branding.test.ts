import assert from "node:assert/strict";
import test from "node:test";
import { cachedForm, liveLogo, readBrandLogo } from "../src/live/branding.ts";

test("the console logo is accepted only as an https image and expires with its occasion", () => {
  const eid = readBrandLogo({ id: "a", image_url: "https://cdn.example/eid.png", ends_at: "2026-12-01T00:00:00Z" });
  assert.deepEqual(eid, { id: "a", url: "https://cdn.example/eid.png", endsAt: Date.parse("2026-12-01T00:00:00Z") });
  assert.equal(liveLogo(eid, Date.parse("2026-11-30T23:59:00Z")), eid);
  assert.equal(liveLogo(eid, Date.parse("2026-12-01T00:00:00Z")), null, "the bundled logo returns when the occasion ends");
  const always = readBrandLogo({ id: "b", image_url: "https://cdn.example/logo.png", ends_at: null });
  assert.equal(liveLogo(always, Date.parse("2030-01-01")), always);
  for (const bad of [null, "x", {}, { image_url: "http://cdn.example/a.png" }, { image_url: "https://cdn.example/a b.png" },
    { image_url: "javascript:alert(1)" }, { image_url: "https://cdn.example/a.png", ends_at: "soon" }])
    assert.equal(readBrandLogo(bad), null, JSON.stringify(bad));
});

test("the cached logo reads back as the same logo", () => {
  const logo = readBrandLogo({ id: "c", image_url: "https://cdn.example/c.png", ends_at: "2027-01-01T10:00:00.000Z" })!;
  assert.deepEqual(readBrandLogo(JSON.parse(cachedForm(logo))), logo);
});
