// «اللقب الحي»: the living rank badge, against synthetic server answers only.
//
// In the app (through web-journey.cjs):
//   REVIEW_RANK=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
//   Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, RANK_LONG_NAME=1,
//   REDUCED_MOTION=1, RECORD_MOTION=1.
//   The badge in «حسابي» and in the club with the right rank; the owner's rule: the full entrance on the first appearance
//   of each place after the app opens, settled at once on every later visit (never on a re-render, a refresh or a sheet
//   closing, never blank, never a blink), and «رتبتي» replaying the scene when a tap opens it; a tap mid-scene opens
//   «رتبتي» at once; a confirmed upgrade plays once and the new rank never shows before it (never after a reload, never
//   for a drop or a climb back); only one place plays when the badge is twice on a screen; the name, the balance and the
//   team line never move or mix with the upgrade line; loading and failure keep the badge's place; nothing runs past
//   the screen edge.
//
// In the preview build's review gallery (motion evidence, recorded to video):
//   node tests/e2e/review-rank.cjs gallery <preview web export> <evidence directory>
//   (export it with `node tests/e2e/export-preview-fixture.cjs`; browser from BROWSER_BINARY / BROWSER_ARGS)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const TIERS = [
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "أولوية في الرد على طلباتك" },
  { id: 3, title: "محترفة", threshold: 1500, benefits: "" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];
const SCENES = {
  twig: ["firstLeaf", "dewDrop", "breeze"], flower: ["bloom", "orbit", "awaken"],
  wreath: ["complete", "rhythm", "seal"], medal: ["crowning", "signature", "unfolding"],
};

function createRankFixture(club) {
  const state = { points: 600, fail: false, delay: 0, reads: 0 };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name !== "marketer_club_refresh" && name !== "marketer_programme") return false;
    state.reads++;
    if (state.fail) { j({ message: "boom" }, 500); return true; }
    const body = { ...club, tiers: TIERS, level_points: state.points };
    if (state.delay) setTimeout(() => void j(body).catch(() => {}), state.delay);
    else j(body);
    return true;
  };
  return state;
}

// ---- helpers shared by both runs ----
const sel = (id) => `[data-testid="${id}"]`;
const read = (page, id) => page.evaluate((s) => {
  const e = document.querySelector(s);
  return e && { phase: e.getAttribute("data-rank-phase"), scene: e.getAttribute("data-rank-scene"), plays: Number(e.getAttribute("data-rank-plays")),
    symbol: e.getAttribute("data-rank-symbol"), veiled: e.getAttribute("data-rank-veiled") };
}, sel(id));
/** How many SVG drawings the badge holds: one flat drawing at rest, a layer per part while something moves. */
const drawings = (page, id) => page.evaluate((s) => document.querySelector(s)?.querySelectorAll("svg").length ?? -1, sel(id));
const waitPhase = (page, id, phase, timeout = 4000) => page.waitForFunction(([s, p]) => document.querySelector(s)?.getAttribute("data-rank-phase") === p,
  [sel(id), phase], { timeout, polling: 16 });
const boxes = (page, targets) => page.evaluate((list) => list.map(([kind, value]) => {
  const e = kind === "label" ? document.querySelector(`[aria-label="${value}"]`)
    : [...document.querySelectorAll("div,span")].find((n) => n.childElementCount === 0 && n.textContent === value && n.getBoundingClientRect().width > 0);
  if (!e) return null;
  const b = e.getBoundingClientRect();
  return [Math.round(b.x * 2) / 2, Math.round(b.y * 2) / 2, Math.round(b.width * 2) / 2, Math.round(b.height * 2) / 2].join(",");
}), targets);
/** The boxes once the page has settled (a tab switch slides its page in): two equal reads in a row. */
async function settledBoxes(page, targets) {
  let last = await boxes(page, targets);
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(150);
    const now = await boxes(page, targets);
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
  return last;
}
/** Samples the boxes while something plays: nothing may move. */
async function steady(page, targets, ms, what) {
  const first = await boxes(page, targets);
  assert.ok(first.every(Boolean), `${what}: every measured box is on the page (${JSON.stringify(first)})`);
  for (let t = 0; t < ms; t += 120) {
    await page.waitForTimeout(120);
    assert.deepEqual(await boxes(page, targets), first, `${what}: the name and the balance never move (${t} ms)`);
  }
}
/** Records the badge on every frame until stopWatching: its phase and how much of its symbol shows (the highest
 * effective opacity of its drawing layers), so a blank, a blink or a fade cannot slip between two reads. */
const watchBadge = (page, id) => page.evaluate((s) => {
  const frames = (window.__rankWatch = []);
  window.__rankWatchStop = false;
  const tick = () => {
    const e = document.querySelector(s);
    if (e && e.getBoundingClientRect().width > 0) frames.push({ phase: e.getAttribute("data-rank-phase"), o: Math.max(0, ...[...e.querySelectorAll("svg")].map((g) => {
      let o = 1;
      for (let n = g; n && n !== e.parentElement; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      return o;
    })) });
    if (!window.__rankWatchStop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, sel(id));
const stopWatching = (page) => page.evaluate(() => { window.__rankWatchStop = true; return window.__rankWatch; });
/** A later appearance in the session (the owner's rule): settled at once and throughout: no scene, no wait, no fade. */
function assertSettled(frames, what) {
  assert.ok(frames.length > 10, `${what}: the badge was sampled (${frames.length} frames)`);
  assert.deepEqual(frames.filter((f) => f.phase !== "rest" || f.o <= 0.99).slice(0, 5), [], `${what}: settled at once, no scene, no wait, no fade`);
}

async function noHorizontalOverflow(page, where) {
  const offenders = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
    return [...document.querySelectorAll("div,span")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.right > width + 1 || b.left < -1); })
      .filter((e) => !clipped(e)).map((e) => (e.getAttribute("aria-label") || e.textContent || "").slice(0, 40));
  });
  assert.deepEqual(offenders, [], `${where}: nothing runs past the screen edge`);
}

// ---- the app ----
/** Samples «رتبتي»'s symbol on every frame from now until its scene starts: whether it waits on its core. */
const watchSheetBadge = (page) => page.evaluate(() => {
  const frames = (window.__sheetFrames = []);
  const t0 = performance.now();
  const tick = () => {
    const e = document.querySelector('[data-testid="rank-sheet-badge"]');
    const phase = e?.getAttribute("data-rank-phase");
    if (e) frames.push({ phase, veiled: e.getAttribute("data-rank-veiled") });
    if (phase !== "entrance" && performance.now() - t0 < 3000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

/** Time «رتبتي» from the actual tap and remember which phase was on screen at that instant. */
async function sheetDelay(page, click) {
  await page.evaluate(() => {
    const w = window; w.__tapAt = 0; w.__sheetAt = 0; w.__tapPhase = null;
    addEventListener("click", (event) => {
      w.__tapAt = performance.now();
      w.__tapPhase = event.target.closest("[data-rank-phase]")?.getAttribute("data-rank-phase");
    }, { capture: true, once: true });
    const seen = () => [...document.querySelectorAll('[role="heading"],h1,h2,h3')].some((e) => e.textContent.trim() === "رتبتي");
    const watch = new MutationObserver(() => { if (seen()) { w.__sheetAt = performance.now(); watch.disconnect(); } });
    watch.observe(document.body, { childList: true, subtree: true });
  });
  await click();
  await page.getByRole("heading", { name: "رتبتي", exact: true }).waitFor();
  return page.evaluate(() => ({ ms: Math.round(window.__sheetAt - window.__tapAt), phase: window.__tapPhase }));
}

async function runRankReview({ page, shot, fixture, out }) {
  const w = page.viewportSize()?.width ?? Number(process.env.VIEWPORT_WIDTH || 390);
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "",
    process.env.RANK_LONG_NAME === "1" ? "long" : "", process.env.REDUCED_MOTION === "1" ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`rank-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const reduced = process.env.REDUCED_MOTION === "1";
  const name = process.env.RANK_LONG_NAME === "1" ? "ليلى عبد الرحمن الخطيب المحمدي الحسيني" : "ليلى حسن";
  const account = "rank-badge-account";
  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await heading("أهلاً ليلى").waitFor();
  };
  await login();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await tab("الرئيسية").click();
    await page.waitForTimeout(300);
  }
  const refresh = async () => {
    const before = fixture.reads;
    await button("تحديث بيانات الحساب والكتالوج").click();
    await page.waitForFunction(() => true);
    for (let i = 0; i < 50 && fixture.reads === before; i++) await page.waitForTimeout(100);
    assert.ok(fixture.reads > before, "the refresh reads the club again");
  };
  // «حسابي» keeps its scroll position between tabs: bring the card back into view, as she would, to see the badge.
  const visitAccount = async () => {
    await tab("الرئيسية").click(); await page.waitForTimeout(250); await tab("حسابي").click();
    await page.locator(sel(account)).scrollIntoViewIfNeeded();
  };
  const targets = [["text", name], ["label", "فتح كشف الرصيد من بطاقتي"]];

  // Hidden tab: nothing plays while «حسابي» is hidden. When the appearance was set first, that visit was the first
  // appearance of «حسابي» since the app opened, and it played there.
  const start = await read(page, account);
  const base = start.plays;
  if (!(process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger")) assert.equal(base, 0, "the badge in the hidden «حسابي» tab has not played");
  await page.waitForTimeout(600);
  assert.equal((await read(page, account)).plays, base, "nothing plays in the hidden tab");
  const firstAppearance = base === 0;
  const played = firstAppearance ? base + 1 : base;
  let firstScene = null;
  if (firstAppearance) {
    // The first appearance of «حسابي» since the app opened: the full entrance of the flower (متألقة); the name and the
    // balance never move. While the stage decides, the badge waits on its ring and core, never blank.
    await watchBadge(page, account);
    await tab("حسابي").click();
    await page.locator(sel(account)).scrollIntoViewIfNeeded();
    await waitPhase(page, account, "entrance");
    if (!reduced) assert.ok(await drawings(page, account) > 2, "while its scene plays, the symbol's parts are separate layers");
    const waited = (await stopWatching(page)).filter((f) => f.phase !== "entrance").map((f) => f.o);
    // With reduced motion too: only the motif and the name wait (they fade in once), the core is always there.
    assert.ok(waited.length > 0 && waited.every((o) => o > 0.5), `the badge is never blank before its scene (${JSON.stringify(waited)})`);
    const first = await read(page, account);
    assert.equal(first.symbol, "flower");
    assert.ok(SCENES.flower.includes(first.scene), "a scene of متألقة: " + first.scene);
    firstScene = first.scene;
    await page.getByRole("button", { name: "رتبتك متألقة، عرض التفاصيل", exact: true }).waitFor();
    if (!reduced) await snap("01-account-entrance");
    await steady(page, targets, reduced ? 240 : 1500, "account entrance");
    await waitPhase(page, account, "rest");
  } else {
    await watchBadge(page, account);
    await tab("حسابي").click();
    await page.locator(sel(account)).scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    assertSettled(await stopWatching(page), "«حسابي» again after the appearance was set");
  }
  assert.equal((await read(page, account)).plays, played);
  await snap("02-account-rest");
  await noHorizontalOverflow(page, "account");

  // No replay: a re-render (amounts hidden and shown), a refresh, «رتبتي» opening and closing. «رتبتي» opens from the
  // tap with its symbol replaying the scene (the rotation never repeats the scene played last).
  const amounts = page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true });
  await amounts.click(); await page.waitForTimeout(200); await amounts.click(); await page.waitForTimeout(300);
  await refresh();
  await page.waitForTimeout(1200);
  assert.equal((await read(page, account)).plays, played, "re-render and refresh never replay the entrance");
  assert.equal(await drawings(page, account), 1, "at rest the badge's symbol is one flat drawing");
  await page.getByRole("button", { name: "رتبتك متألقة، عرض التفاصيل", exact: true }).click();
  await heading("رتبتي").waitFor();
  await waitPhase(page, "rank-sheet-badge", "entrance", 2000);
  const sheetScene = (await read(page, "rank-sheet-badge")).scene;
  assert.ok(SCENES.flower.includes(sheetScene), "«رتبتي» replays a scene of متألقة: " + sheetScene);
  if (firstScene) assert.notEqual(sheetScene, firstScene, "the replay is never the scene played last");
  await page.getByText("نقاط الإنجاز خلال آخر 30 يوماً", { exact: true }).waitFor();
  await page.getByText("تبقّى 900 نقطة إنجاز للوصول إلى محترفة", { exact: false }).first().waitFor();
  await waitPhase(page, "rank-sheet-badge", "rest", 3000);
  await snap("03-my-rank");
  await page.getByText("أولوية في الرد على طلباتك", { exact: true }).scrollIntoViewIfNeeded();
  await snap("04-my-rank-ladder");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await heading("رتبتي").waitFor({ state: "hidden" });
  await page.waitForTimeout(400);
  assert.equal((await read(page, account)).plays, played, "closing «رتبتي» never replays");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "رتبتك متألقة، عرض التفاصيل", "focus returns to the badge");

  // A later visit in the same session: the badge shows settled at once (no scene, no wait, no fade, no blink), with or
  // without reduced motion. A tap gives the touch reaction, then «رتبتي» opens and replays the scene there.
  await watchBadge(page, account);
  await visitAccount();
  await page.waitForTimeout(1200);
  assertSettled(await stopWatching(page), "a later visit to «حسابي»");
  assert.equal((await read(page, account)).plays, played, "a later visit in the session never plays the entrance");
  // At rest the touch reaction is seen first: «رتبتي» opens a beat after the tap (at once with reduced motion).
  // Until its scene starts, «رتبتي»'s symbol waits on its core (the scene's first frame), never complete at rest first;
  // with reduced motion it shows settled at once.
  await watchSheetBadge(page);
  const { ms: restDelay, phase: restPhase } = await sheetDelay(page, () => page.getByRole("button", { name: "رتبتك متألقة، عرض التفاصيل", exact: true }).click());
  assert.equal(restPhase, "rest", "the reference tap reached the resting badge");
  if (!reduced) assert.ok(restDelay >= 110, `a tap at rest opens «رتبتي» after the touch reaction: ${restDelay} ms`);
  await waitPhase(page, "rank-sheet-badge", "entrance", 2000);
  const before = (await page.evaluate(() => window.__sheetFrames)).filter((f) => f.phase !== "entrance");
  assert.ok(before.length > 3, `«رتبتي»'s symbol was sampled before its scene (${before.length} frames)`);
  assert.deepEqual(before.filter((f) => f.veiled !== (reduced ? "0" : "1")).slice(0, 3), [],
    reduced ? "with reduced motion «رتبتي»'s symbol shows settled at once" : "«رتبتي»'s symbol waits on its core until its scene starts");
  const replay = (await read(page, "rank-sheet-badge")).scene;
  assert.notEqual(replay, sheetScene, "the tap replays the next scene, never the one played last");
  await waitPhase(page, "rank-sheet-badge", "rest", 3000);
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await heading("رتبتي").waitFor({ state: "hidden" });
  // Focus returns to the badge (which brings it into view) before she scrolls on.
  await page.waitForTimeout(400);
  assert.equal(await drawings(page, account), 1, "after the touch the symbol folds back into one flat drawing");
  assert.equal(await drawings(page, "rank-sheet-badge"), -1, "«رتبتي» has closed");

  // A confirmed upgrade (متألقة → محترفة) plays once in place; nothing moves; a refresh does not replay it.
  // Every frame from the refresh until the upgrade starts still shows متألقة: the new rank never appears at rest first.
  // The upgrade's one light tap (a 40 ms vibration on the web) is timed from the upgrade's first frame.
  await page.evaluate((s) => {
    const frames = (window.__rankFrames = []);
    window.__buzz = []; window.__upAt = 0;
    navigator.vibrate = (pattern) => { window.__buzz.push({ at: performance.now(), pattern: [].concat(pattern) }); return true; };
    const tick = () => {
      const e = document.querySelector(s);
      const phase = e?.getAttribute("data-rank-phase");
      if (e) frames.push({ phase, symbol: e.getAttribute("data-rank-symbol"),
        fresh: [...e.querySelectorAll("div,span")].some((n) => n.childElementCount === 0 && n.textContent === "محترفة") });
      if (phase === "upgrade") window.__upAt = performance.now();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, sel(account));
  fixture.points = 1600;
  await refresh();
  // The refresh row is at the foot of «حسابي»: the badge is off screen, so the upgrade waits until she sees it.
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(100);
    if ((await read(page, account)).phase === "rest") continue;
    const box = await page.locator(sel(account)).boundingBox();
    assert.fail(`nothing plays off screen (badge ${JSON.stringify(box)} in ${JSON.stringify(page.viewportSize())})`);
  }
  await page.locator(sel(account)).scrollIntoViewIfNeeded();
  await waitPhase(page, account, "upgrade", 5000);
  const frames = await page.evaluate(() => window.__rankFrames);
  const early = frames.filter((f) => f.phase !== "upgrade" && (f.fresh || f.symbol !== "flower"));
  assert.ok(frames.length > 10, `the frames before the upgrade were sampled (${frames.length})`);
  assert.deepEqual(early.slice(0, 3), [], `the new rank never shows before its upgrade (${early.length} of ${frames.length} frames)`);
  // The team line under the badge gives way to «وصلتِ إلى …» before it shows and comes back once it has gone: the two
  // never share the place (the line floats over the team line).
  await page.evaluate((s) => {
    const frames = (window.__rankLine = []);
    const seen = (n) => { let o = 1; for (; n && n !== document.body; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
    const leaf = (text) => [...document.querySelectorAll("div,span")].find((n) => n.childElementCount === 0 && n.textContent === text);
    const tick = () => {
      const phase = document.querySelector(s)?.getAttribute("data-rank-phase");
      const line = leaf("وصلتِ إلى محترفة"), team = leaf("فريق دمشق · دمشق");
      frames.push([line ? seen(line) : 0, team ? seen(team) : -1]);
      if (phase === "upgrade") requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, sel(account));
  await page.getByText("وصلتِ إلى محترفة", { exact: true }).waitFor({ timeout: 1800 });
  await snap("05-account-upgrade");
  await steady(page, targets, reduced ? 600 : 1200, "account upgrade");
  await waitPhase(page, account, "rest", 3000);
  // The upgrade's light tap (useImpact, as the new name takes over) plays on the phones only: since the Apple pass the web
  // stays silent (design/Feedback.tsx, webHaptics "none", owner item O-2), where expo-haptics turned every tap into a
  // navigator.vibrate on Android Chrome. The browser must not buzz at all during the upgrade.
  const buzz = await page.evaluate(() => window.__buzz.filter((b) => b.at >= window.__upAt - 100));
  assert.deepEqual(buzz, [], "the web plays no haptic for the upgrade: " + JSON.stringify(buzz));
  console.log(`Rank review (${tag}): the upgrade played no haptic in the browser.`);
  const shared = await page.evaluate(() => window.__rankLine);
  assert.ok(shared.some(([line]) => line > 0), "the line was sampled while it showed");
  assert.ok(shared.every(([, team]) => team >= 0), "the team line stays on the card");
  assert.deepEqual(shared.filter(([line, team]) => line > 0 && team > 0.01).slice(0, 3), [], "the team line is gone whenever «وصلتِ إلى …» shows");
  const upgraded = await read(page, account);
  assert.equal(upgraded.symbol, "wreath");
  await page.getByRole("button", { name: "رتبتك محترفة، عرض التفاصيل", exact: true }).waitFor();
  await snap("06-account-wreath");
  await refresh();
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); assert.notEqual((await read(page, account)).phase, "upgrade", "the upgrade never plays twice"); }
  // The upgrade was this session's play of «حسابي»: the next visit shows محترفة settled, never the upgrade again.
  await watchBadge(page, account);
  await visitAccount();
  await page.waitForTimeout(1000);
  assertSettled(await stopWatching(page), "the visit after the upgrade");
  assert.equal((await read(page, account)).symbol, "wreath");

  // A drop (rolling window) is quiet and explained in «رتبتي»; climbing back is not a new upgrade.
  fixture.points = 900;
  await refresh();
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); assert.notEqual((await read(page, account)).phase, "upgrade", "a drop never celebrates"); }
  await page.getByRole("button", { name: "رتبتك متألقة، عرض التفاصيل", exact: true }).click();
  await page.getByText(/تُحسب رتبتك من نقاط الإنجاز خلال آخر 30 يوماً/).waitFor();
  await snap("07-my-rank-drop");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await heading("رتبتي").waitFor({ state: "hidden" });
  fixture.points = 1600;
  await refresh();
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); assert.notEqual((await read(page, account)).phase, "upgrade", "back to a rank already celebrated: quiet"); }

  // The club: its first appearance in the session plays in the hero; the level card in «مستواي» stays quiet (one place
  // per visit). A tap mid-scene closes the scene at once and opens «رتبتي» at once.
  await button("NatureCare Plus").click();
  await waitPhase(page, "rank-badge-hero", "entrance", 6000);
  assert.equal((await read(page, "rank-badge-hero")).symbol, "wreath");
  if (!reduced) {
    // The usual screenshot helper waits 800 ms, which can let this entrance finish before the tap reaches the badge.
    const { ms: midDelay, phase: midPhase } = await sheetDelay(page, () => page.locator(sel("rank-badge-hero")).getByRole("button").click());
    assert.equal(midPhase, "entrance", "the test tapped the badge while its entrance was still playing");
    assert.ok(midDelay < restDelay, `a tap mid-scene opens «رتبتي» at once (${midDelay} ms), sooner than a tap at rest (${restDelay} ms)`);
    console.log(`Rank review (${tag}): «رتبتي» opens ${restDelay} ms after a tap at rest, ${midDelay} ms after a tap mid-scene.`);
    await waitPhase(page, "rank-badge-hero", "rest", 700);
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await heading("رتبتي").waitFor({ state: "hidden" });
  }
  await waitPhase(page, "rank-badge-hero", "rest", 3000);
  await snap("09-club-hero");
  await noHorizontalOverflow(page, "club");
  await tab("مستواي").click();
  await page.locator(sel("rank-badge-level")).waitFor();
  await page.waitForTimeout(900);
  const level = await read(page, "rank-badge-level");
  assert.equal(level.plays, 0, "the badge shown twice plays in one place only");
  assert.equal(level.symbol, "wreath");
  await page.locator(sel("rank-badge-level")).scrollIntoViewIfNeeded();
  await snap("10-club-level");
  await page.locator(sel("rank-badge-level")).getByRole("button").click();
  await heading("رتبتي").waitFor();
  await button("مستواي وطريقة الحساب").click();
  await heading("رتبتي").waitFor({ state: "hidden" });
  await page.getByText(/مستواكِ خلال آخر 30 يوماً/).first().waitFor();
  await button("رجوع").click();

  // The club again in the same session («رتبتي» → «مستواي» from «حسابي»): both badges show settled at once.
  await page.locator(sel(account)).getByRole("button").click();
  await heading("رتبتي").waitFor();
  await button("مستواي وطريقة الحساب").click();
  await page.locator(sel("rank-badge-level")).waitFor();
  await watchBadge(page, "rank-badge-level");
  await page.waitForTimeout(1200);
  assertSettled(await stopWatching(page), "the club again in the session");
  assert.equal((await read(page, "rank-badge-level")).plays, 0, "the level card stays settled");
  assert.equal((await read(page, "rank-badge-hero")).plays, 0, "and so does the hero");
  await button("رجوع").click();

  // A fresh app load is a new session: «حسابي» plays again (never the celebrated upgrade); the place is kept while
  // loading; a failure says so and retries.
  fixture.delay = 2500;
  await page.reload();
  if (await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).count()) await login();
  await heading("أهلاً ليلى").waitFor();
  await tab("حسابي").click();
  await page.getByLabel("جارٍ تحميل رتبتك", { exact: true }).waitFor();
  // The badge sits between her name and her team: if its place were not kept, the team line would move. (The balance
  // tiles have their own loading layout, which arrives with the wallet, so they are not part of this comparison.)
  const identity = [["text", name], ["text", "فريق دمشق · دمشق"]];
  const loadingBoxes = await settledBoxes(page, identity);
  await snap("12-account-loading");
  await waitPhase(page, account, "entrance", 6000);
  assert.deepEqual(await boxes(page, identity), loadingBoxes, "the rank arriving moves nothing");
  assert.ok(SCENES.wreath.includes((await read(page, account)).scene), "a new session: the entrance again, never the upgrade");
  await waitPhase(page, account, "rest", 3000);
  fixture.delay = 0;
  // The club's first appearance in this session, straight onto «مستواي»: both badges arrive together and the larger one
  // plays.
  await page.locator(sel(account)).getByRole("button").click();
  await heading("رتبتي").waitFor();
  await button("مستواي وطريقة الحساب").click();
  // Bring the larger badge fully into view before checking its first appearance.
  await page.locator(sel("rank-badge-level")).scrollIntoViewIfNeeded();
  // Reduced motion's short fade can finish while the tab button settles. Verify the
  // completed single appearance rather than requiring a transient animation frame.
  if (!reduced) await waitPhase(page, "rank-badge-level", "entrance", 6000);
  else await page.waitForFunction((s) => Number(document.querySelector(s)?.getAttribute("data-rank-plays")) === 1,
    sel("rank-badge-level"), { timeout: 6000 });
  assert.equal((await read(page, "rank-badge-hero")).plays, 0, "the hero stays quiet while the level card plays");
  if (!reduced) await snap("11-club-level-entrance");
  await waitPhase(page, "rank-badge-level", "rest", 3000);
  await button("رجوع").click();
  fixture.delay = 0;
  fixture.fail = true;
  await page.reload();
  if (await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).count()) await login();
  await heading("أهلاً ليلى").waitFor();
  await tab("حسابي").click();
  await page.getByRole("button", { name: "تعذّر تحميل رتبتك، عرض التفاصيل", exact: true }).click();
  await page.getByText("تعذّر تحميل رتبتك", { exact: true }).waitFor();
  await snap("13-my-rank-failed");
  fixture.fail = false;
  // The page's own banner offers a retry too; this is the one inside «رتبتي».
  await page.getByRole("dialog").getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  await page.getByText("نقاط الإنجاز خلال آخر 30 يوماً", { exact: true }).waitFor({ timeout: 6000 });
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await heading("رتبتي").waitFor({ state: "hidden" });
  await snap("14-account-recovered");
  console.log(`Rank review (${tag}): first appearance, settled later visits, the tap replay, tap mid-scene, upgrade once, drop, club placement, a new session, loading and failure.`);
}

// ---- a paced tour of the badge in the app, for the motion video (RECORD_MOTION=1 RECORD_SCALE=2 RANK_TOUR=…) ----
async function runRankTour({ page, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const badge = (title) => page.getByRole("button", { name: `رتبتك ${title}، عرض التفاصيل`, exact: true });
  const account = "rank-badge-account";
  const pause = (ms) => page.waitForTimeout(ms);
  const club = process.env.RANK_TOUR === "club";
  // The first trusted rank is only recorded: the account tour starts at بداية, the club tour at محترفة.
  fixture.points = club ? 1600 : 0;
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  await pause(900);
  // A later visit in the session: the badge is there, settled at once (the owner's rule).
  const visit = async () => {
    await tab("الرئيسية").click(); await pause(700); await tab("حسابي").click();
    await page.locator(sel(account)).scrollIntoViewIfNeeded(); await pause(1500);
  };
  // A tap: the touch reaction, then «رتبتي» opens and its symbol replays the scene.
  const replay = async (title) => {
    await badge(title).click();
    await heading("رتبتي").waitFor();
    await waitPhase(page, "rank-sheet-badge", "entrance", 3000); await waitPhase(page, "rank-sheet-badge", "rest", 4000); await pause(1100);
    await button("إغلاق").click(); await pause(800);
  };
  const refreshTo = async (points, title) => {
    fixture.points = points;
    await button("تحديث بيانات الحساب والكتالوج").click();
    await pause(700);
    await page.locator(sel(account)).scrollIntoViewIfNeeded();
    await waitPhase(page, account, "upgrade", 6000); await waitPhase(page, account, "rest", 4000);
    await badge(title).waitFor(); await pause(1200);
  };
  if (club) {
    // «حسابي» first (its own first appearance), then the club.
    await tab("حسابي").click();
    await waitPhase(page, account, "entrance", 6000); await waitPhase(page, account, "rest", 4000); await pause(600);
    // The club's first appearance in the session: the hero greets her; «مستواي» shows the larger badge, quiet.
    await button("NatureCare Plus").click();
    await waitPhase(page, "rank-badge-hero", "entrance", 6000); await waitPhase(page, "rank-badge-hero", "rest", 4000); await pause(900);
    await tab("مستواي").click(); await pause(1400);
    // The larger badge: its touch, «رتبتي» replaying the scene, the motion again on request, then «مستواي وطريقة الحساب».
    await page.locator(sel("rank-badge-level")).getByRole("button").click();
    await heading("رتبتي").waitFor();
    await waitPhase(page, "rank-sheet-badge", "entrance", 3000); await waitPhase(page, "rank-sheet-badge", "rest", 4000); await pause(900);
    await button("شاهدي حركة اللقب").click(); await pause(1700);
    await button("مستواي وطريقة الحساب").click(); await pause(1200);
    await button("رجوع").click(); await pause(800);
    // The club again in the session (from «حسابي» straight to «مستواي»): both badges settled at once.
    await page.locator(sel(account)).getByRole("button").click();
    await heading("رتبتي").waitFor(); await pause(1300);
    await button("مستواي وطريقة الحساب").click(); await pause(1700);
    await button("رجوع").click(); await pause(600);
    // The last step: محترفة → سفيرة NatureCare, then a later visit, settled.
    await refreshTo(3100, "سفيرة NatureCare");
    await visit();
    return;
  }
  // «حسابي»: the full entrance on her first visit since the app opened; the next visit shows it settled at once; a tap
  // gives the touch reaction and «رتبتي» replays the scene.
  await tab("حسابي").click();
  await waitPhase(page, account, "entrance", 6000); await waitPhase(page, account, "rest", 4000); await pause(900);
  await visit();
  await replay("بداية");
  // The real upgrades, each once: بداية → متألقة → محترفة; each later visit is settled.
  await refreshTo(600, "متألقة");
  await visit();
  await replay("متألقة");
  await refreshTo(1600, "محترفة");
  await visit();
}

// ---- the review gallery (preview build) ----
async function runGallery(root, out) {
  const { chromium } = require("playwright");
  const http = require("node:http");
  fs.mkdirSync(out, { recursive: true });
  const videos = path.join(out, "video-raw");
  const server = http.createServer((q, r) => {
    let f = path.resolve(root, "." + decodeURIComponent(new URL(q.url, "http://localhost").pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
    const types = { ".js": "application/javascript", ".html": "text/html", ".ttf": "font/ttf", ".png": "image/png" };
    r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  // The window itself is drawn at 2x (390×844 at a device pixel ratio of 2): the screencast of an emulated viewport keeps
  // CSS pixels. Use the headless shell as BROWSER_BINARY; the full browser keeps its window at least 500 wide.
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined,
    args: [...(process.env.BROWSER_ARGS ? JSON.parse(process.env.BROWSER_ARGS) : []), "--force-device-scale-factor=2", "--window-size=390,844"] });
  const ranks = ["بداية", "متألقة", "محترفة", "سفيرة NatureCare"];
  const titles = { firstLeaf: "أول ورقة", dewDrop: "قطرة الندى", breeze: "نسمة البداية", bloom: "التفتح", orbit: "مدار البتلات", awaken: "صحوة الزهرة",
    complete: "الإكليل المكتمل", rhythm: "إيقاع الإتقان", seal: "الختم النباتي", crowning: "تتويج الإنجاز", signature: "توقيع السفيرة", unfolding: "الوسام المتفتح" };
  const symbols = ["twig", "flower", "wreath", "medal"];
  const session = async (file, body) => {
    const context = await browser.newContext({ viewport: null, locale: "ar", recordVideo: { dir: videos, size: { width: 780, height: 1688 } } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("https://*.supabase.co/**", (route) => route.fulfill({ contentType: "application/json", body: "[]", headers: { "access-control-allow-origin": "*" } }));
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.getByRole("button", { name: "معرض اللقب الحي", exact: true }).click();
    await page.getByTestId("rank-gallery").waitFor();
    await page.waitForTimeout(700);
    await body(page);
    assert.deepEqual(errors, [], file + ": no runtime errors");
    const video = page.video();
    await context.close();
    await video.saveAs(path.join(out, file + ".webm"));
    await video.delete();
  };
  const radio = (page, name) => page.getByRole("radio", { name, exact: true });
  const pick = async (page, i) => { await radio(page, ranks[i]).click(); await page.waitForTimeout(1700); };
  const playScene = async (page, i, scene) => {
    const before = (await read(page, "gallery-large")).plays;
    await radio(page, titles[scene]).click();
    await waitPhase(page, "gallery-large", "entrance", 1500);
    const now = await read(page, "gallery-large");
    assert.equal(now.scene, scene);
    assert.equal(now.symbol, symbols[i]);
    assert.ok(now.plays > before);
    await waitPhase(page, "gallery-large", "rest", 2200);
    for (const id of ["gallery-compact", "gallery-hero"]) await waitPhase(page, id, "rest", 800);
    await page.waitForTimeout(650);
  };
  const touch = async (page) => {
    const box = await page.getByTestId("gallery-hero").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down(); await page.waitForTimeout(260); await page.mouse.up();
    assert.equal((await read(page, "gallery-hero")).phase, "rest", "a touch is not a scene");
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "لمسة", exact: true }).click();
    await page.waitForTimeout(900);
  };
  try {
    // 1-2: the twelve entrance scenes, three per rank, and the touch reaction of each rank.
    for (const [file, list] of [["rank-scenes-1-twig-flower", [0, 1]], ["rank-scenes-2-wreath-medal", [2, 3]]]) {
      await session(file, async (page) => {
        for (const i of list) {
          await pick(page, i);
          for (const scene of SCENES[symbols[i]]) await playScene(page, i, scene);
          await touch(page);
          await page.screenshot({ path: path.join(out, `gallery-${symbols[i]}.png`) });
        }
      });
    }
    // 3: the three upgrades (twig → flower, flower → wreath, wreath → medal), then reduced motion.
    await session("rank-upgrades-and-reduced-motion", async (page) => {
      for (const i of [1, 2, 3]) {
        await pick(page, i);
        await page.getByRole("button", { name: "ترقية من الرتبة السابقة", exact: true }).click();
        await waitPhase(page, "gallery-large", "upgrade", 1200);
        await page.getByText(`وصلتِ إلى ${ranks[i]}`, { exact: true }).first().waitFor({ timeout: 1800 });
        await page.screenshot({ path: path.join(out, `gallery-upgrade-${symbols[i]}.png`) });
        await waitPhase(page, "gallery-large", "rest", 3200);
        await page.waitForTimeout(900);
      }
      await page.getByRole("button", { name: "تقليل الحركة", exact: true }).click();
      await page.waitForTimeout(500);
      for (const i of [0, 3]) {
        await pick(page, i);
        const scene = SCENES[symbols[i]][1];
        await radio(page, titles[scene]).click();
        await waitPhase(page, "gallery-large", "rest", 600);
        await page.waitForTimeout(800);
      }
      await page.getByRole("button", { name: "ترقية من الرتبة السابقة", exact: true }).click();
      await waitPhase(page, "gallery-large", "upgrade", 1200);
      await page.screenshot({ path: path.join(out, "gallery-reduced-upgrade.png") });
      await waitPhase(page, "gallery-large", "rest", 3200);
      await page.waitForTimeout(600);
      // Night, a long name and larger text on the same badges.
      await page.getByRole("button", { name: "تقليل الحركة", exact: true }).click();
      for (const option of ["الوضع الليلي", "اسم طويل", "نص أكبر"]) {
        await page.getByRole("button", { name: option, exact: true }).click();
        await page.waitForTimeout(1800);
        await noHorizontalOverflow(page, "gallery " + option);
      }
      await page.screenshot({ path: path.join(out, "gallery-night-long-large.png") });
    });
    console.log("Rank gallery: 12 scenes, the touch of each rank, 3 upgrades, reduced motion, night, long name and larger text.");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

module.exports = { createRankFixture, runRankReview, runRankTour, TIERS };

if (require.main === module && process.argv[2] === "gallery") {
  runGallery(path.resolve(process.argv[3] || "out/preview-web"), path.resolve(process.argv[4] || "out/rank-gallery"))
    .catch((error) => { console.error(error); process.exitCode = 1; });
}
