import assert from "node:assert/strict";
import test from "node:test";
import {
  CELEBRATE_AFTER_BLOOM,
  CELEBRATION_FRESH_DAYS,
  celebrated,
  celebrationCopy,
  celebrationDue,
  celebrationLoop,
  shareCardCopy,
} from "../src/live/storefront/celebration.ts";
import { GARDEN_TIMING } from "../src/live/storefront/garden.ts";
import { notificationDestination } from "../src/live/storefront/notificationDestination.ts";

const tiers = [
  { id: 3, title: "محترفة", threshold: 1500, benefits: "" },
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "خصم إضافي على طلبات العناية بالبشرة طوال الشهر، وأولوية في توصيل الطلبات الكبيرة" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];
const now = Date.parse("2026-12-02T10:00:00Z");
const ago = (hours: number) => new Date(now - hours * 3600000).toISOString();
const due = (levelPoints: number, memory: Parameters<typeof celebrationDue>[0]["memory"], tierUp?: { id: number; tier_id: number; at: string } | null, requested?: number | null) =>
  celebrationDue({ tiers, levelPoints, memory, tierUp, now, requested });

test("a tier up since the tier this phone last celebrated is due once, for her highest tier", () => {
  const up = due(520, { tier: 1, crossing: null });
  assert.equal(up.due?.title, "متألقة");
  // A leap over two tiers celebrates only the highest one.
  assert.equal(due(1600, { tier: 1, crossing: null }).due?.title, "محترفة");
  // Once celebrated, the same tier is never due again, on a revisit, a refresh or after a restart (memory is stored).
  const memory = celebrated(up.due!, null, { tier: 1, crossing: null });
  assert.deepEqual(memory, { tier: 2, crossing: null });
  assert.equal(due(520, memory).due, null);
  assert.equal(due(900, memory).due, null, "more points in the same tier are not a new level");
});

test("falling back lowers the memory, so regaining the tier is celebrated again", () => {
  const fell = due(480, { tier: 2, crossing: 7 });
  assert.equal(fell.due, null);
  assert.deepEqual(fell.memory, { tier: 1, crossing: 7 });
  assert.equal(due(510, fell.memory).due?.title, "متألقة");
});

test("a server crossing newer than the one celebrated is due again (she fell back and regained while away)", () => {
  const memory = { tier: 2, crossing: 7 };
  assert.equal(due(520, memory, { id: 7, tier_id: 2, at: ago(30) }).due, null, "the same crossing is never celebrated twice");
  assert.equal(due(520, memory, { id: 9, tier_id: 2, at: ago(1) }).due?.title, "متألقة");
  // The crossing is remembered with the tier, so the push for it opened later does not celebrate it again.
  const after = celebrated(tiers[2], { id: 9, tier_id: 2, at: ago(1) }, memory);
  assert.deepEqual(after, { tier: 2, crossing: 9 });
  assert.equal(due(520, after, { id: 9, tier_id: 2, at: ago(1) }, 2).due, null);
  // A crossing for a tier she no longer holds is not celebrated.
  assert.equal(due(450, { tier: 1, crossing: 7 }, { id: 9, tier_id: 2, at: ago(1) }).due, null);
  // A memory without a crossing adopts the server's for the same tier without a second celebration.
  const adopt = due(520, { tier: 2, crossing: null }, { id: 9, tier_id: 2, at: ago(1) });
  assert.equal(adopt.due, null);
  assert.deepEqual(adopt.memory, { tier: 2, crossing: 9 });
});

test("a first visit on this phone starts from her current tier; only a fresh crossing or a tapped push is celebrated", () => {
  const first = due(1600, null);
  assert.equal(first.due, null, "no celebration for tiers she held before");
  assert.deepEqual(first.memory, { tier: 3, crossing: null });
  assert.equal(due(1600, null, { id: 4, tier_id: 3, at: ago(5) }).due?.title, "محترفة", "a crossing of today is celebrated");
  const stale = due(1600, null, { id: 4, tier_id: 3, at: ago(CELEBRATION_FRESH_DAYS * 24 + 1) });
  assert.equal(stale.due, null);
  assert.deepEqual(stale.memory, { tier: 3, crossing: 4 });
  assert.equal(due(1600, null, null, 3).due?.title, "محترفة", "the push she tapped for her tier");
  assert.equal(due(1600, null, null, 2).due, null, "a push for a tier below her level now is not celebrated");
  // The starting tier (threshold 0) is never a celebration.
  assert.equal(due(40, { tier: 1, crossing: null }).due, null);
  assert.equal(due(40, null, null, 1).due, null);
  assert.equal(celebrationDue({ tiers: [], levelPoints: 900, memory: null, now }).due, null);
});

test("the popup copy: title, what the tier brings, and the next step or the top-tier line", () => {
  const copy = celebrationCopy(tiers, tiers[2]);
  assert.deepEqual(copy, {
    eyebrow: "أزهر مستوى جديد",
    title: "متألقة",
    body: "خصم إضافي على طلبات العناية بالبشرة طوال الشهر، وأولوية في توصيل الطلبات الكبيرة",
    next: "القادم: محترفة · عند 1,500 نقطة",
    label: "أزهر مستوى جديد: متألقة. القادم: محترفة عند 1,500 نقطة",
  });
  assert.equal(celebrationCopy(tiers, tiers[0]).body, "مستوى تقدير جديد في NatureCare Plus، يليق بإنجازكِ.");
  assert.equal(celebrationCopy(tiers, tiers[3]).next, "وصلتِ إلى أعلى مستوى تقدير");
});

test("the share card says only the achievement and the Damascus date, never balances or private data", () => {
  const card = shareCardCopy(tiers[2], Date.parse("2026-12-01T22:30:00Z"));
  assert.deepEqual(card, {
    headline: "أزهر مستوى متألقة في NatureCare Plus",
    date: "2 كانون الأول 2026".replace(/ /g, "\u00A0"), // kept on one line
    message: "أزهر مستوى متألقة في NatureCare Plus 🌸",
    filename: "NatureCare-level.png",
  });
  assert.ok(!/ل\.س|نقطة|نقاط|09\d{8}/.test(JSON.stringify(card)), "no money, points or phone numbers");
});

test("the popup follows the bloom: it opens once the petals have settled and the pollen has fallen", () => {
  // The flower finishes opening bloom - burstAfter after the burst; the popup follows a little after the pollen falls.
  assert.ok(CELEBRATE_AFTER_BLOOM >= GARDEN_TIMING.bloom - GARDEN_TIMING.burstAfter + 500);
  assert.ok(CELEBRATE_AFTER_BLOOM <= GARDEN_TIMING.bloom - GARDEN_TIMING.burstAfter + 700);
  // One replay of the plant in the popup: grow, open, burst, hold the open flower ~1.6 s, then fade and start again.
  const loop = celebrationLoop();
  assert.equal(loop.script.from, 0);
  assert.equal(loop.script.steps.at(-1)?.to, 1);
  assert.equal(loop.script.steps.at(-1)?.curve, "linear");
  assert.ok(loop.script.burst! > loop.script.steps.at(-1)!.at);
  assert.equal(loop.hold, 1600);
  assert.equal(loop.cycle, loop.script.burst! + GARDEN_TIMING.burst + loop.hold + loop.fade);
  // A few replays (about half a minute), then the open flower rests: moving content does not run on indefinitely.
  assert.equal(loop.plays, 4);
  assert.ok(loop.plays * loop.cycle <= 30000);
  // Between replays the plant never vanishes: it fades out (240 ms) to a floor, the seed takes its place there, and
  // fades in (200 ms). The first replay fades in from hidden with the seed (160 ms).
  assert.equal(loop.fade, 240);
  assert.equal(loop.fadeIn, 200);
  assert.equal(loop.firstIn, 160);
  assert.ok(loop.floor >= 0.1 && loop.floor <= 0.25, "a visible floor, not zero");
});

test("a push for a new level opens «أهدافي» with that tier; anything else is refused", () => {
  assert.deepEqual(notificationDestination("/marketer.html?club=goals&celebrate=2&notification=1"), { kind: "club", tab: "goals", celebrate: 2 });
  assert.deepEqual(notificationDestination("/marketer?club=goals&notification=1"), { kind: "club", tab: "goals" });
  assert.deepEqual(notificationDestination("/marketer.html?club=goals&celebrate=x2&notification=1"), { kind: "club", tab: "goals" });
  assert.deepEqual(notificationDestination("/marketer.html?club=goals&celebrate=-1"), { kind: "club", tab: "goals" });
  assert.equal(notificationDestination("/marketer.html?club=store&celebrate=2"), null);
  assert.equal(notificationDestination("/captain.html?club=goals&celebrate=2"), null);
  // The existing destinations are unchanged.
  assert.deepEqual(notificationDestination("/marketer.html?notification=1"), { kind: "activity" });
  assert.deepEqual(notificationDestination("/marketer?order=00112233-4455-4677-8899-aabbccddeeff&notification=1"), { kind: "order", id: "00112233-4455-4677-8899-aabbccddeeff" });
});

test("the new-level notice in her notification centre opens «مستواي», like its push; other points notices open the club", async () => {
  const { clubNoticeFocus, CLUB_TIER_NOTICE } = await import("../src/live/storefront/notificationDestination.ts");
  const { readFileSync } = await import("node:fs");
  // The title the server writes for a crossing (club_tier_push migration) is the one the app recognises.
  const migration = readFileSync(new URL("../../../supabase/migrations/20261203020000_club_tier_push.sql", import.meta.url), "utf8");
  assert.ok(migration.includes(`'points','${CLUB_TIER_NOTICE}'`), "the migration writes the notice the app recognises");
  assert.equal(clubNoticeFocus({ kind: "points", title: CLUB_TIER_NOTICE }), "level");
  assert.equal(clubNoticeFocus({ kind: "points", title: "عادت جائزتك المفضلة" }), null);
  assert.equal(clubNoticeFocus({ kind: "order", title: CLUB_TIER_NOTICE }), null);
});
