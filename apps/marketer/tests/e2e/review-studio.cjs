// Isolated Expo Web acceptance. Use a local test endpoint, no real accounts.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const sharp = require("sharp");
const { createGoalsFixture } = require("./review-goals.cjs");

const project = path.resolve(__dirname, "../../../..");
const exportRoot = path.resolve(process.argv[2] || "dist");
const evidence = path.resolve(process.argv[3] || "out/shots/studio");
fs.mkdirSync(evidence, { recursive: true });

const fixture = createGoalsFixture(),
  viewport = { width: 390, height: 844 },
  reducedMotion = process.env.STUDIO_VIDEO !== "1";
const date = (days) => new Date(Date.now() + days * 86400000).toISOString();
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const expires = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${encode({ alg: "HS256" })}.${encode({ sub: "u1", exp: expires, role: "authenticated" })}.sig`;
const user = {
  id: "u1",
  aud: "authenticated",
  role: "authenticated",
  email: "0912345678@sales.naturecare.local",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const shell = {
  staff_password_changed: { must_change_password: false },
  staff_my_profile: {
    name: "ليلى حسن",
    role: "marketer",
    team: "فريق دمشق",
    membership: "approved",
    province: "دمشق",
    must_change_password: false,
  },
  marketer_home_card_feed: [],
  app_brand_logo: null,
  marketer_live_orders: { as_of: date(0), orders: [] },
  marketer_home_preferences: { cards: [], goal: null },
  marketer_order_edit_requests: [],
  marketer_order_history: [],
  commerce_my_orders: [],
  marketer_read_notice: null,
  marketer_notice_history: [],
  marketer_activity: { notices: [], unread: 0, followups: [] },
  marketer_profit_preferences: {},
  marketer_save_profit_preference: null,
  marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
  commerce_catalog: { categories: [], provinces: [{ id: "pr1", name: "دمشق" }], areas: [], products: [] },
  commerce_my_order_events: [],
  marketer_shipping_orders: [],
  team_challenges: { enabled: false },
  commerce_checkout_options: { door_enabled: false, door_fee: 0, shamcash_enabled: false, methods: ["cash"] },
  marketer_google_signup_status: { available: false, eligible: false },
  earnings_my_statement: {
    balance: 120000,
    held: 0,
    settings: { enabled: true, min: 100, note: "", fee: null },
    entries: [],
    withdrawals: [],
  },
};

const cspMatch = fs.readFileSync(path.join(project, "netlify.toml"), "utf8").match(/Content-Security-Policy = "([^"]+)"/);
assert.ok(cspMatch, "The browser journey uses the deployed CSP");
const csp = cspMatch[1].replace("connect-src ", "connect-src https://studiopluslocaltests.supabase.co ");
const contentTypes = {
  ".js": "text/javascript",
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".json": "application/json",
};
const server = http.createServer((request, response) => {
  const relative = decodeURIComponent(request.url.split("?")[0]).replace(/^\/marketer(?=\/|$)/, "");
  const candidate = path.resolve(exportRoot, `.${relative}`);
  const file = path.extname(relative) ? candidate : path.join(exportRoot, "index.html");
  if (!file.startsWith(exportRoot + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, {
    "content-type": contentTypes[path.extname(file)] || "application/octet-stream",
    "content-security-policy": csp,
  });
  fs.createReadStream(file).pipe(response);
});

const urlPhoto = "https://studio.test/pack.png";
const product = {
  id: "p1",
  name: "سيروم النضارة",
  price: 85000,
  max_profit: 15000,
  max_order_qty: 10,
  category_id: "care",
  description: "عناية يومية",
  media: [{ kind: "image", url: urlPhoto }],
  free_offer: {
    id: "bundle",
    kind: "bundle",
    title: "عبوتان بسعر واحدة",
    description: "",
    buy_qty: 1,
    get_qty: 1,
    gift_product_id: null,
    gift_name: "",
    ends_at: date(2),
    max_per_order: null,
    remaining: null,
  },
};
shell.commerce_catalog = {
  ...shell.commerce_catalog,
  areas: [{ id: "ar1", province_id: "pr1", name: "المزة", delivery_fee: 2500 }],
  categories: [{ id: "care", name: "العناية" }],
  products: [product, { ...product, id: "p2", name: "زيت العناية", free_offer: null }],
};
shell.marketer_design_studio = [
  {
    id: "template",
    revision: 1,
    spec: {
      title: "حديقة الورد",
      theme: 2,
      layout: 0,
      font: 0,
      gallery: true,
      phrases: ["عبوتان بسعر واحدة", "لحظة عناية إلك", "اختيار اليوم"],
      badge: "",
    },
  },
];
// The default journey exercises both the old and the new edition. For the
// repeatable low-end profile start with the new one and throttle after login.
const slowdown = Number(process.env.STUDIO_CPU || 1);
const library = structuredClone(shell.marketer_design_studio[0]);
library.id = "library";
library.spec.title = "مكتبة التصنيفات";
library.spec.collection = "library";
shell.marketer_design_studio.push(library);
if (slowdown > 1) shell.marketer_design_studio.reverse();
let amount = 85000;
let offline = false;
async function run() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    ...(process.env.BROWSER_BINARY ? { executablePath: process.env.BROWSER_BINARY } : {}),
    proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
  });
  const context = await browser.newContext({
    viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    locale: "ar",
    serviceWorkers: "block",
    recordVideo: process.env.STUDIO_VIDEO ? { dir: evidence, size: viewport } : undefined,
    reducedMotion: reducedMotion ? "reduce" : "no-preference",
  });
  await context.addInitScript(() => localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })));
  await context.route(urlPhoto, (r) =>
    r.fulfill({
      path: process.env.STUDIO_FIXTURE || path.join(project, "apps/marketer/assets/marketer-mark.png"),
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => (console.error(error), errors.push(error.message)));
  await context.route(/^https:\/\/[^/]+\.supabase\.co\/|^http:\/\/127\.0\.0\.1:54321\//, async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const json = (body, status = 200) =>
      route.fulfill({ status, headers, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(body) });
    if (route.request().method() === "OPTIONS") return json(null, 204);
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop();
    const body = JSON.parse(route.request().postData() || "{}");
    if (url.pathname.endsWith("/auth/v1/token"))
      return json({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: expires, user });
    if (url.pathname.endsWith("/auth/v1/settings")) return json({ external: { google: false }, disable_signup: true });
    if (url.pathname.endsWith("/auth/v1/user")) return json({ ...user, identities: [] });
    if (url.pathname.endsWith("/auth/v1/logout")) return json(null, 204);
    if (url.pathname.endsWith("/functions/v1/app-diagnostics")) return json({ accepted: true }, 202);

    if (name === "marketer_design_quote") {
      if (offline) return route.abort("connectionfailed");
      assert.equal(body.p_items[0].product_id, "p1");
      assert.doesNotMatch(JSON.stringify(body), /963|ليلى|زهرة|blob:|file:|data:image|logo/);
      assert.ok(!("p_area" in body || "p_province" in body));
      const delivery = body.p_delivery ?? 2500;
      if (delivery < 2500) return json({ message: "الأجرة أقل من الحد الأدنى" }, 400);
      return json({
        minimum_delivery: 2500,
        included_delivery: delivery,
        goods: amount,
        free_delivery: false,
        amount: amount + delivery,
        discount: 0,
        expires: null,
        items: ["paid", "free"].map((role) => ({
          product_id: "p1",
          name: product.name,
          image: urlPhoto,
          cutout: true,
          qty: 1,
          unit_price: role === "free" ? 0 : amount,
          offer: { id: "bundle", role, regular_unit_price: amount },
        })),
      });
    }
    if (name === "commerce_quote_order" || name === "commerce_quote_order_v2") {
      const profit = body.p_items[0].profit;
      return json({
        revision: "q" + profit,
        items_total: 85000 + profit,
        total: 87500 + profit,
        delivery_fee: 2500,
        items: ["paid", "free"].map((role) => ({
          product_id: "p1",
          qty: 1,
          name: product.name,
          unit_price: role === "free" ? 0 : 85000 + profit,
          profit: role === "free" ? 0 : profit,
          offer: { ...product.free_offer, role, for_product: "p1", regular_unit_price: 85000 + profit },
        })),
      });
    }
    if (name === "marketer_availability_check")
      return json({ province_id: "pr1", area_id: "ar1", items: [{ product_id: "p1", state: "immediate", qty: 2 }] });
    if (fixture.route(route, url, json)) return;
    if (name in shell) return json(shell[name]);
    return json({ message: "Unexpected fixture request: " + url.pathname }, 404);
  });

  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();

  const shot = async (n) => {
    await page.waitForTimeout(process.env.STUDIO_VIDEO ? 930 : 480);
    await page.screenshot({ path: path.join(evidence, n + ".png") });
  };
  const tap = async (loc) => {
    await loc.first().tap({ timeout: 4500 });
    await page.waitForTimeout(350);
  };
  const text = (name) => page.getByText(name, { exact: true });
  try {
    await page.goto(origin);
    await page.getByLabel("رقم الموبايل", { exact: true }).fill("0912345678");
    await page.getByLabel("كلمة المرور", { exact: true }).fill("good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
    await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
    await tap(button("NatureCare Plus"));

    await tap(page.getByTestId("plus-nav-studio"));
    await shot("home");
    if (slowdown > 1) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
      page.setDefaultTimeout(25000);
    }
    const metrics = { cpu: slowdown };
    const start = performance.now();
    await page.getByTestId("studio-create").tap();
    await page.waitForFunction(
      () => document.querySelector('canvas[aria-label="معاينة التصميم"]')?.getContext("2d").getImageData(4, 4, 1, 1).data[3] > 0,
    );
    metrics.previewMs = Math.round(performance.now() - start);
    await page.getByText(/السعر شامل التوصيل 87,500/).waitFor();
    metrics.quoteMs = Math.round(performance.now() - start);
    await shot("initial");
    await tap(text("السعر"));
    assert.equal(await text("اختاري المنطقة").count(), 0);
    await page.getByText(/الحد الأدنى المتاح 2,500/).waitFor();
    await tap(text("أحدّد المبلغ"));
    const fee = page.getByLabel("أجرة التوصيل بالليرة", { exact: true });
    await fee.fill("١٠٠٠");
    await text("الأجرة أقل من الحد الأدنى").waitFor();
    assert.equal(await page.getByTestId("studio-review").count(), 0);
    await fee.fill("٥٬٠٠٠");
    await page
      .getByText(/الإجمالي 90,000/)
      .last()
      .waitFor();
    await shot("price");
    await tap(text("القالب"));
    await shot("editor");
    if (slowdown === 1) {
      await tap(text("ورد جوري"));
      await tap(text("مكتبة التصنيفات"));
    }
    await tap(button("حرير الليلك"));
    await tap(text("ستوري"));
    await shot("story");
    await tap(text("توقيعي"));
    await tap(text("إضافة واتساب"));
    const phone = page.getByLabel("رقم واتساب", { exact: true });
    await phone.fill("٠٩٣٣");
    assert.ok(await page.getByTestId("studio-review").isDisabled());
    await phone.fill("٠٩٣٣١٢٣٤٥٦");
    await tap(text("إظهار اسمي · ليلى حسن"));
    await page.getByLabel("الاسم على الإعلان", { exact: true }).fill("زهرة");
    const fileChoice = page.waitForEvent("filechooser");
    await tap(text("إضافة شعاري"));
    await (await fileChoice).setFiles(path.join(project, "apps/marketer/assets/marketer-mark.png"));
    await text("إزالة شعاري").waitFor();
    await shot("signature");
    await tap(page.getByTestId("studio-save"));
    await tap(page.getByTestId("studio-review"));
    await shot("review");
    const exported = await page
      .getByText(/منها 1 مجاناً/)
      .last()
      .innerText();
    assert.match(exported, /90,000 ل.س شامل التوصيل/);
    assert.match(exported, /زهرة/);
    assert.match(exported, /WhatsApp/);
    assert.doesNotMatch(exported, /دمشق|المزة|لا يشمل|قبل أجور|بدون أجور/);
    for (const [name, h] of [
      ["منشور", 1080],
      ["طولي", 1350],
      ["ستوري", 1920],
    ]) {
      await tap(text(name));
      const dl = page.waitForEvent("download", { timeout: 20000 });
      const t = performance.now();
      await page.getByTestId("studio-download").tap();
      const file = path.join(evidence, h + ".png");
      await (await dl).saveAs(file);
      metrics["png" + h + "Ms"] = Math.round(performance.now() - t);
      const meta = await sharp(file).metadata();
      assert.deepEqual([meta.width, meta.height], [1080, h]);
    }
    const bundle = page.waitForEvent("download", { timeout: 30000 });
    const t = performance.now();
    await text("تنزيل الصور والنص في ملف ZIP").tap();
    await (await bundle).saveAs(path.join(evidence, "package.zip"));
    metrics.zipMs = Math.round(performance.now() - t);
    fs.writeFileSync(path.join(evidence, "metrics.json"), JSON.stringify(metrics));
    console.log("Studio mobile browser (ms)", metrics);
    amount = 90000;
    await tap(page.getByTestId("studio-download"));
    await shot("change");
    await tap(text("اعتماد التحديث وإعادة المعاينة"));
    await tap(page.getByRole("button", { name: "رجوع", exact: true }).last());
    await tap(text("مكتبتي"));
    await tap(text("متابعة التصميم"));
    await tap(text("توقيعي"));
    await shot("reopened");
    assert.equal(await phone.count(), 0);
    assert.equal(await text("إزالة شعاري").count(), 0);
    assert.equal(await text("زهرة").count(), 0);
    await tap(text("السعر"));
    await tap(text("إظهار سعر الزبونة"));
    await tap(page.getByTestId("studio-review"));
    await shot("hidden");
    const caption = await page
      .getByText(/منها 1 مجاناً/)
      .last()
      .innerText();
    assert.doesNotMatch(caption, /963|ليلى|ل[.]س/);
    offline = true;
    await tap(page.getByTestId("studio-download"));
    await text("إعادة المحاولة").waitFor();
    await shot("offline");
    offline = false;
    await tap(text("إعادة المحاولة"));
    await tap(page.getByTestId("studio-review"));
    await tap(page.getByRole("button", { name: "رجوع", exact: true }).last());
    await tap(page.getByRole("button", { name: "رجوع", exact: true }).last());
    await tap(text("مكتبتي"));
    await tap(text("إنشاء طلب بسعر الإعلان"));
    await page.getByText("سعر الإعلان شامل التوصيل", { exact: true }).waitFor();
    await shot("linked");
    await page.fill('input[aria-label="اسم الزبون"]', "هبة الشامي");
    await page.fill('input[aria-label="رقم موبايل الزبون"]', "0933111222");
    await tap(button("التالي"));
    await page.fill('[aria-label="العنوان التفصيلي"]', "بالقرب من الحديقة");
    await tap(text("اختاري المنطقة"));
    await tap(text("دمشق"));
    await tap(text("المزة"));
    const priceButton = button("مراجعة السعر وأجرة التوصيل");
    await priceButton.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await priceButton.click();
    await text("أوافق على تعديل ربحي لهذا الطلب").waitFor();
    assert.equal(await page.getByText(/عاد السعر العادي/).count(), 0);
    await shot("mismatch");
    assert.ok(await button("تأكيد وإرسال الطلب").isDisabled());
    await tap(text("أوافق على تعديل ربحي لهذا الطلب"));
    await text("الإجمالي يطابق سعر الإعلان").waitFor();
    assert.ok(await button("تأكيد وإرسال الطلب").isEnabled());
    await shot("matched");
    assert.deepEqual(errors, []);
    console.log("Studio passed");
  } catch (e) {
    await shot("failure");
    console.log((await page.locator("body").innerText()).slice(-800));
    throw e;
  } finally {
    await context.close();
    await browser.close();
  }
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
