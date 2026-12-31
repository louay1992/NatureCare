// Monthly activity through the shipped Expo Web entry, with synthetic RPC responses only.
// Run against an export with MONTHLY_VARIANT=journey|fallback|retry|reconcile|layout|hidden|states.
// The retry variant intentionally requires the first physical touch to work after a failed scratch reveal.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const sharp = require("sharp");
const { createGoalsFixture } = require("./review-goals.cjs");

const project = path.resolve(__dirname, "../../../..");
const exportRoot = path.resolve(process.argv[2] || "dist");
const evidence = path.resolve(process.argv[3] || "out/shots/monthly");
const variant = process.env.MONTHLY_VARIANT || "journey";
assert.ok(["journey", "fallback", "retry", "reconcile", "layout", "hidden", "states"].includes(variant));
assert.ok(fs.existsSync(path.join(exportRoot, "index.html")), "Pass an Expo Web export directory");
fs.mkdirSync(evidence, { recursive: true });

const viewport = {
  width: Number(process.env.VIEWPORT_WIDTH || 412),
  height: Number(process.env.VIEWPORT_HEIGHT || 915),
};
const reducedMotion = process.env.REDUCED_MOTION === "1";
const theme = process.env.DESIGN_THEME || "nature";
const largeText = process.env.DESIGN_TEXT_SIZE === "larger";
const layoutOnly = variant === "layout";
const hidden = variant === "hidden";
const fallback = variant === "fallback";
const retryFailures = variant === "retry" || fallback;
const reconcile = variant === "reconcile";
const fixture = createGoalsFixture();
const requests = [];
const campaignId = "99999999-abcd-4def-a987-888888888881";
const successorId = "99999999-abcd-4def-a987-888888888883";
const completionId = "66666666-abcd-4def-a987-888888888881";
const successorTitle = "طريق الشهر القادم";
const nextTitle = "سلّمي طلبات من العروض المختارة";
const now = Date.now();
const date = (days) => new Date(now + days * 86400000).toISOString();
const campaign = {
  id: campaignId,
  title: "طريق إنجاز الشهر",
  description: "مهمات معتمدة من الطلبات المسلّمة",
  starts_at: date(-10),
  ends_at: date(20),
  claim_until: date(23),
  step_count: layoutOnly ? 8 : 2,
  reward_points: 1200,
  ...(fallback ? {} : { reward_kind: "points", reward_value: 1 }),
  reward_label: "نقاط NatureCare",
};
const firstTask = {
  position: 1,
  title: layoutOnly
    ? "سلّمي الطلبات التي تتضمن مجموعة العناية المتكاملة للبشرة في محافظة دمشق وريفها"
    : "طلباتك الأولى في النشاط",
  description: hidden ? "طلب واحد بقيمة منتجات صافية كافية" : "سلّمي طلبين من طلبات المسوّقة",
  metric: hidden ? "value" : layoutOnly ? "product_province" : "orders",
  target: hidden ? 1250000 : 2,
  confirmed: 0,
  pending: 0,
  product_id: layoutOnly ? "product-skincare" : null,
  product_name: layoutOnly ? "مجموعة العناية المتكاملة للبشرة الحساسة والجافة" : null,
  province: layoutOnly ? "دمشق" : null,
  offer_ids: [],
};
const nextTask = {
  position: 2,
  title: nextTitle,
  description: "طلب يتضمن أحد العرضين المختارين",
  metric: "offers",
  target: 1,
  confirmed: 0,
  pending: 0,
  product_id: null,
  province: null,
  offer_ids: ["offer-one", "offer-two"],
  offer_names: ["باقة العناية بالبشرة", "عرض ترطيب الشتاء"],
};
const withChoice = variant === "journey";
const product = { ...firstTask, position: 2, metric: "product", title: "بيعي قطعتين من السيروم", product_name: "سيروم العناية", description: null, product_id: "serum" };
let selectedProduct = false;
const reward = { points: 1200, label: "نقاط NatureCare", id: null, claimed_at: null };
const receipt = { ...reward, id: "99999999-abcd-4def-a987-888888888882", claimed_at: date(0) };
let phase = "ready";
let overrideStatus = null;
let failView = false;
let missingRpc = false;
let rejectReveal = retryFailures;
let loseRevealReply = reconcile;
let loseClaimReply = retryFailures || reconcile;
let claimWrites = 0;

function snapshot() {
  const completed = ({ scratch: 1, next: 1, reward: 2, claimed: 2 })[phase] || 0;
  return {
    status: overrideStatus || (phase === "next" ? "active" : phase),
    campaign: overrideStatus === "none" ? null : campaign,
    current_campaign_id: phase === "reward" || phase === "claimed" ? successorId : campaignId,
    steps: Array.from({ length: campaign.step_count }, (_, index) => {
      const position = index + 1;
      return {
        position,
        state: position <= completed ? "done" : phase !== "scratch" && position === completed + 1 ? "current" : "locked",
        opened: position <= completed + 1,
        title: position <= completed + 1 ? position === 1 ? firstTask.title : nextTask.title : null,
      };
    }),
    task: phase === "next" ? (selectedProduct ? { ...product, choice: "alternative", rescue: nextTask, opened_at: date(0) } : nextTask)
      : phase === "active" ? { ...firstTask, confirmed: hidden ? 625000 : 1, pending: hidden ? 0 : 1 }
      : phase === "scratch" ? { ...firstTask, confirmed: firstTask.target }
      : phase === "reward" ? { ...nextTask, confirmed: 1 } : null,
    next: phase === "scratch" ? (withChoice ? { ...nextTask, alternative: product } : nextTask) : null,
    completion_id: phase === "reward" ? completionId.replace(/1$/, "2") : phase === "scratch" ? completionId : null,
    completed_count: completed,
    reward: phase === "claimed" ? receipt : phase === "reward" ? reward : null,
    message: null,
  };
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const expires = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${encode({ alg: "HS256" })}.${encode({ sub: "u1", exp: expires, role: "authenticated" })}.sig`;
const user = {
  id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local",
  app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z",
};
const shell = {
  staff_password_changed: { must_change_password: false },
  staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
  marketer_home_card_feed: [], app_brand_logo: null,
  marketer_live_orders: { as_of: date(0), orders: [] },
  marketer_home_preferences: { cards: [], goal: null },
  marketer_order_edit_requests: [], marketer_order_history: [], commerce_my_orders: [],
  marketer_read_notice: null, marketer_notice_history: [],
  marketer_activity: { notices: [], unread: 0, followups: [] },
  marketer_profit_preferences: {}, marketer_save_profit_preference: null,
  marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
  commerce_catalog: { categories: [], provinces: [{ id: "pr1", name: "دمشق" }], areas: [], products: [] },
  commerce_my_order_events: [], marketer_shipping_orders: [], team_challenges: { enabled: false },
  commerce_checkout_options: { door_enabled: false, door_fee: 0, shamcash_enabled: false, methods: ["cash"] },
  marketer_google_signup_status: { available: false, eligible: false },
  earnings_my_statement: { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] },
};

const cspMatch = fs.readFileSync(path.join(project, "netlify.toml"), "utf8").match(/Content-Security-Policy = "([^"]+)"/);
assert.ok(cspMatch, "The browser journey uses the deployed CSP");
const csp = cspMatch[1].replace("connect-src ", "connect-src http://127.0.0.1:54321 ");
const contentTypes = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json" };
const server = http.createServer((request, response) => {
  const relative = decodeURIComponent(request.url.split("?")[0]).replace(/^\/marketer(?=\/|$)/, "");
  const candidate = path.resolve(exportRoot, `.${relative}`);
  const file = path.extname(relative) ? candidate : path.join(exportRoot, "index.html");
  if (!file.startsWith(exportRoot + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, { "content-type": contentTypes[path.extname(file)] || "application/octet-stream", "content-security-policy": csp });
  fs.createReadStream(file).pipe(response);
});

async function compareMask(before, rubbed, underneath) {
  const images = await Promise.all([before, rubbed, underneath].map((buffer) => sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  assert.deepEqual(images.map((image) => [image.info.width, image.info.height]), Array(3).fill([images[0].info.width, images[0].info.height]));
  const pixels = images[0].info.width * images[0].info.height;
  let changed = 0;
  let uncovered = 0;
  for (let offset = 0; offset < images[0].data.length; offset += 3) {
    let difference = 0;
    let underlyingDifference = 0;
    for (let channel = 0; channel < 3; channel++) {
      difference += Math.abs(images[0].data[offset + channel] - images[1].data[offset + channel]);
      underlyingDifference += Math.abs(images[1].data[offset + channel] - images[2].data[offset + channel]);
    }
    if (difference > 20) {
      changed++;
      if (underlyingDifference < 8) uncovered++;
    }
  }
  assert.ok(changed > 100 && changed < pixels * 0.45, `The brush changes a localized area (${changed}/${pixels})`);
  assert.ok(uncovered >= changed * 0.75, `The cleared path exposes actual next-task pixels (${uncovered}/${changed})`);
  return { pixels, changed, uncovered };
}

async function run() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    ...(process.env.BROWSER_BINARY ? { executablePath: process.env.BROWSER_BINARY } : {}),
    proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
  });
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1, locale: "ar", serviceWorkers: "block", reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  await context.addInitScript(() => localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route(/^https:\/\/[^/]+\.supabase\.co\/|^http:\/\/127\.0\.0\.1:54321\//, async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const json = (body, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(body) });
    if (route.request().method() === "OPTIONS") return json(null, 204);
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop();
    const body = JSON.parse(route.request().postData() || "{}");
    if (url.pathname.endsWith("/auth/v1/token")) return json({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: expires, user });
    if (url.pathname.endsWith("/auth/v1/settings")) return json({ external: { google: false }, disable_signup: true });
    if (url.pathname.endsWith("/auth/v1/user")) return json({ ...user, identities: [] });
    if (url.pathname.endsWith("/auth/v1/logout")) return json(null, 204);
    if (url.pathname.endsWith("/functions/v1/app-diagnostics")) return json({ accepted: true }, 202);
    if (name === "marketer_plus_draw") return json({
      id:null, active:false, phase:null, cfg:null, rounds:[], tickets:[], result:[], count:0, waiting:0, now:new Date().toISOString(),
      activities:{wheel:null,month:campaignId,monthTitle:campaign.title,monthDone:1,monthTotal:5}
    });
    if (name === "marketer_monthly_activity" || name === "marketer_monthly_activity_prizes") {
      if(variant === "fallback" && name === "marketer_monthly_activity_prizes")return json({code:"PGRST202",message:"Legacy points server"},404);
      const action = body.p_action || "view";
      requests.push({ action, phase, campaign: body.p_campaign, step: body.p_step });
      if (action === "view" && missingRpc) return json({ code: "PGRST202", message: "Function is unavailable" }, 404);
      if (action === "view" && failView) {
        failView = false;
        return json({ code: "U0001", message: "تعذّر تحميل النشاط" }, 503);
      }
      if (action === "view" && body.p_campaign === successorId) return json({ ...snapshot(), status: "ready", campaign: { ...campaign, id: successorId, title: successorTitle }, completed_count: 0, completion_id: null, task: null, next: null, reward: null });
      if (action === "start") phase = "active";
      if (action === "choose_alternative" || action === "rescue") {
        assert.equal(body.p_campaign, campaignId);
        assert.equal(body.p_step, 2);
        assert.equal(phase, action === "rescue" ? "next" : "scratch");
        selectedProduct = action === "choose_alternative";
        phase = "next";
      }
      if (action === "reveal") {
        assert.equal(body.p_campaign, campaignId);
        assert.equal(body.p_step, 2);
        if (rejectReveal) {
          rejectReveal = false;
          return json({ code: "U0001", message: "تعذّر كشف المهمة. حاولي مجدداً." }, 503);
        }
        phase = "next";
        if (loseRevealReply) {
          loseRevealReply = false;
          return route.abort("connectionfailed");
        }
      }
      if (action === "claim") {
        assert.equal(body.p_campaign, campaignId);
        if (phase !== "claimed") claimWrites++;
        phase = "claimed";
        if (loseClaimReply) {
          loseClaimReply = false;
          return route.abort("connectionfailed");
        }
      }
      return json(snapshot());
    }
    if (fixture.route(route, url, json)) return;
    if (name in shell) return json(shell[name]);
    return json({ message: "Unexpected fixture request: " + url.pathname }, 404);
  });

  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const completion = () => page.getByTestId("monthly-completion-continue").filter({ visible: true });
  const surface = () => page.getByTestId("monthly-scratch-surface");
  const tap = async (locator) => {
    await locator.waitFor({ state: "visible" });
    await locator.scrollIntoViewIfNeeded();
    await locator.tap();
  };
  const screenshot = (name) => page.screenshot({ path: path.join(evidence, name + ".png") });
  const count = (action) => requests.filter((request) => request.action === action).length;
  const percent = async () => {
    const value = await page.getByTestId("monthly-scratch-percent").evaluate((element) => element.getAttribute("aria-valuenow") || element.textContent);
    const normalized = value.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
    return Number(normalized.match(/\d+/)?.[0]);
  };
  const cdp = await context.newCDPSession(page);
  const finger = (type, point) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [{ x: point[0], y: point[1], id: 7, radiusX: 11, radiusY: 11 }] : [] });
  const rub = async (box, points, beforeLift) => {
    const coordinates = points.map(([x, y]) => [Math.round(box.x + x * box.width), Math.round(box.y + y * box.height)]);
    await finger("touchStart", coordinates[0]);
    for (const point of coordinates.slice(1)) {
      await finger("touchMove", point);
      await page.waitForTimeout(24);
    }
    if (beforeLift) await beforeLift();
    await finger("touchEnd");
    await page.waitForTimeout(250);
  };
  const retryWithOneFinger = async () => {
    const retry = button("إعادة المحاولة");
    await retry.scrollIntoViewIfNeeded();
    const box = await retry.boundingBox();
    assert.ok(box, "Retry has a physical touch target");
    const response = page.waitForResponse((response) => /\/rpc\/marketer_monthly_activity(?:_prizes)?$/.test(response.url()), { timeout: 7000 }).catch((error) => error);
    await finger("touchStart", [box.x + box.width / 2, box.y + box.height / 2]);
    await page.waitForTimeout(80);
    await finger("touchEnd");
    const received = await response;
    if (received instanceof Error) throw received;
  };
  const open = async () => {
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(button("NatureCare Plus"));
    await tap(page.getByTestId("monthly-activity-entry"));
  };
  const back = () => tap(page.getByTestId("shell-header").getByRole("button", { name: "رجوع", exact: true }));
  const refresh = async (reopen = false) => {
    const before = count("view");
    // Ignore preflight and a delayed response from the previous visit. Only a new
    // view can satisfy the refresh assertion below.
    const response = page.waitForResponse((response) =>
      response.url().endsWith(variant === "fallback" ? "/rpc/marketer_monthly_activity" : "/rpc/marketer_monthly_activity_prizes") &&
      response.request().method() === "POST" &&
      (response.request().postDataJSON()?.p_action || "view") === "view" &&
      count("view") > before
    ).catch((error) => error);
    const refreshButton = page.getByTestId("monthly-activity-refresh");
    if (!reopen && await refreshButton.count()) await tap(refreshButton);
    else {
      await back();
      await tap(page.getByTestId("monthly-activity-entry"));
    }
    const received = await response;
    if (received instanceof Error) throw received;
    assert.ok(count("view") > before, "Progress is refreshed through the activity RPC");
  };
  const visitDestination = async (action, destination, title) => {
    // Wait for the new ticket and its progress ring to settle.
    await page.waitForTimeout(reducedMotion ? 100 : 500);
    await tap(button(action));
    await page.waitForURL((url) => decodeURIComponent(url.href).includes("monthlyDestination:" + destination));
    await back();
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    assert.ok(!decodeURIComponent(page.url()).includes("monthlyDestination:"));
  };

  try {
    await page.goto(origin);
    await page.getByLabel("رقم الموبايل", { exact: true }).fill("0912345678");
    await page.getByLabel("كلمة المرور", { exact: true }).fill("good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    if (theme !== "nature" || largeText) {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(button("مظهر التطبيق"));
      if (theme === "night") await tap(page.getByRole("radio", { name: "ليلي", exact: true }));
      if (largeText) await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات"));
      await tap(button("اعتماد المظهر"));
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    }
    if (hidden) {
      // On this move the Plus flower flies from the home to its seat here, over the rows. While it travels it must not
      // take the press meant for what is under it: that is where the touch below was lost on busy runners.
      await page.evaluate(() => {
        const flower = document.querySelector('[data-testid="portal-logo"]');
        const flight = window.__flight = { moving: 0, took: [] };
        const place = () => { const box = flower.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; };
        const start = place();
        let last = start;
        const watch = () => {
          const now = place();
          const here = [...document.querySelectorAll('[role="switch"][aria-label="إخفاء المبالغ والأرباح"]')].some((row) => row.offsetParent);
          if (here && Math.hypot(now[0] - last[0], now[1] - last[1]) > 2 && Math.hypot(now[0] - start[0], now[1] - start[1]) > 8) {
            flight.moving++;
            if (flower.contains(document.elementFromPoint(now[0], now[1]))) flight.took.push(now.map(Math.round));
          }
          last = now;
          flight.timer = requestAnimationFrame(watch);
        };
        watch();
      });
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      const privacy = { name: "إخفاء المبالغ والأرباح", exact: true };
      const before = page.getByRole("switch", { ...privacy, checked: false, disabled: false });
      await before.waitFor();
      // The touch was lost twice on a busy runner and never here: say where it went if it happens again.
      await page.evaluate(() => {
        window.__touches = [];
        for (const type of ["touchstart", "touchend", "touchcancel", "click", "change"]) window.addEventListener(type, (event) =>
          window.__touches.push([Math.round(performance.now()), type, event.target.getAttribute?.("aria-label") || event.target.tagName, event.defaultPrevented].join(" ")), true);
      });
      await tap(before);
      // One touch must really change the setting before leaving the screen.
      await page.getByRole("switch", { ...privacy, checked: true, disabled: false }).waitFor().catch(async (error) => {
        console.log("the touch on the switch:", JSON.stringify(await page.evaluate(() => window.__touches)));
        throw error;
      });
      const flight = await page.evaluate(() => { cancelAnimationFrame(window.__flight.timer); return { moving: window.__flight.moving, took: window.__flight.took }; });
      console.log("the flower's flight:", JSON.stringify(flight));
      assert.ok(flight.moving > 0, "The flower's move to its seat was seen");
      assert.deepEqual(flight.took, [], "The flower takes no press while it travels by itself");
      // Home and straight back, before the flower settles: the second flight takes no press either, and once it has
      // arrived the flower can be pressed again.
      await page.waitForTimeout(450);
      const quick = await page.evaluate(async () => {
        const wait = (ms) => new Promise((done) => setTimeout(done, ms));
        const tab = (name) => [...document.querySelectorAll('[role="tab"]')].find((item) => item.getAttribute("aria-label") === name || item.textContent.trim() === name);
        const flower = document.querySelector('[data-testid="portal-logo"]');
        const place = () => { const box = flower.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; };
        const takes = (at) => flower.contains(document.elementFromPoint(at[0], at[1]));
        const settledBefore = takes(place());
        tab("الرئيسية").click();
        await wait(120);
        tab("حسابي").click();
        const back = performance.now(), took = [];
        let last = place(), moving = 0;
        while (performance.now() - back < 230) {
          await new Promise(requestAnimationFrame);
          const now = place();
          if (Math.hypot(now[0] - last[0], now[1] - last[1]) > 2) { moving++; if (takes(now)) took.push(now.map(Math.round)); }
          last = now;
        }
        await wait(400);
        return { settledBefore, moving, took, settledAfter: takes(place()) };
      });
      console.log("home and straight back:", JSON.stringify(quick));
      assert.ok(quick.moving > 0, "The quick return moved the flower");
      assert.deepEqual(quick.took, [], "The flower takes no press on a quick return either");
      assert.ok(quick.settledBefore && quick.settledAfter, "A settled flower can be pressed");
    }
    let rejectedChunk = false;
    if (variant === "states") {
      overrideStatus = "none";
      await context.route(/\/MonthlyActivity-[\da-f]+\.js$/, (route) => {
        if (rejectedChunk) return route.continue();
        rejectedChunk = true;
        return route.fulfill({ status: 503, contentType: "text/javascript", body: "" });
      });
    }
    await open();
    if (variant === "states") {
      await page.getByText("تعذّر تحميل النشاط.", { exact: true }).waitFor();
      assert.ok(rejectedChunk, "The activity loads separately and its failed download is recoverable");
      assert.equal(count("view"), 0, "A failed module download never starts an activity request");
      await tap(button("إعادة المحاولة"));
      await page.getByRole("heading", { name: "لا يوجد نشاط متاح الآن", exact: true }).waitFor();
      for (const [status, title] of [["none", "لا يوجد نشاط متاح الآن"], ["full", "اكتمل عدد المشاركات"], ["expired", "انتهى النشاط"]]) {
        overrideStatus = status;
        await refresh();
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        assert.equal(await page.getByTestId("monthly-activity-start").count(), 0);
        await screenshot("state-" + status);
      }
      overrideStatus = null;
      missingRpc = true;
      await refresh();
      await page.getByRole("heading", { name: "لا يوجد نشاط متاح الآن", exact: true }).waitFor();
      missingRpc = false;
      failView = true;
      await refresh();
      await button("إعادة المحاولة").waitFor();
      await tap(button("إعادة المحاولة"));
      await page.getByTestId("monthly-activity-start").waitFor();
      assert.equal(count("start"), 0, "Viewing and recovering never joins an activity");
    } else {
      await page.getByTestId("monthly-activity-start").waitFor();
      if (!hidden) assert.match(await page.getByTestId("monthly-activity-heading").innerText(), /1,200\s+نقطة/, "Pre-expansion campaigns still show their actual grant");
      await screenshot("01-ready");
      const start = page.getByTestId("monthly-activity-start");
      if (variant === "journey") {
        await start.scrollIntoViewIfNeeded();
        const box = await start.boundingBox();
        assert.ok(box);
        await finger("touchStart", [box.x + box.width / 2, box.y + box.height / 2]);
        await finger("touchCancel");
        assert.equal(count("start"), 0, "Canceling a finger press never joins the activity");
        await start.focus();
        await page.keyboard.press("Enter");
      } else await tap(start);
      await page.getByRole("heading", { name: firstTask.title, exact: true }).waitFor();
      assert.equal(count("start"), 1);
      assert.equal(await page.getByText(nextTitle, { exact: true }).count(), 0, "The unopened next task stays concealed");
      await page.waitForTimeout(reducedMotion ? 100 : 600);
      await screenshot("02-active");
      if (variant === "journey" || layoutOnly) {
        const toggle = page.getByTestId("monthly-journey-toggle");
        await tap(toggle);
        const summary = page.getByTestId("monthly-journey-details");
        await summary.waitFor();
        assert.ok(!(await summary.innerText()).includes(nextTitle), "Future titles stay private even if sent by an older server");
        assert.ok((await summary.innerText()).includes("مقفلة"));
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        await tap(toggle);
        await summary.waitFor({state: "hidden"});
      }
      if (!layoutOnly) {
        const counting = page.getByTestId("monthly-counting-toggle");
        await tap(counting);
        const details = page.getByTestId("monthly-counting-details");
        await details.waitFor();
        assert.match(await details.innerText(), hidden ? /لا تُجمع قيم الطلبات/ : /بعد التحصيل/);
        if (!hidden) assert.match(await page.getByTestId("monthly-pending").innerText(), /التسليم أو التحصيل/);
        await tap(counting);
        await details.waitFor({state: "hidden"});
      }
      if (hidden) {
        const exposed = await page.getByTestId("monthly-activity-card").evaluate((element) => [element.innerText, ...[...element.querySelectorAll("[aria-label]")].map((node) => node.getAttribute("aria-label"))].join("\n"));
        const spoken = await page.getByTestId("monthly-activity-card").ariaSnapshot();
        assert.ok(!/625[,.]?000|1[,.]?250[,.]?000/.test(exposed + "\n" + spoken), "Hidden order amounts are absent from visible text and spoken labels");
      } else if (layoutOnly) {
        const card = await page.getByTestId("monthly-activity-card").boundingBox();
        const journey = await page.getByTestId("monthly-journey").boundingBox();
        assert.ok(card.x >= 0 && card.width <= viewport.width);
        assert.ok(journey.x >= 0 && journey.width <= viewport.width);
        const requirement = await page.getByTestId("monthly-task-requirement").innerText();
        assert.ok(requirement.includes(firstTask.product_name) && requirement.includes(firstTask.province), "Product and province are visible without expanding details");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
        await screenshot("03-eight-steps");
      } else {
        await visitDestination("عرض الطلبات", "orders", firstTask.title);
        phase = "scratch";
        await refresh();
        await completion().waitFor();
        await page.getByTestId("monthly-bloom-step").waitFor();
        await tap(page.getByTestId("monthly-bloom-artwork"));
        assert.equal(count("claim"), 0);
        await screenshot("03-completed");
        await tap(completion());
        await completion().waitFor({ state: "hidden" });
        await surface().waitFor();
        await surface().scrollIntoViewIfNeeded();
        // The authored one-shot shimmer ends before comparing the mask's pixels.
        await page.waitForTimeout(reducedMotion ? 200 : 1800);
        assert.equal(await percent(), 0);
        assert.match(await page.getByTestId("monthly-journey").getAttribute("aria-label"), /جاهزة للكشف/);
        await screenshot("03-covered");
        assert.equal(await page.getByRole("heading", { name: nextTitle, exact: true }).count(), 0);
        const box = await surface().boundingBox();
        assert.ok(box.width > box.height && box.width <= viewport.width);
        const offset = await surface().evaluate((element) => element.getBoundingClientRect().top - document.querySelector('[data-testid="monthly-activity-heading"]').getBoundingClientRect().top);
        const before = await surface().screenshot();
        const shortPath = [[0.15, 0.18], [0.22, 0.18], [0.28, 0.18], [0.34, 0.18], [0.38, 0.18]];
        await rub(box, shortPath);
        const partial = await percent();
        assert.ok(partial > 0 && partial < 60);
        assert.equal(count("reveal"), 0);
        const rubbed = await surface().screenshot();
        let underneath;
        await surface().evaluate((element) => { element.style.opacity = "0"; });
        try { underneath = await surface().screenshot(); }
        finally { await surface().evaluate((element) => { element.style.opacity = ""; }); }
        const mask = await compareMask(before, rubbed, underneath);
        await rub(box, shortPath);
        assert.ok(Math.abs(await percent() - partial) <= 2, "Repeated rubbing contributes no extra area");
        await screenshot("04-partial");
        if (fallback) {
          await page.getByTestId("monthly-activity-reveal").focus();
          await page.keyboard.press("Enter");
        } else {
          let reachedWhileHeld = false;
          for (const y of [0.16, 0.29, 0.42, 0.55, 0.68, 0.81, 0.91]) {
            if (phase === "next" || !await surface().count()) break;
            await rub(box, [[0.06, y], [0.18, y], [0.3, y], [0.42, y], [0.55, y], [0.67, y], [0.79, y], [0.92, y]], async () => {
              if (await percent() >= 60) {
                reachedWhileHeld = true;
                assert.match(await page.getByTestId("monthly-scratch-hint").innerText(), /ارفعي إصبعكِ/);
                assert.equal(count("reveal"), 0, "Reaching the threshold keeps the foil under the finger until lift");
                assert.equal(await surface().count(), 1);
              }
            });
            if (reachedWhileHeld) break;
          }
          assert.equal(reachedWhileHeld, true, "Coverage is live while the finger still holds the foil");
        }
        if (withChoice) {
          await page.getByTestId("monthly-confirm-choice").waitFor();
          await tap(page.getByTestId("monthly-choice-1"));
          await button("تثبيت المسار الثاني").waitFor();
          assert.equal(count("choose_alternative") + count("choose_primary") + count("reveal"), 0);
          await screenshot("04-choice");
          await tap(page.getByTestId("monthly-confirm-choice"));
          await page.getByRole("heading", { name: product.title, exact: true }).waitFor();
          assert.equal(count("choose_alternative"), 1);
          await tap(page.getByTestId("monthly-review-rescue"));
          assert.equal(count("rescue"), 0);
          await tap(page.getByTestId("monthly-confirm-rescue"));
          await page.getByRole("heading", { name: nextTitle, exact: true }).waitFor();
          assert.equal(count("rescue"), 1);
        } else if (retryFailures) {
          await button("إعادة المحاولة").waitFor();
          const failedOffset = await surface().evaluate((element) => element.getBoundingClientRect().top - document.querySelector('[data-testid="monthly-activity-heading"]').getBoundingClientRect().top);
          assert.ok(Math.abs(offset - failedOffset) <= 1, "A failed reveal keeps the surface below the finger");
          if (fallback) {
            await button("إعادة المحاولة").focus();
            await page.keyboard.press("Enter");
          } else await retryWithOneFinger();
        } else if (reconcile) {
          await button("إعادة المحاولة").waitFor();
          await refresh();
        }
        await page.getByRole("heading", { name: nextTitle, exact: true }).waitFor();
        assert.equal(count("reveal"), withChoice ? 0 : retryFailures ? 2 : 1);
        assert.equal(await completion().count(), 0, "Acknowledged completion does not replay after revealing");
        await page.waitForTimeout(reducedMotion ? 100 : 500);
        await screenshot("05-next");
        await visitDestination("عرض العروض", "offers", nextTitle);
        phase = "reward";
        // Returning from the destination also refreshes the activity. Its pending response can
        // replace the active ticket before its refresh button is tapped; reopen the screen to
        // request this fixture's new state through the stable navigation controls instead.
        await refresh(true);
        await completion().waitFor();
        await tap(completion());
        await surface().waitFor();
        await tap(button("عرض النشاط الحالي"));
        await page.getByRole("heading", { name: successorTitle, exact: true }).waitFor();
        await tap(button("عرض جائزة النشاط السابق"));
        await page.getByRole("heading", { name: campaign.title, exact: true }).waitFor();
        await page.waitForTimeout(reducedMotion ? 100 : 500);
        assert.equal(await completion().count(), 0, "The older reward stays reachable without replaying completion");
        assert.equal(await percent(), 0, "The prize cover has its own coverage");
        await tap(page.getByTestId("monthly-activity-reveal"));
        await page.getByTestId("monthly-activity-claim").waitFor();
        assert.equal(await page.getByTestId("monthly-activity-reveal").count(), 0, "The claim action replaces the reveal action");
        await page.waitForTimeout(reducedMotion ? 100 : 400);
        await page.getByTestId("monthly-bloom-prize").waitFor();
        await screenshot("06-prize");
        await tap(button("لاحقاً"));
        assert.equal(count("claim"), 0);
        await tap(page.getByTestId("monthly-open-prize"));
        await tap(page.getByTestId("monthly-activity-claim"));
        if (retryFailures || reconcile) {
          await button("إعادة المحاولة").waitFor();
          if (reconcile) await tap(button("تحقّقي من الاستلام"));
          else await tap(button("إعادة المحاولة"));
        }
        await page.getByText("تم استلام الجائزة", { exact: true }).waitFor();
        assert.equal(phase, "claimed");
        assert.equal(claimWrites, 1, "A lost claim reply does not grant a second prize");
        assert.equal(count("claim"), retryFailures ? 2 : 1);
        await button("إعادة المحاولة").waitFor({ state: "hidden" });
        assert.equal(await button("إعادة المحاولة").count(), 0, "Recognizing a committed receipt clears the previous claim error");
        await page.waitForTimeout(reducedMotion ? 100 : 400);
        await page.getByTestId("monthly-bloom-win").waitFor();
        await screenshot("07-win");
        await tap(page.getByTestId("monthly-bloom-receipt"));
        await page.getByTestId("monthly-bloom-win").waitFor({state: "hidden"});
        await page.getByText("تم استلام الجائزة", { exact: true }).waitFor();
        await screenshot("07-receipt");
        if (fallback) {
          await page.getByTestId("shell-header").getByRole("button", { name: "رجوع", exact: true }).click();
          await page.getByTestId("monthly-activity-entry").click();
          await page.getByText("تم استلام الجائزة", { exact: true }).waitFor();
          assert.equal(await page.getByTestId("monthly-bloom-win").count(), 0, "Opening a receipt does not replay the win");
          assert.equal(claimWrites, 1, "Mouse navigation reopens the same receipt without a second award");
        }
        console.log(JSON.stringify({ variant, partial, mask, claims: claimWrites }));
      }
    }
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    console.log(JSON.stringify({ status: "pass", variant, viewport, theme, largeText, requests, evidence }));
  } catch (error) {
    await screenshot("failure").catch(() => {});
    console.error(JSON.stringify({ variant, phase, requests, errors }));
    throw error;
  } finally {
    await context.close();
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((error) => {
  if (server.listening) server.close();
  console.error(error);
  process.exitCode = 1;
});
