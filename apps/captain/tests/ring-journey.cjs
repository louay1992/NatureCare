// The ring of a fast order while the app is open (29 December 2026), on the phone of ring-phone.cjs: the card over every page, the answer from
// the card and from the order's own page, what ends an offer without him, and the page that checks and tries the ring.
// Runs with CAPTAIN_RING_ONLY=1 against the local, intercepted fixtures of browser.cjs.
const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = async ({ page, id, out, calls, errors, fixture }) => {
  const ui = (key) => page.getByTestId(key);
  const gone = (key) => ui(key).waitFor({ state: "detached" });
  const offer = (over) => page.evaluate((o) => window.ringPhone.offer(o), over || {});
  const set = (change) => page.evaluate((c) => { Object.assign(window.ringPhone, c); }, change);
  const heard = (...names) => page.evaluate((wanted) => window.ringPhone.calls.filter((c) => wanted.includes(c[0])), names);
  const forget = () => page.evaluate(() => { window.ringPhone.calls.length = 0; });
  const shot = (name) => page.screenshot({ path: path.join(out, `ring-${name}.png`) });
  const box = (key) => ui(key).boundingBox();
  const say = async (title, text) => { const words = await ui("ring-words").innerText(); assert.ok(words.includes(title) && words.includes(text), words); };
  /** He looks before he touches: a card that has just come takes no answer. */
  const touch = async (key) => { await ui(key).waitFor(); await page.waitForTimeout(650); await ui(key).click(); };
  const settled = (value) => page.waitForFunction((v) => window.ringPhone.inside === v, value);

  await ui("dashboard-screen").waitFor();
  await settled(true);
  const home = page.viewportSize();

  // It arrives while he reads another page, stands near the thumb above the bar, and going about the app neither hides nor answers it.
  await offer({ order: id });
  await ui("ring-card").waitFor();
  await say("طلب سريع في المزة", "أجرتك 30,000 ل.س، بدل 15,000");
  await page.waitForTimeout(400);
  const card = await box("ring-card"), bar = await box("tab-home");
  assert.ok(card.y + card.height <= bar.y && card.y > home.height / 2, "the card stands over the bottom bar, in the lower half");
  for (const does of ["accept", "ask"]) assert.ok((await box("ring-" + does)).height >= 48);
  await shot("card");
  for (const tab of ["tab-orders", "tab-account", "tab-home"]) { await ui(tab).click(); assert.equal(await ui("ring-card").count(), 1); }
  assert.deepEqual(await heard("ask", "answer", "carry", "settle", "dismiss"), []);

  // Small, it goes on ringing and counting; a touch brings it back. Pushed outward it becomes small, and never declines.
  await ui("ring-small").click();
  await ui("ring-pill").waitFor(); await gone("ring-card");
  assert.match(await ui("ring-pill").innerText(), /طلب سريع\s*[45]:\d\d/);
  assert.match(await ui("ring-pill").getAttribute("aria-label"), /في المزة ينتظر جوابك/);
  await ui("ring-pill").click();
  await ui("ring-card").waitFor(); await gone("ring-pill"); await page.waitForTimeout(350);
  const push = async (dy) => {
    const at = await box("ring-words"), x = at.x + at.width - 40, y = at.y + 12;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(x, y + (dy * i) / 8);
    await page.mouse.up();
  };
  await push(-90); await page.waitForTimeout(500);
  assert.equal(await ui("ring-card").count(), 1);
  const back = (await box("ring-card")).y;
  assert.ok(Math.abs(back - card.y) < 2, `pulled inward, it comes back to its place: ${back} for ${card.y}`);
  await push(90); await ui("ring-pill").waitFor(); await gone("ring-card");
  assert.deepEqual(await heard("ask", "answer", "dismiss"), []);
  await ui("ring-pill").click(); await ui("ring-card").waitFor(); await page.waitForTimeout(350);

  // Asking to decline is not declining: «رجوع» leaves everything as it was.
  await touch("ring-ask"); await ui("ring-keep").waitFor();
  // He had touched the wrong button and goes for the other one: «نعم، أعتذر» stands there now, and does not take that touch.
  await ui("ring-decline").click(); assert.deepEqual(await heard("answer"), []); assert.equal(await ui("ring-keep").count(), 1);
  await page.waitForTimeout(650);
  await say("تعتذر عن هذا الطلب؟", "ينتقل فوراً إلى غيرك");
  assert.equal(await ui("ring-small").count(), 0);
  await ui("ring-keep").click(); await ui("ring-accept").waitFor();
  assert.deepEqual(await heard("answer"), []);

  // His two touches in a row are one answer, and the orders are read again.
  await page.waitForTimeout(650); await forget(); calls.length = 0;
  await ui("ring-accept").dblclick();
  await ui("ring-card").getByText("يصل قبولك", { exact: true }).waitFor(); await say("طلب سريع في المزة", "أجرتك 30,000 ل.س");
  assert.equal(await ui("ring-accept").count(), 0);
  await ui("ring-open").waitFor(); await say("صار الطلب معك", "انطلق به قبل");
  assert.equal((await heard("answer")).length, 1);
  await page.waitForTimeout(300);
  assert.ok(calls.some((c) => c.path.endsWith("/express_captain")) && calls.some((c) => c.path.endsWith("/working_orders")), "the pages read the order again");
  await touch("ring-open"); await gone("ring-card");
  await page.getByText("تفاصيل الطلب", { exact: true }).first().waitFor();

  // Over a sheet it stands at the top, and the buttons of the sheet stay free.
  await offer({ order: "another" }); await ui("ring-card").waitFor(); await page.waitForTimeout(400);
  assert.ok((await box("ring-card")).y < 40, "at the top over a sheet"); await shot("over-order");
  await touch("ring-ask"); await touch("ring-decline");
  await ui("ring-card").getByText("اعتذرت عنه", { exact: true }).waitFor();
  await gone("ring-card");
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();

  // An offer that comes under his finger, or takes the place of the one he has just answered, is not accepted by that touch.
  for (const order of ["came-now", "came-after"]) {
    await forget(); await offer({ order }); await page.waitForFunction((o) => window.ringPhone.state?.order === o, order);
    await page.waitForTimeout(order === "came-now" ? 250 : 120); await ui("ring-accept").click({ force: true });
    await page.waitForTimeout(200); assert.deepEqual(await heard("answer"), [], order); assert.equal(await ui("ring-accept").count(), 1);
  }
  await page.evaluate(() => window.ringPhone.end("over")); await touch("ring-words"); await gone("ring-card");

  // Its minute of ringing over, it goes small by itself and still waits for him.
  await offer({ rings: 700 }); await ui("ring-card").waitFor(); await ui("ring-pill").waitFor(); await ui("ring-pill").click();
  await ui("ring-accept").waitFor();
  // Withdrawn by the office: it says so, and a touch takes it away.
  await page.evaluate(() => window.ringPhone.end("gone")); await page.waitForTimeout(300);
  await say("سُحب هذا الطلب", "ولا شيء عليك"); assert.equal(await ui("ring-accept").count() + await ui("ring-time").count(), 0);
  await ui("ring-words").click(); await gone("ring-card");
  // The time ran out on the server's own clock.
  await offer({ minutes: 0.03, rings: 5000 }); await ui("ring-card").getByText("انتهى وقت القبول", { exact: true }).waitFor(); await ui("ring-words").click(); await gone("ring-card");

  // Without a network his answer stays his to give again. A reply that was lost is never called a failure: he asks for the result.
  await set({ net: "offline" }); await offer(); await touch("ring-accept");
  await ui("ring-card").getByText("لا يوجد اتصال", { exact: true }).waitFor(); await ui("ring-accept").waitFor();
  await set({ net: "lost" }); await touch("ring-accept");
  await ui("ring-check").waitFor(); await say("النتيجة غير مؤكدة", "فلا تكرره"); assert.equal(await ui("ring-accept").count(), 0); await shot("unknown");
  await touch("ring-check"); await ui("ring-card").getByText("نتحقق الآن", { exact: true }).waitFor(); assert.equal(await ui("ring-check").count(), 0);
  await ui("ring-check").waitFor(); await say("النتيجة غير مؤكدة", "لم يصل ردّ بعد"); await set({ net: "ok" });
  await touch("ring-check"); await touch("ring-later"); await gone("ring-card");

  // With a customer it arrives small, so it never covers the payment. The phone rings all the same.
  await ui("tab-home").click(); await forget();
  await page.getByRole("button", { name: /تم التسليم/ }).first().click(); await page.waitForTimeout(400);
  await offer(); await ui("ring-pill").waitFor(); await page.waitForTimeout(350);
  assert.equal(await ui("ring-card").count(), 0); await shot("with-customer");
  await ui("ring-pill").click(); await ui("ring-card").waitFor(); await ui("ring-small").click(); await ui("ring-pill").waitFor();
  await page.evaluate(() => window.ringPhone.end("held")); await ui("ring-card").waitFor(); await say("توقف هذا الطلب", "اعترض الزبون عليه"); await ui("ring-words").click(); await gone("ring-card");
  fixture.offer(true); await page.reload(); await ui("dashboard-screen").waitFor(); await settled(true);

  // The list of offers has its own buttons: no card over it. The phone is silent with his touch, and rings on when his answer was refused.
  await offer({ order: fixture.order });
  await ui("ring-card").waitFor(); await ui("ring-small").click();
  await page.getByRole("button", { name: /عروض بانتظار قبولك/ }).first().click();
  await ui("rapid-offers").waitFor(); await gone("ring-pill"); await settled("shows"); assert.equal(await ui("ring-card").count(), 0); await shot("offers");
  await forget(); fixture.refuse(true);
  await ui("rapid-offers").getByRole("button", { name: "أقبل الطلب السريع", exact: true }).first().click();
  await ui("rapid-offers").getByText("انتهى وقت القبول", { exact: false }).first().waitFor();
  assert.deepEqual((await heard("carry", "settle")).map((c) => c.slice(0, 3)), [["carry", fixture.order, true], ["carry", fixture.order, false]]);
  await forget(); fixture.refuse(false);
  await ui("rapid-offers").getByRole("button", { name: "أقبل الطلب السريع", exact: true }).first().click();
  await page.waitForFunction(() => window.ringPhone.calls.some((c) => c[0] === "dismiss"));
  assert.deepEqual((await heard("carry", "settle")).map((c) => c.slice(0, 3)), [["carry", fixture.order, true], ["settle", fixture.order, "accepted"]]);

  // The page of the order, where the card leads him to read it first: his answer stands there, counted and timed as everywhere in the app,
  // and nothing on it calls a fast order an ordinary one.
  fixture.offer(true, id); await page.reload(); await ui("dashboard-screen").waitFor(); await settled(true);
  await offer({ order: id }); await ui("ring-card").waitFor(); await ui("ring-words").click();
  const read = ui("express-captain").filter({ hasText: "بانتظار قبولك" });
  await read.getByRole("button", { name: "أقبل الطلب السريع", exact: true }).waitFor(); await gone("ring-card");
  const terms = await read.innerText();
  assert.ok(terms.includes("المزة · قطعتان"), terms); assert.match(terms, /القبول حتى \d{1,2}:\d\d/); assert.doesNotMatch(terms, /[٠-٩]/);
  assert.equal(await ui("order-way").innerText(), "سريع"); await shot("order");
  // Another offer over this page, which fills the screen: above the page's own buttons, so its title and its amount stay free.
  await offer({ order: "another" }); await ui("ring-card").waitFor(); await page.waitForTimeout(400);
  const foot = await page.getByRole("button", { name: "تغيير الحالة", exact: true }).last().boundingBox(), over = await box("ring-card");
  assert.ok(over.y > home.height / 2 && over.y + over.height <= foot.y, `above the foot of the page: ${JSON.stringify([over, foot])}`); await shot("over-page");
  await ui("ring-small").click(); await ui("ring-pill").waitFor(); await page.waitForTimeout(350);
  const pill = await box("ring-pill"); assert.ok(pill.y + pill.height <= foot.y && pill.y > over.y);
  fixture.offer(false); await page.reload(); await ui("dashboard-screen").waitFor(); await settled(true);

  // The page of the ring: from the settings of the fast orders, everything ready, and a trial that reaches nobody.
  await ui("express-settings").click(); await ui("ring-entry").click(); await ui("ring-ready").waitFor();
  assert.equal(await page.locator('[data-testid^="ring-fix-"]').count(), 0);
  await shot("page"); calls.length = 0; await forget();
  await ui("ring-tone-beat").click(); await ui("ring-loud").click();
  assert.equal(await ui("ring-tone-beat").getAttribute("aria-checked"), "true");
  assert.deepEqual(await heard("choose", "hear"), [["choose", { tone: "beat" }], ["hear", "beat"], ["choose", { loud: false }]]);
  await ui("ring-try").click(); await ui("ring-count").waitFor(); await ui("ring-stop").click(); await ui("ring-try").waitFor();
  await ui("ring-try").click(); await ui("ring-card").waitFor({ timeout: 9000 }); await say("تجربة الرنين", "أقفله لترى الصفحة كاملة");
  await touch("ring-accept"); await ui("ring-card").getByText("وصلك الرنين", { exact: true }).waitFor(); await ui("ring-tried").waitFor();
  assert.ok(!calls.some((c) => /express|native-device/.test(c.path)), "the trial stays on the phone");
  await gone("ring-card");

  // A phone that will not ring says so where he turns the offers on, and leads to what mends it.
  await page.evaluate(() => Object.assign(window.ringPhone.ready, { notices: "off", page: false, free: false, volume: 0.1, hush: true, start: true }));
  await page.getByRole("button", { name: /^رجوع إلى / }).first().click();
  await ui("ring-warning").waitFor(); assert.match(await ui("ring-warning").innerText(), /هاتفك لن يرن/); await ui("ring-warning").click();
  await ui("ring-ready").waitFor(); await ui("ring-row-notices").waitFor();
  assert.ok(await ui("ring-try").isDisabled()); await shot("not-ready");
  assert.equal(await ui("ring-fix-page").getAttribute("aria-label"), "أصلحه: الظهور فوق شاشة القفل");
  await forget(); await ui("ring-fix-volume").click(); await ui("ring-fix-volume").waitFor({ state: "detached" });
  await ui("ring-fix-page").click(); await ui("ring-mend").waitFor(); await ui("ring-settings").click(); await gone("ring-mend");
  assert.deepEqual((await heard("fix")).map((c) => c[1]), ["volume", "page"]);

  // The narrowest phone: nothing runs off the side, and every button keeps its size.
  await page.setViewportSize({ width: 320, height: 568 });
  await offer({ area: "ضاحية قدسيا والمناطق المجاورة لها" }); await ui("ring-card").waitFor(); await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const narrow = await box("ring-card"); assert.ok(narrow.x >= 0 && narrow.x + narrow.width <= 320 && narrow.y >= 0);
  for (const does of ["accept", "ask"]) { const b = await box("ring-" + does); assert.ok(b.height >= 48 && b.x >= narrow.x && b.x + b.width <= narrow.x + narrow.width); }
  await shot("narrow"); await page.setViewportSize(home);
  assert.deepEqual(errors, []);
  console.log("PASS Captain ring of a fast order: over every page, one answer, lost replies, the order's own page, and the check of the phone");
};

/** The one fast order that waits for him, for the part that answers from the app's own list. */
module.exports.fixture = () => {
  let on = false, refused = false, phase = "offered", job = "";
  const order = "00000000-0000-0000-0000-0000000000f1", at = (min) => new Date(Date.now() + min * 60000).toISOString();
  const response = { approval: "none", review: false, can_share: false, required: false, consent: false, revision: 1, timeline: [] };
  return {
    order, /** `as`: one of the orders he already has in his list. */ offer: (to, as = order) => { on = to; job = as; phase = "offered"; }, refuse: (to) => { refused = to; },
    /** What the customers of his own orders answered: nobody yet. */
    replies: () => on && job !== order ? { [job]: response } : {},
    /** Null: refused, with the server's own words. */
    express(body) {
      if (body.p_action === "accept" || body.p_action === "decline") {
        assert.equal(body.p_data.order, order);
        if (refused) return null;
        phase = "accepted";
      } else assert.equal(body.p_action, "read");
      return { now: at(0), earned: 0, areas: [{ id: "a1", name: "المزة", close: 1440 }], shift: { areas: ["a1"], until_at: at(120) },
        jobs: !on ? [] : [{ id: job, number: 3040, area: "المزة", pieces: 2, phase, approval: "none", required: false,
          response, reply: at(5), start: at(20), due: at(60),
          fee: 30000, base: 15000, factor: 2, alert: 5, urgent: 2, travel: 40, total: 102500 }] };
    },
  };
};
