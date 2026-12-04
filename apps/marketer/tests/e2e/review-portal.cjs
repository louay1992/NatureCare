// «نبض Plus» on the web build (owner's brief 1.2, 3 December 2026): the company flower floating over the main tabs with
// «PLUS» above it, against synthetic server answers only.
//  1. It rests at the bottom left and introduces itself once, in one line beside it; a touch on the page answers that.
//  2. It is alive on its own (a scene plays and ends where it started), and quiet with reduced motion.
//  3. A long press lifts it and it follows the pointer; the drop place is kept for the account, across a reload.
//  4. A tap opens Plus: the header is the flower and «PLUS», nothing else; Back closes onto the flower.
//  5. Its two preferences in «تفضيلات NatureCare Plus» («حركة الشعار», «مكان الشعار») wait in the changes bar and apply.
//  6. It hides under the notification centre and shows again after it.
// REVIEW_PORTAL=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=360 VIEWPORT_HEIGHT=640, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
// PORTAL_TOUR=1: no assertions after the theme; records the way into Plus and back out frame by frame (the browser's
// screencast, each frame named by its milliseconds since the tap) into <evidence directory>/tour, for the motion review.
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
  await intro.getByText("هذه مساحتكِ للمكافآت والنمو", { exact: true }).waitFor();
  const start = await settled();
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
  const bubble = await intro.getByRole("button", { name: /^هذه مساحتكِ للمكافآت والنمو/ }).boundingBox();
  assert.ok(bubble.height <= 64, `the introduction is one short line beside the flower (${Math.round(bubble.height)} px high)`);
  assert.ok(bubble.x > start.b.x + start.b.width - 1, "beside the flower, on the side with room");
  await snap("01-intro");
  // A touch on the page answers it (it never waits for her).
  await heading("أهلاً ليلى").click();
  await intro.waitFor({ state: "detached" });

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

  // 2. Alive on its own: within a few seconds of quiet a scene moves it, and it comes back to its place. With reduced
  //    motion it stays still.
  await page.evaluate(() => {
    window.__portal = [];
    const el = document.querySelector('[data-testid="portal-logo"]');
    const tick = () => { const b = el.getBoundingClientRect(); window.__portal.push([Math.round(b.x), Math.round(b.y), getComputedStyle(el).transform]); if (window.__portal.length < 600) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await page.waitForTimeout(reduced ? 6000 : 9000);
  const frames = await page.evaluate(() => window.__portal);
  const transforms = new Set(frames.map((f) => f[2]));
  if (reduced) assert.ok(transforms.size <= 2, `reduced motion: the flower stays still (${transforms.size} poses)`);
  else assert.ok(transforms.size >= 10, `a scene played on its own (${transforms.size} poses over ${frames.length} frames)`);
  const rest = await settled();
  assert.ok(Math.abs(rest.x - start.x) <= 2 && Math.abs(rest.y - start.y) <= 2, `back at its place after the scene (${Math.round(rest.x)},${Math.round(rest.y)} vs ${Math.round(start.x)},${Math.round(start.y)})`);
  await snap("02-home");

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

  // 4. A tap opens Plus: the flower and «PLUS» in the header, nothing else. Tapped in the middle of a hop, the flower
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
  assert.equal(await page.getByText("NatureCare", { exact: true }).count(), 0, "no wordmark beside the flower in the Plus header");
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
  const reset = await settled();
  assert.ok(Math.abs(reset.x - start.x) <= 3 && Math.abs(reset.y - start.y) <= 3, "back at the default place");
  // «ثابتة»: nothing plays on its own.
  await page.evaluate(() => { window.__still = new Set(); const el = document.querySelector('[data-testid="portal-logo"]'); const end = performance.now() + 6000; const tick = () => { window.__still.add(getComputedStyle(el).transform); if (performance.now() < end) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await page.waitForTimeout(6200);
  assert.ok((await page.evaluate(() => window.__still.size)) <= 2, "«ثابتة»: no scene");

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
