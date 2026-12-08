// «أزهر مستوى جديد»: the level celebration of 2 December 2026, against synthetic server answers only.
//  1. A first visit remembers the tier she holds (no popup for the starting point).
//  2. A real tier up (480 → 520 points, a server crossing in `tier_up`): entering the club on «المتجر» switches to
//     «مستواي», the garden blooms in place, then the popup: the tier, its benefits, the next tier, «شاركي إنجازك» and
//     «متابعة». The plant replays inside it (its stage reaches the open flower, holds, then starts again from the seed):
//     it enters hidden on the seed, never on the open flower, and never leaves the hero between replays.
//  3. «شاركي إنجازك» hands the browser's share a PNG card (saved as evidence); the popup stays. No replay starts while
//     the share is open; back from it, the replay cut short starts again from the seed.
//  4. Never again for that tier: a revisit, «مستواي» itself and a reload.
//  5. A tier push's link for a tier already celebrated lands on «مستواي» with no popup, and the address is cleaned.
//  6. A push's link for a new tier opens the club on «مستواي» and celebrates it (closed with Escape, the web's Back).
//  7. A push arriving while the club is open (the link's popstate): «مستواي», the newest programme, the top tier.
// REVIEW_CELEBRATION=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const TIERS = [
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "خصم 5% على طلباتكِ الشخصية، وأولوية في توصيل طلبات زبوناتكِ خلال المواسم والعروض الكبيرة" },
  { id: 3, title: "محترفة", threshold: 1500, benefits: "هدية شهرية من منتجات NatureCare" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];

function createCelebrationFixture() {
  const state = { points: 480, tierUp: null, garden: "show", reads: 0 };
  state.club = () => ({
    club_schema: 1, club_admin_schema: 1, voucher_schema: 1, available: 210, expected: 0, reserved: 0, expiring: 0, debt: 0, level_days: 30,
    level_points: state.points, tier_up: state.tierUp,
    preferences: { target_reward: null, account_target: false, garden: state.garden, expiry_reminders: true, remind_days: 7 }, favourites: [], target: null,
    tiers: TIERS,
    rewards: [{ id: "comb", sort_order: 10, badge: null, name: "مشط خشبي", description: "هدية للعناية", kind: "gift", category: "product", points: 90, cash: 0, quantity: 10 }],
    goals: [], vouchers: [], voucher_orders: [], point_adjustments: [],
    lots: [{ order_id: "o-120", order_no: 120, earned: 40, remaining: 40, earned_at: hoursAgo(1), expires_at: hoursAgo(-24 * 200) }],
    claims: [],
  });
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name !== "marketer_club_refresh" && name !== "marketer_programme") return false;
    state.reads++;
    j(state.club());
    return true;
  };
  return state;
}

async function runCelebrationReview({ page, shot, fixture, out }) {
  const { width: w, height: h } = page.viewportSize();
  const reduced = process.env.REDUCED_MOTION === "1";
  const tag = [`${w}x${h}`, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", reduced ? "still" : ""]
    .filter(Boolean).join("-");
  const snap = (n) => shot(`celebration-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const celebration = page.getByTestId("tier-celebration");
  const base = new URL(page.url()).origin;

  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
  };
  // After a reload the session may still be there; sign in only when asked.
  const arrive = async (where) => {
    const phone = page.getByRole("textbox", { name: "رقم الموبايل", exact: true });
    await Promise.race([phone.waitFor({ timeout: 20000 }), where.waitFor({ timeout: 20000 })]);
    if (await phone.isVisible().catch(() => false)) await login();
    await where.waitFor({ timeout: 20000 });
  };
  const openClub = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await page.getByLabel("رصيدكِ 210 نقطة متاحة", { exact: true }).waitFor({ timeout: 15000 });
  };
  const back = async () => {
    await button("رجوع").click();
    await tab("حسابي").waitFor();
  };
  const selected = async (name) => (await tab(name).getAttribute("aria-selected")) === "true";
  const noPopupFor = async (ms, why) => {
    await page.waitForTimeout(ms);
    assert.equal(await celebration.count(), 0, why);
  };
  // The stage of the plant inside the popup over time (0 seed … 5 open flower) and the replay count.
  const watchPlant = (ms) => page.evaluate(async (ms) => {
    const seen = [];
    const end = performance.now() + ms;
    while (performance.now() < end) {
      const el = document.querySelector('[data-testid="tier-celebration"] [data-stage]');
      if (el) seen.push({ t: Math.round(performance.now()), stage: Number(el.dataset.stage), cycle: Number(el.dataset.cycle) });
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    return seen;
  }, ms);
  const expectPopup = async (tier, next) => {
    await celebration.waitFor({ timeout: 15000 });
    assert.equal(await dialog.count(), 1, "one dialog");
    await celebration.getByText("أزهر مستوى جديد", { exact: true }).waitFor();
    await celebration.getByRole("heading", { name: tier.title, exact: true }).waitFor();
    if (tier.benefits) {
      // What the tier brings is read in full, at 360 px and with the larger text size too (never clipped to «…»).
      const body = celebration.getByText(tier.benefits, { exact: true });
      await body.waitFor();
      // A clamped line hides at least a line of text; Arabic glyphs may overhang the box by a few pixels, which is not.
      const fit = await body.evaluate((el) => ({ hidden: el.scrollHeight - el.clientHeight, line: parseFloat(getComputedStyle(el).lineHeight) || 20 }));
      assert.ok(fit.hidden < fit.line / 2, "the benefits are not cut short " + JSON.stringify(fit));
    }
    await celebration.getByText(next, { exact: true }).waitFor();
    for (const name of ["شاركي إنجازك", "متابعة", "إغلاق"]) assert.equal(await celebration.getByRole("button", { name, exact: true }).count(), 1, name);
    // Inside the screen, nothing clipped sideways.
    const box = await celebration.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= w + 1 && box.y >= 0 && box.y + box.height <= h + 1, `the popup fits ${w}×${h}`);
  };
  const closed = () => celebration.waitFor({ state: "detached", timeout: 5000 });
  // Every frame of the plant inside the popup: its stage, its replay and its own opacity (the ground beneath is apart).
  const recordPlant = () => page.evaluate(() => {
    window.__plant = [];
    window.__plantStop = false;
    const tick = () => {
      const el = document.querySelector('[data-testid="tier-celebration"] [data-stage]');
      if (el) window.__plant.push({ t: performance.now(), stage: Number(el.dataset.stage), cycle: Number(el.dataset.cycle), opacity: Number(getComputedStyle(el).opacity) });
      if (!window.__plantStop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const plantFrames = () => page.evaluate(() => window.__plant);
  const runs = (list) => list.reduce((acc, v) => {
    if (acc.length && acc[acc.length - 1][0] === v) acc[acc.length - 1][1]++;
    else acc.push([v, 1]);
    return acc;
  }, []).map(([v, n]) => `${v}×${n}`).join(" ");
  // One replay's stages, from its seed on (the stage reported may lag the replay's start by a few frames).
  const growth = (frames, cycle) => {
    const stages = frames.filter((f) => f.cycle === cycle).map((f) => f.stage);
    const seed = stages.indexOf(0);
    return { seed, grows: seed >= 0 && stages.slice(seed).every((v, i, a) => i === 0 || v >= a[i - 1]), stages: runs(stages) };
  };

  // Sign in (and the theme or text size under review).
  await login();
  await heading("أهلاً ليلى").waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }

  // 1. First visit at «بداية» (480): the starting tier is never a celebration; the phone remembers it.
  await openClub();
  assert.ok(await selected("المتجر"), "the club opens on «المتجر»");
  await noPopupFor(2500, "no celebration for the tier she starts in");
  assert.ok(await selected("المتجر"), "and stays there");
  await back();

  // 2. A delivery crosses 500: «متألقة», with the server crossing.
  fixture.points = 520;
  fixture.tierUp = { id: 41, tier_id: 2, at: new Date().toISOString() };
  const opened = Date.now();
  await recordPlant();
  await openClub();
  await page.waitForFunction(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((e) => e.getAttribute("aria-label") === "مستواي"), null, { timeout: 5000 });
  await page.getByLabel("التقدم للمستوى التالي", { exact: true }).first().waitFor();
  await snap("01-goals-blooming");
  await expectPopup(TIERS[1], "القادم: محترفة · عند 1,500 نقطة");
  const after = Date.now() - opened;
  if (!reduced) assert.ok(after >= 1500, `the popup follows the bloom, not the arrival (${after} ms)`);
  // The haptic and the memory are kept at this moment; the entrance settles.
  await snap("02-popup");
  if (reduced) {
    const still = await watchPlant(3000);
    assert.ok(still.length > 0 && still.every((s) => s.stage === 5), "reduced motion: the open flower, still");
    const frames = await plantFrames();
    assert.ok(frames.length && frames.every((f) => f.opacity >= 0.99 && f.cycle === 0), "reduced motion: shown at once, never dimmed or replayed");
  } else {
    // The replay: seed → open flower (stage 5) → held → back to the seed (the next cycle), while the popup is open.
    const seen = await watchPlant(10000);
    const bloom = seen.findIndex((s) => s.stage === 5);
    assert.ok(bloom >= 0, "the plant opens inside the popup: " + JSON.stringify(seen.map((s) => s.stage)));
    const firstCycle = seen[bloom].cycle;
    const replay = seen.findIndex((s, i) => i > bloom && s.cycle > firstCycle && s.stage < 5);
    assert.ok(replay > bloom, "it replays from the seed after the hold: " + JSON.stringify(seen.map((s) => `${s.cycle}:${s.stage}`)));
    const held = seen.filter((s, i) => i >= bloom && i < replay && s.stage === 5);
    assert.ok(held.length && held[held.length - 1].t - held[0].t >= 1200, "the open flower holds before the replay");
    const again = seen.findIndex((s, i) => i > replay && s.stage === 5);
    assert.ok(again > replay, "and opens again");
    const frames = await plantFrames();
    // It enters hidden, on the seed, and the first replay grows from it (it never opens on the flower and closes it).
    assert.ok(frames.length && frames[0].stage === 0 && frames[0].opacity < 0.05, "the plant enters hidden on the seed: " + JSON.stringify(frames[0]));
    const first = growth(frames, 1);
    assert.ok(first.seed === 0 && first.grows, "the first replay grows from the seed: " + first.stages);
    const cycles = [...new Set(frames.map((f) => f.cycle))].filter((c) => c > 0);
    for (const c of cycles) {
      const g = growth(frames, c);
      assert.ok(g.grows && g.seed <= 5, `replay ${c} grows from the seed: ${g.stages}`);
    }
    // Between replays the plant dims to a floor and the seed comes back there: it is never out of sight.
    const shown = frames.findIndex((f) => f.cycle === 1 && f.opacity >= 0.99);
    const later = frames.slice(Math.max(0, shown));
    const resets = later.filter((f, i) => i > 0 && f.cycle > later[i - 1].cycle).length;
    const dimmest = Math.min(...later.map((f) => f.opacity));
    assert.ok(shown >= 0 && resets >= 1 && dimmest >= 0.1,
      `the plant stays in sight across ${resets} reset(s): the dimmest of ${later.length} frames is ${dimmest.toFixed(3)}`);
    console.log(`celebration-review: replay 1 ${first.stages}; ${resets} reset(s), dimmest frame ${dimmest.toFixed(3)}`);
  }

  // 3. Share: a PNG card through the browser's share; the popup stays. The share stays open longer than a replay.
  const shareFor = reduced ? 400 : 6000;
  await page.evaluate((hold) => {
    window.__shared = [];
    window.__shareEnd = 0;
    navigator.canShare = (data) => !!data?.files?.length;
    navigator.share = async (data) => {
      const read = (f) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(f);
      });
      const files = await Promise.all((data.files || []).map(async (f) => ({ name: f.name, type: f.type, size: f.size, data: await read(f) })));
      window.__shared.push({ title: data.title, text: data.text, files });
      await new Promise((resolve) => setTimeout(resolve, hold));
      window.__shareEnd = performance.now();
    };
  }, shareFor);
  const clicked = await page.evaluate(() => performance.now());
  await celebration.getByRole("button", { name: "شاركي إنجازك", exact: true }).click();
  await page.waitForFunction(() => window.__shared.length === 1, null, { timeout: 15000 });
  const shared = await page.evaluate(() => window.__shared[0]);
  assert.equal(shared.title, "أزهر مستوى متألقة في NatureCare Plus");
  assert.equal(shared.text, "أزهر مستوى متألقة في NatureCare Plus 🌸");
  assert.equal(shared.files.length, 1);
  assert.equal(shared.files[0].type, "image/png");
  assert.equal(shared.files[0].name, "NatureCare-level.png");
  assert.doesNotMatch(JSON.stringify({ title: shared.title, text: shared.text }), /0912345678|210|520|ليلى/, "no balance, points, phone or name in the shared text");
  const card = Buffer.from(shared.files[0].data, "base64");
  assert.equal(card.subarray(1, 4).toString(), "PNG");
  assert.equal(card.readUInt32BE(16), 1080, "the card is 1080 wide");
  assert.equal(card.readUInt32BE(20), 1350, "and 1350 high");
  assert.ok(card.length > 30000, `the card is drawn, not blank (${card.length} bytes)`);
  fs.writeFileSync(path.join(out, `celebration-${tag}-share-card.png`), card);
  await celebration.getByRole("button", { name: "شاركي إنجازك", exact: true }).waitFor();
  assert.equal(await celebration.count(), 1, "the popup stays after sharing");
  if (!reduced) {
    // No replay is spent behind the share; back from it, the replay cut short starts again from the seed.
    const ended = await page.evaluate(() => window.__shareEnd);
    const during = (await plantFrames()).filter((f) => f.t >= clicked + 100 && f.t <= ended);
    assert.ok(during.length > 30 && during.every((f) => f.cycle === during[0].cycle),
      `the replay does not advance while the share is open (${Math.round(ended - clicked)} ms): ${runs(during.map((f) => f.cycle))}`);
    const was = during[0].cycle;
    await page.waitForFunction(([from, end]) => window.__plant.some((f) => f.t > end && f.cycle > from), [was, ended], { timeout: 3000 })
      .catch(() => assert.fail("the replay cut short by the share starts again when she is back (shared at replay " + was + ")"));
    // Evidence of the open flower with its pollen (the replay that starts again, captured as it opens).
    await page.waitForFunction((c) => {
      const replay = window.__plant.filter((f) => f.cycle === c);
      const seed = replay.findIndex((f) => f.stage === 0);
      return seed >= 0 && replay.slice(seed).some((f) => f.stage === 5);
    }, was + 1, { timeout: 8000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, `celebration-${tag}-02b-popup-bloom.png`) });
    const resumed = await plantFrames();
    assert.equal(resumed.find((f) => f.t > ended && f.cycle > was).cycle, was + 1, "one replay starts again");
    const restart = growth(resumed, was + 1);
    assert.ok(restart.grows && restart.seed <= 5, "from the seed: " + restart.stages);
    const dimmest = Math.min(...resumed.filter((f) => f.t >= clicked).map((f) => f.opacity));
    assert.ok(dimmest >= 0.1, `and the plant stays in sight through the share and back (${dimmest.toFixed(3)})`);
    console.log(`celebration-review: share open ${Math.round(ended - clicked)} ms at replay ${was}, ${during.length} frames, no replay started; replay ${was + 1}: ${restart.stages}`);
  }
  await page.evaluate(() => { window.__plantStop = true; });
  // A failed share explains itself in Arabic and offers the picture to save instead («حفظ الصورة»), over the popup.
  await page.evaluate(() => { navigator.share = async () => { throw new Error("share failed"); }; });
  await celebration.getByRole("button", { name: "شاركي إنجازك", exact: true }).click();
  await page.getByText("تعذّر فتح المشاركة، فاحفظي صورة إنجازك وأرسليها بنفسك.", { exact: true }).waitFor({ timeout: 15000 });
  await page.getByTestId("image-save-picture").waitFor();
  await page.waitForTimeout(500);
  await snap("03-share-problem");
  await page.getByTestId("image-save-done").click();
  await page.getByTestId("image-save-picture").waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await celebration.count(), 1, "the popup stays after the save sheet");
  // A cancelled share is silent.
  await page.evaluate(() => { navigator.share = async () => { throw new DOMException("cancelled", "AbortError"); }; });
  await celebration.getByRole("button", { name: "شاركي إنجازك", exact: true }).click();
  await page.waitForTimeout(1200);
  assert.equal(await celebration.getByText("تعذّر تجهيز صورة إنجازك. أعيدي المحاولة بعد لحظة.", { exact: true }).count(), 0, "a cancel is not an error");
  await celebration.getByRole("button", { name: "متابعة", exact: true }).click();
  await closed();
  assert.ok(await selected("مستواي"), "she stays on «مستواي»");

  // 4. Never again for «متألقة»: a revisit, «مستواي», a reload.
  await back();
  await openClub();
  await noPopupFor(1500, "a revisit does not celebrate again");
  assert.ok(await selected("المتجر"), "nothing owed: the club opens on «المتجر»");
  await tab("مستواي").click();
  await noPopupFor(5000, "nor does «مستواي» (the garden shows the tier as reached)");
  await page.reload();
  await arrive(heading("أهلاً ليلى"));
  await openClub();
  await tab("مستواي").click();
  await noPopupFor(5000, "nor a reload");
  await back();

  // 5. The tier push for «متألقة», opened after it was celebrated: «مستواي», no popup, a clean address.
  await page.goto(base + "/?club=goals&celebrate=2&notification=1");
  await arrive(tab("مستواي"));
  await page.waitForFunction(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((e) => e.getAttribute("aria-label") === "مستواي"), null, { timeout: 10000 });
  // The link's parameters leave the address, which then names the screen it opened (src/live/web/routes.ts).
  assert.equal(await page.evaluate(() => location.search), "?s=home/programme", "the push link is cleaned from the address");
  await noPopupFor(5000, "a tier already celebrated is not celebrated again");
  await back();

  // 6. The push for a new tier (1600, «محترفة») opens the club on «مستواي» and celebrates it.
  fixture.points = 1600;
  fixture.tierUp = { id: 42, tier_id: 3, at: new Date().toISOString() };
  await page.goto(base + "/?club=goals&celebrate=3&notification=1");
  await arrive(tab("مستواي"));
  await expectPopup(TIERS[2], "القادم: سفيرة NatureCare · عند 3,000 نقطة");
  await snap("04-popup-from-push");
  await page.keyboard.press("Escape");
  await closed();
  await page.reload();
  await arrive(heading("أهلاً ليلى"));
  await openClub();
  await noPopupFor(4000, "the celebrated push tier is remembered across a reload");

  // 7. A push opened while the club is open (store section): «مستواي», the newest programme, the top tier. (Plus remembers
  //    «مستواي», tapped in step 4, so the store is chosen again first.)
  await tab("المتجر").click();
  assert.ok(await selected("المتجر"));
  fixture.points = 3100;
  fixture.tierUp = { id: 43, tier_id: 4, at: new Date().toISOString() };
  const reads = fixture.reads;
  await page.evaluate(() => {
    history.pushState(history.state, "", "/?club=goals&celebrate=4&notification=1");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForFunction(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((e) => e.getAttribute("aria-label") === "مستواي"), null, { timeout: 5000 });
  await expectPopup(TIERS[3], "وصلتِ إلى أعلى مستوى تقدير");
  assert.ok(fixture.reads > reads, "the open club fetched the newest programme");
  await snap("05-popup-top-tier");
  // The X closes it too.
  await celebration.getByRole("button", { name: "إغلاق", exact: true }).click();
  await closed();
  await noPopupFor(1500, "closed for good");
  console.log("celebration-review: passed at", tag);
}

module.exports = { createCelebrationFixture, runCelebrationReview };
