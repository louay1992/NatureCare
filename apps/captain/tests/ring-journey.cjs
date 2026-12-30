// The ring of a fast order while the app is open (29 December 2026), on the phone of ring-phone.cjs: the card over every page, the answer from
// the card and from the offer's own window, what ends an offer without him, and the page that checks and tries the ring. As on the server, an
// order that is offered to him has his name from that moment, and is his work only once he has accepted it.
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

  const start = async () => { await page.reload(); await ui("dashboard-screen").waitFor(); await settled(true); };
  const close = (key) => page.getByRole("button", { name: "إغلاق", exact: true }).last().click().then(() => gone(key));
  /** Is it among his new orders? */
  const listed = async () => {
    await ui("tab-orders").click(); await ui("all-statuses").click(); await ui("state-assigned").click(); await gone("filter-list");
    await page.waitForTimeout(400); const many = await ui("orders-page").getByTestId("order-" + id).count(); await ui("tab-home").click(); await ui("dashboard-screen").waitFor(); return many === 1;
  };
  fixture.offer(true); await start();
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
  await page.waitForTimeout(650); await forget(); calls.length = 0; fixture.accepted();
  await ui("ring-accept").dblclick();
  await ui("ring-card").getByText("يصل قبولك", { exact: true }).waitFor(); await say("طلب سريع في المزة", "أجرتك 30,000 ل.س");
  assert.equal(await ui("ring-accept").count(), 0);
  await ui("ring-open").waitFor(); await say("صار الطلب معك", "انطلق به قبل");
  assert.equal((await heard("answer")).length, 1);
  await page.waitForTimeout(300);
  assert.ok(calls.some((c) => c.path.endsWith("/express_captain")) && calls.some((c) => c.path.endsWith("/working_orders")), "the pages read the order again");
  await touch("ring-open"); await gone("ring-card");
  await ui("order-page").waitFor(); await ui("fast-strip").waitFor();

  // Over the page of an order it stands above the page's own button, so the number, the amount and the button stay free. Over a window it goes
  // to the top, because the window has its buttons at the foot.
  await offer({ order: "another" }); await ui("ring-card").waitFor(); await page.waitForTimeout(400);
  const act = await box("order-act"), low = await box("ring-card");
  assert.ok(low.y > home.height / 2 && low.y + low.height <= act.y, `above the foot of the page: ${JSON.stringify([low, act])}`); await shot("over-order");
  await ui("ring-small").click(); await ui("ring-pill").waitFor(); await page.waitForTimeout(350);
  const pill = await box("ring-pill"); assert.ok(pill.y + pill.height <= act.y && pill.y > low.y);
  await ui("ring-pill").click(); await ui("ring-card").waitFor();
  await ui("order-actions").click(); await ui("order-menu").waitFor(); await page.waitForTimeout(700);
  assert.ok((await box("ring-card")).y < 40, "at the top over a window"); await shot("over-window");
  await touch("ring-ask"); await touch("ring-decline");
  await ui("ring-card").getByText("اعتذرت عنه", { exact: true }).waitFor();
  await gone("ring-card");
  await close("order-menu");
  await page.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).click(); await gone("order-window");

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
  await ui("today-primary").click(); await ui("order-page").waitFor(); assert.equal(await ui("face-customer").getAttribute("aria-selected"), "true"); await page.waitForTimeout(400);
  await offer(); await ui("ring-pill").waitFor(); await page.waitForTimeout(350);
  assert.equal(await ui("ring-card").count(), 0); await shot("with-customer");
  await ui("ring-pill").click(); await ui("ring-card").waitFor(); await ui("ring-small").click(); await ui("ring-pill").waitFor();
  await page.evaluate(() => window.ringPhone.end("held")); await ui("ring-card").waitFor(); await say("توقف هذا الطلب", "اعترض الزبون عليه"); await ui("ring-words").click(); await gone("ring-card");

  // Before he accepts it, the order is no work of his: it stands in the place of the fast delivery alone, though the server has his name on it.
  fixture.offer(true); await start();
  await ui("fast-offer-1234").waitFor(); assert.equal(await listed(), false, "an offer is not among his orders");

  // The words of the card lead to the offer, never to the page of an order that is not his yet. The offer has its own buttons: no card over it.
  await offer({ order: id }); await ui("ring-card").waitFor(); await ui("ring-words").click();
  await ui("fast-offer-page").waitFor(); await gone("ring-card"); await settled("shows");
  assert.equal(await ui("order-page").count() + await ui("ring-pill").count(), 0);
  const terms = await ui("fast-offer-page").innerText();
  assert.ok(terms.includes("المزة") && terms.includes("قطعتان"), terms); assert.match(terms, /اقبله قبل \d{1,2}:\d\d/); assert.doesNotMatch(terms, /[٠-٩]/); await shot("offer");
  // Another offer over this window: at its top, and the buttons of this one stay free.
  await offer({ order: "another" }); await ui("ring-card").waitFor(); await page.waitForTimeout(400);
  const over = await box("ring-card"); assert.ok(over.y < 40 && over.y + over.height < (await box("fast-accept")).y, JSON.stringify(over)); await shot("over-offer");
  await page.evaluate(() => window.ringPhone.end("gone")); await page.waitForTimeout(300); await ui("ring-words").click(); await gone("ring-card");

  // The phone is silent with his touch, and rings on when his answer was refused. What he accepted is his: its page opens by itself.
  await offer({ order: id }); await forget(); fixture.refuse(true);
  await ui("fast-accept").click();
  await ui("fast-offer-page").getByText("انتهى وقت القبول", { exact: false }).first().waitFor();
  assert.deepEqual((await heard("carry", "settle")).map((c) => c.slice(0, 3)), [["carry", id, true], ["carry", id, false]]);
  await forget(); fixture.refuse(false);
  await ui("fast-accept").click();
  await page.waitForFunction(() => window.ringPhone.calls.some((c) => c[0] === "dismiss"));
  assert.deepEqual((await heard("carry", "settle")).map((c) => c.slice(0, 3)), [["carry", id, true], ["settle", id, "accepted"]]);
  await ui("order-page").waitFor(); await gone("fast-offer-window"); await ui("fast-strip").waitFor(); assert.match(await ui("order-page").innerText(), /1234/);
  await page.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).click(); await gone("order-window");
  assert.doesNotMatch(await ui("tab-orders").innerText(), /\d/, "what he accepted himself is no news on the bar");
  assert.equal(await listed(), true, "it is his once he has accepted it");

  // Declined in its own window: it leaves the round's page, and nothing of it enters his orders.
  fixture.offer(true); await start();
  await ui("fast-offer-1234").click(); await ui("fast-offer-page").waitFor(); await ui("fast-decline").click();
  await ui("toast").getByText("اعتذرت عن العرض", { exact: false }).waitFor(); await gone("fast-offer-window"); await gone("fast-offer-1234");
  await ui("express-settings").waitFor(); assert.equal(await listed(), false);
  // The phone rings for an offer that has gone by the time he opens it: the app asks first, then says so.
  await offer({ order: "another" }); await ui("ring-card").waitFor(); await ui("ring-words").click();
  await ui("fast-gone").getByText("انتهى هذا العرض", { exact: true }).waitFor(); await page.getByRole("button", { name: "عد إلى جولتك", exact: true }).click(); await gone("fast-offer-window");
  await start();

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
  await page.getByRole("button", { name: /^رجوع إلى / }).first().click(); await gone("ring-screen");
  await ui("express-settings").getByText("هاتفك لن يرن", { exact: true }).waitFor(); await ui("express-settings").click();
  assert.match(await ui("ring-entry").innerText(), /هاتفك لن يرن\s+الإشعارات متوقفة/); await ui("ring-entry").click();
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
  console.log("PASS Captain ring of a fast order: over every page, one answer, lost replies, the offer's own window, his only once accepted, and the check of the phone");
};

/** The one fast order that is offered to him: one of the orders the server already lists under his name. */
module.exports.fixture = () => {
  let phase = "", refused = false;
  const order = "00000000-0000-0000-0000-000000000001", at = (min) => new Date(Date.now() + min * 60000).toISOString();
  const response = { approval: "none", review: false, can_share: false, required: false, consent: false, revision: 1, timeline: [] };
  return {
    offer: (to) => { phase = to ? "offered" : ""; }, /** The phone answered for him. */ accepted: () => { phase = "accepted"; }, refuse: (to) => { refused = to; },
    /** What the customers of his own orders answered: nobody yet. */
    replies: () => (phase && phase !== "passed" ? { [order]: response } : {}),
    /** Declined, it goes to another captain and leaves his orders. */
    mine: (rows) => (phase === "passed" ? rows.filter((row) => row.id !== order) : rows),
    /** Null: refused, with the server's own words. */
    express(body) {
      if (body.p_action === "accept" || body.p_action === "decline") {
        assert.equal(body.p_data.order, order);
        if (refused) return null;
        phase = body.p_action === "accept" ? "accepted" : "passed";
      } else assert.equal(body.p_action, "read");
      return { now: at(0), earned: 0, areas: [{ id: "a1", name: "المزة", close: 1440 }], shift: { areas: ["a1"], until_at: at(120) },
        jobs: !phase || phase === "passed" ? [] : [{ id: order, number: 1234, area: "المزة", pieces: 2, phase, approval: "none", required: false,
          response, reply: at(5), start: at(20), due: at(60),
          fee: 30000, base: 15000, factor: 2, alert: 5, urgent: 2, travel: 40, total: 102500 }] };
    },
  };
};
