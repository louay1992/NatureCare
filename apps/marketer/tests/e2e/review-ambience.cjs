// «الأجواء الموسمية» on the NatureCare Plus membership card, against synthetic server answers only (marketer_ambience as
// the server would decide it; the programme from the Plus review fixture):
// - the basic card with no scene; each of the fifteen scenes from its first visit (entrance, then settled), its title
//   beside the art and nothing past the screen edge;
// - Ramadan → Eid al-Fitr: the lantern she saw hands over to the jasmine on the same edge; a first visit during Eid shows
//   the jasmine directly;
// - snow giving way to Liberation Day at the schedule's boundary while Plus stays open;
// - heavy rain: «مكافآتي» and «مستواي» open from the two points chips through the art, then the administration stops
//   the rain and the open card returns to the basic card;
// - a scene whose schedule ends while the phone is offline returns to the basic card on time;
// - the greeting window: replay, «حكايتنا» stations, the share composer (signature; Mother's Day recipient and dedication)
//   and its preview, then the share itself;
// - reduced motion: the settled art at once.
// REVIEW_AMBIENCE=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=320, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, AMBIENCE_SCENES=snow,ramadan
// (a subset), AMBIENCE_QUICK=1 (scenes only), RECORD_MOTION=1 with AMBIENCE_TOUR=1 for a paced motion video (the scene
// timings are written to ambience-timeline.json beside it, to cut one clip per scene).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createPlusFixture } = require("./review-plus.cjs");

const SCENES = ["snow", "rain", "ramadan", "eid_fitr", "eid_adha", "liberation_day", "mawlid", "christmas", "easter", "hijri_new_year",
  "new_year", "mothers_day", "founding", "spring", "membership"];
const TITLES = {
  ramadan: "رمضان كريم", eid_fitr: "ينعاد عليكِ يا ليلى", eid_adha: "أضحى مبارك", liberation_day: "اليوم الوطني السوري", mawlid: "مولد نبوي مبارك",
  christmas: "ميلاد مجيد", easter: "فصح مجيد", hijri_new_year: "عام هجري مبارك", new_year: "يا رب تكون سنة خير", mothers_day: "كل الحب في عيد الأم",
  founding: "معاً نكبر", spring: "أهلًا بالربيع", membership: "صار لنا سنة سوا",
};
const later = (ms) => new Date(Date.now() + ms).toISOString();
let serial = 0;

function answer(scene, extra = {}) {
  if (!scene) return { v: 1, scene: null, reason: "none", until: null, next_check: null, ...extra };
  const weather = scene === "snow" || scene === "rain";
  return {
    v: 1, scene, layer: weather ? "weather" : scene === "membership" ? "membership" : "occasion", reason: weather ? "weather" : "occasion",
    cycle: weather ? `${scene}@always` : `${scene}@review-${++serial}`, until: weather ? null : later(24 * 3600e3), next_check: null,
    title: null, greeting: null, subtitle: null, intensity: weather ? 2 : null,
    story: scene === "founding" ? [
      { title: "البذرة", body: "بدأت NatureCare بفكرة صغيرة: منتجات طبيعية تصل إلى كل بيت عبر مسوّقات يعرفن زبائنهن.", image_url: "https://img.test/story-1.png" },
      { title: "الجذور", body: "أول فريق في دمشق، وأول طلب سُلّم في اليوم نفسه.", image_url: "https://img.test/story-2.png" },
      { title: "الأغصان", body: "اليوم نكبر معاً في المحافظات، وكل مسوّقة غصن في شجرتنا." },
    ] : null,
    year: scene === "new_year" ? 2027 : scene === "hijri_new_year" ? 1449 : null,
    years: scene === "membership" ? 1 : scene === "founding" ? 3 : null,
    first_name: "ليلى", label: null, ...extra,
  };
}

function createAmbienceFixture() {
  const plus = createPlusFixture();
  plus.mode = "ok";
  const state = { plus, answer: answer(null), reads: 0, offline: false };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name === "marketer_ambience") {
      state.reads++;
      if (state.offline) { void r.abort("internetdisconnected"); return true; }
      const value = typeof state.answer === "function" ? state.answer() : state.answer;
      j({ ...value, now: new Date().toISOString() });
      return true;
    }
    return plus.route(r, u, j);
  };
  return state;
}

async function runAmbienceReview({ page, shot, fixture, out }) {
  const w = page.viewportSize()?.width ?? Number(process.env.VIEWPORT_WIDTH || 390);
  const night = process.env.DESIGN_THEME === "night", large = process.env.DESIGN_TEXT_SIZE === "larger", reduced = process.env.REDUCED_MOTION === "1";
  const tag = [w, night ? "night" : "", large ? "large" : "", reduced ? "reduced" : ""].filter(Boolean).join("-");
  const tour = process.env.AMBIENCE_TOUR === "1";
  const only = (process.env.AMBIENCE_SCENES || "").split(",").filter(Boolean);
  const scenes = only.length ? SCENES.filter((s) => only.includes(s)) : SCENES;
  const button = (name, exact = true) => page.getByRole("button", { name, exact });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const card = page.getByTestId("plus-card");
  const art = (scene) => page.getByTestId(scene === "snow" || scene === "rain" ? `ambience-weather-${scene}` : `ambience-art-${scene}`);
  const anyArt = page.locator('[data-testid^="ambience-art-"], [data-testid^="ambience-weather-"]');
  const started = global.__recordStart || Date.now();
  const timeline = [];
  // Each mark keeps where the card is (CSS pixels), so the video can be cut to the card, scene by scene.
  const mark = (label) => {
    const entry = { label, t: (Date.now() - started) / 1000 };
    timeline.push(entry);
    void card.boundingBox().then((box) => { entry.box = box; }).catch(() => {});
  };
  const snapCard = async (name) => { await card.screenshot({ path: path.join(out, `ambience-${tag}-${name}.png`) }); };
  const noHorizontalOverflow = async (where) => {
    const offenders = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { if (getComputedStyle(p).overflowX !== "visible") return true; } return false; };
      return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
        .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
    });
    assert.deepEqual(offenders, [], `${where}: nothing runs past the ${w}px screen edge`);
  };
  // How much the art moves over a stretch of time: the number of distinct transforms of its layers, frame by frame.
  const motionOver = (ms) => page.evaluate((ms) => new Promise((resolve) => {
    const seen = new Set();
    const end = performance.now() + ms;
    const tick = () => {
      const layers = [...document.querySelectorAll('[data-testid^="ambience-art-"] div, [data-testid^="ambience-weather-"] div')];
      seen.add(layers.map((e) => getComputedStyle(e).transform + getComputedStyle(e).opacity).join("|"));
      if (performance.now() < end) requestAnimationFrame(tick); else resolve(seen.size);
    };
    requestAnimationFrame(tick);
  }), ms);
  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
  };
  const openPlus = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
    await card.waitFor();
  };
  const reopen = async () => {
    await button("رجوع").click();
    await page.getByTestId("plus-mark").waitFor({ state: "detached" });
    await openPlus();
  };

  await login();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (night || large) {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (large) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }

  // 1. No scene: exactly the basic membership card.
  await openPlus();
  await page.waitForTimeout(1500);
  assert.equal(await anyArt.count(), 0, "no scene: the basic card");
  await snapCard("00-basic");
  mark("basic");

  // 2. Every scene from its first visit: the entrance moves, then it settles; its title sits beside the art.
  for (const scene of scenes) {
    fixture.answer = answer(scene);
    await reopen();
    await art(scene).waitFor({ timeout: 15000 });
    mark(scene);
    const weather = scene === "snow" || scene === "rain";
    if (!weather) {
      await page.waitForTimeout(450);
      await snapCard(`${scene}-a-entering`);
      await page.waitForTimeout(700);
      await snapCard(`${scene}-b-entering`);
    }
    const moves = await motionOver(weather ? 1200 : 1600);
    if (reduced && !weather) assert.ok(moves <= 2, `${scene}: reduced motion shows the settled art at once (${moves} states)`);
    else if (!reduced) assert.ok(moves >= (weather ? 10 : 3), `${scene}: it moves (${moves} distinct frames)`);
    await page.waitForTimeout(tour ? 1800 : 400);
    if (!weather && !reduced) {
      // The entrance waits for the rank badge to settle first, so give a slow machine a few more seconds to finish it.
      let states = await motionOver(400);
      for (let i = 0; states > 2 && i < 10; i++) states = await motionOver(400);
      assert.ok(states <= 2, `${scene}: settled after its entrance (${states} states)`);
    }
    if (!weather) await button(TITLES[scene], false).first().waitFor();
    else assert.equal(await page.getByTestId("ambience-title").count(), 0, `${scene}: weather has no title`);
    await snapCard(`${scene}`);
    await noHorizontalOverflow(scene);
    console.log(`ambience-review: ${scene} ok`);
  }
  if (process.env.AMBIENCE_QUICK === "1") { fs.writeFileSync(path.join(out, "ambience-timeline.json"), JSON.stringify(timeline, null, 1)); return; }

  // 3. Ramadan → Eid al-Fitr. She saw the lantern; the schedule moves to Eid: the lantern's light fades, then the jasmine
  //    blooms on the same edge. A first visit during Eid (nothing seen on this phone) shows the jasmine directly.
  fixture.answer = answer("ramadan");
  await reopen();
  await art("ramadan").waitFor();
  await page.waitForTimeout(3500);
  fixture.answer = answer("eid_fitr");
  await reopen();
  await art("eid_fitr").waitFor();
  mark("ramadan-to-fitr");
  if (!reduced) {
    assert.equal(await art("ramadan").count(), 1, "the lantern she saw is there while it hands over");
    await page.waitForTimeout(300);
    await snapCard("handoff-1");
    await page.waitForTimeout(700);
    await snapCard("handoff-2");
    await page.waitForTimeout(1300);
    await snapCard("handoff-3");
  }
  await page.waitForTimeout(2500);
  await snapCard("handoff-4-settled");
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("nc-ambience-seen:")) localStorage.removeItem(key); });
  fixture.answer = answer("eid_fitr");
  await reopen();
  await art("eid_fitr").waitFor();
  assert.equal(await art("ramadan").count(), 0, "a first visit during Eid: the jasmine directly");

  // 4. Snow, then Liberation Day at the schedule's boundary, with Plus open all along.
  const boundary = Date.now() + 5000;
  fixture.answer = () => (Date.now() < boundary ? answer("snow", { next_check: new Date(boundary).toISOString() }) : answer("liberation_day", { cycle: "liberation_day@2026-12-08T00:00" }));
  await reopen();
  await art("snow").waitFor();
  mark("snow-to-liberation");
  await art("liberation_day").waitFor({ timeout: 12000 });
  assert.equal(await art("snow").count(), 0, "Liberation Day replaces the snow at its start");
  await button("اليوم الوطني السوري", false).first().waitFor();
  await page.waitForTimeout(3200);
  await snapCard("liberation-after-snow");

  // 5. Heavy rain: the two points chips still open «مكافآتي» and «مستواي» through the art; then the administration
  //    stops the rain and the open card follows within a polling interval.
  fixture.answer = answer("rain", { intensity: 3 });
  await reopen();
  await art("rain").waitFor();
  mark("rain-chips");
  await snapCard("rain-heavy");
  await page.getByRole("button", { name: /^رصيدكِ/ }).click();
  await page.waitForTimeout(800);
  assert.equal(await tab("مكافآتي").getAttribute("aria-selected"), "true", "the points chip opens «مكافآتي» during rain");
  await page.getByRole("button", { name: /^نقاط الإنجاز/ }).click();
  await page.waitForTimeout(800);
  await shot(`ambience-${tag}-rain-level-opened`);
  await page.evaluate(() => window.scrollTo(0, 0));
  fixture.answer = answer(null);
  const stoppedAt = Date.now();
  await art("rain").waitFor({ state: "detached", timeout: 40000 });
  console.log(`ambience-review: rain stopped on the open card after ${Math.round((Date.now() - stoppedAt) / 1000)} s`);
  mark("rain-stopped");

  // 6. A schedule that ends while the phone is offline: the basic card on time, with no answer from the server.
  fixture.answer = answer("christmas", { until: later(7000), next_check: later(7000) });
  await reopen();
  await art("christmas").waitFor();
  fixture.offline = true;
  mark("offline-end");
  await art("christmas").waitFor({ state: "detached", timeout: 12000 });
  assert.equal(await page.getByTestId("ambience-title").count(), 0, "offline past its end: the basic card");
  await snapCard("offline-ended");
  fixture.offline = false;

  // 7. The greeting window: Eid al-Fitr with her name, replay, share with her own signature.
  fixture.answer = answer("eid_fitr");
  await reopen();
  await art("eid_fitr").waitFor();
  await page.waitForTimeout(3000);
  await button("ينعاد عليكِ يا ليلى", false).first().click();
  await page.getByRole("heading", { name: "ينعاد عليكِ يا ليلى", exact: true }).waitFor();
  mark("greeting");
  await page.waitForTimeout(tour ? 3000 : 1200);
  await shot(`ambience-${tag}-greeting`);
  await page.getByTestId("ambience-replay").click();
  await page.waitForTimeout(tour ? 3000 : 600);
  await page.getByTestId("ambience-share").click();
  await page.getByRole("radio", { name: "توقيع آخر" }).click();
  await page.getByRole("textbox", { name: "التوقيع", exact: true }).fill("ليلى وعائلتها");
  await page.waitForTimeout(500);
  await shot(`ambience-${tag}-share-compose`);
  const download = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await page.getByTestId("ambience-share-send").click();
  const file = await download;
  if (file) await file.saveAs(path.join(out, `ambience-${tag}-shared-card.png`));
  console.log(`ambience-review: share ${file ? "produced the card image" : "used the system share"}`);
  await page.keyboard.press("Escape").catch(() => {});
  await button("إغلاق", false).first().click().catch(() => {});

  // 8. Mother's Day: to a loved one by name, with a dedication line.
  fixture.answer = answer("mothers_day");
  await reopen();
  await art("mothers_day").waitFor();
  await page.waitForTimeout(3000);
  await button("كل الحب في عيد الأم", false).first().click();
  await page.getByTestId("ambience-share").click();
  await page.getByRole("radio", { name: "إلى من تحبّين" }).click();
  await page.getByRole("textbox", { name: "اسمها", exact: true }).fill("جدتي");
  await page.getByRole("textbox", { name: "سطر الإهداء (اختياري)", exact: true }).fill("يا أغلى الناس");
  await page.waitForTimeout(500);
  await shot(`ambience-${tag}-mothers-compose`);
  mark("mothers-compose");
  await button("إغلاق", false).first().click().catch(() => {});

  // 9. NatureCare's founding: «حكايتنا», three stations.
  fixture.answer = answer("founding");
  await reopen();
  await art("founding").waitFor();
  await page.waitForTimeout(3000);
  await button("معاً نكبر", false).first().click();
  await page.getByTestId("ambience-story").click();
  await page.getByRole("heading", { name: "البذرة", exact: true }).waitFor();
  await shot(`ambience-${tag}-story-1`);
  await button("التالية").click();
  await page.getByRole("heading", { name: "الجذور", exact: true }).waitFor();
  await button("التالية").click();
  await page.getByRole("heading", { name: "الأغصان", exact: true }).waitFor();
  await shot(`ambience-${tag}-story-3`);
  mark("story");
  await button("إغلاق", false).first().click().catch(() => {});

  fs.writeFileSync(path.join(out, "ambience-timeline.json"), JSON.stringify(timeline, null, 1));
}

module.exports = { createAmbienceFixture, runAmbienceReview, answer };
