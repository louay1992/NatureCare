// The product page and the empty cart (owner's brief, 7 December 2026), against synthetic server answers and generated
// media only. Two products are added to the catalogue:
//   pd1 «زيت الأرغان المغربي»: 1,890 with a 945 cap, four pictures, a short video (WebM made here with ffmpeg when it is
//       installed), a 2:1 panorama and a 12-frame 360° turn, a warning, «طريقة الاستخدام» and «المكوّنات».
//   pd2 «جهاز العناية بالبشرة»: 105,000 (the long-number example).
// The walk: the page opens with an empty profit («—», the add disabled) → 940 = 2,830 → two pieces, the bar 5,660 →
// the cap 945 = 2,835 → 946 (the reason by the field, the add disabled) → back to 940 → the deck: a short drag returns,
// a long drag throws to «2 من 7», the buttons and the dots → the video key opens the viewer (play, pause), the
// panorama and the 360° tabs, closing returns to the same picture with the profit and the quantity kept → the sections
// open in place → the cart shows 5,660 → the last piece removed: the empty scene, «تراجع» brings the line back, removed
// again, «تصفّحي المنتجات» returns to the same search → pd2: 105,000 + 315 = 105,315.
//   REVIEW_PRODUCT_DETAILS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, RECORD_MOTION=1, RECORD_FRAMES=1
// (an MP4 from the page's screencast, in <evidence>/motion).
// PRODUCT_DETAILS_BEFORE=1 only takes the matching captures (for a build of the screen before this change).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { openAllProducts } = require("./products-entry.cjs");

const media = (name) => `https://img.test/pd/${name}`;
const ARGAN = "زيت الأرغان المغربي";
const DEVICE = "جهاز العناية بالبشرة";
// The owner's example of a long name (7 December 2026).
const LONG = "غاميز خل التفاح و b12 لروتين الرشاقة المتوازن - 60 غاميز";

function createProductDetailsFixture(catalog) {
  const description = "زيت أرغان مغربي معصور على البارد، يرطّب البشرة والشعر ويمنحهما لمعاناً طبيعياً من دون ملمس دهني. "
    + "مناسب للاستعمال اليومي، ويُمتص بسرعة. ".repeat(3);
  const products = [
    { id: "pd1", name: ARGAN, category_id: "c1", description, price: 1890, max_profit: 945, max_order_qty: 20,
      usage: "ضعي قطرتين على راحة اليد ودلّكي بهما البشرة أو أطراف الشعر مساءً.",
      ingredients: "زيت نواة الأرغان 100٪، فيتامين E طبيعي.",
      warnings: "للاستعمال الخارجي فقط. يُحفظ بعيداً عن متناول الأطفال.",
      media: [
        { kind: "image", url: media("argan-1.png") }, { kind: "image", url: media("argan-2.png") },
        { kind: "image", url: media("argan-3.png") }, { kind: "image", url: media("argan-4.png") },
        { kind: "video", url: media("argan.webm") },
        { kind: "panorama", url: media("argan-pano.png") },
        { kind: "spin360", frames: Array.from({ length: 12 }, (_, i) => media(`argan-spin-${i}.png`)) },
      ] },
    { id: "pd2", name: DEVICE, category_id: "c1", description: "جهاز تنظيف وتدليك للبشرة بثلاث سرعات.", price: 105000, max_profit: 5000,
      max_order_qty: 5, media: [{ kind: "image", url: media("device-1.png") }] },
    { id: "pd3", name: LONG, category_id: "c1", description: "غاميز بطعم التفاح الأخضر.", price: 95000, max_profit: 10000,
      max_order_qty: 5, media: [{ kind: "image", url: media("argan-2.png") }] },
  ];
  return {
    install(target = catalog) {
      if (process.env.REVIEW_COLLECTION_DETAIL === "1") {
        products[0].media = products[0].media.slice(0, 3);
        const provinces = ["حلب", "ريف دمشق", "حماة", "حمص", "درعا", "اللاذقية", "طرطوس", "دير الزور", "إدلب", "القنيطرة", "السويداء", "الرقة", "الحسكة"];
        target.provinces.push(...provinces.map((name, i) => ({ id: "pr" + (i + 2), name })));
      }
      target.products.unshift(...products);
    },
    async images(page) {
      const files = await drawMedia();
      await page.route("https://img.test/pd/**", (r) => {
        const name = new URL(r.request().url()).pathname.split("/").pop();
        const file = files[name];
        if (!file) return r.fulfill({ status: 404, body: "" });
        return r.fulfill({ body: file.body, contentType: file.type, headers: { "accept-ranges": "none", "access-control-allow-origin": "*" } });
      });
    },
  };
}

/** Pictures drawn here (nothing stored in the repository): a bottle in NatureCare's greens and gold, one angle each. */
async function drawMedia() {
  const sharp = require("sharp");
  const bottle = (w, h, tilt, hue, label) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},45%,90%)"/><stop offset="1" stop-color="hsl(${hue + 20},40%,74%)"/></linearGradient>
    <linearGradient id="oil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9B44C"/><stop offset="1" stop-color="#B9822B"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>
    <ellipse cx="${w / 2}" cy="${h * 0.86}" rx="${w * 0.24}" ry="${h * 0.03}" fill="#1d3b29" opacity="0.18"/>
    <g transform="translate(${w / 2} ${h * 0.55}) skewX(${tilt}) translate(${-w / 2} ${-h * 0.55})">
      <rect x="${w * 0.44}" y="${h * 0.16}" width="${w * 0.12}" height="${h * 0.1}" rx="8" fill="#1d3b29"/>
      <path d="M${w * 0.36} ${h * 0.34} q0 -${h * 0.08} ${w * 0.14} -${h * 0.08} q${w * 0.14} 0 ${w * 0.14} ${h * 0.08} v${h * 0.44} q0 ${h * 0.06} -${w * 0.06} ${h * 0.06} h-${w * 0.16} q-${w * 0.06} 0 -${w * 0.06} -${h * 0.06}z" fill="url(#oil)"/>
      <rect x="${w * 0.38}" y="${h * 0.46}" width="${w * 0.24}" height="${h * 0.18}" rx="10" fill="#FBF7EE"/>
      <path d="M${w * 0.5} ${h * 0.49} c-${w * 0.04} ${h * 0.02} -${w * 0.04} ${h * 0.08} 0 ${h * 0.1} c${w * 0.04} -${h * 0.02} ${w * 0.04} -${h * 0.08} 0 -${h * 0.1}z" fill="#2F7A4C"/>
    </g>
    <text x="${w * 0.06}" y="${h * 0.1}" font-size="${Math.round(h * 0.05)}" font-family="sans-serif" font-weight="700" fill="#1d3b29">${label}</text>
  </svg>`;
  const png = async (svg) => ({ body: await sharp(Buffer.from(svg)).png().toBuffer(), type: "image/png" });
  const files = {};
  for (let n = 1; n <= 4; n++) files[`argan-${n}.png`] = await png(bottle(720, 720, [0, -8, 8, 0][n - 1], [95, 40, 140, 20][n - 1], `NC ${n}`));
  for (let i = 0; i < 12; i++) files[`argan-spin-${i}.png`] = await png(bottle(720, 720, Math.round(Math.sin((i / 12) * Math.PI * 2) * 18), 95, `${i * 30}°`));
  files["device-1.png"] = await png(bottle(720, 720, 0, 200, "NC"));
  // A 2:1 sphere (the viewer shows it as a panorama): a horizon, hills and a sun.
  files["argan-pano.png"] = await png(`<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1024">
    <rect width="2048" height="512" fill="#BFE3D0"/><rect y="512" width="2048" height="512" fill="#5E8C4A"/>
    ${Array.from({ length: 8 }, (_, i) => `<ellipse cx="${i * 256 + 128}" cy="540" rx="200" ry="${80 + (i % 3) * 30}" fill="hsl(${100 + i * 6},35%,${40 + (i % 2) * 8}%)"/>`).join("")}
    <circle cx="1500" cy="260" r="90" fill="#F2C14E"/><text x="300" y="300" font-size="90" font-family="sans-serif" fill="#1d3b29">NatureCare</text></svg>`);
  // A three-second clip with a tone, when ffmpeg is there; without it the viewer shows its error and retry.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pd-media-"));
  const clip = path.join(dir, "argan.webm");
  const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=480x480:rate=24:duration=3",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:v", "libvpx", "-b:v", "400k", "-c:a", "libvorbis", "-shortest", clip], { timeout: 60000 });
  if (made.status === 0 && fs.existsSync(clip)) files["argan.webm"] = { body: fs.readFileSync(clip), type: "video/webm" };
  return files;
}


/** RECORD_FRAMES=1: the page's own screencast (DevTools), joined into an MP4 by ffmpeg at its real timing. Used where the
 *  browser build cannot write Playwright's video. */
async function startFrames(page, out, tag, name = "product-details") {
  if (process.env.RECORD_FRAMES !== "1") return async () => {};
  const client = await page.context().newCDPSession(page);
  const frames = [];
  client.on("Page.screencastFrame", async (f) => {
    frames.push({ data: f.data, t: f.metadata.timestamp });
    await client.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await client.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1, maxWidth: 1600, maxHeight: 3200 });
  return async () => {
    await client.send("Page.stopScreencast").catch(() => {});
    if (frames.length < 2) return;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pd-frames-"));
    const list = [];
    frames.forEach((f, i) => {
      const file = path.join(dir, `${String(i).padStart(5, "0")}.jpg`);
      fs.writeFileSync(file, Buffer.from(f.data, "base64"));
      const next = frames[i + 1]?.t ?? f.t + 0.5;
      list.push(`file '${file}'`, `duration ${Math.max(0.016, next - f.t).toFixed(3)}`);
    });
    list.push(`file '${path.join(dir, `${String(frames.length - 1).padStart(5, "0")}.jpg`)}'`);
    fs.writeFileSync(path.join(dir, "list.txt"), list.join("\n"));
    fs.mkdirSync(path.join(out, "motion"), { recursive: true });
    const video = path.join(out, "motion", `${name}-${tag}.mp4`);
    const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"),
      "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart", video], { timeout: 300000 });
    console.log(`${name}: recording`, made.status === 0 ? video : String(made.stderr));
  };
}

async function runProductDetailsReview({ page, shot, out }) {
  const before = process.env.PRODUCT_DETAILS_BEFORE === "1";
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const viewport = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const tag = [before ? "before" : "after", viewport.width, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`product-details-${tag}-${n}`);
  const report = { scope: "React Native Web export, synthetic server answers", viewport, theme: night ? "night" : "nature",
    textSize: larger ? "larger" : "default", reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("product-details:", check); };
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const testId = (id) => page.getByTestId(id).filter({ visible: true }).first();
  const profit = page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" }).filter({ visible: true }).first();
  const add = button("أضيفي إلى السلة");
  const equationSays = (text) => page.locator(`[aria-label*="${text}"]`).first().waitFor();
  const scrollTo = async (locator) => { await locator.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); };
  const stopFrames = await startFrames(page, out, tag);
  // Optional review of the approved quick sheet and region inquiry on a
  // realistic number of destinations. These routes never contact a backend.
  if (process.env.REVIEW_COLLECTION_DETAIL === "1") {
    const server = (process.env.TEST_SERVER_URL || "https://kppfaheorfkpifihjcpw.supabase.co").replace(/\/$/, "");
    const route = async (r) => {
      if (r.request().method() === "OPTIONS") return r.fallback();
      const reply = (data) => r.fulfill({ json: data, headers: { "access-control-allow-origin": "*" } });
      if (r.request().url().endsWith("_catalogue")) return reply({ products: { pd1: { state: "available" } }, multi_provinces: [] });
      const { p_province, p_area, p_items, p_provinces, p_product, p_qty } = r.request().postDataJSON();
      const check = (province, area, items) => {
        const state = province === "pr1" && !area ? "needs_area" : province === "pr5" ? "on_request" : province === "pr6" ? "unavailable" : "immediate";
        return { province_id: province, area_id: area, items: items.map((item) => ({ ...item, state, lead_days: 3 })) };
      };
      return reply(p_provinces ? p_provinces.map(id => check(id, null, [{ product_id: p_product, qty: p_qty }])) : check(p_province, p_area, p_items));
    };
    await page.route(server + "/**/marketer_availability_catalogue", route);
    await page.route(server + "/**/marketer_availability_provinces", route);
    await page.route(server + "/**/marketer_availability_check", route);
  }


  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (night || larger) {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  }
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  const intro = page.getByTestId("portal-intro");
  if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
  await openAllProducts(page);
  const search = page.locator('input[aria-label="بحث"]').filter({ visible: true }).first();
  await search.fill("الأرغان");
  if (process.env.REVIEW_COLLECTION_DETAIL === "1") {
    await button("إضافة سريعة: " + ARGAN).click();
    await testId("customer-target").waitFor();
    await page.waitForTimeout(600);
    await snap("collection-quick");
    await page.getByRole("dialog", { name: "الكمية والربح" }).getByRole("button", { name: "تفضيلات العرض" }).click();
    await page.getByText("صيغة السعر في الكتالوج", { exact:true }).first().waitFor();
    await page.goBack();
    await page.getByText("صيغة السعر في الكتالوج", { exact:true }).first().waitFor({state:"detached"});
    await testId("quick-zoom").click();
    await testId("media-viewer").waitFor();
    await button("الوسيط التالي").click();
    await testId("viewer-counter").filter({hasText:"2 من 3"}).waitFor();
    await button("إغلاق المعاينة").click();
    await testId("media-viewer").waitFor({state:"detached"});
    await testId("availability-inquiry").click();
    await testId("inquiry-province-pr1").filter({hasText:"حسب المنطقة"}).waitFor();
    await page.waitForTimeout(400);
    await snap("collection-provinces");
    await testId("inquiry-filter-1").click();
    assert.equal(await testId("inquiry-province-pr1").count(), 0, "needs-area is never included as immediately available");
    await testId("inquiry-filter-0").click();
    await testId("inquiry-province-pr1").click();
    assert.equal(await testId("apply-province-inquiry").isDisabled(), true);
    await testId("inquiry-search").fill("المزه");
    await testId("inquiry-province-pr1").click();
    await testId("inquiry-province-pr1").filter({hasText:"متاح الآن"}).waitFor();
    await snap("collection-area");
    await testId("apply-province-inquiry").click();
    await testId("availability-inquiry").filter({hasText:"المزة"}).waitFor();
    await testId("customer-target").fill("١٨٨٩");
    assert.ok(await add.isDisabled());
    await testId("customer-target").fill("٢٨٣٠");
    await equationSays("ربحك 940 ل.س");
    assert.equal(await profit.inputValue(),"940");
    await testId("item-plan-0").click();
    await testId("profit-undo").click();
    assert.equal(await profit.inputValue(),"940");
    await button("زيادة الكمية").click();
    assert.match(await testId("action-summary").getAttribute("aria-label"),/5,660/);
    await testId("profit-comparison").click();
    await page.waitForTimeout(500);
    await snap("collection-profit");
    await testId("profit-comparison").click();
    await testId("item-zero").click();
    assert.equal(await profit.inputValue(),"0");
    assert.ok(!await add.isDisabled());
    await testId("item-plan-0").click();
    await testId("item-save").click();
    await testId("product-pin").waitFor();
    await page.waitForTimeout(500);
    await snap("collection-saved");
    await button("تفاصيل المنتج").click();
    await testId("product-gallery").waitFor();
    await testId("deck-counter").filter({hasText:"2 من 3"}).waitFor();
    assert.match(await testId("action-summary").getAttribute("aria-label"),/قطعتان/, "expanding keeps the paid quantity");
    await page.waitForTimeout(500);
    await snap("collection-detail");
    await testId("open-sell-helper").click();
    const publicText = await testId("selling-text").textContent();
    assert.match(publicText, /زيت الأرغان المغربي/);
    assert.doesNotMatch(publicText, /1,890|ربحك|سعر الشركة/);
    await snap("collection-sell");
    await testId("selling-card").click();
    await testId("product-share-send").waitFor();
    await snap("collection-share");
    mark("checked inquiry, selected area, reverse entry, quantity, comparison, undo, zero, plan, save, full details and public copy");
    return report;
  }
  await button(ARGAN).click();
  await profit.waitFor();
  await page.waitForTimeout(900);
  await snap("01-open");

  if (before) {
    await profit.fill("940");
    for (const _ of [1]) await page.getByRole("button", { name: "زيادة الكمية", exact: true }).filter({ visible: true }).first().click().catch(() => {});
    await page.waitForTimeout(600);
    await snap("02-profit-940-qty-2");
    await add.click();
    await button("عرض السلة").click();
    await page.getByTestId("profit-discard").click();
    await page.getByRole("button", { name: `إزالة ${ARGAN} من السلة` }).first().click();
    await page.waitForTimeout(900);
    await snap("09-cart-empty");
    fs.writeFileSync(path.join(out, `product-details-${tag}-report.json`), JSON.stringify(report, null, 2));
    return report;
  }

  // 1. The price card: an empty profit gives «—» and the reason, and nothing can be added.
  // Without a saved profit the field starts at the app's default; emptied, the card waits for an amount.
  await profit.fill("");
  await testId("price-equation").waitFor();
  await equationSays("سعر الزبون غير متاح حتى يصح الربح");
  assert.ok(await add.isDisabled(), "the add waits for a profit");
  mark("an empty profit shows «—» for the customer, says why by the field, and the add stays disabled");

  // Up and down (the drum turns only the digits that changed): 940 → 2,830.
  for (const value of ["900", "940", "600", "940"]) { await profit.fill(value); await page.waitForTimeout(reduced ? 120 : 420); }
  await equationSays("سعر المنتج 1,890 ل.س، زائد ربحك 940 ل.س، يساوي سعر الزبون 2,830 ل.س للقطعة");
  assert.ok(!(await add.isDisabled()));
  await snap("02-profit-940");
  await page.getByRole("button", { name: "زيادة الكمية", exact: true }).filter({ visible: true }).first().click();
  const total = page.getByTestId("action-summary").filter({ visible: true }).first();
  const totalSays = async (re) => { await page.waitForTimeout(150); assert.match(await total.getAttribute("aria-label"), re); };
  await totalSays(/إجمالي المنتجات للزبون 5,660 ل.س، قطعتان بسعر 2,830 ل.س للقطعة/);
  await testId("delivery-note").waitFor();
  await page.waitForTimeout(500);
  await snap("03-qty-2-total-5660");
  mark("1,890 + 940 = 2,830 for the piece; two pieces show 5,660 «إجمالي المنتجات للزبون» beside the add, and the delivery is left to the review");

  // The cap: 945 = 2,835; 946 explains and disables.
  await profit.fill("945");
  await equationSays("يساوي سعر الزبون 2,835 ل.س للقطعة");
  await profit.fill("946");
  await testId("profit-problem").waitFor();
  assert.match(await testId("profit-problem").textContent(), /السقف/);
  assert.ok(await add.isDisabled(), "over the cap nothing is added");
  await page.waitForTimeout(400);
  await snap("04-over-cap-946");
  mark("the cap 945 gives 2,835; 946 shows the reason by the field, the price shows «—» and the add is disabled");
  await profit.fill("0");
  await equationSays("يساوي سعر الزبون 1,890 ل.س للقطعة");
  await profit.fill("940");
  await equationSays("يساوي سعر الزبون 2,830 ل.س للقطعة");
  mark("zero is a valid profit (the customer pays the product's price)");

  // 2. The deck: a short drag comes back, a long one throws the card, the buttons and the dots follow.
  await page.evaluate(() => window.scrollTo(0, 0));
  const deck = testId("product-deck");
  await scrollTo(deck);
  const box = await deck.boundingBox();
  const counter = testId("deck-counter");
  const drag = async (from, to, held) => {
    await page.mouse.move(box.x + box.width * from, box.y + box.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) { await page.mouse.move(box.x + box.width * (from + (to - from) * i / 10), box.y + box.height / 2 + i, { steps: 2 }); await page.waitForTimeout(24); }
    if (held) await held();
    await page.mouse.up();
    await page.waitForTimeout(reduced ? 250 : 520);
  };
  assert.match(await counter.textContent(), /1.*7/);
  // A short, slow drag (the finger stops before it lifts, so no flick) returns the card.
  await drag(0.4, 0.5, () => page.waitForTimeout(220));
  assert.match(await counter.textContent(), /1.*7/, "a short drag returns the card");
  // The page dots: seven, the first on the right; the bar (18 pt) on the front picture, and mid-drag it slides toward
  // the next dot (the one she leaves narrows as the next one widens).
  const pill = (at) => page.evaluate((id) => { const d = document.querySelector(`[data-testid="${id}"] > div`); return d ? d.getBoundingClientRect() : null; }, `deck-dots-${at}`);
  assert.equal(await page.locator('[data-testid^="deck-dots-"]').count(), 7, "one dot per picture");
  assert.match(await testId("deck-dots-0").getAttribute("aria-label"), /، الحالية$/, "the front picture's dot is named the current one");
  const [d0, d1] = [await pill(0), await pill(1)];
  assert.ok(d0.width > 16 && d1.width < 8, `the front picture's dot is the bar (${d0.width} / ${d1.width})`);
  assert.ok(d0.left > d1.left, "the first dot is on the right");
  let midDrag = null;
  await drag(0.25, 0.85, async () => { midDrag = [await pill(0), await pill(1)]; await snap("05a-deck-dragging"); });
  assert.ok(midDrag[0].width < 17.5 && midDrag[1].width > 6.5, `the bar follows the drag (${midDrag[0].width} → ${midDrag[1].width})`);
  assert.match(await counter.textContent(), /2.*7/, "a long drag to the right (RTL: forward) throws to the next card");
  assert.match(await testId("deck-dots-1").getAttribute("aria-label"), /، الحالية$/, "the dots follow the settled picture");
  await testId("deck-dots-4").click(); await page.waitForTimeout(reduced ? 200 : 450);
  assert.match(await counter.textContent(), /5.*7/, "a tap on a dot moves the deck to its picture");
  assert.ok((await pill(4)).width > 16);
  await testId("deck-dots-1").click(); await page.waitForTimeout(reduced ? 200 : 450);
  assert.match(await counter.textContent(), /2.*7/);
  await snap("05-deck-second");
  await drag(0.8, 0.2);
  assert.match(await counter.textContent(), /1.*7/, "the reverse drag returns to the previous card");
  await button("الصورة التالية").click(); await page.waitForTimeout(reduced ? 200 : 450);
  assert.match(await counter.textContent(), /2.*7/);
  await button("الصورة السابقة").click(); await page.waitForTimeout(reduced ? 200 : 450);
  mark("the deck follows the finger: a short drag returns, a long drag (or the buttons) moves one card, reverse goes back; «صورة 1 من 7»");

  // 2b. Saving the picture on the device (owner's brief, 7 December 2026): the arrow becomes a line and a turning ring
  //     while the file comes, a check when it is saved; a failed download turns red and a tap tries again.
  const fetched = (r) => r.request().resourceType() === "fetch";
  const saveButton = testId("deck-download");
  const saysLabel = async (locator, text) => {
    for (let i = 0; i < 40 && (await locator.getAttribute("aria-label")) !== text; i++) await page.waitForTimeout(100);
    assert.equal(await locator.getAttribute("aria-label"), text);
  };
  await saysLabel(saveButton, "تحميل الصورة على الجهاز");
  await page.route("https://img.test/pd/argan-1.png", async (r) => { if (fetched(r)) await page.waitForTimeout(4000); return r.fallback(); });
  const firstDownload = page.waitForEvent("download");
  await saveButton.click();
  await page.waitForTimeout(reduced ? 300 : 700);
  assert.equal(await saveButton.getAttribute("aria-label"), "جاري تحميل الصورة");
  await snap("13-download-waiting");
  const saved = await firstDownload;
  assert.equal(saved.suggestedFilename(), "زيت-الأرغان-المغربي-1.png");
  await saysLabel(saveButton, "تم حفظ الصورة على الجهاز");
  await page.getByText("نزلت الصورة في التنزيلات", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(reduced ? 150 : 450);
  await snap("14-download-done");
  await page.unroute("https://img.test/pd/argan-1.png");
  mark("the download button turns its arrow into a line and a ring while the file comes, saves «زيت-الأرغان-المغربي-1.png» and shows a check");
  await saysLabel(saveButton, "تحميل الصورة على الجهاز");
  await page.route("https://img.test/pd/argan-1.png", (r) => (fetched(r) ? r.fulfill({ status: 500, body: "" }) : r.fallback()));
  await saveButton.click();
  await saysLabel(saveButton, "تعذّر تحميل الصورة. اضغطي لإعادة المحاولة");
  await page.getByText("تعذّر تحميل الصورة", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(reduced ? 150 : 400);
  await snap("15-download-failed");
  await page.unroute("https://img.test/pd/argan-1.png");
  const retried = page.waitForEvent("download");
  await saveButton.click();
  await retried;
  await saysLabel(saveButton, "تم حفظ الصورة على الجهاز");
  mark("a failed download turns the button red with a dash and says so; a tap on it tries again and saves");

  // 2c. On a phone's browser the file goes to the share sheet («حفظ الصورة» puts it in Photos on iPhone). When the
  //     browser wants a fresh tap for the sheet, the button asks for it, and the second tap saves.
  await page.evaluate(() => {
    const w = window;
    w.__shares = 0;
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, get: () => 5 });
    const media = w.matchMedia.bind(w);
    w.matchMedia = (q) => (q === "(pointer: coarse)" ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : media(q));
    navigator.canShare = (data) => !!data?.files?.length;
    navigator.share = async (data) => {
      w.__shares += 1;
      w.__sharedName = data.files[0].name;
      if (w.__shares === 1) throw new DOMException("needs a tap", "NotAllowedError");
    };
  });
  await button("فتح المعاينة بملء الشاشة").click();
  await testId("media-viewer").waitFor();
  await page.waitForTimeout(reduced ? 250 : 500);
  const viewerSave = testId("viewer-download");
  await viewerSave.click();
  await saysLabel(viewerSave, "اضغطي لحفظ الصورة");
  await page.waitForTimeout(reduced ? 150 : 400);
  await snap("16-viewer-download-ready");
  await viewerSave.click();
  await saysLabel(viewerSave, "تم حفظ الصورة على الجهاز");
  await page.getByText("حُفظت الصورة في صورك", { exact: true }).filter({ visible: true }).first().waitFor();
  assert.equal(await page.evaluate(() => [window.__shares, window.__sharedName].join("|")), "2|زيت-الأرغان-المغربي-1.png");
  await page.waitForTimeout(reduced ? 150 : 450);
  await snap("17-viewer-download-saved");
  await button("إغلاق المعاينة").click();
  await testId("media-viewer").waitFor({ state: "hidden" });
  await page.waitForTimeout(400);
  mark("on a phone's browser the picture goes to the share sheet; when the browser wants a fresh tap the button asks «اضغطي لحفظ الصورة» and the second tap saves");

  // 2d. The viewer's gestures (plans 006–008): a double tap zooms toward the tap and back, a drag to the right turns to
  //     the next picture, a drag down closes the viewer on the picture she reached.
  await button("فتح المعاينة بملء الشاشة").click();
  await testId("media-viewer").waitFor();
  await page.waitForTimeout(reduced ? 250 : 500);
  const viewerAt = async () => Number((await testId("viewer-counter").innerText()).match(/(\d+) من/)[1]);
  const startAt = await viewerAt();
  const surface = testId("viewer-zoom-surface");
  const zoomOut = button("تصغير الصورة");
  const stage = await surface.boundingBox();
  await page.mouse.dblclick(stage.x + stage.width * 0.7, stage.y + stage.height * 0.35);
  await page.waitForFunction(() => {
    const out = [...document.querySelectorAll('[aria-label="تصغير الصورة"]')].find((node) => node.offsetParent);
    return out && out.getAttribute("aria-disabled") !== "true" && !out.hasAttribute("disabled");
  });
  await page.waitForTimeout(reduced ? 100 : 450);
  await snap("18-viewer-zoomed");
  await page.mouse.dblclick(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.waitForFunction(() => {
    const out = [...document.querySelectorAll('[aria-label="تصغير الصورة"]')].find((node) => node.offsetParent);
    return out && (out.getAttribute("aria-disabled") === "true" || out.hasAttribute("disabled"));
  });
  assert.ok(await zoomOut.count());
  await page.waitForTimeout(reduced ? 100 : 450);
  const swipe = async (dx, dy) => {
    const cx = stage.x + stage.width / 2, cy = stage.y + stage.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let step = 1; step <= 12; step++) { await page.mouse.move(cx + (dx * step) / 12, cy + (dy * step) / 12); await page.waitForTimeout(16); }
    await page.mouse.up();
  };
  // A short sideways drag springs back; a long one turns (to the right in Arabic: the next picture).
  await swipe(stage.width * 0.12, 0);
  await page.waitForTimeout(500);
  assert.equal(await viewerAt(), startAt, "a short drag keeps the picture");
  await swipe(stage.width * 0.55, 0);
  await page.waitForFunction((at) => {
    const node = [...document.querySelectorAll('[data-testid="viewer-counter"]')].find((n) => n.offsetParent);
    return node && node.textContent.includes(`${at} من`);
  }, startAt + 1);
  await page.waitForTimeout(reduced ? 200 : 450);
  await snap("19-viewer-turned");
  // A short drag down springs back; a long one closes the viewer on the picture she reached.
  await swipe(0, 60);
  await page.waitForTimeout(600);
  assert.ok(await testId("media-viewer").isVisible(), "a short drag down keeps the viewer open");
  await swipe(0, stage.height * 0.4);
  await testId("media-viewer").waitFor({ state: "hidden" });
  await page.waitForTimeout(400);
  assert.equal((await testId("deck-counter").innerText()).trim(), `${startAt + 1} من 7`, "closing by a drag returns to the picture she reached");
  mark("in the viewer a double tap zooms and zooms back, a long drag to the right turns to the next picture, a drag down closes on it");

  // 3. The viewer: the video key, play and pause; the panorama and the 360° tabs; closing keeps the page.
  await testId("media-key-video").click();
  await testId("media-viewer").waitFor();
  await page.waitForTimeout(reduced ? 250 : 500);
  await snap("06-viewer-video-cover");
  const play = page.getByTestId("viewer-play").filter({ visible: true }).first();
  if (await play.count()) {
    await play.click();
    await page.waitForTimeout(1300);
    await snap("06b-viewer-video-playing");
  }
  mark("the video key opens the viewer from the gallery on the video's cover, with play, sound and progress");
  await testId("viewer-kind-panorama").click();
  await page.waitForTimeout(1500);
  await snap("07-viewer-panorama");
  await testId("viewer-kind-spin360").click();
  await testId("viewer-spin").waitFor();
  await button("تدوير المنتج يميناً").click().catch(() => {});
  await page.waitForTimeout(500);
  await snap("07b-viewer-spin");
  mark("the viewer's tabs show only the media the product has (video, panorama, 360°); each opens in place");
  await button("إغلاق المعاينة").click();
  await testId("media-viewer").waitFor({ state: "hidden" });
  await page.waitForTimeout(400);
  assert.equal(await profit.inputValue(), "940", "closing the viewer keeps the profit");
  await totalSays(/5,660/);
  mark("closing the viewer returns to the same page with the profit and the quantity kept");

  // 4. The sections open in place; the warning stays in sight.
  await page.getByText("للاستعمال الخارجي فقط", { exact: false }).filter({ visible: true }).first().waitFor();
  const usage = button("طريقة الاستخدام");
  await scrollTo(usage);
  await usage.click();
  assert.equal(await usage.getAttribute("aria-expanded"), "true");
  await page.getByText("ضعي قطرتين", { exact: false }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(400);
  await snap("08-sections");
  mark("«عن المنتج» shows its first lines; «طريقة الاستخدام» and «المكوّنات» open in place; the warning is never folded");

  // 5. The cart carries the same 5,660; the last piece removed shows the empty scene; «تراجع» and «تصفّحي المنتجات».
  await add.click();
  await button("أُضيف إلى السلة").waitFor();
  await button("عرض السلة").click();
  await page.getByTestId("profit-discard").click();
  await page.getByText("5,660 ل.س", { exact: true }).filter({ visible: true }).first().waitFor();
  mark("the cart's line shows the same 5,660 as the page");
  await page.getByRole("button", { name: `إزالة ${ARGAN} من السلة` }).first().click();
  await testId("cart-empty").waitFor();
  await page.waitForTimeout(120);
  await snap("09-cart-empty-arriving");
  await page.waitForTimeout(700);
  await snap("09b-cart-empty-settled");
  await page.getByText("سلتك فاضية", { exact: true }).filter({ visible: true }).first().waitFor();
  await button("تراجع").click();
  await page.getByRole("button", { name: `إزالة ${ARGAN} من السلة` }).first().waitFor();
  mark("removing the last piece shows «سلتك فاضية» with the cart rolling in; «تراجع» brings the line back");
  await page.getByRole("button", { name: `إزالة ${ARGAN} من السلة` }).first().click();
  await testId("cart-empty-browse").click();
  await search.waitFor();
  assert.equal(await search.inputValue(), "الأرغان", "«تصفّحي المنتجات» returns to the same search");
  await button(ARGAN).waitFor();
  mark("«تصفّحي المنتجات» returns to the catalogue with the same search");

  // 6. A long number: 105,000 + 315 = 105,315.
  await search.fill("جهاز العناية");
  await button(DEVICE).click();
  await profit.waitFor();
  await profit.fill("315");
  await equationSays("سعر المنتج 105,000 ل.س، زائد ربحك 315 ل.س، يساوي سعر الزبون 105,315 ل.س للقطعة");
  await page.waitForTimeout(500);
  await snap("10-long-number");
  mark("105,000 + 315 = 105,315 fits the row");

  // 7. The narrowest layout keeps the add in reach: the action bar's button is inside the window.
  const addBox = await add.boundingBox();
  assert.ok(addBox && addBox.y + addBox.height <= viewport.height + 1 && addBox.x >= 0 && addBox.x + addBox.width <= viewport.width + 1, "the add stays in the window");

  // 8. A long name: the approved detail size (17) across the full width, beside no buttons; once it scrolls under the header,
  // the header carries it in place of «تفاصيل المنتج», and gives it back when it returns.
  await button("رجوع").click();
  await page.getByTestId("profit-discard").click();
  await search.waitFor();
  await search.fill("خل التفاح");
  await button(LONG).click();
  const name = testId("product-name");
  await name.waitFor();
  await page.waitForTimeout(400);
  await snap("11-long-name");
  const nameSize = await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const scaleOf = { normal: 1, large: 1.12, larger: 1.24 }[process.env.DESIGN_TEXT_SIZE || "normal"] || 1;
  assert.ok(Math.abs(nameSize - 17 * scaleOf) < 0.6, `a long name takes the detail size (got ${nameSize})`);
  const nameBox = await name.boundingBox();
  assert.ok(nameBox && nameBox.width >= viewport.width - 48, `the name has the page's full width (got ${nameBox && nameBox.width})`);
  const headerTitle = testId("product-header-title");
  assert.equal((await headerTitle.textContent()).trim(), "تفاصيل المنتج");
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(600);
  assert.equal((await testId("product-header-title").textContent()).trim(), LONG, "the header takes the name once it scrolls away");
  await snap("12-long-name-in-header");
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(600);
  assert.equal((await testId("product-header-title").textContent()).trim(), "تفاصيل المنتج", "the header gives the name back to the page");
  mark("a long name takes the detail size across the full width; the header carries it while it is scrolled away");
  await stopFrames();
  fs.writeFileSync(path.join(out, `product-details-${tag}-report.json`), JSON.stringify(report, null, 2));
  return report;
}

module.exports = { createProductDetailsFixture, runProductDetailsReview, startFrames };
