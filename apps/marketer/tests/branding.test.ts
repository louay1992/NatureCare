import assert from "node:assert/strict";
import test from "node:test";
import { brandDeadline } from "../../../packages/naturecare-ui/src/brandClock.ts";
import { cachedForm, iconNames, liveLogo, readBranding, wantedIcon } from "../src/live/branding.ts";

test("the console logo is accepted only as an https image and expires with its occasion", () => {
  const { logo: eid } = readBranding({ id: "a", image_url: "https://cdn.example/eid.png", ends_at: "2026-12-01T00:00:00Z" });
  assert.deepEqual(eid, { id: "a", url: "https://cdn.example/eid.png", endsAt: Date.parse("2026-12-01T00:00:00Z") });
  assert.equal(liveLogo(eid, Date.parse("2026-11-30T23:59:00Z")), eid);
  assert.equal(liveLogo(eid, Date.parse("2026-12-01T00:00:00Z")), null, "the bundled logo returns when the occasion ends");
  const { logo: always } = readBranding({ id: "b", image_url: "https://cdn.example/logo.png", ends_at: null });
  assert.equal(liveLogo(always, Date.parse("2030-01-01")), always);
  for (const bad of [null, "x", {}, { image_url: "http://cdn.example/a.png" }, { image_url: "https://cdn.example/a b.png" },
    { image_url: "javascript:alert(1)" }, { image_url: "https://cdn.example/a.png", ends_at: "soon" }])
    assert.equal(readBranding(bad).logo, null, JSON.stringify(bad));
});

test("the launcher icon is one this APK ships, and returns to the regular icon when its occasion ends", () => {
  assert.deepEqual(iconNames, ["ramadan", "eid", "mothers", "newyear"]);
  const { logo, icon } = readBranding({ id: null, image_url: null, icon: "eid", icon_ends_at: "2026-12-03T00:00:00Z" });
  assert.equal(logo, null, "an icon-only entry keeps the in-app logo as it is");
  assert.equal(wantedIcon(icon, Date.parse("2026-12-02T00:00:00Z")), "eid");
  assert.equal(wantedIcon(icon, Date.parse("2026-12-03T00:00:00Z")), "default");
  assert.equal(wantedIcon(readBranding({ icon: "captain_eid" }).icon), "default", "an icon this app does not ship");
  assert.equal(readBranding({ icon: "Eid Icon" }).icon, null);
  assert.equal(wantedIcon(null), "default");
});

test("the cached branding reads back unchanged", () => {
  const branding = readBranding({ id: "c", image_url: "https://cdn.example/c.png", ends_at: "2027-01-01T10:00:00.000Z", icon: "newyear", icon_ends_at: null });
  assert.deepEqual(readBranding(JSON.parse(cachedForm(branding))), branding);
  const empty = readBranding(null);
  assert.deepEqual(readBranding(JSON.parse(cachedForm(empty))), empty);
});


test("the foreground logo clock picks the first boundary, independent of which image is rendered", () => {
  const now = 60_000;
  const brand = { logo: { endsAt: now + 21_000 }, icon: { endsAt: now + 17_000 } };
  assert.equal(brandDeadline(now, brand), now + 17_000);
  assert.equal(brandDeadline(now, brand, new Date(now + 2500).toISOString()), now + 2500);
  assert.equal(brandDeadline(now + 20_000, brand), now + 21_000);
  assert.equal(brandDeadline(now + 22_000, brand, "invalid"), now + 22_000 + 600_000);
});
