import assert from "node:assert/strict";
import test from "node:test";
import {
  afterSave, autosaveRetryMs, dropEntries, emptyStore, leaveOutcome, localKey, promoteEntry, putEntry, readableEntry, restoredForm, sameForm, seed,
  type Form, type LocalEntry, type LocalStore,
} from "../src/live/ads/wizardDraft.ts";
import type { AdCampaign, AdPage } from "../src/live/ads/model.ts";

const DAY = 86_400_000;
const now = Date.parse("2026-12-07T12:00:00Z");
const page: AdPage = { id: "p1", platform: "facebook", label: "صفحتي", status: "verified" } as AdPage;
const blank = seed(undefined, [page], ["messages", "traffic"]);

const full: Form = {
  ...blank,
  page_id: "p1", title: "عرض الشتاء", product_id: "prod-9", creative_type: "post", creative_url: "https://facebook.com/p/1",
  body: "نص", headline: "عنوان", objective: "traffic", destination: "https://naturecare.example/x", phone: "+963912345678",
  region: "دمشق، حلب", duration_days: "14", budget: "", mode: "advanced", placements: ["facebook_feed", "facebook_reels"],
  start_at: "2026-12-10T12:00+03:00", audience: "نساء ٢٥-٤٠", budget_type: "lifetime", provider_budget: "40",
  details: { message_destination: "whatsapp", welcome_message: "أهلاً", quick_replies: ["شو السعر؟", "في توصيل؟"], utm: "src=fb" },
  post: { meta_post_id: "m1", permalink: "https://facebook.com/p/1", caption: "منشور", media_type: "image", posted_at: "2026-12-01T10:00:00Z", eligible: true },
};
const entry = (at: number, form: Form = full, step = 2): LocalEntry => ({ v: 1, form, step, at });
const campaign = (status: AdCampaign["status"]) => ({ id: "c1", status } as AdCampaign);

test("a stored form comes back whole, nested replies, post and placements included", () => {
  const restored = restoredForm(blank, JSON.parse(JSON.stringify(full)));
  assert.deepEqual(restored, full);
  assert.deepEqual(restored.details.quick_replies, ["شو السعر؟", "في توصيل؟"]);
  assert.deepEqual(restored.placements, ["facebook_feed", "facebook_reels"]);
  assert.equal(restored.post?.meta_post_id, "m1");
});

test("a missing, ill-typed or unknown key keeps the seeded value, so a corrupt copy cannot break the wizard", () => {
  const stored = { title: 42, placements: "facebook_feed", objective: "fame", mode: "turbo", creative_type: "gif", budget_type: 7,
    post: { caption: "no id" }, product_id: 5, details: "oops", unknown: "x", region: "حمص" } as unknown;
  const restored = restoredForm(blank, stored);
  assert.equal(restored.title, blank.title);
  assert.deepEqual(restored.placements, blank.placements);
  assert.equal(restored.objective, blank.objective);
  assert.equal(restored.mode, blank.mode);
  assert.equal(restored.creative_type, blank.creative_type);
  assert.equal(restored.budget_type, blank.budget_type);
  assert.equal(restored.post, blank.post);
  assert.equal(restored.product_id, blank.product_id);
  assert.deepEqual(restored.details, blank.details);
  assert.equal(restored.region, "حمص", "the valid key next to the broken ones still comes back");
  assert.ok(!("unknown" in restored));
});

test("ill-typed entries inside the details and the placements are dropped, the valid ones kept", () => {
  const restored = restoredForm(blank, { details: { welcome_message: 3, quick_replies: ["أ", 2], message_destination: "fax", utm: "u" },
    placements: ["facebook_feed", 3] });
  assert.deepEqual(restored.details, { utm: "u", quick_replies: ["أ"] });
  assert.deepEqual(restored.placements, blank.placements);
});

test("a null post is restored as null (she removed it), and a null or garbage copy returns the seed unchanged", () => {
  const seeded = { ...blank, post: full.post };
  assert.equal(restoredForm(seeded, { post: null }).post, null);
  assert.deepEqual(restoredForm(blank, null), blank);
  assert.deepEqual(restoredForm(blank, "garbage"), blank);
  assert.deepEqual(restoredForm(blank, [1, 2]), blank);
});

test("the copy of a new draft and of an editable campaign is readable; a sent or closed one is not", () => {
  assert.equal(localKey(null), "new");
  assert.equal(localKey("c1"), "c1");
  const store: LocalStore = { v: 1, drafts: { new: entry(now - DAY), c1: entry(now - DAY) } };
  assert.deepEqual(readableEntry(store, "new", undefined, now), store.drafts.new);
  assert.deepEqual(readableEntry(store, "c1", campaign("draft"), now), store.drafts.c1);
  assert.deepEqual(readableEntry(store, "c1", campaign("changes_needed"), now), store.drafts.c1);
  for (const status of ["submitted", "quoted", "funded", "active", "cancelled"] as const)
    assert.equal(readableEntry(store, "c1", campaign(status), now), null, status);
});

test("an expired, foreign-version or missing copy is not readable", () => {
  assert.equal(readableEntry({ v: 1, drafts: { new: entry(now - 31 * DAY) } }, "new", undefined, now), null);
  assert.equal(readableEntry({ v: 1, drafts: { new: { ...entry(now), v: 2 } as unknown as LocalEntry } }, "new", undefined, now), null);
  assert.equal(readableEntry({ v: 1, drafts: {} }, "new", undefined, now), null);
  assert.equal(readableEntry(null, "new", undefined, now), null);
  assert.equal(readableEntry({ v: 1, drafts: { new: { v: 1, form: "x", step: 0, at: now } as unknown as LocalEntry } }, "new", undefined, now), null);
});

test("the store keeps the five most recent copies and drops the expired ones", () => {
  let store = emptyStore();
  for (let i = 0; i < 7; i++) store = putEntry(store, "c" + i, entry(now - (7 - i) * 1000), now);
  assert.deepEqual(Object.keys(store.drafts).sort(), ["c2", "c3", "c4", "c5", "c6"]);
  store = putEntry({ v: 1, drafts: { old: entry(now - 40 * DAY), recent: entry(now - DAY) } }, "new", entry(now), now);
  assert.deepEqual(Object.keys(store.drafts).sort(), ["new", "recent"]);
  // A garbage store is replaced, not merged.
  assert.deepEqual(Object.keys(putEntry("junk" as unknown as LocalStore, "new", entry(now), now).drafts), ["new"]);
});

test("a new draft's copy moves under its id once saved, and drops remove only the named keys", () => {
  const store: LocalStore = { v: 1, drafts: { new: entry(now), c9: entry(now - 5) } };
  const promoted = promoteEntry(store, "new", "c1");
  assert.deepEqual(Object.keys(promoted.drafts).sort(), ["c1", "c9"]);
  assert.deepEqual(promoted.drafts.c1, store.drafts.new);
  assert.deepEqual(promoteEntry({ v: 1, drafts: { c9: entry(now) } }, "new", "c1").drafts, { c9: entry(now) }, "nothing to move");
  assert.deepEqual(Object.keys(dropEntries(store, ["new", "missing"]).drafts), ["c9"]);
});

test("a save drops the copy only when nothing changed while it was in flight", () => {
  assert.equal(afterSave(JSON.stringify(full), JSON.stringify(full)), "drop");
  assert.equal(afterSave(JSON.stringify(full), JSON.stringify({ ...full, title: "عرض الشتاء ٢" })), "keep");
});

test("leaving closes when saved or untouched, asks when the save failed, and reviews an unsavable draft", () => {
  assert.equal(leaveOutcome({ dirty: false, savable: false, savedId: null }), "close");
  assert.equal(leaveOutcome({ dirty: true, savable: true, savedId: "c1" }), "close");
  assert.equal(leaveOutcome({ dirty: true, savable: true, savedId: null }), "failed");
  assert.equal(leaveOutcome({ dirty: true, savable: false, savedId: null }), "review");
});

test("the autosave retry backs off from three seconds and stays capped at thirty", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 12].map(autosaveRetryMs), [3000, 6000, 12000, 24000, 30000, 30000, 30000]);
  assert.equal(autosaveRetryMs(0), 3000);
});

test("a restored copy keeps the details in its own order, and the same draft in another key order reads as the same", () => {
  const stored = { ...full, details: { utm: "src=fb", message_destination: "whatsapp", welcome_message: "أهلاً" } };
  assert.deepEqual(Object.keys(restoredForm(blank, stored).details), ["utm", "message_destination", "welcome_message"]);
  const server: Form = { ...full, details: { welcome_message: "أهلاً", message_destination: "whatsapp", utm: "src=fb" } };
  assert.ok(sameForm(restoredForm(blank, stored), server), "a save that landed leaves nothing to restore");
  assert.ok(!sameForm(restoredForm(blank, stored), { ...server, region: "حمص" }));
  assert.ok(sameForm({ ...blank, details: { utm: undefined } }, blank), "an undefined key is no change");
});
