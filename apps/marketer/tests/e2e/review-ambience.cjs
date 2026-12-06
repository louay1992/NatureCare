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
// Accessibility and touch, checked along the way: the card is never a focus stop and never marks the badge and chips
// disabled; the occasion's title reads at 4.5:1 or more against the band beside it (measured on the screenshot) and
// carries the year drawn in the art; a wrapped row leaves 18 points between targets; the window takes the focus on its
// title, is named by it and has no scrim control; a tap inside it never replays the card; each step of the window moves
// the focus to its title; the settled art sits at the centre of the window's band; the share composer's choices are
// labelled radio groups and its preview scales with the window.
// REVIEW_AMBIENCE=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=320, VIEWPORT_HEIGHT=568, DESIGN_THEME=night|cerulean|moss|rose|aubergine|violet,
// DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, AMBIENCE_SCENES=snow,ramadan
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
const THEMES = { night: "ليلي", cerulean: "أزرق وغرافيت", moss: "زيتوني وعاجي", rose: "وردي وسماوي", aubergine: "باذنجاني وضبابي", violet: "بنفسجي وذهبي" };
const later = (ms) => new Date(Date.now() + ms).toISOString();
// WCAG contrast of two [r, g, b] colours.
const contrast = (a, b) => {
  const lum = (c) => { const [r, g, bl] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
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
  const h = page.viewportSize()?.height ?? Number(process.env.VIEWPORT_HEIGHT || 800);
  const theme = THEMES[process.env.DESIGN_THEME] ? process.env.DESIGN_THEME : "";
  const night = theme === "night", large = process.env.DESIGN_TEXT_SIZE === "larger", reduced = process.env.REDUCED_MOTION === "1";
  const tag = [w, h !== 800 ? `h${h}` : "", theme, large ? "large" : "", reduced ? "reduced" : ""].filter(Boolean).join("-");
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
  // `scope` narrows it to one place (the card, not the window's own art above it).
  const motionOver = (ms, scope = "") => page.evaluate(({ ms, scope }) => new Promise((resolve) => {
    const seen = new Set();
    const end = performance.now() + ms;
    const tick = () => {
      const layers = [...document.querySelectorAll(`${scope} [data-testid^="ambience-art-"] div, ${scope} [data-testid^="ambience-weather-"] div`)];
      seen.add(layers.map((e) => getComputedStyle(e).transform + getComputedStyle(e).opacity).join("|"));
      if (performance.now() < end) requestAnimationFrame(tick); else resolve(seen.size);
    };
    requestAnimationFrame(tick);
  }), { ms, scope });
  // Where the focus is (the web's document.activeElement).
  const focused = () => page.evaluate(() => {
    const a = document.activeElement;
    return { testid: a?.getAttribute("data-testid") ?? null, text: (a?.textContent || "").trim().slice(0, 60), label: a?.getAttribute("aria-label") ?? null, tag: a?.tagName ?? null };
  });
  // The card's own accessibility: never a tab stop or a control, and nothing inside it inherits a disabled state.
  const cardIsQuiet = async (where) => {
    const a = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="plus-card"]');
      return { tabindex: el.getAttribute("tabindex"), role: el.getAttribute("role"), label: el.getAttribute("aria-label"),
        disabled: el.getAttribute("aria-disabled"), disabledInside: el.querySelectorAll('[aria-disabled="true"]').length };
    });
    assert.ok(a.tabindex === null || Number(a.tabindex) < 0, `${where}: the card is not a tab stop (tabindex ${a.tabindex})`);
    assert.equal(a.role, null, `${where}: the card has no role`);
    assert.equal(a.disabled, null, `${where}: the card carries no aria-disabled`);
    assert.equal(a.disabledInside, 0, `${where}: no badge or chip inside the card is marked disabled`);
    for (const chip of [/^رصيدكِ/, /^نقاط الإنجاز/]) assert.ok(await page.getByRole("button", { name: chip }).isEnabled(), `${where}: the chip ${chip} is enabled`);
    // Walk the keyboard through the card: from the page's start, Tab reaches the chips without stopping on the card.
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    const stops = [];
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      const f = await focused();
      stops.push(f.testid || f.label || f.text.slice(0, 20));
      if ((f.label || "").startsWith("نقاط الإنجاز")) break;
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok(!stops.includes("plus-card"), `${where}: Tab never stops on the card (${stops.join(" → ")})`);
    assert.ok(stops.some((x) => String(x).startsWith("نقاط الإنجاز")), `${where}: Tab reaches the chips (${stops.join(" → ")})`);
    return stops;
  };
  // Pixels of an element's screenshot, read in the page: [r, g, b] at CSS points relative to the element.
  const pixelsOf = async (locator, points) => {
    const box = await locator.boundingBox();
    const png = await locator.screenshot();
    return page.evaluate(async ({ b64, points, width }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const k = img.width / width;
      return points.map(([x, y]) => [...g.getImageData(Math.min(img.width - 1, Math.max(0, Math.round(x * k))), Math.min(img.height - 1, Math.max(0, Math.round(y * k))), 1, 1).data.slice(0, 3)]);
    }, { b64: png.toString("base64"), points, width: box.width });
  };
  // The occasion's title against the band right beside it, at its centre and at its foot (the band lightens downwards).
  const titleContrast = async (scene) => {
    const title = page.getByTestId("ambience-title");
    const cardBox = await card.boundingBox(), t = await title.boundingBox();
    const ink = await title.evaluate((el) => {
      const text = [...el.querySelectorAll("div")].find((d) => d.children.length === 0 && d.textContent.trim());
      return getComputedStyle(text).color.match(/\d+/g).slice(0, 3).map(Number);
    });
    // Beside the title towards the chips (the art lies on its other side): its own row on a phone, the 8-point gap on a wide card.
    const x = Math.min(cardBox.width - 4, t.x + t.width + 4 - cardBox.x);
    const bands = await pixelsOf(card, [[x, t.y + t.height / 2 - cardBox.y], [x, t.y + t.height - 3 - cardBox.y]]);
    const ratio = Math.min(...bands.map((b) => contrast(ink, b)));
    assert.ok(ratio >= 4.5, `${scene}: the title rgb(${ink}) reads at ${ratio.toFixed(2)}:1 on the band rgb(${bands[1]}) (4.5 needed)`);
    return ratio;
  };
  // Two targets stacked in the wrapped chips row keep 18 points between them, so their 9-point slops never overlap.
  const rowsApart = async (scene) => {
    const boxes = [];
    for (const target of [page.getByRole("button", { name: /^رصيدكِ/ }), page.getByRole("button", { name: /^نقاط الإنجاز/ }), page.getByTestId("ambience-title")]) {
      if (await target.count()) boxes.push(await target.first().boundingBox());
    }
    let least = Infinity;
    for (const a of boxes) for (const b of boxes) {
      const stacked = b.y >= a.y + a.height - 0.5, across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0;
      if (a !== b && stacked && across) least = Math.min(least, b.y - (a.y + a.height));
    }
    if (least !== Infinity) assert.ok(least >= 17.5, `${scene}: stacked targets are ${least.toFixed(1)} points apart (18 needed)`);
    return least;
  };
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
  if (theme || large) {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (theme) await page.getByRole("radio", { name: THEMES[theme], exact: true }).click();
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
  console.log(`ambience-review: basic card, Tab stops: ${(await cardIsQuiet("basic card")).join(" → ")}`);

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
    const facts = [];
    if (!weather) {
      await button(TITLES[scene], false).first().waitFor();
      facts.push(`title ${(await titleContrast(scene)).toFixed(2)}:1`);
      const gap = await rowsApart(scene);
      if (gap !== Infinity) facts.push(`rows ${gap.toFixed(1)} apart`);
      const title = page.getByTestId("ambience-title");
      const label = await title.getAttribute("aria-label"), shown = (await title.textContent()) || "";
      if (scene === "new_year") assert.ok(label.includes("2027"), `new_year: the year drawn in the art is read (${label})`);
      if (scene === "hijri_new_year") assert.ok(label.includes("1449 للهجرة"), `hijri_new_year: the year drawn in the art is read (${label})`);
      if (scene === "liberation_day") {
        // Tight (larger text or a phone under 360 points): the title alone; the subtitle stays in the label.
        assert.ok(label.includes("عيد التحرير"), `liberation_day: the subtitle is read (${label})`);
        assert.equal(shown.includes("عيد التحرير"), !(large || w < 360), `liberation_day: the subtitle on the card only when there is room (${shown})`);
      }
      if (scene === "new_year" || scene === "hijri_new_year" || scene === "liberation_day") facts.push(`label «${label}»`);
    } else {
      assert.equal(await page.getByTestId("ambience-title").count(), 0, `${scene}: weather has no title`);
      await cardIsQuiet(scene);
      facts.push("card quiet");
    }
    facts.push(`card ${Math.round((await card.boundingBox()).height)} pt`);
    await snapCard(`${scene}`);
    await noHorizontalOverflow(scene);
    console.log(`ambience-review: ${scene} ok (${facts.join(", ")})`);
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
  // Its window: the greeting's title equals the window's own, so it is said once, not as two identical headings.
  await page.getByTestId("ambience-title").click();
  await page.getByRole("dialog", { name: "اليوم الوطني السوري" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "اليوم الوطني السوري", exact: true }).count(), 1, "liberation_day: one heading with the occasion's name");
  await shot(`ambience-${tag}-liberation-window`);
  await button("إغلاق").click();
  await page.getByTestId("sheet-title").waitFor({ state: "detached" });

  // 5. Heavy rain: the two points chips still open «مكافآتي» and «مستواي» through the art; then the administration
  //    stops the rain and the open card follows within a polling interval.
  fixture.answer = answer("rain", { intensity: 3 });
  await reopen();
  await art("rain").waitFor();
  mark("rain-chips");
  await snapCard("rain-heavy");
  await cardIsQuiet("heavy rain");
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
  const onCard = '[data-testid="plus-card"]';
  for (let i = 0, states = 3; states > 2 && i < 10; i++) states = await motionOver(400, onCard);
  // Control: opening and closing the window alone leaves the settled card still.
  await button("ينعاد عليكِ يا ليلى", false).first().click();
  await page.getByRole("dialog", { name: "عيد الفطر" }).waitFor();
  await page.waitForTimeout(400);
  await button("إغلاق").click();
  await page.getByTestId("sheet-title").waitFor({ state: "detached" });
  const control = await motionOver(1500, onCard);
  assert.ok(control <= 2, `opening and closing the window leaves the card still (${control} states)`);
  await button("ينعاد عليكِ يا ليلى", false).first().click();
  await page.getByRole("heading", { name: "ينعاد عليكِ يا ليلى", exact: true }).waitFor();
  mark("greeting");
  // The window is named by its title, its scrim is no control, and the focus lands on the title once it has risen.
  await page.getByRole("dialog", { name: "عيد الفطر" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "إغلاق النافذة" }).count(), 0, "the scrim is not a control");
  await page.waitForTimeout(450);
  const opened = await focused();
  assert.deepEqual([opened.testid, opened.text], ["sheet-title", "عيد الفطر"], `the window's focus starts on its title (${JSON.stringify(opened)})`);
  console.log(`ambience-review: window focus on open ${JSON.stringify(opened)}`);
  // A tap on the greeting inside the window stays there: the card behind it does not replay once the window closes.
  await page.getByText("ينعاد عليكِ يا ليلى، وكل عام وأنتِ بخير", { exact: true }).click();
  await button("إغلاق").click();
  await page.getByTestId("sheet-title").waitFor({ state: "detached" });
  const after = await motionOver(1500, onCard);
  assert.ok(after <= 2, `a tap inside the window does not replay the card (${after} states after closing)`);
  console.log(`ambience-review: card states after closing the window: ${control} alone, ${after} after a tap inside it`);
  await button("ينعاد عليكِ يا ليلى", false).first().click();
  await page.getByRole("heading", { name: "ينعاد عليكِ يا ليلى", exact: true }).waitFor();
  await page.waitForTimeout(tour ? 3000 : reduced ? 600 : 3300);
  await shot(`ambience-${tag}-greeting`);
  // The settled art sits at the centre of the window's band (measured on its pixels), not pinned to its corner.
  const stage = page.getByTestId("ambience-stage-grid").locator("..");
  const sb = await stage.boundingBox();
  const cols = 72, rows = 36, points = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i <= cols; i++) points.push([24 + ((sb.width - 48) * i) / cols, 4 + ((sb.height - 8) * j) / (rows - 1)]);
  const px = await pixelsOf(stage, points);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let j = 0; j < rows; j++) {
    const row = px.slice(j * (cols + 1), (j + 1) * (cols + 1)), bg = row[cols];
    row.forEach((c, i) => { if (Math.max(...c.map((v, k) => Math.abs(v - bg[k]))) > 48) { const [x, y] = points[j * (cols + 1) + i]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  }
  const cx = (x0 + x1) / 2 / sb.width, cy = (y0 + y1) / 2 / sb.height;
  assert.ok(Math.abs(cx - 0.5) <= 0.15 && Math.abs(cy - 0.5) <= 0.2, `the settled art is centred in the band (centre ${cx.toFixed(2)}, ${cy.toFixed(2)} of ${Math.round(sb.width)}×${Math.round(sb.height)})`);
  console.log(`ambience-review: window art spans x ${Math.round(x0)}–${Math.round(x1)}, y ${Math.round(y0)}–${Math.round(y1)} of ${Math.round(sb.width)}×${Math.round(sb.height)} (centre ${cx.toFixed(2)}, ${cy.toFixed(2)})`);
  // With reduced motion there is nothing to replay: no replay button.
  if (reduced) assert.equal(await page.getByTestId("ambience-replay").count(), 0, "reduced motion: no replay button");
  else { await page.getByTestId("ambience-replay").click(); await page.waitForTimeout(tour ? 3000 : 600); }
  // The share step from the keyboard: the focus moves to the step's title, never onto «مشاركة» in the pressed button's place.
  await page.getByTestId("ambience-share").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog", { name: "شاركي التهنئة" }).waitFor();
  await page.waitForTimeout(250);
  const stepFocus = await focused();
  assert.deepEqual([stepFocus.testid, stepFocus.text], ["sheet-title", "شاركي التهنئة"], `the share step's focus is on its title (${JSON.stringify(stepFocus)})`);
  console.log(`ambience-review: share step focus ${JSON.stringify(stepFocus)}`);
  await shot(`ambience-${tag}-share-step-focus`);
  const signatures = page.getByRole("radiogroup", { name: "التوقيع", exact: true });
  assert.equal(await signatures.getByRole("radio").count(), 3, "the signature choices are one labelled radio group");
  await page.getByRole("radio", { name: "توقيع آخر" }).click();
  await page.getByRole("textbox", { name: "اسم التوقيع", exact: true }).fill("ليلى وعائلتها");
  await page.waitForTimeout(500);
  // The preview follows the window's height; «مشاركة» stays on screen.
  const scale = Math.min(0.62, Math.max(0.45, (h - 330) / 450));
  const preview = await page.getByTestId("ambience-preview").boundingBox();
  assert.ok(Math.abs(preview.width - 360 * scale) < 2, `the preview is scaled ${scale.toFixed(2)} for a ${h}-point window (${preview.width.toFixed(1)} wide)`);
  const send = await page.getByTestId("ambience-share-send").boundingBox();
  assert.ok(send.y + send.height <= h + 0.5, `«مشاركة» is on screen (${Math.round(send.y + send.height)} of ${h})`);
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
  assert.equal(await page.getByRole("radiogroup", { name: "لمن التهنئة؟", exact: true }).getByRole("radio").count(), 2, "the recipient choices are one labelled radio group");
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
