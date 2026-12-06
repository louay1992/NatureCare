import assert from "node:assert/strict";
import test from "node:test";
import { SCENES, sceneTexts, yearsPhrase } from "../src/live/plus/ambience/catalog.ts";
import { entryFor, liveAmbience, nextWake, OPEN_ENDED_MS, readDecision, readSeen } from "../src/live/plus/ambience/model.ts";

const at = Date.parse("2026-12-08T10:00:00Z");
const answer = (extra: Record<string, unknown>) => ({ v: 1, now: "2026-12-08T10:00:00Z", next_check: null, until: null, ...extra });

test("the app ships the fifteen scenes: two weathers, twelve public occasions and the membership anniversary", () => {
  assert.equal(SCENES.length, 15);
  assert.deepEqual(SCENES.filter((s) => s.kind === "weather").map((s) => s.id), ["snow", "rain"]);
  assert.equal(SCENES.filter((s) => s.kind === "occasion").length, 12);
  assert.deepEqual(SCENES.filter((s) => s.kind === "membership").map((s) => s.id), ["membership"]);
});

test("Eid al-Fitr greets her by her first name, and without one says «فطر سعيد»", () => {
  assert.deepEqual(sceneTexts("eid_fitr", {}, { firstName: "سارة" }).title, "ينعاد عليكِ يا سارة");
  assert.deepEqual(sceneTexts("eid_fitr", {}, { firstName: "" }).title, "فطر سعيد");
  assert.equal(sceneTexts("eid_fitr", {}, { firstName: " " }).greeting, "فطر سعيد، وكل عام وأنتِ بخير");
  assert.equal(sceneTexts("ramadan", { title: "مبارك عليكِ الشهر يا {الاسم}" }, {}).title, "مبارك عليكِ الشهر");
  assert.equal(sceneTexts("ramadan", { greeting: "نص الإدارة" }).greeting, "نص الإدارة");
  assert.deepEqual(sceneTexts("liberation_day"), { title: "اليوم الوطني السوري", subtitle: "عيد التحرير · 8 كانون الأول", greeting: "كل عام وسوريا وأهلها بخير" });
});

test("the anniversary phrase fits the count of completed years", () => {
  assert.equal(yearsPhrase(1), "صار لنا سنة سوا");
  assert.equal(yearsPhrase(2), "صار لنا سنتين سوا");
  assert.equal(yearsPhrase(3), "صار لنا 3 سنين سوا");
  assert.equal(yearsPhrase(10), "صار لنا 10 سنين سوا");
  assert.equal(yearsPhrase(11), "صار لنا 11 سنة سوا");
  assert.equal(sceneTexts("membership", {}, { years: 2 }).title, "صار لنا سنتين سوا");
});

test("the decision is read strictly: an unknown scene or a broken field shows the basic card", () => {
  const ok = readDecision(answer({ scene: "rain", layer: "weather", cycle: "rain@always", intensity: 3 }), at);
  assert.equal(ok?.ambience?.scene, "rain");
  assert.equal(ok?.ambience?.intensity, 3);
  assert.equal(readDecision(answer({ scene: "snow", layer: "weather", cycle: "snow@always" }), at)?.ambience?.intensity, 2, "weather defaults to medium");
  assert.equal(readDecision(null, at), null);
  assert.equal(readDecision({ v: 2, scene: "rain" }, at), null);
  assert.equal(readDecision(answer({ next_check: "soon" }), at), null);
  for (const broken of [
    { scene: "fireworks", layer: "occasion", cycle: "x" },
    { scene: "ramadan", layer: "party", cycle: "ramadan@2027-02-17T00:00" },
    { scene: "ramadan", layer: "occasion" },
    { scene: "ramadan", layer: "occasion", cycle: "c", until: "tomorrow" },
    { scene: "membership", layer: "membership", cycle: "membership@2026", years: 0 },
  ]) assert.equal(readDecision(answer(broken), at)?.ambience, null, JSON.stringify(broken));
  const founding = readDecision(answer({ scene: "founding", layer: "occasion", cycle: "founding@2026-12-08T00:00", years: 3, story: [
    { title: "البداية", body: "أول بذرة", image_url: "https://cdn.example/1.jpg" }, { title: "ثانية", image_url: "http://cdn.example/2.jpg" }, "x", {}, { title: "رابعة" },
  ] }), at);
  assert.deepEqual(founding?.ambience?.story, [{ title: "البداية", body: "أول بذرة", image: "https://cdn.example/1.jpg" }, { title: "ثانية", body: "", image: null }]);
});

test("a scheduled scene ends on time on the phone, even offline and with a wrong phone clock", () => {
  // The phone runs an hour behind the server.
  const received = at - 3600_000;
  const d = readDecision(answer({ scene: "liberation_day", layer: "occasion", cycle: "liberation_day@2026-12-08T00:00",
    until: "2026-12-08T21:00:00Z", next_check: "2026-12-08T21:00:00Z" }), received)!;
  assert.equal(d.skew, 3600_000);
  assert.equal(liveAmbience(d, received)?.scene, "liberation_day");
  assert.equal(liveAmbience(d, Date.parse("2026-12-08T19:59:59Z"))?.scene, "liberation_day");
  assert.equal(liveAmbience(d, Date.parse("2026-12-08T20:00:00Z")), null, "21:00 server time is 20:00 on this phone");
  assert.equal(nextWake(d, received), 11 * 3600_000 + 250);
});

test("an open-ended weather is kept a week without an answer, then the basic card returns", () => {
  const d = readDecision(answer({ scene: "snow", layer: "weather", cycle: "snow@always" }), at)!;
  assert.equal(liveAmbience(d, at + OPEN_ENDED_MS - 1)?.scene, "snow");
  assert.equal(liveAmbience(d, at + OPEN_ENDED_MS), null);
  assert.equal(nextWake(d, at), OPEN_ENDED_MS + 250);
  assert.equal(nextWake(readDecision(answer({ scene: null, next_check: "2026-12-08T10:00:30Z" }), at), at), 30_250);
});

test("the entrance plays once per cycle, and Eid al-Fitr takes over from the Ramadan lantern she saw", () => {
  const fitr = readDecision(answer({ scene: "eid_fitr", layer: "occasion", cycle: "eid_fitr@2027-03-20T00:00" }), at)!.ambience!;
  assert.deepEqual(entryFor(fitr, null, at), { play: true, handoff: null }, "first opening during Eid: the jasmine directly");
  assert.deepEqual(entryFor(fitr, { cycle: "ramadan@2027-02-18T00:00", scene: "ramadan", at: at - 86400_000 }, at), { play: true, handoff: "ramadan" });
  assert.deepEqual(entryFor(fitr, { cycle: "ramadan@2026-02-18T00:00", scene: "ramadan", at: at - 300 * 86400_000 }, at), { play: true, handoff: null },
    "last year's lantern does not hand off");
  assert.deepEqual(entryFor(fitr, { cycle: fitr.cycle, scene: "eid_fitr", at }, at), { play: false, handoff: null });
  const rain = readDecision(answer({ scene: "rain", layer: "weather", cycle: "rain@always" }), at)!.ambience!;
  assert.equal(entryFor(rain, null, at).play, false, "weather has no entrance: it simply falls");
  assert.deepEqual(readSeen({ cycle: "c", scene: "ramadan", at: 5 }), { cycle: "c", scene: "ramadan", at: 5 });
  assert.equal(readSeen({ cycle: "c", scene: "nope", at: 5 }), null);
});

test("the shared greeting carries only the occasion, the text and the signature she chose", async () => {
  const { shareCopy, shareProblems, shareReady } = await import("../src/live/plus/ambience/share.ts");
  const base = { scene: "eid_fitr" as const, title: "ينعاد عليكِ يا سارة", subtitle: "", greeting: "ينعاد عليكِ يا سارة، وكل عام وأنتِ بخير", me: "سارة الأحمد" };
  const mine = shareCopy({ ...base, signature: { kind: "me", text: "" } });
  assert.equal(mine.signature, "سارة الأحمد");
  assert.equal(mine.message, "ينعاد عليكِ يا سارة\nينعاد عليكِ يا سارة، وكل عام وأنتِ بخير\n— سارة الأحمد");
  assert.equal(mine.filename, "naturecare-eid-fitr.png");
  assert.equal(shareCopy({ ...base, signature: { kind: "none", text: "ignored" } }).signature, "");
  assert.equal(shareCopy({ ...base, signature: { kind: "custom", text: "  عائلة\n الأحمد " } }).signature, "عائلة الأحمد");
  assert.equal(shareProblems({ me: base.me, signature: { kind: "custom", text: " " } }).signature, "اكتبي التوقيع أو اختاري «بدون توقيع».");
  assert.equal(shareReady(shareProblems({ me: "", signature: { kind: "me", text: "" } })), false, "no name known: «باسمي» cannot sign");
  assert.equal(shareReady(shareProblems({ me: base.me, signature: { kind: "custom", text: "x".repeat(31) } })), false);
});

test("on Mother's Day she addresses the card to her mother or a loved one, with a dedication line", async () => {
  const { shareCopy, shareProblems } = await import("../src/live/plus/ambience/share.ts");
  const base = { scene: "mothers_day" as const, title: "كل الحب في عيد الأم", subtitle: "", greeting: "كل الحب في عيد الأم", me: "هدى", signature: { kind: "me" as const, text: "" } };
  const mother = shareCopy({ ...base, recipient: { kind: "mother", name: "" }, dedication: " يا أغلى الناس " });
  assert.equal(mother.to, "إلى أمي");
  assert.equal(mother.greeting, "", "the same text as the title is not repeated");
  assert.equal(mother.dedication, "يا أغلى الناس");
  assert.equal(mother.message, "إلى أمي\nكل الحب في عيد الأم\nيا أغلى الناس\n— هدى");
  assert.equal(shareCopy({ ...base, recipient: { kind: "custom", name: "جدتي" } }).to, "إلى جدتي");
  assert.equal(shareProblems({ me: "هدى", signature: base.signature, recipient: { kind: "custom", name: "" } }).recipient, "اكتبي اسم من تهدينها التهنئة.");
  assert.equal(shareProblems({ me: "هدى", signature: base.signature, recipient: { kind: "mother", name: "" }, dedication: "س".repeat(81) }).dedication,
    "سطر الإهداء 80 حرفاً على الأكثر.");
  assert.equal(shareCopy({ ...base, scene: "eid_adha", dedication: "ignored" }).dedication, "", "other occasions have no dedication");
});
