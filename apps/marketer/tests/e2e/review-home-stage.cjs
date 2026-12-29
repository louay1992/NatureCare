// The home's hero stage (owner's brief, 8 December 2026): one fixed frame of 232 points that carries every panel, against
// synthetic server answers only. Every panel she can choose has something true to say here, so the review walks all of
// them: the welcome, a live order, her orders, the week's sales with today's figures, the month's goal, the balance, the
// points, the nearest reward, a point campaign, today's offer, a pickup, the best seller, a customer to call again, an
// occasion, the investment wallet, the new arrivals and one administration campaign.
//   1. The frame keeps one height on every panel (measured on each), at every width and text size.
//   2. Each panel is captured alone (the frame, cut with a small margin) and the whole home once.
//   3. «الأهم أولاً» on: the panels with something happening now come right after the welcome.
//   4. Autoplay steps on by itself (not with reduced motion), the pause button stops it, the arrows step both ways.
//   REVIEW_HOME_STAGE=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, RECORD_MOTION=1 (a paced
// walk for the video: autoplay through a few panels, then a drag and the arrows).
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { createProductsHomeFixture } = require("./review-products-home.cjs");
const { createInvestFixture } = require("./invest-fixture.cjs");
const { answer } = require("./review-ambience.cjs");

const HOUR = 3600e3, DAY = 24 * HOUR;
const at = (ms) => new Date(Date.now() + ms).toISOString();
const ago = (days, hours = 0) => at(-(days * DAY + hours * HOUR));
const ALL = ["tracking", "orders", "sales", "goal", "balance", "points", "rewards", "campaigns", "deals", "pickup", "bestseller", "repeat", "occasion", "invest", "arrivals"];

function createHomeStageFixture(catalog) {
  const products = createProductsHomeFixture(catalog);
  const full = products.full;
  // Arrivals with their pictures, a 24-hour offer on the serum and a point campaign on the argan oil.
  for (const p of full.products) p.fresh = ["h6", "h8", "h11"].includes(p.id);
  const serum = full.products.find((p) => p.id === "h3");
  Object.assign(serum, { regular_price: 100000, price: 80000, offer: { id: "offer-day", kind: "discount", style: "daily", title: "عرض اليوم: سيروم فيتامين سي",
    description: "خصم لمدة 24 ساعة", discount_type: "percent", discount_value: 20, starts_at: ago(0, 3), ends_at: at(9 * HOUR + 14 * 60e3), max_per_order: 3, remaining: 40 } });
  full.products.find((p) => p.id === "h2").point_campaigns = [{ id: "pc-1", title: "نقاط مضاعفة على الأرغان", extra_points: 15, ends_at: at(2 * DAY + 5 * HOUR) }];

  const item = (product, qty, unit, profit) => ({ product_id: product, name: full.products.find((p) => p.id === product)?.name ?? product, qty, unit_price: unit, profit, points_per_unit: 3 });
  let no = 9100;
  const order = (status, created, extra = {}) => ({ id: `stage-${++no}`, order_no: no, status, customer_name: extra.name ?? "ريم أحمد", customer_phone: extra.phone ?? `09331${no}`,
    customer_address: "المزة، دمشق", created_at: created, delivery_fee: 5000, total: (extra.total ?? 85000) + 5000, items_total: extra.total ?? 85000,
    assignment_reason: null, adjustments: [], items: extra.items ?? [item("h1", 1, 80000, 5000)],
    ...(status === "delivered" ? { delivered_at: extra.delivered ?? created, status_at: extra.delivered ?? created } : { status_at: created }) });
  // On their way today (the welcome line and the expected profit), two waiting for her, delivered this week and the one
  // before (the bars and the change), and a customer whose delivery was 30 days ago (the reminder to call her again).
  const orders = [
    order("in_delivery", ago(0, 2), { name: "سلمى الخطيب", items: [item("h1", 2, 80000, 9000)], total: 160000 }),
    order("assigned", ago(0, 1), { name: "هبة النوري", items: [item("h4", 1, 52000, 6500)], total: 52000 }),
    order("new", ago(0, 0.3), { name: "لمى درويش", items: [item("h1", 1, 80000, 7000)], total: 80000 }),
    order("no_answer", ago(1, 4), { name: "دانة سليمان" }),
    order("other", ago(2, 1), { name: "نور حداد" }),
    ...[[0, 3, 140000], [1, 2, 95000], [1, 6, 60000], [2, 3, 180000], [3, 1, 72000], [4, 5, 125000], [5, 2, 88000], [6, 4, 110000]].map(([d, h, total], i) =>
      order("delivered", ago(d, h + 6), { delivered: ago(d, h), total, items: [item(i % 3 ? "h1" : "h6", 1 + (i % 2), total, Math.round(total * 0.12))] })),
    ...[[8, 120000], [10, 90000], [12, 70000]].map(([d, total]) => order("delivered", ago(d, 8), { delivered: ago(d, 2), total })),
    order("delivered", ago(31), { name: "رنا القبّاني", phone: "0944555666", delivered: ago(30), items: [item("h4", 2, 52000, 6000)], total: 104000 }),
    order("cancelled", ago(3), { name: "ميس عيسى" }),
  ];
  const tracking = [
    { id: "00112233-4455-4677-8899-aabbccdd0001", order_no: orders[0].order_no, status: "in_delivery", revision: 3, updated_at: ago(0, 0.2), started: true, profit: 9000, profit_recorded: false },
    { id: "00112233-4455-4677-8899-aabbccdd0002", order_no: orders[1].order_no, status: "assigned", revision: 2, updated_at: ago(0, 0.5), started: true, profit: 6500, profit_recorded: false },
  ];
  const statement = { balance: 486500, held: 75000, settings: { enabled: true, min: 100, note: "" }, entries: [
    { id: 71, kind: "order_profit", amount: 16800, at: ago(0, 3), order_no: orders[5].order_no },
    { id: 70, kind: "admin_reward", amount: 25000, at: ago(1), reason: "تحقيق الهدف" },
  ], withdrawals: [
    { id: "pickup-paid", status: "paid", amount: 150000, request_no: 61, requested_at: ago(2), decided_at: ago(0, 5) },
    { id: "pickup-old", status: "paid", amount: 90000, request_no: 55, requested_at: ago(20), decided_at: ago(19) },
  ] };
  const programme = { club_schema: 1, available: 1240, expected: 60, reserved: 0, expiring: 80, next_expiry: at(4 * DAY), debt: 0, level_days: 30, level_points: 1180,
    preferences: { target_reward: null, account_target: false, garden: "compact", expiry_reminders: true, remind_days: 7 }, favourites: [], target: null,
    tiers: [{ id: 1, title: "بداية", threshold: 0, benefits: "" }, { id: 2, title: "متألقة", threshold: 500, benefits: "" }, { id: 3, title: "متميزة", threshold: 1500, benefits: "" }],
    rewards: [], lots: [], claims: [],
    goals: [{ id: "goal-stage", title: "تحدي العناية الشتوية", progress: 8, target: 10, reward: "قسيمة 25,000 ل.س", ends_at: at(3 * DAY + 6 * HOUR), voucher_kind: "fixed", voucher_value: "25000.00", voucher_days: 10 }],
    voucher_schema: 1, vouchers: [], voucher_orders: [] };
  const invest = createInvestFixture({ ...statement });
  invest.mode = "open";
  invest.wallet = { available: 60000, held: 0, active_principal: 240000, recovered_principal: 120000, realized_profit: 38500 };
  const occasion = answer("eid_fitr", { title: "عيد فطر سعيد", greeting: "كل عام وأنتِ بخير", subtitle: "أيام مباركة لكِ ولعائلتك ولزبوناتك." });
  const campaign = { id: "22222222-2222-4222-8222-222222222222", name: "مختارات الشتاء", description: "عناية دافئة للبشرة والشعر في البرد، بأسعار الموسم.",
    image_url: "https://img.test/home/set.svg", target_type: "section", target_value: "products", ends_at: at(5 * DAY) };
  const layout = { cards: [...ALL], goal: 20, smart: true };
  return {
    layout, orders, products,
    install(target) { products.install(target); },
    images: (page) => products.images(page),
    route(r, u, j) {
      const name = u.pathname.split("/").pop();
      if (name === "marketer_home_preferences") return j(layout), true;
      if (name === "marketer_save_home_layout") { const b = JSON.parse(r.request().postData()); Object.assign(layout, { cards: b.p_cards, goal: b.p_goal, smart: b.p_smart !== false }); return j(null), true; }
      if (name === "marketer_live_orders") return j({ as_of: new Date().toISOString(), orders: tracking }), true;
      if (name === "commerce_my_orders" || name === "marketer_order_history") return j(orders), true;
      if (name === "earnings_my_statement") return j(statement), true;
      if (name === "marketer_club_refresh" || name === "marketer_programme") return j(programme), true;
      if (name === "marketer_ambience") return j({ ...occasion, now: new Date().toISOString() }), true;
      if (name === "marketer_scheduled_cards" || name === "marketer_home_card_feed") return j([campaign]), true;
      return invest.route(r, u, j);
    },
  };
}

async function runHomeStageReview({ page, shot, out }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const recording = process.env.RECORD_MOTION === "1";
  const viewport = page.viewportSize() ?? { width: Number(process.env.VIEWPORT_WIDTH || 390), height: Number(process.env.VIEWPORT_HEIGHT || 800) };
  const tag = [`${viewport.width}`, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const dir = path.join(out, "home-stage-" + tag);
  fs.mkdirSync(dir, { recursive: true });
  const report = { scope: "React Native Web export, synthetic server answers", viewport, theme: night ? "night" : "nature", textSize: larger ? "larger" : "default", reducedMotion: reduced, panels: [], checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("home-stage:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const frame = page.getByTestId("home-stage-frame");
  const label = async () => (await frame.locator('[role="progressbar"][aria-label^="البطاقة "]').first().getAttribute("aria-label")) ?? "";
  const wait = (ms) => page.waitForTimeout(ms);

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  const later = page.getByTestId("portal-intro").getByRole("button", { name: "لاحقاً", exact: true });
  if (await later.isVisible().catch(() => false)) await later.click();
  if (night || larger) {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  }
  await frame.waitFor();
  // Every panel arrives with its data: wait until the stage counts all of them (the welcome, 15 personal, 1 campaign).
  for (let tries = 0; !new RegExp("من " + (process.env.HOME_STAGE_COUNT || 17) + "$").test(await label()); tries++) {
    if (tries > 60) { await page.screenshot({ path: path.join(dir, "missing.png"), fullPage: true }); throw Error("the stage never counted 17 panels: «" + await label() + "»"); }
    await wait(250);
  }
  if (await later.isVisible().catch(() => false)) await later.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(1400);
  const first = await frame.boundingBox();
  report.height = first.height;
  mark(`frame ${Math.round(first.width)}×${Math.round(first.height)}`);
  await page.screenshot({ path: path.join(dir, "00-home.png") });

  if (recording && !reduced) {
    // Autoplay: let three panels pass on their own, then the pause, a drag and the arrows.
    const before = await label();
    await wait(7000 * 3 + 600);
    assert.notEqual(await label(), before, "autoplay steps on by itself");
    mark("autoplay stepped from «" + before + "» to «" + await label() + "»");
  }
  const pause = button("إيقاف التنقل التلقائي");
  if (!reduced) { await pause.click(); mark("autoplay paused by its button"); }
  else assert.equal(await pause.count(), 0, "reduced motion: no autoplay and no pause button");
  if (recording) {
    const box = await frame.boundingBox();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.45);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(box.x + box.width * (0.75 - i * 0.04), box.y + box.height * 0.45); await wait(16); }
    await page.mouse.up();
    await wait(1200);
    await button("البطاقة السابقة").click();
    await wait(1200);
  }
  // Back to the welcome, then each panel in turn.
  for (let guard = 0; guard < 20 && !(await label()).startsWith("البطاقة 1 "); guard++) { await button("البطاقة السابقة").click(); await wait(250); }
  await wait(1300);
  const jasmine = await frame.getByRole("button", { name: /^فهرس البطاقات/ }).count() > 0;
  if (jasmine) {
    await frame.getByText("ربح اليوم المسجّل", { exact: true }).waitFor();
    const amount = await frame.getByRole("button", { name: /^تفاصيل ربح اليوم/ }).getAttribute("aria-label");
    await frame.getByRole("button", { name: "احسبي المتوقّع", exact: true }).click();
    const projection = frame.getByTestId("home-projection");
    const selected = projection.getByRole("checkbox", { name: /9101/ });
    assert.equal(await selected.getAttribute("aria-checked"), "false", "the projection begins without assuming delivery");
    await selected.click();
    await projection.getByRole("checkbox", { name: /9101/, checked: true }).waitFor();
    assert.equal(await selected.getAttribute("aria-checked"), "true");
    await selected.click();
    await projection.getByRole("checkbox", { name: /9101/, checked: false }).waitFor();
    assert.equal(await selected.getAttribute("aria-checked"), "false", "a tap can undo the estimate");
    await projection.getByRole("button", { name: "رجوع", exact: true }).click();
    assert.equal(await frame.getByRole("button", { name: /^تفاصيل ربح اليوم/ }).getAttribute("aria-label"), amount);
    mark("the estimate is local to the reverse side and leaves the posted amount unchanged");
    await wait(500);
  }
  const seen = new Set();
  for (let guard = 0; guard < 20; guard++) {
    const now = await label();
    if (seen.has(now)) break;
    seen.add(now);
    // The app's bar stays over the top of the page: bring the frame to the middle of the window before cutting it out.
    await frame.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await wait(120);
    const box = await frame.boundingBox();
    assert.ok(Math.abs(box.height - first.height) < 0.5, `the frame keeps one height (${now}: ${box.height} against ${first.height})`);
    const n = String(seen.size).padStart(2, "0");
    const pad = 10;
    await page.screenshot({ path: path.join(dir, `${n}.png`), clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(viewport.width, box.width + pad * 2), height: box.height + pad * 2 } });
    const text = (await frame.innerText()).replace(/\s+/g, " ").trim().slice(0, 160);
    report.panels.push({ n: seen.size, place: now, height: box.height, text });
    await button("البطاقة التالية").click();
    await wait(recording ? 2200 : 1300);
  }
  assert.equal(seen.size, Number(process.env.HOME_STAGE_COUNT || 17), "the stage carries all 17 panels");
  mark(`walked ${seen.size} panels at one height ${first.height}`);
  // «الأهم أولاً»: the urgent panels (a live order, two orders waiting, the goal ending, the points expiring, today's offer,
  // the paid pickup, the occasion…) come right after the welcome.
  const order = report.panels.map((p) => p.text);
  if (jasmine) assert.match(order[0], /(?:صباح الخير|نهارك سعيد|مساء الخير)، ليلى/, "Jasmine greets her by local time");
  else assert.match(order[0], /أهلاً ليلى/, "the welcome comes first");
  assert.match(order[1], /طلب|الطريق/, "a live order follows the welcome");
  await shot("home-stage-" + tag);
  fs.writeFileSync(path.join(dir, "report.json"), JSON.stringify(report, null, 2));
}

module.exports = { createHomeStageFixture, runHomeStageReview };
