// «نبض Plus» on the web build (owner's brief 1.2, 3 December 2026): the company flower floating over the main tabs with
// «PLUS» above it, against synthetic server answers only.
//  1. It rests at the bottom left and introduces itself once, in one line beside it; a touch on the page answers that.
//  2. It is alive on its own (a scene plays and ends where it started), and quiet with reduced motion.
//  3. A long press lifts it and it follows the pointer; the drop place is kept for the account, across a reload.
//     A fling throws it: it bounces, falls, gets up angry, fetches «PLUS» and walks home; a touch catches it.
//  4. A tap opens Plus: the header pairs the flower with «PLUS» above NatureCare; Back closes onto the flower.
//  5. Its two preferences in «تفضيلات NatureCare Plus» («حركة الشعار», «مكان الشعار») wait in the changes bar and apply.
//  6. It hides under the notification centre and shows again after it.
// REVIEW_PORTAL=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
// PORTAL_TOUR=1: no assertions after the theme; records the way into Plus and back out frame by frame (the browser's
// screencast, each frame named by its milliseconds since the tap) into <evidence directory>/tour, for the motion review.
// PORTAL_TOUR=toss: the same for a throw, from the moment it is let go until it is home again, then a throw caught where it
// lies (frames named catch-…), into <evidence directory>/toss, with track.csv (where the flower and «PLUS» were).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

/** Records every frame the browser paints until `stop()`, named by the milliseconds since `mark()`. */
async function screencast(page, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  let zero = null, label = "x";
  const frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (zero === null) return;
    const ms = Math.round(metadata.timestamp * 1000 - zero);
    frames.push(ms);
    fs.writeFileSync(path.join(dir, `${label}-${String(ms).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
  });
  const vp = page.viewportSize();
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, maxWidth: vp.width, maxHeight: vp.height, everyNthFrame: 1 });
  return {
    mark: async (name) => { label = name; zero = await page.evaluate(() => performance.timeOrigin + performance.now()); },
    stop: async () => { await cdp.send("Page.stopScreencast"); return frames; },
  };
}

async function runPortalReview({ page, shot, out }) {
  const w = page.viewportSize().width, h = page.viewportSize().height;
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", process.env.REDUCED_MOTION === "1" ? "reduced" : ""].filter(Boolean).join("-");
  const reduced = process.env.REDUCED_MOTION === "1";
  const snap = (n) => shot(`portal-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const logo = page.getByTestId("portal-logo");
  const intro = page.getByTestId("portal-intro");
  const centre = async () => { const b = await logo.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
  const opacity = () => logo.evaluate((e) => Number(getComputedStyle(e).opacity));
  /** Its place once it has been still for half a second (a scene may be playing when asked). */
  const settled = async () => {
    let last = null, still = 0;
    for (let i = 0; i < 200 && still < 5; i++) {
      const now = await centre();
      still = last && Math.abs(now.x - last.x) < 0.5 && Math.abs(now.y - last.y) < 0.5 && Math.abs(now.b.width - last.b.width) < 0.5 ? still + 1 : 0;
      last = now;
      await page.waitForTimeout(100);
    }
    return last;
  };
  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
  };
  await login();
  await heading("أهلاً ليلى").waitFor();

  // 1. Bottom left, «PLUS» above the flower, and the introduction in one line beside it (never a card over the page).
  await logo.waitFor();
  // The web draws the introduction only with room beside the flower (design/webLayout.ts portalIntro: 360 px and
  // normal text), so it never covers a heading on a narrow browser window; the phones draw it at every width.
  const introRoom = w >= 360;
  if (introRoom) await intro.getByText("هذه مساحتكِ للمكافآت والنمو", { exact: true }).waitFor();
  let start = await settled();
  assert.ok(start.x < w / 2, "the flower starts on the left");
  assert.ok(start.b.width >= 48 && start.b.height >= 48, `a 48 dp target at least (${Math.round(start.b.width)}×${Math.round(start.b.height)})`);
  // «PLUS» is a drawing (no box around it) on an arc round the 44 dp flower, a small gap above its leaves, seated over
  // the head or over its right at 35° or 50° (it changes seat after each scene).
  const word = page.getByTestId("portal-word");
  assert.ok((await word.locator("svg path").count()) >= 1, "«PLUS» is drawn");
  const wb = await word.boundingBox();
  const flowerTop = start.y - 22;
  const dx = wb.x + wb.width / 2 - start.x, dy = wb.y + wb.height / 2 - start.y;
  const seatAngle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  assert.ok([0, 35, 50].some((a) => Math.abs(seatAngle - a) <= 4), `«PLUS» rests on one of its seats (${Math.round(seatAngle)}°)`);
  // Its box turns with its seat, so the gap is measured from its middle (the word is 12 dp high).
  const gap = Math.hypot(dx, dy) - 22 - 6;
  assert.ok(gap >= 2 && gap <= 7, `«PLUS» sits just off the leaves (gap ${Math.round(gap)})`);
  assert.ok(seatAngle > 10 || wb.y + wb.height <= flowerTop + 1, "over the head it stays above the flower");
  if (seatAngle < 10) assert.ok(wb.height >= 11 && wb.height <= 24, `readable at phone size (${Math.round(wb.height)} px high)`);
  if (introRoom) {
    const bubble = await intro.getByRole("button", { name: /^هذه مساحتكِ للمكافآت والنمو/ }).boundingBox();
    assert.ok(bubble.height <= 64, `the introduction is one short line beside the flower (${Math.round(bubble.height)} px high)`);
    // On the Jasmine home the flower stands in the row of shortcuts, so the line goes under the row; elsewhere beside it.
    const under = bubble.y >= start.b.y + start.b.height;
    assert.ok(under || bubble.x > start.b.x + start.b.width - 1, "under the flower's row, or beside it on the side with room");
    for (const name of ["التوصيل", "رصيدي", "إعادة طلب", "بلاس"]) {
      const label = page.getByText(name, { exact: true }).filter({ visible: true }).first();
      if (!(await label.count())) continue;
      // The word and the icon above it, which is what she reads and presses.
      const text = await label.boundingBox(), box = { x: text.x, y: text.y - 48, width: text.width, height: text.height + 48 };
      const apart = box.x + box.width <= bubble.x || bubble.x + bubble.width <= box.x || box.y + box.height <= bubble.y || bubble.y + bubble.height <= box.y;
      assert.ok(apart, `the introduction does not cover «${name}»`);
    }
    await snap("01-intro");
    // A touch on the page answers it (it never waits for her).
    await heading("أهلاً ليلى").click();
    await intro.waitFor({ state: "detached" });
  } else {
    // Below 360 px no line is drawn beside the flower, and the flower is there as usual.
    assert.equal(await intro.count(), 0, "below 360 px the web draws no introduction beside the flower");
    await snap("01-no-intro");
    // Its time still counts (6 s on the web): once it has passed, the introduction is answered and a wider window
    // after a reload does not bring it back.
    await page.waitForTimeout(6500);
    assert.equal(await intro.count(), 0, "the introduction is not drawn later either");
    const reopen = async () => {
      await page.reload();
      if (await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).count()) await login();
      await heading("أهلاً ليلى").waitFor();
      await logo.waitFor();
      await page.waitForTimeout(1000);
      return settled();
    };
    await page.setViewportSize({ width: 390, height: h });
    await reopen();
    assert.equal(await intro.count(), 0, "answered while hidden: a 390 px window does not show the introduction again");
    await page.setViewportSize({ width: w, height: h });
    const again = await reopen();
    assert.ok(Math.abs(again.x - start.x) <= 2 && Math.abs(again.y - start.y) <= 2, `back at ${w} px it rests in its place (${Math.round(again.x)},${Math.round(again.y)})`);
    start = again;
  }

  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
    await tab("الرئيسية").click();
    // Larger text can move the whole row. Independently verify the new seat above
    // its visible label (48 dp slot + 3 gap − 24 centre − 6 flower offset).
    await heading("أهلاً ليلى").waitFor();
    // On a short screen larger text pushes the row under the bottom bar, and the flower leaves with it: scroll to it.
    await page.getByText("بلاس", { exact: true }).evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(400);
    const rested = await settled();
    const label = await page.getByText("بلاس", { exact: true }).boundingBox();
    assert.ok(label && Math.abs(rested.x - label.x - label.width / 2) <= 2 &&
      Math.abs(rested.y - (label.y - 21)) <= 2, "the flower stays in its shortcut after the appearance change");
    start = rested;
  }
  if (process.env.PORTAL_TOUR === "1") {
    if (await intro.count()) { await heading("أهلاً ليلى").click(); await intro.waitFor({ state: "detached" }); }
    await settled();
    const rec = await screencast(page, path.join(out, "tour"));
    await rec.mark("open");
    await logo.click();
    await page.getByTestId("plus-mark").waitFor();
    await page.waitForTimeout(1200);
    await rec.mark("close");
    await button("رجوع").click();
    await page.getByTestId("plus-mark").waitFor({ state: "detached" });
    await page.waitForTimeout(1000);
    console.log("tour frames:", (await rec.stop()).length);
    return;
  }

  if (process.env.PORTAL_TOUR === "toss") {
    // A throw, frame by frame from the moment it is let go, for the motion review: a long press, a flick up and to the
    // right, then the whole story until it rests at home again.
    if (await intro.count()) { await heading("أهلاً ليلى").click(); await intro.waitFor({ state: "detached" }); }
    const from = await settled();
    const rec = await screencast(page, path.join(out, "toss"));
    await page.evaluate(() => {
      window.__track = [];
      const f = document.querySelector('[data-testid="portal-logo"]'), wd = document.querySelector('[data-testid="portal-word"]');
      const tick = () => {
        const a = f.getBoundingClientRect(), b = wd.getBoundingClientRect();
        window.__track.push([performance.timeOrigin + performance.now(), a.x + a.width / 2, a.y + a.height / 2, a.width, a.height, b.x + b.width / 2, b.y + b.height / 2]);
        if (window.__track.length < 1600) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.waitForTimeout(520);
    await rec.mark("toss");
    const zero = await page.evaluate(() => performance.timeOrigin + performance.now());
    for (let i = 1; i <= 6; i++) { await page.mouse.move(from.x + 22 * i, from.y - 15 * i); await page.waitForTimeout(8); }
    await page.mouse.up();
    await page.waitForTimeout(11000);
    // Then a catch: thrown again, held where it lies, «PLUS» flies back to it, and let go it walks home.
    const home = await settled();
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.waitForTimeout(520);
    await rec.mark("catch");
    const catchAt = await page.evaluate(() => performance.timeOrigin + performance.now());
    for (let i = 1; i <= 6; i++) { await page.mouse.move(home.x + 22 * i, home.y - 15 * i); await page.waitForTimeout(8); }
    await page.mouse.up();
    await page.waitForTimeout(1500);
    const lying = await centre();
    await page.mouse.move(lying.x, lying.y);
    await page.mouse.down();
    await page.waitForTimeout(800);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    console.log("toss frames:", (await rec.stop()).length, "catch from", Math.round(catchAt - zero), "ms");
    // Where the flower and «PLUS» were at each painted frame (centres and the flower's box, in px), beside the frames.
    const track = await page.evaluate(() => window.__track);
    fs.writeFileSync(path.join(out, "toss", "track.csv"), ["ms,flower_x,flower_y,flower_w,flower_h,word_x,word_y",
      ...track.filter((r) => r[0] >= zero).map((r) => [Math.round(r[0] - zero), ...r.slice(1).map((v) => v.toFixed(1))].join(","))].join("\n"));
    return;
  }

  // 2. Alive on its own: within a few seconds of quiet a scene moves it, and it comes back to its place. With reduced
  //    motion it stays still.
  await page.evaluate(() => {
    window.__portal = [];
    const began = performance.now();
    const el = document.querySelector('[data-testid="portal-logo"]');
    const tick = () => { const b = el.getBoundingClientRect(); window.__portal.push([Math.round(b.x), Math.round(b.y), getComputedStyle(el).transform]); if (performance.now() - began < 12100) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  // Observe at least one full 10 s idle interval, including high refresh displays.
  await page.waitForTimeout(12200);
  const frames = await page.evaluate(() => window.__portal);
  const transforms = new Set(frames.map((f) => f[2]));
  if (reduced) assert.ok(transforms.size <= 2, `reduced motion: the flower stays still (${transforms.size} poses)`);
  else assert.ok(transforms.size >= 10, `a scene played on its own (${transforms.size} poses over ${frames.length} frames)`);
  const rest = await settled();
  assert.ok(Math.abs(rest.x - start.x) <= 2 && Math.abs(rest.y - start.y) <= 2, `back at its place after the scene (${Math.round(rest.x)},${Math.round(rest.y)} vs ${Math.round(start.x)},${Math.round(start.y)})`);
  await snap("02-home");

  // 2a. A scene asked for while another plays takes over at once (a second tap in the preview's scene gallery, or a
  //     scene asked for just as one starts on its own): the first stops and the second lifts the flower.
  if (!reduced) {
    await settled();
    await page.evaluate(() => window.__ncPortalScene("greet.nod"));
    await page.waitForTimeout(150);
    await page.evaluate(() => window.__ncPortalScene("flip.somersault"));
    await page.waitForTimeout(330);
    const over = await centre();
    assert.ok(over.y < start.y - 20, `the second scene took over (${Math.round(start.y - over.y)} dp up)`);
    const back = await settled();
    assert.ok(Math.abs(back.x - start.x) <= 2 && Math.abs(back.y - start.y) <= 2, "back at its place after the second scene");
  }

  // 2b. Her hand comes first: in the middle of a somersault a touch stops it where it is and the flower stays under the
  //     pointer; let go without a drag, it returns to its kept place.
  if (!reduced) {
    await page.evaluate(() => window.__ncPortalScene("flip.somersault"));
    await page.waitForTimeout(330);
    const mid = await centre();
    assert.ok(mid.y < start.y - 20, `mid-air (${Math.round(start.y - mid.y)} dp up)`);
    await page.mouse.move(mid.x, mid.y);
    await page.mouse.down();
    await page.waitForTimeout(200);
    const caught = await centre();
    assert.ok(Math.hypot(caught.x - mid.x, caught.y - mid.y) < 12, `caught where it was (${Math.round(caught.x)},${Math.round(caught.y)} vs ${Math.round(mid.x)},${Math.round(mid.y)})`);
    await snap("02b-caught");
    await page.waitForTimeout(400);
    await page.mouse.up();
    const home = await settled();
    assert.ok(Math.abs(home.x - start.x) <= 2 && Math.abs(home.y - start.y) <= 2, "back to its place after a hold without a drag");
  }

  // 3. A long press lifts it; it follows the pointer and stays where it is dropped, across a reload.
  // Picked up at rest (a scene may start any moment: the press folds it into the place, so the flower stays under the
  // pointer either way).
  const grab = await settled();
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.waitForTimeout(520);
  const target = { x: w - 60, y: Math.round(h * 0.45) };
  for (let i = 1; i <= 14; i++) await page.mouse.move(grab.x + ((target.x - grab.x) * i) / 14, grab.y + ((target.y - grab.y) * i) / 14);
  await page.waitForTimeout(120);
  const held = await centre();
  assert.ok(Math.abs(held.x - target.x) < 30 && Math.abs(held.y - target.y) < 30, `it follows the pointer (${Math.round(held.x)},${Math.round(held.y)})`);
  await snap("03-dragging");
  await page.mouse.up();
  const dropped = await settled();
  assert.ok(dropped.x > w / 2, "dropped on the right");
  await snap("04-dropped");
  await page.reload();
  if (await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).count()) await login();
  await heading("أهلاً ليلى").waitFor();
  await logo.waitFor();
  const kept = await settled();
  assert.ok(Math.abs(kept.x - dropped.x) <= 3 && Math.abs(kept.y - dropped.y) <= 3, `its place is kept for her (${Math.round(kept.x)},${Math.round(kept.y)})`);
  assert.equal(await intro.count(), 0, "the introduction, answered, does not come back");

  // 3b. A throw (owner, 6 December 2026): a long press, a quick fling, let go. The flower flies off, bounces off the edges
  //     and falls; «PLUS» flies on its own, further; the flower gets up, crosses to the word, picks it up and walks back to
  //     its kept place with the word on its seat. A touch on the fallen flower catches it. With reduced motion a fling is
  //     only a drag.
  const record = () => page.evaluate(() => {
    window.__toss = [];
    const f = document.querySelector('[data-testid="portal-logo"]'), wd = document.querySelector('[data-testid="portal-word"]');
    const t0 = performance.now();
    const cue = (id) => { const el = document.querySelector(`[data-testid="${id}"]`); return el ? Number(getComputedStyle(el).opacity) : 0; };
    const tick = () => {
      const a = f.getBoundingClientRect(), b = wd.getBoundingClientRect();
      window.__toss.push([performance.now() - t0, a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2, Number(getComputedStyle(f).opacity),
        cue("portal-star-0"), cue("portal-vein")]);
      if (!window.__tossStop) requestAnimationFrame(tick);
    };
    window.__tossStop = false;
    requestAnimationFrame(tick);
  });
  const recorded = () => page.evaluate(() => { window.__tossStop = true; return window.__toss; });
  /** Use the browser input clock for a six-frame flick. Waiting for one round trip
   * per frame plus a sleep can accidentally simulate a slow drag on a busy runner.
   * The hold, trajectory, release point, velocity threshold and all visual checks stay real. */
  const fling = async (from, dx, dy, steps = 6) => {
    await page.mouse.move(from.x, from.y);
    const input = await page.context().newCDPSession(page);
    const send = (type, i, ms) => input.send("Input.dispatchMouseEvent", {
      type, x: from.x + dx * i, y: from.y + dy * i, button: "left",
      buttons: type === "mouseReleased" ? 0 : 1, clickCount: type === "mouseMoved" ? 0 : 1, timestamp: ms / 1000,
    });
    try {
      await send("mousePressed", 0, Date.now());
      await page.waitForTimeout(520);
      const start = Date.now();
      for (let i = 1; i <= steps; i++) {
        const at = start + (i - 1) * 16;
        if (at > Date.now()) await page.waitForTimeout(at - Date.now());
        await send("mouseMoved", i, at);
      }
      await send("mouseReleased", steps, start + (steps - 1) * 16 + 4);
    } finally { await input.detach(); }
  };
  /** «PLUS» on one of its seats over the flower at `at` (the checks of step 1; held, the flower is lifted and a little
   *  larger, so the word rides a few dp further out). */
  const seated = async (at, held = false) => {
    const b = await word.boundingBox();
    const ox = b.x + b.width / 2 - at.x, oy = b.y + b.height / 2 - at.y;
    const angle = (Math.atan2(ox, -oy) * 180) / Math.PI, off = Math.hypot(ox, oy) - 22 - 6;
    return { ok: [0, 35, 50].some((a) => Math.abs(angle - a) <= 4) && off >= 2 && off <= (held ? 12 : 7), angle: Math.round(angle), off: Math.round(off) };
  };
  /** Waits (up to 15 s) until it has rested at `at` for half a second: a throw has still moments of its own. */
  const restsAt = async (at) => {
    let now = await centre();
    for (let i = 0, still = 0; i < 150 && still < 5; i++) {
      await page.waitForTimeout(100);
      now = await centre();
      still = Math.abs(now.x - at.x) <= 2 && Math.abs(now.y - at.y) <= 2 ? still + 1 : 0;
    }
    return now;
  };
  const tossFrom = await settled();
  await record();
  await fling(tossFrom, -24, -13);
  if (!reduced) {
    await page.waitForTimeout(1300);
    await snap("07-toss-fallen");
    await page.waitForTimeout(1900);
    await snap("08-toss-angry");
    await page.waitForTimeout(1900);
    await snap("09-toss-carrying");
    const back = await restsAt(tossFrom);
    const seen = await recorded();
    const out = seen.filter(([, fx, fy, wx, wy]) => fx < 0 || fx > w || fy < 0 || fy > h || wx < 0 || wx > w || wy < 0 || wy > h);
    assert.equal(out.length, 0, `the flower and «PLUS» stay on the screen (${out.slice(0, 4).map((r) => r.map(Math.round).join(",")).join(" ")})`);
    const away = Math.max(...seen.map(([, fx, fy]) => Math.hypot(fx - tossFrom.x, fy - tossFrom.y)));
    assert.ok(away > 120, `the flower is thrown away from its place (${Math.round(away)} px)`);
    const apart = Math.max(...seen.map(([, fx, fy, wx, wy]) => Math.hypot(wx - fx, wy - fy)));
    assert.ok(apart > 60, `«PLUS» lands apart from the flower (${Math.round(apart)} px)`);
    assert.ok(seen.every(([, , , , , o]) => o > 0.9), "it stays in sight the whole time");
    // Dazed, stars circle over it; angry, the vein throbs over its head (each one lit for a while, not a single frame).
    const lit = (k) => seen.filter((r) => r[k] > 0.5).length;
    assert.ok(lit(6) >= 15, `the daze stars show (${lit(6)} frames)`);
    assert.ok(lit(7) >= 15, `the anger vein shows (${lit(7)} frames)`);
    assert.equal(seen.at(-1)[6] + seen.at(-1)[7], 0, "and both are gone once it is home");
    const story = seen.findLast(([, fx, fy]) => Math.hypot(fx - tossFrom.x, fy - tossFrom.y) > 2);
    assert.ok(story && story[0] > 4000 && story[0] < 12000, `the whole story takes a few seconds (${story && Math.round(story[0])} ms)`);
    assert.ok(Math.abs(back.x - tossFrom.x) <= 2 && Math.abs(back.y - tossFrom.y) <= 2, `back at its kept place (${Math.round(back.x)},${Math.round(back.y)} vs ${Math.round(tossFrom.x)},${Math.round(tossFrom.y)})`);
    const seat = await seated(back);
    assert.ok(seat.ok, `with «PLUS» back on its seat (${seat.angle}°, gap ${seat.off})`);
    await snap("10-toss-home");

    // Caught on the ground: it stays under the pointer, «PLUS» flies back onto it, and let go it goes home (her place
    // unchanged, even if her finger wobbled).
    await record();
    await fling(back, 26, -9);
    await page.waitForTimeout(1500);
    const lying = await settled();
    assert.ok(Math.hypot(lying.x - back.x, lying.y - back.y) > 40, `fallen away from its place (${Math.round(lying.x)},${Math.round(lying.y)})`);
    await page.mouse.move(lying.x, lying.y);
    await page.mouse.down();
    await page.waitForTimeout(700);
    const held = await centre();
    assert.ok(Math.hypot(held.x - lying.x, held.y - lying.y) < 14, `caught where it lay (${Math.round(held.x)},${Math.round(held.y)})`);
    const recalled = await seated(held, true);
    assert.ok(recalled.ok, `«PLUS» is back on it at once (${recalled.angle}°, gap ${recalled.off})`);
    await snap("11-toss-caught");
    // A finger that catches it wobbles a little: under the press slop that is still a catch, never a drag to a new place.
    await page.mouse.move(lying.x + 4, lying.y - 3);
    await page.mouse.move(lying.x + 6, lying.y - 2);
    await page.mouse.up();
    const after = await restsAt(back);
    await recorded();
    assert.ok(Math.abs(after.x - back.x) <= 2 && Math.abs(after.y - back.y) <= 2, `let go, it returns to its kept place (${Math.round(after.x)},${Math.round(after.y)})`);
  } else {
    const dropped2 = await settled();
    const seen = await recorded();
    const apart = Math.max(...seen.map(([, fx, fy, wx, wy]) => Math.hypot(wx - fx, wy - fy)));
    assert.ok(apart < 45, `reduced motion: «PLUS» never leaves the flower (${Math.round(apart)} px)`);
    assert.ok(Math.hypot(dropped2.x - (tossFrom.x - 144), dropped2.y - (tossFrom.y - 78)) < 30, `reduced motion: a fling only moves it (${Math.round(dropped2.x)},${Math.round(dropped2.y)})`);
  }

  // 4. A tap opens Plus: the flower and stacked wordmark in the header. Tapped in the middle of a hop, the flower
  //    stays exactly where it was tapped until the flight covers it (it never jumps home first).
  if (!reduced) {
    await page.evaluate(() => window.__ncPortalScene("hop.single"));
    await page.waitForTimeout(300);
    const air = await centre();
    assert.ok(air.y < kept.y - 15, `in the air when tapped (${Math.round(kept.y - air.y)} dp up)`);
    await page.evaluate(() => {
      window.__open = [];
      const el = document.querySelector('[data-testid="portal-logo"]');
      const end = performance.now() + 500;
      const tick = () => {
        const b = el.getBoundingClientRect();
        window.__open.push([b.x + b.width / 2, b.y + b.height / 2, Number(getComputedStyle(el).opacity)]);
        if (performance.now() < end) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.mouse.click(air.x, air.y);
    await page.waitForTimeout(520);
    const seen = await page.evaluate(() => window.__open);
    const jumped = seen.filter(([x, y, o]) => o > 0.05 && Math.hypot(x - air.x, y - air.y) > 16);
    assert.equal(jumped.length, 0, `while visible it stays where it was tapped (${jumped.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(" ")})`);
    assert.ok(seen.some(([, , o]) => o <= 0.05), "and the flight takes it over");
  } else await logo.click();
  await page.getByTestId("plus-mark").waitFor();
  await page.waitForTimeout(900);
  assert.ok((await page.getByTestId("plus-word").locator("svg path").count()) >= 1, "the header's «PLUS» is the same drawing");
  const company = page.getByTestId("plus-mark").getByText("NatureCare", { exact: true });
  assert.equal(await company.count(), 1, "one company name beside the lotus");
  const nameBox = await company.boundingBox();
  const plusBox = await page.getByTestId("plus-capitals").boundingBox();
  assert.ok(nameBox && plusBox && nameBox.width > 0 && plusBox.width > 0 &&
    plusBox.y + plusBox.height <= nameBox.y + 1 &&
    Math.abs(plusBox.x + plusBox.width / 2 - nameBox.x - nameBox.width / 2) <= 1,
  "the visible PLUS capitals are centred above NatureCare");
  assert.equal(await heading("NatureCare Plus").count(), 1, "the mark is the screen's one title");
  await snap("05-plus");

  // 5. Its preferences: «ثابتة» and the default place wait in the changes bar, then apply together.
  await tab("مستواي").click();
  await button("تفضيلات NatureCare Plus").click();
  await page.getByText("شعار Plus العائم", { exact: true }).waitFor();
  await page.getByRole("radio", { name: "ثابتة", exact: true }).click();
  await page.getByRole("radio", { name: "الموضع الافتراضي", exact: true }).click();
  await page.getByTestId("changes-bar").getByText("تغييران", { exact: true }).waitFor();
  await snap("06-preferences");
  await button("مراجعة التغييرات").click();
  await button("اعتماد التفضيلات").click();
  await heading("تفضيلات NatureCare Plus").waitFor({ state: "hidden" });
  await button("رجوع").click();
  await page.getByTestId("plus-mark").waitFor({ state: "detached" });
  // The default place is the seat above its word, wherever the home has been scrolled to.
  const seatWord = page.getByText("بلاس", { exact: true });
  await seatWord.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(400);
  const reset = await settled(), seat = await seatWord.boundingBox();
  assert.ok(seat && Math.abs(reset.x - seat.x - seat.width / 2) <= 3 && Math.abs(reset.y - (seat.y - 21)) <= 3, "back at the default place");
  // «ثابتة»: nothing plays on its own.
  await page.evaluate(() => { window.__still = new Set(); const el = document.querySelector('[data-testid="portal-logo"]'); const end = performance.now() + 6000; const tick = () => { window.__still.add(getComputedStyle(el).transform); if (performance.now() < end) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await page.waitForTimeout(6200);
  assert.ok((await page.evaluate(() => window.__still.size)) <= 2, "«ثابتة»: no scene");
  // «ثابتة»: a fling only moves it (no throw: no story, it stays where it is let go; «PLUS» trails on its spring as in
  // any drag).
  const stillFrom = await settled();
  await record();
  await fling(stillFrom, 24, -13);
  const stillTo = await settled();
  const stillSeen = await recorded();
  assert.ok(stillSeen.every((r) => r[6] === 0 && r[7] === 0), "«ثابتة»: no throw (no stars, no vein)");
  assert.ok(Math.hypot(stillTo.x - (stillFrom.x + 144), stillTo.y - (stillFrom.y - 78)) < 30, `«ثابتة»: a fling only moves it (${Math.round(stillTo.x)},${Math.round(stillTo.y)})`);

  // 6. Hidden under the notification centre, back after it.
  assert.ok((await opacity()) > 0.9, "shown on «الرئيسية»");
  await page.getByRole("button", { name: /^الإشعارات/ }).click();
  await heading("الإشعارات").waitFor();
  await page.waitForTimeout(400);
  assert.ok((await opacity()) < 0.05, "hidden under the notification centre");
  await button("إغلاق مركز الإشعارات").click();
  await heading("الإشعارات").waitFor({ state: "hidden" });
  await page.waitForTimeout(500);
  assert.ok((await opacity()) > 0.9, "shown again after it");
  console.log("portal-review: passed at", tag, `(${w}×${h})`);
}

module.exports = { runPortalReview };
