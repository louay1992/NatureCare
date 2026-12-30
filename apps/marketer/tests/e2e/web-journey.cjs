// Browser journey of the connected marketer app against a fake NatureCare server (all network answered locally).
// Usage: node tests/e2e/web-journey.cjs <exported web dir> <screenshots dir>
const playwright = require("playwright");
const { chromium } = playwright;
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const dayReview = process.env.REVIEW_AI_DAY === "1" ? require("./review-ai-day.cjs") : null;
const { openAllProducts } = require("./products-entry.cjs");
const root = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3] || "shots");
fs.mkdirSync(out, { recursive: true });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
// Like Supabase Auth, keep the session identity in the access token used to restore offline data.
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated", session_id: "80000000-0000-4000-8000-000000000001" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: ("وصف " + name + " طويل يتجاوز سطراً واحداً ليختبر التفاف النص العربي داخل البطاقة. ").repeat(4), price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
let orders = [{ id: "o1", order_no: 101, status: "no_answer", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];
const jasmineReview = process.env.REVIEW_JASMINE === "1";
if (jasmineReview) {
  for (const n of [102,103,104,105,106]) orders.push({...orders[0], id:"o"+n, order_no:n, status:"in_delivery",
    customer_name:"سلمى "+n,customer_address:"المزّة، البناء "+n});
}
let submitted = 0;
let modern = false, priceDecision = null, resolved = false, noticeRead = false, pointsRead = false;
const request = { id: "pricing-1", order_id: "o1", order_no: 101, customer_name: "ريم أحمد", status: "pending",
  captain: "سامي", created_at: new Date().toISOString(), items: [{ product_id: "p2", name: "شامبو", qty: 2, price: 30000, max_profit: 5000 }] };
const submissionIds = [];
let savedProfit = process.env.PRODUCTS_HOME_STATE === "pricing" ? { h5: 0 } : {};
const pricingDesk = require("./pricing-desk-fixture.cjs").createPricingDesk({ catalog, pinned: new Set(["h5"]), profits: { get: () => savedProfit, set: (next) => { savedProfit = next; } } });
const clubSaves = [];
let trackingFeed = [];
let homeLayout = { cards: [], goal: null };
// How the server answers her saved home cards: refused while `fail`, waiting while `held` (a promise).
const homeRead = { fail: false, held: null };
const statement = { balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "" }, entries: [
  { id: 52, kind: "admin_reward", amount: 20000, at: new Date().toISOString(), reason: "تحقيق الهدف" },
  { id: 51, kind: "order_profit", amount: 50000, at: new Date().toISOString(), order_no: 103 },
  { id: 50, kind: "admin_deduction", amount: -10000, at: new Date().toISOString(), reason: "تسوية الحساب" },
  { id: 49, kind: "admin_deposit", amount: 60000, at: new Date().toISOString(), reason: "إيداع مسجل" },
], withdrawals: [
  { id: "payment-1", status: "paid", amount: 30000, requested_at: "2026-11-15T10:00:00Z", decided_at: "2026-11-16T10:00:00Z" },
  { id: "payment-2", status: "pending", amount: 20000, requested_at: "2026-11-17T10:00:00Z" },
] };
const withdrawalIds = new Set();
let pickupCount = 0;
let walletReads = 0;
let memberName = "ليلى حسن";
const campaign = { id: "11111111-1111-4111-8111-111111111111", name: "عناية مختارة", description: "اختاري من الكتالوج", image_url: img, target_type: "section", target_value: "products" };
orders.push({ ...orders[0], id: "delivered-1", order_no: 103, customer_name: "ريم القبّاني", customer_phone: "0933100199",
  status: "delivered", delivered_at: new Date().toISOString(), status_at: new Date().toISOString(),
  items: [{ ...orders[0].items[0], points_per_unit: 3 }] });
const orderReview = process.env.REVIEW_ORDERS === "1" ? require("./review-orders.cjs").createOrderReviewFixture(orders) : null;
// «طلباتي», the compact top section: review-orders-toolbar.cjs.
const ordersToolbarReview = process.env.REVIEW_ORDERS_TOOLBAR === "1" ? require("./review-orders-toolbar.cjs").createOrdersToolbarFixture(orders) : null;
const exchangeReview = process.env.REVIEW_EXCHANGES === "1" ? require("./review-exchanges.cjs").createExchangeFixture() : null;
const changesReview = process.env.REVIEW_CHANGES === "1" ? require("./review-changes.cjs").createChangesFixture() : null;
// «معرض الزبائن» (customer app plan, phase 1): review-showcase.cjs, with the journey's catalogue and saved profits.
const showcaseReview = process.env.REVIEW_SHOWCASE === "1" ? require("./review-showcase.cjs").createShowcaseFixture(catalog, savedProfit) : null;
showcaseReview?.install();
const clubReview = process.env.REVIEW_CLUB === "1" ? require("./review-club.cjs").createClubFixture() : null;
const rewardVouchersReview = process.env.REVIEW_REWARD_VOUCHERS === "1" ? require("./review-reward-vouchers.cjs").createRewardVouchersFixture(statement) : null;
const plusReview = process.env.REVIEW_PLUS === "1" ? require("./review-plus.cjs").createPlusFixture(statement) : null;
const ambienceReview = process.env.REVIEW_AMBIENCE === "1" ? require("./review-ambience.cjs").createAmbienceFixture() : null;
// The two views of the rewards store (cards by default, the list) and the choice kept per account: review-gallery.cjs.
const galleryReview = process.env.REVIEW_GALLERY === "1" ? require("./review-gallery.cjs").createGalleryFixture() : null;
const investReview = process.env.REVIEW_INVEST === "1" ? require("./invest-fixture.cjs").createInvestFixture(statement) : null;
// «أهدافي» (personal goals) and «تحدّي الفريق»: review-goals.cjs and review-challenges.cjs.
const goalsReview = process.env.REVIEW_GOALS === "1" ? require("./review-goals.cjs").createGoalsFixture() : null;
const challengesReview = process.env.REVIEW_CHALLENGES === "1" ? require("./review-challenges.cjs").createChallengesFixture() : null;
const celebrationReview = process.env.REVIEW_CELEBRATION === "1" ? require("./review-celebration.cjs").createCelebrationFixture() : null;
const draftsReview = process.env.REVIEW_DRAFTS === "1" ? require("./review-drafts.cjs").createDraftsFixture() : null;
const shippingReview = process.env.REVIEW_SHIPPING === "1" ? require("./review-shipping.cjs").createShippingFixture(orders) : null;
const stockReview = process.env.REVIEW_STOCK === "1" ? require("./review-stock.cjs").createStockFixture() : null;
const paymentReview = process.env.REVIEW_PAYMENT === "1" ? require("./review-payment.cjs").createPaymentFixture() : null;
const returnsReview = process.env.REVIEW_RETURNS === "1" ? require("./review-returns.cjs").createReturnsFixture() : null;
// The notification centre after the owner's video audit (6 December 2026): review-notifications.cjs.
const notificationsReview = process.env.REVIEW_NOTIFICATIONS === "1" ? require("./review-notifications.cjs").createNotificationsFixture() : null;
// The team chat on Realtime (spec C1.5), with a fake Realtime socket: review-team-chat.cjs.
const teamChatReview = process.env.REVIEW_TEAM_CHAT === "1" ? require("./review-team-chat.cjs").createTeamChatFixture() : null;
const iconsReview = process.env.REVIEW_ICONS === "1" ? require("./review-icons.cjs").createIconsFixture(catalog) : null;
// Sharing and media on the web build (cards, receipt photo, text, profile photo crop, «عن المنتج»): review-share.cjs.
const shareReview = process.env.REVIEW_SHARE === "1" ? require("./review-share.cjs").createShareFixture(orders, catalog) : null;
// The account and preference icons (phase 2 of «متحرّك وتفاعلي»): review-icons-account.cjs.
const accountIconsReview = process.env.REVIEW_ICONS_ACCOUNT === "1" ? require("./review-icons-account.cjs").createAccountIconsFixture() : null;
const placeReview = process.env.REVIEW_PLACE === "1" ? require("./review-place.cjs").createPlaceFixture() : null;
// «المنتجات», the tab's entry (owner's catalogue brief, 5 December 2026): review-products-home.cjs.
// The home's hero stage (review-home-stage.cjs): every panel filled with synthetic data, for the owner's preview.
const homeStageReview = process.env.REVIEW_HOME_STAGE === "1" ? require("./review-home-stage.cjs").createHomeStageFixture(catalog) : null;
homeStageReview?.install(catalog);
// Quick searches over 4,603 products on a slowed processor (22 December 2026): review-catalogue-search.cjs.
const catalogueSearchReview = process.env.REVIEW_CATALOGUE_SEARCH === "1" ? require("./review-catalogue-search.cjs").createCatalogueSearchFixture() : null;
catalogueSearchReview?.install(catalog);
const productsHomeReview = process.env.REVIEW_PRODUCTS_HOME === "1" ? require("./review-products-home.cjs").createProductsHomeFixture(catalog) : null;
productsHomeReview?.install(catalog);
const cardControls = productsHomeReview?.state === "cards" ? require("./review-card-controls.cjs") : null;
cardControls?.install(catalog, savedProfit);
// Time-limited discounts (offers phase 2, 7 December 2026): review-offers.cjs, on top of the products entry's fixture.
const offersReview = process.env.REVIEW_OFFERS === "1" ? require("./review-offers.cjs").createOffersFixture(catalog, orders, savedProfit) : null;
offersReview?.install(catalog);
// Product options (phase 3, 7 December 2026): review-options.cjs, on top of the products entry's fixture.
const optionsReview = process.env.REVIEW_OPTIONS === "1" ? require("./review-options.cjs").createOptionsFixture(catalog) : null;
optionsReview?.install(catalog);
// Free-piece offers (phase 5) and basket gifts (phase 6, FREE_OFFERS_PHASE=6), 7 December 2026: review-free-offers.cjs.
const freeOffersReview = process.env.REVIEW_FREE_OFFERS === "1" ? require("./review-free-offers.cjs").createFreeOffersFixture(catalog, orders) : null;
freeOffersReview?.install(catalog);
// The product page's price card, deck and viewer, and the empty cart (7 December 2026): review-product-details.cjs.
const productDetailsReview = process.env.REVIEW_PRODUCT_DETAILS === "1" ? require("./review-product-details.cjs").createProductDetailsFixture(catalog) : null;
productDetailsReview?.install(catalog);
// Loading templates, each region waiting on its own part (7 December 2026): review-skeleton-loading.cjs.
const skeletonReview = process.env.REVIEW_SKELETON === "1" ? require("./review-skeleton-loading.cjs").createSkeletonFixture() : null;
skeletonReview?.install(catalog);
let registered = null, membership = "approved", mustChange = false, changedTo = "";
// The one-time codes (marketer-otp, owner's request of 9 December 2026): every code is 123456, as the server answers
// until an SMS or WhatsApp provider is linked. `otpRequired` turns the sign-in second step on for a part of the journey;
// a password sign-in starts an unverified session, a verified code or a claimed ticket verifies it.
let otpRequired = false, sessionVerified = true, otpLeft = 5, resetTo = "";
const otpState = { verifies: [], starts: [], resets: [], claims: [], remembers: 0, trusts: [] };
const rememberedToken = "d".repeat(64);
let googleLinkAttempts = 0, lastPasswordLogin = null;
const brandAsks = [];
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const club = { club_schema:1, available:130, expected:40, reserved:0, expiring:5, debt:0, level_days:30, level_points:600,
  preferences:{target_reward:null,account_target:false,garden:"compact",expiry_reminders:true,remind_days:7}, favourites:[],target:null,
  tiers:[{id:1,title:"بداية",threshold:0,benefits:""},{id:2,title:"متألقة",threshold:500,benefits:"إنجازك محفوظ"},{id:3,title:"متميزة",threshold:1500,benefits:""}],
  rewards:[{id:"gift-kit",name:"مجموعة العناية",description:"هدية للعناية اليومية",kind:"product",category:"product",points:120,cash:0,quantity:3,image_url:img,terms:"هدية للاستعمال الشخصي",delivery_method:"توصيل مع الكابتن دون أجرة إضافية"},
    {id:"sales-kit",name:"حقيبة عرض",description:"لتنظيم العينات",kind:"gift",category:"sales",points:200,cash:0,quantity:2}],
  lots:[],claims:[],goals:[{id:"goal-1",title:"هدف العناية",progress:2,target:5,reward:"منتج هدية",ends_at:hoursAgo(-10*24),voucher_kind:"percent",voucher_value:"10.00",voucher_cap:"20000.00",voucher_days:14},
    {id:"goal-2",title:"تحدي سيروم الورد",progress:8,target:8,reward:"قسيمة 25,000 ل.س تُضاف إلى الرصيد",ends_at:hoursAgo(-12*24),voucher_kind:"fixed",voucher_value:"25000.00",voucher_days:10}] };
// Goal vouchers (supabase/migrations/20261202070000_goal_vouchers.sql): one of each status.
Object.assign(club, { voucher_schema: 1, vouchers: [
  { id: "voucher-fixed", code: "NC-7A2F-19C4", goal_id: "goal-2", title: "تحدي سيروم الورد", kind: "fixed", value: "25000.00", cap: null, issued_at: hoursAgo(20), expires_at: hoursAgo(-9 * 24), state: "active", status: "active" },
  { id: "voucher-percent", code: "NC-0B3D-88E1", goal_id: "goal-old", title: "هدف تشرين", kind: "percent", value: "10.00", cap: "20000.00", issued_at: hoursAgo(5 * 24), expires_at: hoursAgo(-40), state: "active", status: "active" },
  { id: "voucher-used", code: "NC-5C1E-0D7A", goal_id: "goal-old2", title: "أسبوع العناية", kind: "fixed", value: "15000.00", cap: null, issued_at: hoursAgo(20 * 24), expires_at: hoursAgo(6 * 24), state: "used", status: "used", used_at: hoursAgo(12 * 24), amount: "15000.00" },
  { id: "voucher-expired", code: "NC-91AB-44F2", goal_id: "goal-old3", title: "تحدي الخريف", kind: "percent", value: "5.00", cap: "10000.00", issued_at: hoursAgo(40 * 24), expires_at: hoursAgo(26 * 24), state: "active", status: "expired" },
], voucher_orders: [
  { id: "voucher-order-1", order_no: 104, created_at: hoursAgo(72), delivered_at: hoursAgo(50), base: "86000.00" },
  { id: "voucher-order-2", order_no: 105, created_at: hoursAgo(30), delivered_at: hoursAgo(10), base: "240000.00" },
] });
// «اللقب الحي» (review-rank.cjs): the club with the four default ranks and level points it changes during the review.
const rankReview = process.env.REVIEW_RANK === "1" ? require("./review-rank.cjs").createRankFixture(club) : null;
// «نمط الأيقونات» phase 2 (review-icons-products.cjs): products, tab bar and preview tools in both icon styles.
const iconsProductsReview = process.env.REVIEW_ICONS_PRODUCTS === "1" ? require("./review-icons-products.cjs").createIconsProductsFixture(catalog) : null;
const voucherCalls = [];
const goalPrizes = process.env.REVIEW_GOAL_PRIZES === "1" ? require("./review-goal-prizes.cjs").prepare(club) : null;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
// PRODUCTION_CSP=<path of the site's Netlify config>: every page carries the production Content-Security-Policy from that
// file, so a request the live site refuses (fetch of a data: URI, an unlisted host) fails here too.
const productionCsp = process.env.PRODUCTION_CSP
  ? /^Content-Security-Policy = "([^"]+)"/m.exec(fs.readFileSync(path.resolve(process.env.PRODUCTION_CSP), "utf8"))[1] : null;
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
  const t = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".ttf": "font/ttf", ".webp": "image/webp", ".m4a": "audio/mp4" }[path.extname(f)] || "application/octet-stream";
  r.writeHead(200, { "content-type": t, ...(productionCsp ? { "content-security-policy": productionCsp } : {}) }); fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const adReview = process.env.REVIEW_ADS === "1" ? await require("./review-ad-funding.cjs").createAdReview() : null;
  const supervisorAdsReview = process.env.REVIEW_ADS_SUPERVISOR === "1" ? await require("./review-ad-funding-supervisor.cjs").createSupervisorAdsReview() : null;
  // RECORD_SCALE=2 (with the headless shell as BROWSER_BINARY) records the video at the device pixel ratio: the screencast
  // of an emulated viewport keeps CSS pixels, so the window itself is drawn at that scale instead.
  const width = Number(process.env.VIEWPORT_WIDTH || 390), height = Number(process.env.VIEWPORT_HEIGHT || 800);
  const scale = process.env.RECORD_MOTION === "1" ? Number(process.env.RECORD_SCALE || 0) : 0;
  // BROWSER_ENGINE=webkit: Safari's engine (the iPhone checks), with IS_MOBILE=1 and an iPhone USER_AGENT.
  // A UTF-8 locale, as on any phone or desktop: without one (a bare CI container) Chromium cannot write a download's
  // Arabic file name and calls every saved file «download».
  const browser = process.env.BROWSER_ENGINE === "webkit" ? await playwright.webkit.launch() : await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined,
    env: { ...process.env, LANG: process.env.LANG || "C.UTF-8", LC_ALL: process.env.LC_ALL || "C.UTF-8" },
    args: [...(process.env.BROWSER_ARGS ? JSON.parse(process.env.BROWSER_ARGS) : []),
      ...(scale ? [`--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`] : [])] });
  const ctx = await browser.newContext({
    ...(scale ? { viewport: null } : { viewport: { width, height }, deviceScaleFactor: Number(process.env.DEVICE_SCALE || 2) }),
    ...(process.env.IS_MOBILE === "1" ? { isMobile: true, hasTouch: true } : {}),
    ...(process.env.USER_AGENT ? { userAgent: process.env.USER_AGENT } : {}),
    reducedMotion: process.env.REDUCED_MOTION === "1" ? "reduce" : "no-preference",
    locale: "ar",
    ...(process.env.RECORD_MOTION === "1" ? { recordVideo: { dir: path.join(out, "motion"), size: scale ? { width: width * scale, height: height * scale } : { width: 390, height: 800 } } } : {}),
  });
  const page = await ctx.newPage();
  const followup = width === 390 && height === 800 && process.env.TRACKING_JOURNEY === "1";
  const ticket = "12341234-abcd-4321-9988-111111111111";
  const message = "تم إنشاء طلبك رقم 102 لدى NatureCare. التأكيد اختياري.\nhttps://order.nature-care.net/#" + ticket;
  let response = "pending", draftRequests = 0, settled = 0;
  if (["dual", "reprice", "additional"].includes(offersReview?.limitedState)) await page.clock.install();
  // The reviews reload to open the app afresh. The address now names the screen she was on (src/live/web/routes.ts) and
  // a plain reload reopens it, so drop it first; the restore itself is covered by tests/e2e/web-navigation.cjs.
  const reloadPage = page.reload.bind(page);
  page.reload = async (options) => {
    await page.evaluate(() => { const url = new URL(location.href); url.searchParams.delete("s"); history.replaceState(history.state, "", url.pathname + url.search + url.hash); }).catch(() => {});
    return reloadPage(options);
  };
  // When the recording starts, so a review can cut its video by its own timeline (review-ambience).
  global.__recordStart = Date.now();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A render error caught by the app's error screen is only logged: kept to explain a failed run.
  const logged = [];
  page.on("console", (m) => { if (m.type() === "error") logged.push(m.text().slice(0, 1500)); });
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  // Registered later, so it wins for the console logo: the launcher icon file stands in for an occasion logo.
  await page.route("https://img.test/occasion-logo.png", (r) => r.fulfill({ path: path.join(__dirname, "../../assets/marketer-icon.png"), contentType: "image/png" }));
  if (productsHomeReview) await productsHomeReview.images(page);
  if (homeStageReview) await homeStageReview.images(page);
  if (offersReview) await offersReview.images(page);
  if (optionsReview) await optionsReview.images(page);
  if (freeOffersReview) await freeOffersReview.images(page);
  if (productDetailsReview) await productDetailsReview.images(page);
  if (skeletonReview) await skeletonReview.images(page);
  const fixtureServer = (process.env.TEST_SERVER_URL || "https://kppfaheorfkpifihjcpw.supabase.co").replace(/\/$/, "");
  const photos = process.env.REVIEW_PHOTO_QUALITY === "1" ? require("./review-photo-quality.cjs").fixture(catalog, fixtureServer) : null;
  await page.route(fixtureServer + "/**", async (r) => {
    const u = new URL(r.request().url()); const j = (b, s = 200) => r.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b), headers: { "access-control-allow-origin": "*" } });
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (dayReview && (u.pathname.endsWith("/functions/v1/nature-ai") || u.pathname.endsWith("/nature_ai_initiative"))) return j(dayReview.reply(r.request().postDataJSON()));
    if (followup && u.pathname.endsWith("/express_my_order") && r.request().postDataJSON().p_order === "o2") {
      const dispute = response === "dispute";
      return j({id:"o2", number:102, total:55000, fee:5000, phase:"regular", approval:response,
        dispute:dispute ? {agreed:52000,shown:55000,difference:3000,issues:[]} : null, response:{
          approval:response, revision:dispute || response==="resolved" ? 2 : 1, can_share:response==="pending",
          required:false, consent:true, can_settle:dispute, issue:dispute ? "price" : null,
        }});
    }
    if (followup && u.pathname.endsWith("/express_staff")) {
      assert.deepEqual(r.request().postDataJSON(), {p_order:"o2",p_revision:2,p_action:"settle",
        p_data:{reason:"clarified",total:55000,contacted:true}});
      settled++;
      response="resolved";
      return j({ok:true});
    }
    if (followup && u.pathname.endsWith("/express_order_link")) {
      const arg = r.request().postDataJSON();
      assert.equal(arg.p_order,"o2");
      assert.equal(arg.p_revision,1);
      if (arg.p_mode === "seller") return j({ticket});
      assert.equal(arg.p_mode,"seller_whatsapp");
      assert.equal(arg.p_consent,true);
      draftRequests++;
      return j({phone:"963933111222", message});
    }
    if (skeletonReview && await skeletonReview.route(r, u)) return;
    if (homeStageReview?.route(r, u, j)) return;
    if (adReview && await adReview.route(r, u, j)) return;
    if (supervisorAdsReview && await supervisorAdsReview.route(r, u, j)) return;
    if (ordersToolbarReview?.route(r, u, j)) return;
    if (exchangeReview?.route(r, u, j)) return;
    if (changesReview?.route(r, u, j)) return;
    if (showcaseReview?.route(r, u, j)) return;
    if (clubReview?.route(r, u, j)) return;
    if (rewardVouchersReview?.route(r, u, j)) return;
    if (goalPrizes?.route(r, u, j)) return;
    if (plusReview?.route(r, u, j)) return;
    if (ambienceReview?.route(r, u, j)) return;
    if (galleryReview?.route(r, u, j)) return;
    if (investReview?.route(r, u, j)) return;
    if (goalsReview?.route(r, u, j)) return;
    if (challengesReview?.route(r, u, j)) return;
    if (celebrationReview?.route(r, u, j)) return;
    if (shippingReview?.route(r, u, j)) return;
    if (stockReview?.route(r, u, j)) return;
    if (paymentReview?.route(r, u, j)) return;
    if (returnsReview?.route(r, u, j)) return;
    if (notificationsReview && await notificationsReview.route(r, u, j)) return;
    if (teamChatReview && await teamChatReview.route(r, u, j)) return;
    if (placeReview?.route(r, u, j)) return;
    if (rankReview?.route(r, u, j)) return;
    if (iconsProductsReview?.route(r, u, j)) return;
    if (iconsReview?.route(r, u, j)) return;
    if (shareReview && await shareReview.route(r, u, j)) return;
    if (accountIconsReview?.route(r, u, j, { catalog, orders: () => orders })) return;
    if (u.pathname.endsWith('/functions/v1/app-diagnostics')) {
      const event = r.request().postDataJSON();
      assert.equal(event.app, 'marketer');
      assert.ok(event.event_id && !('message' in event) && !('request' in event));
      return j({accepted:true},202);
    }
    if (u.pathname.endsWith("/functions/v1/marketer-otp")) {
      const b = JSON.parse(r.request().postData() || "{}");
      const challenge = (purpose, phone) => ({ challenge: "challenge-" + purpose, phone: phone ? phone.slice(0, 2) + "•• ••• " + phone.slice(-3) : "09•• ••• 678",
        channel: "sms", expires_in: 300, resend_in: 30, demo_code: "123456" });
      if (b.action === "start") {
        otpState.starts.push(b.purpose); otpLeft = 5;
        if (b.purpose === "reset" && b.phone !== "0912345678") return j({ error: "لا يوجد حساب مسوّقة بهذا الرقم.", code: "unknown" }, 404);
        return j(challenge(b.purpose, b.phone));
      }
      if (b.action === "resend") return j(challenge(b.challenge.replace("challenge-", ""), null));
      if (b.action === "verify") {
        otpState.verifies.push(b.code);
        if (b.code !== "123456") { otpLeft--; return otpLeft <= 0 ? j({ error: "تجاوزتِ عدد المحاولات.", code: "locked" }, 429) : j({ error: "الرمز غير صحيح.", code: "mismatch", left: otpLeft }, 400); }
        const purpose = b.challenge.replace("challenge-", "");
        if (purpose === "login") { sessionVerified = true; return j({ verified: true }); }
        return j({ verified: true, ticket: "ticket-" + purpose });
      }
      if (b.action === "reset") { assert.equal(b.ticket, "ticket-reset"); otpState.resets.push(b.password); resetTo = b.password; return j({ reset: true }); }
      if (b.action === "claim") { otpState.claims.push(b.ticket); sessionVerified = true; return j({ claimed: true }); }
      if (b.action === "remember") { assert.equal(sessionVerified, true, "only a verified session remembers its device"); otpState.remembers++; return j({ token: rememberedToken, days: 30 }); }
      if (b.action === "trust") {
        otpState.trusts.push(b.token);
        if (b.token !== rememberedToken) return j({ error: "طلب غير صالح", code: "invalid" }, 400);
        sessionVerified = true; return j({ verified: true });
      }
      return j({ error: "طلب غير صالح", code: "invalid" }, 400);
    }
    if (u.pathname.endsWith("/marketer_session_check")) return j({ otp_required: otpRequired && !sessionVerified, phone: "09•• ••• 678" });
    if (u.pathname.endsWith("/auth/v1/token")) {
      const body = JSON.parse(r.request().postData() || "{}");
      if (body.password) { lastPasswordLogin = body.email; sessionVerified = false; }
      return body.password === "good" || body.password === "Secret-pass1" || (resetTo && body.password === resetTo) ? j({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user }) : j({ error_description: "Invalid login credentials", error: "invalid_grant" }, 400);
    }
    if (u.pathname.endsWith("/auth/v1/settings")) return j({ external: { google: true }, disable_signup: true });
    if (u.pathname.endsWith("/marketer_google_signup_status")) return j({ available: true, eligible: membership === "pending" && registered?.with_google === true });
    if (u.pathname.endsWith("/auth/v1/user/identities/authorize")) {
      googleLinkAttempts++;
      assert.equal(r.request().headers().authorization, "Bearer " + jwt, "Google is linked only in the signed-in app session");
      return j({ code: "identity_already_exists", msg: "Identity is already linked to another user" }, 422);
    }
    if (u.pathname.endsWith("/functions/v1/marketer-register")) {
      const b = JSON.parse(r.request().postData());
      if (b.otp_ticket !== "ticket-register") return j({ error: "أكدي رقم موبايلكِ برمز التحقق أولًا.", code: "otp" }, 400);
      if (b.code !== "DAM2026") return j({ error: "كود الفريق غير صحيح. تأكدي منه مع مشرفتك." }, 400);
      registered = b; return j({ created: true });
    }
    if (u.pathname.endsWith("/marketer_register_provinces")) return j(process.env.REVIEW_AUTH === "1" ? require("./review-auth.cjs").authProvinces
      : [{ id: "pr1", name: "دمشق" }, { id: "pr2", name: "حلب" }]);
    if (u.pathname.endsWith("/auth/v1/user") && r.request().method() === "PUT") { changedTo = JSON.parse(r.request().postData()).password; return j(user); }
    if (u.pathname.endsWith("/auth/v1/user")) return j({ ...user, identities: [] });
    if (u.pathname.endsWith("/staff_password_changed")) { mustChange = !changedTo; return j({ must_change_password: mustChange }); }
    if (u.pathname.endsWith("/staff_my_profile")) return j({ name: registered ? registered.name : memberName, role: "marketer", team: "فريق دمشق", membership, province: "دمشق", must_change_password: mustChange });
    if (u.pathname.endsWith("/marketer_home_card_feed")) return j([campaign]);
    if (u.pathname.endsWith("/app_brand_logo")) { brandAsks.push(JSON.parse(r.request().postData()).p_app); return j({ id: "logo-1", image_url: "https://img.test/occasion-logo.png", ends_at: null }); }
    if (u.pathname.endsWith("/marketer_live_orders")) return j({as_of:new Date().toISOString(),orders:trackingFeed});
    for (const name of ["marketer_order_followup", "marketer_order_revisions"]) {
      if (u.pathname.endsWith("/" + name)) {
        const result = orderReview?.response(name, JSON.parse(r.request().postData()).p_order);
        return j(result?.data ?? null, result?.status ?? 200);
      }
    }
    if (u.pathname.endsWith("/marketer_home_preferences")) {
      await homeRead.held;
      return homeRead.fail ? j({ message: "unavailable" }, 500) : j(homeLayout);
    }
    if (u.pathname.endsWith("/marketer_save_home_preferences") || u.pathname.endsWith("/marketer_save_home_layout")) {
      if (draftsReview?.failHome) { draftsReview.failHome--; return j({ message: "unavailable" }, 503); }
      const {p_cards, p_goal, p_smart} = JSON.parse(r.request().postData());
      homeLayout = { cards: p_cards, goal: p_goal, smart: p_smart !== false };
      return j(null);
    }
    if (modern && u.pathname.endsWith("/marketer_order_edit_requests")) return j(priceDecision ? [] : [request]);
    if (u.pathname.endsWith("/marketer_decide_order_edit")) {
      priceDecision = JSON.parse(r.request().postData());
      return j({ status: "approved", total: 119000 });
    }
    if (modern && u.pathname.endsWith("/marketer_activity")) return j({
      notices: [
        { id: "notice-1", kind: "order", title: "طلب 101", body: "تحديث من الكابتن", order_id: "o1", created_at: new Date().toISOString(), read_at: noticeRead ? new Date().toISOString() : null },
        { id: "notice-points", kind: "points", title: "نقاط ستنتهي قريباً", body: "راجعي نقاطك ومكافآتك", created_at: new Date().toISOString(), read_at: pointsRead ? new Date().toISOString() : null },
      ],
      unread: Number(!noticeRead) + Number(!pointsRead),
      followups: resolved ? [] : [{ id: "attempt-1", order_id: "o1", opened_at: new Date().toISOString() }],
    });
    if (u.pathname.endsWith("/marketer_read_notice")) {
      const { p_notice } = JSON.parse(r.request().postData());
      if (p_notice === "notice-points" || p_notice == null) pointsRead = true;
      if (p_notice === "notice-1" || p_notice == null) noticeRead = true;
      return j(null);
    }
    if (u.pathname.endsWith("/marketer_confirm_customer")) { resolved = true; return j(null); }
    if (u.pathname.endsWith("/marketer_repeat_order")) return j({
      province: "pr1", area: "a1", customer: { name: "ريم القبّاني", phone: "0933100199", address: "شارع المزة القديم", note: "" },
      items: [{ product_id: "p1", qty: 2, profit: 1000 }],
    });
    if (u.pathname.endsWith("/marketer_club_refresh") || u.pathname.endsWith("/marketer_programme")) return j(club);
    if (u.pathname.endsWith("/marketer_reward_advice")) return j(null);
    if (u.pathname.endsWith("/marketer_reward_wheel") || u.pathname.endsWith("/marketer_wheel_summary")) return j({ campaign: null, spins: 0, prizes: [], last_draw: null, next_request: null });
    if (u.pathname.endsWith("/marketer_club_preferences_save")) {
      if (draftsReview?.failClub) { draftsReview.failClub--; return j({ message: "unavailable" }, 503); }
      const { p } = JSON.parse(r.request().postData());
      clubSaves.push(p);
      club.preferences = { ...club.preferences, ...p };
      return j(club);
    }
    if (u.pathname.endsWith("/marketer_club_preference")) {
      const {p_action,p_reward,p_value}=JSON.parse(r.request().postData());
      if(p_action==="target") {club.preferences.target_reward=p_reward;club.target=p_reward?{...club.rewards.find(x=>x.id===p_reward),available_now:true}:null;}
      else if(p_action==="favourite") club.favourites=p_value==="true"?[...new Set([...club.favourites,p_reward])]:club.favourites.filter(x=>x!==p_reward);
      else if(p_action==="garden") club.preferences.garden=p_value;
      else if(p_action==="reminders") club.preferences.expiry_reminders=p_value==="true";
      else if(p_action==="account_target") club.preferences.account_target=p_value==="true";
      else if(p_action==="remind_days") club.preferences.remind_days=Number(p_value);
      return j(club);
    }
    if (u.pathname.endsWith("/marketer_redeem_goal_voucher")) {
      const { p_voucher, p_order } = JSON.parse(r.request().postData());
      voucherCalls.push({ p_voucher, p_order });
      const v = club.vouchers.find((x) => x.id === p_voucher);
      if (v.state === "used") return j({ message: "استُخدمت هذه القسيمة من قبل", code: "P0001" }, 400);
      const base = Number(club.voucher_orders.find((o) => o.id === p_order)?.base ?? 0);
      Object.assign(v, { state: "used", status: "used", used_at: new Date().toISOString(), order_id: p_order,
        amount: String(v.kind === "fixed" ? Number(v.value) : Math.min(Number(v.cap), Math.round(base * Number(v.value)) / 100)) });
      club.voucher_orders = club.voucher_orders.filter((o) => o.id !== p_order);
      return j(club);
    }
    if (u.pathname.endsWith("/marketer_club_redeem")) {
      const input=JSON.parse(r.request().postData()),reward=club.rewards.find(x=>x.id===input.p_reward);
      assert.equal(input.p_expected,reward.points);
      assert.equal(input.p_recipient.expected_terms,reward.terms);
      if (reward.kind === "product") {
        assert.equal(input.p_recipient.province_id, "pr1");
        assert.equal(input.p_recipient.area_id, "a1");
        assert.equal(input.p_recipient.note, "الاتصال قبل الوصول");
      }
      if(!club.claims.some(x=>x.id===input.p_claim)) {
        assert.ok(club.available>=reward.points);
        club.available-=reward.points;club.reserved+=reward.points;reward.quantity--;
        club.claims.unshift({id:input.p_claim,request_no:900,revision:0,stage:"pending",state:"pending",kind:reward.kind,reward_name:reward.name,cost:reward.points,created_at:new Date().toISOString(),recipient_name:input.p_recipient.name,phone:input.p_recipient.phone,address:input.p_recipient.address,province_id:input.p_recipient.province_id,area_id:input.p_recipient.area_id,note:input.p_recipient.note,events:[]});
      }
      return j(club);
    }
    if (u.pathname.endsWith("/marketer_submit_pickup")) {
      const input = JSON.parse(r.request().postData());
      assert.equal(input.p_area, "a1");
      assert.equal(input.p_fee, statement.settings.fee);
      assert.equal(input.p_phone, "0933123456");
      pickupCount += 1;
      statement.balance -= input.p_amount;
      statement.held += input.p_amount;
      statement.withdrawals.unshift({ id: input.p_id, request_no: 44 + pickupCount, amount: input.p_amount, fee: input.p_fee,
        net: input.p_amount - input.p_fee, captain: "سامي", area: "المزة", area_id: "a1", status: "pending",
        recipient_name: input.p_name, recipient_phone: input.p_phone, recipient_note: input.p_note, revision: 0,
        requested_at: new Date().toISOString(), decided_at: null });
      return j(statement);
    }
    if (u.pathname.endsWith("/marketer_edit_pickup")) {
      const input = JSON.parse(r.request().postData());
      const row = statement.withdrawals.find((w) => w.id === input.p_id);
      assert.equal(input.p_revision, row.revision);
      const difference = input.p_amount - row.amount;
      statement.balance -= difference;
      statement.held += difference;
      Object.assign(row, { amount: input.p_amount, net: input.p_amount - input.p_fee,
        recipient_name: input.p_name, recipient_phone: input.p_phone, recipient_note: input.p_note, revision: row.revision + 1 });
      return j(statement);
    }
    if (u.pathname.endsWith("/marketer_cancel_pickup")) {
      const input = JSON.parse(r.request().postData());
      const row = statement.withdrawals.find((w) => w.id === input.p_id);
      assert.equal(row.status, "pending");
      statement.balance += row.amount;
      statement.held -= row.amount;
      Object.assign(row, { status: "rejected", cancelled_by_owner: true, revision: row.revision + 1, decided_at: new Date().toISOString() });
      return j(statement);
    }
    if (u.pathname.endsWith("/marketer_request_pickup")) {
      const input = JSON.parse(r.request().postData());
      assert.deepEqual([input.p_area, input.p_amount, input.p_fee], ["a1", 20000, 5000]);
      statement.balance -= input.p_amount;
      statement.held += input.p_amount;
      statement.withdrawals.unshift({ id: input.p_id, request_no: 45, amount: 20000, fee: 5000, net: 15000, captain: "سامي",
        area: "المزة", area_id: "a1", status: "paid", requested_at: new Date().toISOString(), decided_at: new Date().toISOString() });
      return j(statement);
    }
    if (u.pathname.endsWith("/earnings_my_statement")) { walletReads++; return j(statement); }
    if (u.pathname.endsWith("/earnings_request_withdrawal")) {
      const {p_id, p_amount} = JSON.parse(r.request().postData());
      if (!withdrawalIds.has(p_id)) {
        withdrawalIds.add(p_id);
        statement.balance -= p_amount;
        statement.held += p_amount;
        statement.withdrawals.unshift({ id: p_id, status: "pending", amount: p_amount, requested_at: new Date().toISOString() });
      }
      return j(statement);
    }
    if (u.pathname.endsWith("/seller_price_evidence")) return j({ bases: { h10: [32000, 7000] }, ranges: { h2: [6000, 6500, 6600, 6700] } });
    if (u.pathname.endsWith("/marketer_profit_preferences")) return j(savedProfit);
    const pricing = pricingDesk.answer(u.pathname, r.request().postDataJSON?.() ?? {});
    if (pricing) return j(pricing);
    if (u.pathname.endsWith("/marketer_save_profit")) {
      const {p_product, p_amount} = JSON.parse(r.request().postData());
      if (p_amount === null) delete savedProfit[p_product];
      else savedProfit[p_product] = p_amount;
      return j(null);
    }
    if (u.pathname.endsWith("/marketer_account")) return j({id:"u1",name:memberName,phone:"0912345678",avatar_path:null});
    if (u.pathname.endsWith("/marketer_update_profile")) {
      memberName = JSON.parse(r.request().postData()).p_name;
      return j({id:"u1",name:memberName,phone:"0912345678",avatar_path:null});
    }
    if (offersReview && offersReview.route(r, u, j)) return;
    if (freeOffersReview && freeOffersReview.route(r, u, j)) return;
    if (u.pathname.endsWith("/commerce_catalog") && productsHomeReview && await productsHomeReview.catalog(r, j)) return;
    if (u.pathname.endsWith("/marketer_reward_delivery_context")) return j({ provinces: catalog.provinces, areas: catalog.areas });
    if (u.pathname.endsWith("/commerce_catalog")) return j(catalog);
    // The order she sends is always today's: a run that crosses midnight in Damascus still finds it under «اليوم».
    if (u.pathname.endsWith("/commerce_my_orders") || u.pathname.endsWith("/marketer_order_history")) return j(orders.map((o) => (o.id === "o2" ? { ...o, created_at: new Date().toISOString() } : o)));
    if (u.pathname.endsWith("/commerce_my_order_events")) return j([{ status: "new", at: new Date(Date.now() - 60000).toISOString(), kind: "created" }, { status: "new", at: new Date(Date.now() - 30000).toISOString(), kind: "status" }, { status: "new", at: new Date().toISOString(), kind: "status" }]);
    if (u.pathname.endsWith("/commerce_quote_order")) { const it = JSON.parse(r.request().postData()).p_items; return j({ revision: "rev1", items_total: 50000, delivery_fee: 5000, total: 55000, items: it.map((i) => ({ name: "كريم مرطّب", qty: i.qty, unit_price: 50000, profit: i.profit })) }); }
    if (u.pathname.endsWith("/commerce_submit_order")) {
      const packet = JSON.parse(r.request().postData());
      const seen = submissionIds.includes(packet.p_request);
      submissionIds.push(packet.p_request);
      if (!seen) {
        submitted++;
        orders = [{ ...orders[0], id: "o2", order_no: 102, status: "new", customer_name: "سلمى", assignment_reason: "لا يوجد كابتن للمنطقة" }, ...orders];
      }
      // Lose both the initial response and the immediate retry before reconnecting.
      return submissionIds.length <= 2 ? r.abort("failed") : j("o2");
    }
    // Both sections are switched off on this server unless their own review turns them on.
    if (u.pathname.endsWith("/goals_home") || u.pathname.endsWith("/team_challenges")) return j({ enabled: false });
    if (u.pathname.endsWith("/marketer_availability_catalogue") && productsHomeReview?.state === "scale")
      return productsHomeReview.labels(j);
    if (u.pathname.endsWith("/marketer_availability_catalogue") || u.pathname.endsWith("/marketer_availability_check")) return j({ code: "PGRST202", message: "RPC missing on legacy fixture" }, 404);
    return j({ message: "unexpected " + u.pathname }, 404);
  });
  const shot = async (n) => {
    // Include the 700 ms receipt transition in visual evidence, rather than capturing a half-faded screen.
    await page.waitForTimeout(800);
    console.log("capture:", n);
    return page.screenshot({ path: path.join(out, n + ".png") });
  };
  try {
  // PWA installation is tested separately. Keep it from obscuring the invoice during exchange review.
  if (exchangeReview || jasmineReview) await page.addInitScript(() => localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })));
  if (dayReview && process.env.REVIEW_AI_DARK === "1") await page.emulateMedia({ colorScheme: "dark" });
  if (teamChatReview) await teamChatReview.socket(page);
  if (photos) await photos.install(page);
  if (showcaseReview && process.env.SHOWCASE_WEB_DIR) {
    await require("./showcase-storefront.cjs").open(page, root, productionCsp);
  } else await page.goto("http://localhost:" + server.address().port + "/");
  await page.waitForSelector('input[aria-label="رقم الموبايل"]');
  if (jasmineReview) {
    await require("./review-jasmine.cjs")(page,shot);
    assert.deepEqual(errors, [], "Jasmine switching has no runtime errors");
    return;
  }
  if (dayReview) {
    await dayReview.run(page, shot, openAllProducts);
    assert.deepEqual(errors, []);
    return;
  }
  if (process.env.REVIEW_ACCOUNT_SECTIONS === "1") {
    const button = name => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
    const back = async () => {
      await button("رجوع").click();
      await button("الملف الشخصي").waitFor();
    };
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("الأمان").scrollIntoViewIfNeeded();
    await shot("01-account");
    await button("الملف الشخصي").click();
    await button("اختيار صورة شخصية").waitFor();
    await button("تعديل الاسم").waitFor();
    await button("تغيير رقم الموبايل").waitFor();
    assert.equal(await button("تغيير كلمة المرور").count(), 0);
    assert.equal(await page.getByTestId("account-storage").count(), 0);
    await shot("02-profile");
    await back();
    await button("الأمان").click();
    await button("تغيير كلمة المرور").waitFor();
    const security = page.getByTestId("account-security");
    await security.getByText("حماية هذا الجهاز", { exact: true }).waitFor();
    assert.equal(await button("تعديل الاسم").count(), 0);
    assert.equal(await page.getByTestId("account-storage").count(), 0);
    await shot("03-security");
    await back();
    await button("الإعدادات").click();
    const storage = page.getByTestId("account-storage");
    const saver = storage.getByRole("switch", { name: /^توفير البيانات/ });
    await saver.waitFor();
    assert.equal(await storage.getByRole("switch").count(), 3);
    assert.equal(await button("تغيير كلمة المرور").count(), 0);
    const before = await saver.getAttribute("aria-checked");
    await saver.click();
    await storage.locator('[role="switch"][aria-label^="توفير البيانات"][aria-checked="' + (before === "false") + '"]').waitFor();
    await shot("04-storage");
    await back();
    await button("الإعدادات").click();
    await saver.waitFor();
    assert.notEqual(await saver.getAttribute("aria-checked"), before);
    await back();
    assert.deepEqual(errors, [], "account sections have no browser runtime errors");
    return;
  }
  if (adReview) {
    try {
      await require("./review-ad-funding.cjs").runAdReview({ page, shot, out, fixture: adReview });
      assert.deepEqual(errors, [], "the ad funding journey has no browser runtime errors");
    } finally {
      await adReview.close();
    }
    return;
  }
  if (supervisorAdsReview) {
    try {
      await require("./review-ad-funding-supervisor.cjs").runSupervisorAdsReview({ page, shot, fixture: supervisorAdsReview });
      assert.deepEqual(errors, [], "the supervisor ads journey has no browser runtime errors");
    } finally {
      await supervisorAdsReview.close();
    }
    return;
  }
  if (ordersToolbarReview) {
    await require("./review-orders-toolbar.cjs").runOrdersToolbarReview({ page, shot, out });
    assert.deepEqual(errors, [], "the orders toolbar review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_ORDERS === "1") {
    await require("./review-orders.cjs").runOrderReview({ page, shot, out, fixture: orderReview });
    assert.deepEqual(errors, [], "December order contracts have no browser runtime errors");
    return;
  }
  if (shareReview) {
    await require("./review-share.cjs").runShareReview({ page, ctx, shot, out, fixture: shareReview });
    assert.deepEqual(errors, [], "the sharing and media review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_HOME_STAGE === "1") {
    await require("./review-home-stage.cjs").runHomeStageReview({ page, shot, out });
    assert.deepEqual(errors, [], "the home stage review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_SHIPPING === "1") {
    await require("./review-shipping.cjs").runShippingReview({ page, shot, out });
    assert.deepEqual(errors, [], "shipping review has no browser runtime errors");
    return;
  }
  if (exchangeReview) {
    await require("./review-exchanges.cjs").runExchangeReview({ page, shot, fixture: exchangeReview });
    assert.deepEqual(errors, [], "exchange journey has no runtime errors");
    return;
  }
  if (showcaseReview) {
    await require("./review-showcase.cjs").runShowcaseReview({ page, shot, out, fixture: showcaseReview });
    assert.deepEqual(errors, [], "the customer showcase journey has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_CHANGES === "1") {
    await require("./review-changes.cjs").runChangesReview({ page, shot, out, fixture: changesReview });
    assert.deepEqual(errors, [], "December 2 marketer changes have no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_PLACE === "1") {
    await require("./review-place.cjs").runPlaceReview({ page, shot, out, fixture: placeReview });
    assert.deepEqual(errors, [], "place sheet journey has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_STOCK === "1") {
    await require("./review-stock.cjs").runStockReview({ page, shot, out, fixture: stockReview });
    assert.deepEqual(errors, [], "stock-hold journey has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_PAYMENT === "1") {
    await require("./review-payment.cjs").runPaymentReview({ page, shot, out, fixture: paymentReview });
    assert.deepEqual(errors, [], "door delivery and payment journey has no browser runtime errors");
    return;
  }
  if (teamChatReview) {
    await require("./review-team-chat.cjs").runTeamChatReview({ page, shot, out, fixture: teamChatReview });
    assert.deepEqual(errors, [], "the team chat journey has no browser runtime errors");
    return;
  }
  if (notificationsReview) {
    await require("./review-notifications.cjs").runNotificationsReview({ page, shot, out, fixture: notificationsReview });
    assert.deepEqual(errors, [], "the notification centre journey has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_RETURNS === "1") {
    await require("./review-returns.cjs").runReturnsReview({ page, shot, out });
    assert.deepEqual(errors, [], "partial returns journey has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_CLUB === "1") {
    await require("./review-club.cjs").runClubReview({ page, shot, fixture: clubReview, out });
    assert.deepEqual(errors, [], "club review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_PORTAL === "1") {
    await require("./review-portal.cjs").runPortalReview({ page, shot, out });
    assert.deepEqual(errors, [], "the Plus portal review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_AMBIENCE === "1") {
    await require("./review-ambience.cjs").runAmbienceReview({ page, shot, fixture: ambienceReview, out });
    assert.deepEqual(errors, [], "seasonal ambience review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_GALLERY === "1") {
    await require("./review-gallery.cjs").runGalleryReview({ page, shot, fixture: galleryReview, out });
    assert.deepEqual(errors, [], "the rewards gallery review has no browser runtime errors");
    return;
  }
  if (rewardVouchersReview) {
    await require("./review-reward-vouchers.cjs").runRewardVouchersReview({ page, shot, fixture: rewardVouchersReview });
    assert.deepEqual(errors, [], "reward voucher journey has no runtime errors");
    return;
  }
  if (goalPrizes) {
    await goalPrizes.check(page, shot, voucherCalls);
    assert.deepEqual(errors, [], "the goal prize journey has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_PLUS === "1") {
    await require("./review-plus.cjs").runPlusReview({ page, shot, fixture: plusReview, out });
    assert.deepEqual(errors, [], "NatureCare Plus review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_INVEST === "1") {
    await require("./review-invest.cjs").runInvestReview({ page, shot, fixture: investReview, out });
    assert.deepEqual(errors, [], "investment section review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_GOALS === "1") {
    await require("./review-goals.cjs").runGoalsReview({ page, shot, fixture: goalsReview, out });
    assert.deepEqual(errors, [], "the goals review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_CHALLENGES === "1") {
    await require("./review-challenges.cjs").runChallengesReview({ page, shot, fixture: challengesReview, out });
    assert.deepEqual(errors, [], "the team challenges review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_CELEBRATION === "1") {
    await require("./review-celebration.cjs").runCelebrationReview({ page, shot, fixture: celebrationReview, out });
    assert.deepEqual(errors, [], "level celebration review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_COMPOSER_KEYBOARD === "1") {
    await require("./review-composer-keyboard.cjs").runComposerKeyboardReview({ page, shot, out });
    assert.deepEqual(errors, [], "composer keyboard review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_DRAFTS === "1") {
    await require("./review-drafts.cjs").runDraftsReview({ page, shot, out, fixture: draftsReview, club, homeLayout: () => homeLayout });
    assert.deepEqual(errors, [], "the changes bar review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_RANK === "1") {
    if (process.env.RANK_LONG_NAME === "1") memberName = "ليلى عبد الرحمن الخطيب المحمدي الحسيني";
    const rank = require("./review-rank.cjs");
    // RANK_TOUR=account|club: a paced tour for the motion video instead of the assertions.
    await (process.env.RANK_TOUR ? rank.runRankTour : rank.runRankReview)({ page, shot, out, fixture: rankReview });
    assert.deepEqual(errors, [], "living rank review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_ICONS === "1") {
    await require("./review-icons.cjs").runIconsReview({ page, shot, out, fixture: iconsReview });
    assert.deepEqual(errors, [], "icon style review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_ICONS_ACCOUNT === "1") {
    // ACCOUNT_LAYOUT=1: the account rows with a long name (the layout review).
    if (process.env.ACCOUNT_LAYOUT === "1") memberName = "ليلى عبد الرحمن الخطيب المحمدي الحسيني";
    await require("./review-icons-account.cjs").runAccountIconsReview({ page, shot, out, fixture: accountIconsReview });
    assert.deepEqual(errors, [], "account icons review has no browser runtime errors");
    return;
  }
  if (optionsReview) {
    await require("./review-options.cjs").runOptionsReview({ page, shot, out, fixture: optionsReview });
    assert.deepEqual(errors, [], "the options review has no browser runtime errors");
    return;
  }
  if (skeletonReview) {
    if (process.env.SKELETON_DEMO === "1") await require("./review-skeleton-loading.cjs").runSkeletonDemo({ page, out });
    else await require("./review-skeleton-loading.cjs").runSkeletonReview({ page, shot, out, fixture: skeletonReview });
    assert.deepEqual(errors, [], "the loading templates review has no browser runtime errors");
    return;
  }
  if (photos) {
    await photos.review(page);
    assert.deepEqual(errors, [], "no gallery errors");
    return;
  }
  if (productDetailsReview) {
    await require("./review-product-details.cjs").runProductDetailsReview({ page, shot, out });
    assert.deepEqual(errors, [], "the product details review has no browser runtime errors");
    return;
  }
  if (freeOffersReview) {
    await require("./review-free-offers.cjs").runFreeOffersReview({ page, shot, out, fixture: freeOffersReview });
    assert.deepEqual(errors, [], "the free offers review has no browser runtime errors");
    return;
  }
  if (offersReview) {
    await require("./review-offers.cjs").runOffersReview({ page, shot, out, fixture: offersReview });
    assert.deepEqual(errors, [], "the offers review has no browser runtime errors");
    return;
  }
  if (catalogueSearchReview) {
    await require("./review-catalogue-search.cjs").runCatalogueSearchReview({ page, shot, out, openAllProducts });
    if (process.env.SEARCH_COUNT_ONLY !== "1") assert.deepEqual(errors, [], "the quick catalogue searches have no browser runtime errors");
    return;
  }
  if (cardControls) {
    await cardControls.run(page, shot);
    assert.deepEqual(errors, [], "the gallery and quick-sale controls have no runtime errors");
    return;
  }
  if (productsHomeReview) {
    await require("./review-products-home.cjs").runProductsHomeReview({ page, shot, out, fixture: productsHomeReview });
    assert.deepEqual(errors, [], "the products entry review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_ICONS_PRODUCTS === "1") {
    await require("./review-icons-products.cjs").runIconsProductsReview({ page, shot, out });
    assert.deepEqual(errors, [], "products, tab bar and preview icons review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_AUTH === "1") {
    membership = "pending";
    await require("./review-auth.cjs").runAuthReview({ page, shot, registered: () => registered });
    assert.deepEqual(errors, [], "the auth review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_SYRIAN_MOBILE === "1") {
    await require("./review-syrian-mobile.cjs").runSyrianMobileReview({ page, shot, out, orders });
    assert.deepEqual(errors, [], "the Syrian mobile input review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_OTP === "1") {
    otpRequired = true;
    const review = require("./review-otp.cjs");
    await review.runOtpReview({ page, shot, otp: otpState });
    assert.deepEqual(otpState.claims, ["ticket-reset"], "the reset code verifies the session it signs in");
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
    await page.getByRole("heading", { name: "تأكيد تسجيل الخروج", exact: true }).waitFor();
    await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).last().click();
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await review.runOtpLogin({ page, shot, otp: otpState });
    // «تذكّري هذا الجهاز» was on: signed out and in again on this device, no code is asked.
    const starts = otpState.starts.length;
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
    await page.getByRole("heading", { name: "تأكيد تسجيل الخروج", exact: true }).waitFor();
    await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).last().click();
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await review.runRememberedLogin({ page, shot, otp: otpState });
    assert.equal(otpState.starts.length, starts, "a remembered device asks for no code");
    assert.deepEqual(otpState.trusts, [rememberedToken]);
    assert.deepEqual(errors, [], "the one-time code review has no browser runtime errors");
    return;
  }
  if (process.env.REVIEW_UI === "1") {
    await require("./review-ui.cjs").runUIReview({ page, shot, out });
    assert.deepEqual(errors, [], "December UI review has no browser runtime errors");
    return;
  }
  if (process.env.DESIGN_TEAM === "1") {
    // Match the supplied no-photo state; black fixture pixels are not product art.
    for (const item of catalog.products) item.media = [];
    delete campaign.image_url;
    for (const reward of club.rewards) delete reward.image_url;
    await require("./design-team.cjs").runDesignTeam({ page, shot, club, walletReads: () => walletReads, out });
    assert.deepEqual(errors, [], "design-team journey has no browser runtime errors");
    return;
  }
  // Self-registration: wrong code is refused by the server, the right one leads to the pending screen.
  assert.equal(await page.getByTestId("biometric-mark").count(),0,"public login has no decorative fingerprint");
  await page.click('[aria-label="مسوّقة جديدة؟ أنشئي حسابًا"]');
  await page.waitForSelector("text=إنشاء حساب مسوّقة");
  assert.equal(await page.getByTestId("biometric-mark").count(),0,"registration has no biometric entry");
  await page.getByRole("button",{name:"لديّ حساب — تسجيل الدخول",exact:true}).click();
  await page.getByRole("heading",{name:"تسجيل الدخول",exact:true}).waitFor();
  await page.getByRole("button",{name:"مسوّقة جديدة؟ أنشئي حسابًا",exact:true}).click();
  await page.getByRole("heading",{name:"إنشاء حساب مسوّقة",exact:true}).waitFor();
  await page.click('[aria-label="إنشاء الحساب"]');
  await page.waitForSelector("text=اختاري محافظتك");
  await page.fill('input[aria-label="الاسم الكامل"]', "سلمى محمد");
  await page.fill('input[aria-label="رقم الموبايل"]', "0933000111");
  // The governorate is one field and a sheet (owner's auth brief, 7 December 2026): search by part of the name, pick,
  // and the name lands in the field; reopening shows the choice marked, and closing changes nothing.
  await page.getByRole("button", { name: "المحافظة", exact: true }).click();
  await page.getByRole("heading", { name: "اختاري المحافظة", exact: true }).waitFor();
  await page.getByText("محافظتان", { exact: true }).waitFor();
  await page.fill('input[aria-label="ابحثي عن محافظة"]', "باريس");
  await page.getByText("لا توجد نتائج مطابقة").waitFor();
  await page.getByRole("button", { name: "مسح البحث" }).first().click();
  await page.fill('input[aria-label="ابحثي عن محافظة"]', "حل");
  await page.getByRole("button", { name: "حلب", exact: true }).click();
  await page.getByRole("heading", { name: "اختاري المحافظة", exact: true }).waitFor({ state: "detached" });
  await page.getByText("حلب", { exact: true }).waitFor();
  await page.getByRole("button", { name: "المحافظة", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "حلب", exact: true }).getAttribute("aria-selected"), "true", "reopening marks the current governorate");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "اختاري المحافظة", exact: true }).waitFor({ state: "detached" });
  await page.fill('input[aria-label="كود الفريق"]', "dam2026");
  // Turning to sign-in and back keeps what she typed (authDrafts.ts): the phone is shared with sign-in, and the
  // sign-up fields and chosen province are still there when she returns.
  await page.getByRole("button",{name:"لديّ حساب — تسجيل الدخول",exact:true}).click();
  await page.getByRole("heading",{name:"تسجيل الدخول",exact:true}).waitFor();
  assert.equal(await page.inputValue('input[aria-label="رقم الموبايل"]'), "0933000111", "sign-in shows the phone typed on sign-up");
  await page.getByRole("button",{name:"مسوّقة جديدة؟ أنشئي حسابًا",exact:true}).click();
  await page.getByRole("heading",{name:"إنشاء حساب مسوّقة",exact:true}).waitFor();
  assert.equal(await page.inputValue('input[aria-label="الاسم الكامل"]'), "سلمى محمد", "a page turn keeps the name");
  assert.equal(await page.inputValue('input[aria-label="كود الفريق"]'), "dam2026", "a page turn keeps the team code");
  // حلب is not tapped again: the registration payload below (province_id "pr2") proves the choice survived the turn.
  const googleSignup = page.getByRole("button", { name: "إنشاء الحساب والمتابعة إلى Google", exact: true });
  await googleSignup.click();
  assert.equal(registered, null, "Google enrollment also validates the NatureCare password");
  assert.equal(googleLinkAttempts, 0, "Google cannot open before a valid NatureCare account exists");
  await page.fill('input[aria-label="كلمة مرور NatureCare"]', "Secret-pass1");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "Secret-pass1");
  await page.fill('input[aria-label="كود الفريق"]', "wrong99");
  await page.click('[aria-label="إنشاء الحساب"]');
  // The last step of sign-up is the code to her phone (owner's request, 9 December 2026); the account is created only
  // after it is accepted. A wrong code first: refused, the tiles clear; then the right one solves the puzzle.
  await page.getByTestId("otp-screen").waitFor();
  assert.deepEqual(otpState.starts, ["register"]);
  assert.equal(registered, null, "no account before the code");
  await page.getByTestId("otp-field-input").fill("111111");
  await page.getByText("الرمز غير صحيح. بقيت 4 محاولات.").waitFor();
  await page.waitForTimeout(1300);
  assert.equal(await page.getByTestId("otp-field-input").inputValue(), "", "the refused digits leave");
  await page.getByTestId("otp-field-input").fill("123456");
  await page.getByText("تم تأكيد رقمكِ", { exact: true }).waitFor({ timeout: 8000 });
  await page.getByTestId("otp-continue").click();
  // The team code is refused when the account is created: back to sign-up with the server's words.
  await page.waitForSelector("text=كود الفريق غير صحيح");
  await page.waitForTimeout(300); await shot("00-register-error");
  await page.fill('input[aria-label="كود الفريق"]', "dam2026");
  membership = "pending";
  await googleSignup.click();
  await page.waitForSelector("text=بانتظار موافقة المشرفة");
  assert.deepEqual([registered.phone, registered.code, registered.province_id, registered.with_google], ["0933000111", "DAM2026", "pr2", true]);
  assert.match(registered.request, /^[0-9a-f-]{36}$/);
  assert.equal(lastPasswordLogin, "0933000111@sales.naturecare.local");
  await page.getByText("الفريق: فريق دمشق").waitFor();
  await page.getByRole("button", { name: "المتابعة باستخدام Google", exact: true }).click();
  await page.getByText("حساب Google هذا مربوط بحساب آخر.").waitFor();
  assert.equal(googleLinkAttempts, 1);
  await page.getByRole("button", { name: "إعادة محاولة ربط Google", exact: true }).waitFor();
  await page.getByRole("button", { name: "المتابعة برقم الموبايل", exact: true }).click();
  await page.getByText("حساب Google هذا مربوط بحساب آخر.").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("button", { name: "المتابعة برقم الموبايل", exact: true }).count(), 0);
  await page.waitForTimeout(300); await shot("00-register-pending");
  await page.click('[aria-label="تسجيل الخروج"]');
  await page.waitForSelector('input[aria-label="رقم الموبايل"]');
  registered = null; membership = "approved";
  await page.fill('input[aria-label="رقم الموبايل"]', "٠٩١٢٣٤٥٦٧٨");
  await page.fill('input[aria-label="كلمة المرور"]', "bad");
  await page.click('[aria-label="تسجيل الدخول"]');
  await page.waitForSelector("text=رقم الموبايل أو كلمة المرور غير صحيحة");
  await page.waitForTimeout(350);
  const loginInput = await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).boundingBox();
  assert.ok(loginInput.x >= 0 && loginInput.x + loginInput.width <= page.viewportSize().width, "authentication stays within the phone after focus");
  await shot("01-login-error");
  // Signed in with a temporary password from an administrator: a new password is required before anything else.
  mustChange = true;
  await page.fill('input[aria-label="كلمة المرور"]', "good");
  await page.click('[aria-label="تسجيل الدخول"]');
  await page.waitForSelector("text=اختاري كلمة مرور جديدة");
  await page.fill('input[aria-label="كلمة المرور الجديدة"]', "My-own-pass9");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "My-own-pass8");
  await page.click('[aria-label="حفظ ومتابعة"]');
  await page.waitForSelector("text=كلمتا المرور غير متطابقتين");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "My-own-pass9");
  await page.waitForTimeout(200); await shot("01b-change-password");
  await page.click('[aria-label="حفظ ومتابعة"]');
  await page.waitForSelector("text=أهلاً ليلى");
  assert.equal(changedTo, "My-own-pass9");
  // The logo set from the console replaces the bundled one in the header (the launcher icon is not involved).
  assert.ok(brandAsks.length >= 1 && brandAsks.every((app) => app === "marketer"), "logo asked for the marketer app: " + brandAsks);
  await page.waitForSelector('img[src="https://img.test/occasion-logo.png"]', { state: "attached" });
  const follow = await page.getByRole("heading", { name: "بحاجة لتصرّفك", exact: true }).boundingBox();
  const welcome = await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).boundingBox();
  assert.ok(follow.y < welcome.y, "follow-up is above the welcome carousel");
  await shot("02-home");
  // The same announcement surface hosts the live lifecycle, and can be hidden from its existing preferences.
  if (process.env.TRACKING_JOURNEY === "1") {
    // Open the actual tracking panel explicitly, including when autoplay is disabled.
    const showTracking = async () => {
      await page.reload();
      await page.getByRole("button",{name:/^فهرس البطاقات/}).click();
      await page.getByRole("button",{name:"متابعة التوصيل المباشرة",exact:true}).click();
    };
    const liveId = "00112233-4455-4677-8899-aabbccddeeff";
    const live = { id: liveId, order_no: 8429, status: "in_delivery", revision: 3, updated_at: new Date().toISOString(), started: true, profit: 4500, profit_recorded: false };
    trackingFeed = [live, {...live,id:"00112233-4455-4677-8899-aabbccddeefa",order_no:8430,updated_at:new Date(Date.now()-60000).toISOString()}]; homeLayout = {cards:["tracking"],goal:null};
    await showTracking();
    await page.getByTestId("order-tracking-card").waitFor();
    assert.equal(await page.getByTestId("order-tracking-card").count(),1);
    await page.getByRole("progressbar",{name:"مراحل الطلب 8429"}).waitFor();
    await shot("tracking-in-delivery");
    // The stage keeps one size whatever the panel: the tracking panel is drawn inside it, its pager turns the orders.
    const stage=await page.getByTestId("home-stage-frame").boundingBox();
    assert.ok(stage.height>=228&&stage.height<=420,"the stage keeps its fixed size: "+stage.height);
    await page.getByRole("button",{name:"تفاصيل الطلب 8429",exact:true}).waitFor();
    await page.getByRole("button",{name:"الطلب 1 من 2، عرض الطلب التالي",exact:true}).click();
    await page.getByRole("progressbar",{name:"مراحل الطلب 8430",exact:true}).waitFor();
    assert.equal(Math.round((await page.getByTestId("home-stage-frame").boundingBox()).height),Math.round(stage.height),"turning orders never resizes the stage");
    await page.getByRole("button",{name:"الطلب 2 من 2، عرض الطلب التالي",exact:true}).click();
    await page.getByRole("progressbar",{name:"مراحل الطلب 8429",exact:true}).waitFor();
    trackingFeed = [{...live,status:"delivered",revision:4,profit_recorded:true}];
    await showTracking(); await page.getByRole("heading",{name:"تم توصيل طلبك",exact:true}).waitFor();
    assert.match(await page.getByTestId("tracking-profit").innerText(),/4,500/);
    await shot("tracking-delivered");
    await page.getByRole("tab",{name:"حسابي",exact:true}).click();
    await page.getByRole("switch",{name:"إخفاء المبالغ والأرباح",exact:true}).click();
    await page.getByRole("tab",{name:"الرئيسية",exact:true}).click();
    assert.equal(await page.getByTestId("tracking-profit").innerText(),"••••");
    await shot("tracking-profit-hidden");
    await page.getByRole("tab",{name:"حسابي",exact:true}).click();
    await page.getByRole("switch",{name:"إخفاء المبالغ والأرباح",exact:true}).click();
    await page.getByRole("tab",{name:"الرئيسية",exact:true}).click();
    trackingFeed = [{...live,status:"no_answer",revision:5}];
    await showTracking(); await page.getByRole("heading",{name:"بانتظار ردّ الزبون",exact:true}).waitFor();
    await shot("tracking-needs-followup");
    // closed is the customer's phone; an attempt at an address nobody opened is no_answer with its own result (4.2b).
    for(const [status,title,attempt] of [["closed","هاتف الزبون مغلق"],["no_answer","العنوان مغلق","address_closed"],["other","ملاحظة من الكابتن"],["cancelled","أُلغي الطلب"],["returned","أُعيد الطلب"]]) {
      trackingFeed=[{...live,status,revision:6,attempt_result:attempt??null,status_note:status==="other"?"يرجى الاتصال لتحديد موعد جديد":null}];
      await showTracking();await page.getByRole("heading",{name:title,exact:true}).waitFor();
      if(status==="other") await page.getByText("يرجى الاتصال لتحديد موعد جديد",{exact:true}).waitFor();
      await shot("tracking-"+(attempt||status));
    }
    // Where a control stands: its middle, which the smaller drawing of a pressed control does not move.
    const middle=async(control)=>{const box=await control.boundingBox();return [box.x+box.width/2,box.y+box.height/2];};
    const stayed=(before,after,what)=>assert.ok(before.every((at,i)=>Math.abs(at-after[i])<=1),`${what} stays under her finger (${before.map(Math.round)} → ${after.map(Math.round)})`);
    // An answer that arrives while she presses a row of the index (the campaigns take the products' place) waits for her
    // finger: the row stays under it, one press opens the card she pressed, and the campaign is there right after.
    {
      const feed=/\/marketer_home_card_feed/;
      let answer; const late=new Promise((resolve)=>{answer=resolve;});
      await page.route(feed,async(route)=>{await late;await route.fallback();});
      trackingFeed=[{...live,status:"cancelled",revision:7}];
      await page.reload();
      await page.getByRole("button",{name:/^فهرس البطاقات/}).click();
      const row=page.getByRole("button",{name:"متابعة التوصيل المباشرة",exact:true}), place=()=>middle(row);
      await row.waitFor();
      for(let before,still=0;still<3;){const now=JSON.stringify(await place());still=now===before?still+1:0;before=now;await page.waitForTimeout(100);}
      assert.equal(await page.getByRole("button",{name:"عناية مختارة",exact:true}).count(),0,"the campaign has not arrived yet");
      const box=await row.boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await page.mouse.down(); await page.waitForTimeout(150);
      const pressed=await place();
      const arrived=page.waitForResponse(feed); answer(); await arrived; await page.waitForTimeout(400);
      const during=await place();
      await page.mouse.up();
      stayed(pressed,during,"the pressed row of the index");
      await page.getByRole("heading",{name:"أُلغي الطلب",exact:true}).waitFor();
      await page.getByRole("button",{name:/^فهرس البطاقات/}).click();
      await page.getByRole("button",{name:"عناية مختارة",exact:true}).waitFor();
      await page.unroute(feed);
      console.log("checked: an answer during a press never moves the index");
    }
    // The line about prices still being checked comes above the page 1.5 s after it opens: not under her finger either.
    {
      const sync=/\/rpc\/catalogue_sync/, notice=page.getByTestId("price-check-notice");
      let answer; const late=new Promise((resolve)=>{answer=resolve;});
      await page.route(sync,async(route)=>{await late;await route.fallback().catch(()=>{});});
      const opener=page.getByRole("button",{name:/^فهرس البطاقات/});
      // Only a press that is down on the opener before the line shows proves anything: on a slow machine, open again.
      let ready=false;
      for(let attempt=0;attempt<8&&!ready;attempt++){
        await page.reload(); await opener.waitFor();
        // On a phone on its side the strip starts under the bottom bar. Still for ten frames, then the press at once.
        const [x,y]=await opener.evaluate(async(node)=>{
          node.scrollIntoView({block:"center",behavior:"instant"});
          const at=()=>{const box=node.getBoundingClientRect();return [box.x+box.width/2,box.y+box.height/2];};
          for(let before,still=0;still<10;){const now=at().join();still=now===before?still+1:0;before=now;await new Promise(requestAnimationFrame);}
          return at();
        });
        await page.mouse.move(x,y); await page.mouse.down();
        ready=await opener.evaluate((node,point)=>!document.querySelector('[data-testid="price-check-notice"]')&&node.contains(document.elementFromPoint(...point)),[x,y]);
        if(!ready){await page.mouse.move(1,1);await page.mouse.up();}
      }
      assert.ok(ready,"she presses the opener before the line shows");
      await page.waitForTimeout(150);
      const pressed=await middle(opener); await page.waitForTimeout(2500);
      const during=await middle(opener);
      await page.mouse.up();
      stayed(pressed,during,"the pressed opener of the index");
      await page.getByRole("button",{name:"متابعة التوصيل المباشرة",exact:true}).waitFor();
      await notice.waitFor();
      answer(); await notice.waitFor({state:"detached"});
      await page.unroute(sync);
      console.log("checked: the price line never comes under a press");
      // The settings that follow change the saved cards, so they wait for them to be read.
      const saved=page.waitForResponse(/\/marketer_home_preferences/);
      await showTracking(); await saved;
      await page.getByRole("heading",{name:"أُلغي الطلب",exact:true}).waitFor();
    }
    await page.getByRole("button",{name:"الإعدادات",exact:true}).click();
    await page.getByRole("button",{name:"تخصيص بطاقات الرئيسية",exact:true}).click();
    await page.getByRole("switch",{name:"متابعة التوصيل المباشرة",exact:true}).click();
    await page.getByTestId("changes-bar").getByText("تغيير واحد",{exact:true}).waitFor();
    await page.getByRole("button",{name:"مراجعة التغييرات",exact:true}).click();
    await page.getByRole("button",{name:"حفظ ترتيب البطاقات",exact:true}).click();
    await page.getByRole("heading",{name:"تخصيص بطاقات الرئيسية",exact:true}).waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"الرئيسية",exact:true}).click();
    // The panel leaves with the stage's exit (180 ms), then it is gone from the page.
    await page.getByTestId("order-tracking-card").waitFor({state:"detached",timeout:3000});
    assert.equal(await page.getByTestId("order-tracking-card").count(),0);
    assert.deepEqual(homeLayout.cards,[]);
    trackingFeed = []; await page.reload(); await page.getByRole("heading",{name:"أهلاً ليلى",exact:true}).waitFor();
  }
  const newOrder = page.getByRole("button", { name: "إنشاء طلب جديد", exact: true });
  await page.getByRole("button", { name: "البطاقة التالية", exact: true }).click();
  await page.getByText("عناية مختارة", { exact: true }).waitFor();
  await page.getByRole("button", { name: "افتحي الإعلان", exact: true }).click();
  await page.getByTestId("section-title").filter({ visible:true, hasText:/^المنتجات$/ }).first().waitFor();
  if (await page.getByTestId("desktop-menu").isVisible()) {
    await page.getByRole("button", { name: "خيارات الكتالوج", exact: true }).click();
    await page.getByTestId("catalogue-option-home").click();
  } else await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  await page.getByRole("button", { name: "الإعدادات", exact: true }).click();
  await page.getByRole("button", { name: "تخصيص بطاقات الرئيسية", exact: true }).click();
  await page.getByRole("switch", { name: "هدفي الشهري", exact: true }).click();
  await page.getByRole("switch", { name: "آخر طلباتي", exact: true }).click();
  await page.getByRole("button", { name: "رفع بطاقة آخر طلباتي", exact: true }).click();
  await page.getByRole("textbox", { name: "عدد الطلبات المسلّمة المستهدف شهرياً" }).fill("5");
  // Shown cards, their order and the goal collect in the bar; the review reads each one before → after.
  await page.getByTestId("changes-bar").getByText("تغييران", { exact: true }).waitFor();
  await page.getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
  await page.getByLabel("الهدف الشهري: من بلا هدف إلى 5 طلبات", { exact: true }).waitFor();
  await page.getByRole("button", { name: "حفظ ترتيب البطاقات", exact: true }).click();
  await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "تخصيص بطاقات الرئيسية", exact: true }).waitFor({ state: "hidden" });
  assert.deepEqual(homeLayout, { cards: ["orders", "goal"], goal: 5, smart: true });
  await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  // The goal's panel is a turn or two away whatever panel the stage stands on.
  for (let turn = 0; turn < 5 && !(await page.getByTestId("stage-goal-ring").filter({ visible: true }).count()); turn++) {
    await page.getByRole("button", { name: "البطاقة السابقة", exact: true }).click();
    await page.waitForTimeout(450);
  }
  await page.getByTestId("stage-goal-ring").filter({ visible: true }).waitFor();
  await page.getByText("20%", { exact: true }).filter({ visible: true }).waitFor();
  await shot("02b-personal-goal");
  const account = page.getByRole("tab", { name: "حسابي", exact: true });
  await account.click();
  await page.getByRole("button", { name: "تخصيص بطاقتي", exact: true }).click();
  await page.getByRole("switch", { name: "إظهار ربح الطلبات الجارية في بطاقتي", exact: true }).click();
  await page.getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
  await page.getByRole("button", { name: "اعتماد البطاقة", exact: true }).click();
  await page.getByRole("heading", { name: "تخصيص بطاقتي", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "تخصيص بطاقتي", exact: true }).click();
  assert.equal(await page.getByRole("switch", { name: "إظهار ربح الطلبات الجارية في بطاقتي", exact: true }).getAttribute("aria-checked"), "true");
  await page.getByRole("switch", { name: "إظهار رصيد النقاط في بطاقتي", exact: true }).click();
  // «تجاهل» in the bar takes the change back and keeps the sheet open; closing then asks nothing.
  await page.getByRole("button", { name: "تجاهل التغييرات", exact: true }).click();
  await page.getByTestId("changes-bar").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("switch", { name: "إظهار رصيد النقاط في بطاقتي", exact: true }).isChecked(), true);
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "تخصيص بطاقتي", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "رصيد النقاط والمكافآت", exact: true }).waitFor();
  await shot("02c-account-card");
  // Her saved cards could not be read: the settings never offer the default order as hers (a save would replace what she
  // chose), they say so and read again; what she saved arrives in place, with nothing counted as a change.
  homeRead.fail = true;
  await page.reload();
  await page.getByRole("button", { name: "الإعدادات", exact: true }).click();
  await page.getByRole("button", { name: "تخصيص بطاقات الرئيسية", exact: true }).click();
  await page.getByText("تعذّر تحميل بطاقاتك المحفوظة. تحقّقي من الاتصال وأعيدي المحاولة.", { exact: true }).waitFor({ timeout: 10000 });
  // The settings page behind the sheet has switches of its own, so the sheet's are looked for by name.
  const firstCards = page.getByRole("switch", { name: /^(متابعة التوصيل المباشرة|آخر طلباتي|الأهم أولاً)$/ });
  assert.equal(await firstCards.count(), 0, "no card can be changed before her saved order is known");
  assert.equal(await page.getByRole("button", { name: "استعادة ترتيب البطاقات الافتراضي", exact: true }).count(), 0);
  await shot("02d-home-cards-unread");
  let releaseHomeRead;
  homeRead.fail = false;
  homeRead.held = new Promise((resolve) => { releaseHomeRead = resolve; });
  await page.getByRole("button", { name: "إعادة المحاولة", exact: true }).click();
  await page.getByRole("progressbar", { name: "جارٍ تحميل بطاقاتك", exact: true }).waitFor();
  assert.equal(await firstCards.count(), 0, "nor while it is being read");
  await shot("02e-home-cards-reading");
  releaseHomeRead();
  homeRead.held = null;
  await page.getByRole("switch", { name: "آخر طلباتي", exact: true }).waitFor();
  assert.equal(await page.getByRole("switch", { name: "آخر طلباتي", exact: true }).isChecked(), true);
  assert.equal(await page.getByRole("switch", { name: "رصيدي المالي", exact: true }).isChecked(), false, "her saved choice, not the default one");
  assert.equal(await page.getByRole("textbox", { name: "عدد الطلبات المسلّمة المستهدف شهرياً" }).inputValue(), "5");
  assert.equal(await page.getByTestId("changes-bar").count(), 0, "what arrives is not a change of hers");
  await shot("02f-home-cards-read");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "تخصيص بطاقات الرئيسية", exact: true }).waitFor({ state: "hidden" });
  await account.click();
  await page.getByRole("button", { name: "تخصيص بطاقتي", exact: true }).click();
  assert.equal(await page.getByRole("switch", { name: "إظهار ربح الطلبات الجارية في بطاقتي", exact: true }).isChecked(), true,
    "account card options survive a fresh app load");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "تخصيص بطاقتي", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "إخفاء المبالغ", exact: true }).click();
  await page.getByRole("button", { name: "إظهار المبالغ", exact: true }).waitFor();
  const cardWallet = page.getByRole("button", { name: "فتح كشف الرصيد من بطاقتي", exact: true });
  await cardWallet.getByText("••••", { exact: true }).waitFor();
  assert.doesNotMatch(await cardWallet.textContent(), /120,000/, "hiding the balance removes its displayed number");
  await page.getByRole("button", { name: "إظهار المبالغ", exact: true }).click();
  await page.getByRole("button", { name: "تفضيلات العرض", exact: true }).click();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  await page.getByRole("radio", { name: "المؤشر الدائري", exact: true }).click();
  const navPreview = page.getByTestId("bottom-navigation").last();
  const activePath = navPreview.getByTestId("bottom-navigation-outline");
  await page.waitForTimeout(400);
  const homePath = await activePath.getAttribute("d");
  await navPreview.getByRole("tab", { name: "حسابي", exact: true }).click();
  await page.waitForTimeout(400);
  assert.notEqual(await activePath.getAttribute("d"), homePath);
  await shot("nav-curve-account");
  await navPreview.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  await page.waitForTimeout(400);
  assert.equal(await activePath.getAttribute("d"), homePath);
  const box = await navPreview.boundingBox();
  await page.mouse.move(box.x + box.width - 28, box.y + 36);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 36, { steps: 12 });
  // A finger held over the + before it lifts cancels; a throw would carry on to a tab (navigationGeometry.projectedTab).
  await page.waitForTimeout(160);
  await page.mouse.up();
  await page.waitForTimeout(400);
  // The marker settles on a spring (springRelease): its last fraction of a pixel lands a little after its 380 ms.
  for (let waited = 0; waited < 1500 && await activePath.getAttribute("d") !== homePath; waited += 100) await page.waitForTimeout(100);
  assert.equal(await navPreview.getByRole("tab", { name: "الرئيسية", exact: true }).getAttribute("aria-selected"), "true");
  assert.equal(await activePath.getAttribute("d"), homePath);
  await shot("nav-cancelled-gap");
  await page.getByRole("radio", { name: "مدمج", exact: true }).click();
  await shot("nav-compact");
  await page.getByRole("radio", { name: "الحالي", exact: true }).click();

  await page.getByRole("radio", { name: "العرض", exact: true }).click();
  await page.getByRole("radio", { name: "سعر الزبون من – إلى", exact: true }).click();
  await page.getByRole("radio", { name: "الاختصارات أولاً", exact: true }).click();
  const promotions = page.getByRole("switch", { name: "تحريك الإعلانات تلقائياً", exact: true });
  const switchBounds = await promotions.boundingBox();
  assert.ok(switchBounds.width >= 48 && switchBounds.height >= 48, "the switch has an Android-sized touch target");
  assert.equal(await promotions.isChecked(), true);
  await promotions.focus();
  await page.keyboard.press("Space");
  assert.equal(await promotions.isChecked(), false, "the switch supports keyboard activation");
  await promotions.click();
  await promotions.click();
  assert.equal(await promotions.isChecked(), false, "rapid changes keep the accepted state");
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  for (const name of ["الاهتزاز عند التفاعل", "السحب بين التبويبات"]) {
    const option = page.getByRole("switch", { name, exact: true });
    assert.equal(await option.isChecked(), true);
    await option.click();
    assert.equal(await option.isChecked(), false);
  }
  // One pattern everywhere: the choices collect in the «N تغييرات» bar, then the review applies them.
  await page.getByTestId("changes-bar").waitFor();
  await page.getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
  await page.getByLabel("الاهتزاز عند التفاعل: من مفعّل إلى متوقف", { exact: true }).waitFor();
  await page.getByRole("button", { name: "اعتماد التفضيلات", exact: true }).click();
  await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });
  await newOrder.click();
  await page.getByRole("alert").filter({ hasText: "سلة المنتجات فارغة" }).waitFor();
  await openAllProducts(page);
  await page.getByRole("button", { name: "كريم مرطّب", exact: true }).waitFor();
  // An unpriced item shows its cost and asks her to set a price. The
  // maximum permitted profit is not a published customer price.
  const creamPrice = page.getByTestId("catalog-card-p1").filter({ visible: true }).getByTestId("personal-price");
  await creamPrice.getByText("حدّدي السعر", { exact: true }).waitFor();
  assert.match(await creamPrice.innerText(), /الشركة\s*45,000/);
  assert.doesNotMatch(await creamPrice.innerText(), /50,000/);
  await page.waitForTimeout(700); await shot("03-products");
  await account.click();
  await page.getByRole("button", { name: "إخفاء المبالغ", exact: true }).click();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await creamPrice.getByText("المبالغ مخفيّة", { exact: true }).waitFor();
  for (const price of await page.getByTestId("personal-price").filter({ visible: true }).all()) {
    assert.equal((await price.innerText()).trim(), "المبالغ مخفيّة");
    assert.doesNotMatch(await price.getAttribute("aria-label") ?? "", /[0-9٠-٩]/, "screen readers must not reveal hidden amounts");
    assert.equal(await price.getByTestId("profit-share").count(), 0, "the profit bar also hides");
  }
  await account.click();
  await page.getByRole("button", { name: "إظهار المبالغ", exact: true }).click();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await page.fill('input[aria-label="بحث"] >> nth=0', "شامبو");
  await page.getByRole("button", { name: /^شامبو بالأعشاب/ }).waitFor();
  // The search is deferred (useDeferredValue): the shampoo shows before the filter lands, so wait for the serum to leave.
  await page.getByRole("button", { name: "سيروم فيتامين سي", exact: true }).waitFor({ state: "detached", timeout: 5000 });
  assert.equal(await page.getByRole("button", { name: "سيروم فيتامين سي", exact: true }).count(), 0);
  await page.fill('input[aria-label="بحث"] >> nth=0', "");
  await page.getByRole("button", { name: "كريم مرطّب", exact: true }).click();
  await page.getByTestId("profit-slider").waitFor();
  const profit = page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" });
  const addToCart = page.getByRole("button", { name: "أضيفي إلى السلة", exact: true });
  await profit.fill("");
  assert.ok(await addToCart.isDisabled());
  await profit.fill("٩٩٩٩");
  await page.getByRole("alert").filter({ hasText: "مبلغ الربح يتجاوز السقف" }).waitFor();
  assert.ok(await addToCart.isDisabled());
  await page.waitForTimeout(400); await shot("04-product-over-limit");
  await page.getByTestId("profit-help").click();
  await page.getByTestId("profit-slider").waitFor({state:"hidden"});
  await page.getByTestId("profit-help").click();
  for (const [id, amount] of [["zero",0],["plan-0",1350],["plan-1",3150],["plan-2",4050]]) {
    await page.getByTestId("item-" + id).click();
    assert.equal(await profit.inputValue(), String(amount));
    await page.locator('[aria-label*="يساوي سعر الزبون ' + (45000+amount).toLocaleString("en-US") + ' ل.س للقطعة"]').first().waitFor();
  }
  await page.getByTestId("profit-undo").click();
  assert.equal(await profit.inputValue(), "3150");
  await page.waitForTimeout(600); await shot("04-slider");
  assert.equal(savedProfit.p1, undefined);
  // The description is a section that opens in place («عن المنتج»), and the page remembers it open.
  const about = page.getByRole("button", { name: "عن المنتج", exact: true });
  await about.click();
  assert.equal(await about.getAttribute("aria-expanded"), "true");
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByTestId("profit-stay").click();
  assert.equal(await profit.inputValue(), "3150");
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByTestId("profit-discard").waitFor();
  await shot("04-leave");
  await page.getByTestId("profit-discard").click();
  await page.getByRole("button", { name: "كريم مرطّب", exact: true }).click();
  assert.equal(await profit.inputValue(), "0", "a profit chosen for one addition is not her saved price");
  // Saving is an explicit action. Verify a real drag (including release), the exit action and re-entry.
  const profitRail = page.getByTestId("profit-slider");
  await profitRail.scrollIntoViewIfNeeded();
  const bounds = await profitRail.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.875, bounds.y + 21);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.375, bounds.y + 21, { steps: 10 });
  await page.mouse.up();
  assert.equal(await profit.inputValue(), "3150", "the slider stays at the released stop");
  assert.equal(savedProfit.p1, undefined);
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByTestId("profit-save-exit").click();
  await page.getByRole("button", { name: "كريم مرطّب", exact: true }).click();
  await page.getByLabel("ربحكِ محفوظ", { exact: true }).waitFor();
  assert.equal(await profit.inputValue(), "3150");
  assert.equal(savedProfit.p1, 3150);
  await profit.fill("5000");
  assert.equal(await page.getByRole("button", { name: "عن المنتج", exact: true }).getAttribute("aria-expanded"), "true");
  await addToCart.click();
  const added = page.getByRole("button", { name: "أُضيف إلى السلة", exact: true });
  await added.waitFor();
  assert.ok(await added.isDisabled(), "the confirmed add cannot run twice");
  await page.getByRole("button", { name: "عرض السلة", exact: true }).click();
  await page.getByTestId("profit-discard").click();
  assert.equal(savedProfit.p1, 3150, "cart changes must not publish the item price");
  await page.waitForSelector("text=إتمام الطلب");
  await page.waitForTimeout(500); await shot("05-cart");
  const checkout = page.getByRole("button", { name: "إتمام الطلب", exact: true });
  await page.getByRole("button", { name: /^تعديل ربحك للقطعة/ }).click();
  await profit.fill("");
  assert.ok(await page.getByRole("button", { name: "حفظ التعديل في السلة", exact: true }).isDisabled());
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  // Sheet becomes aria-hidden at the start of closing; onClose clears editing only when it finishes.
  await page.getByRole("button", { name: "حفظ التعديل في السلة", exact: true, includeHidden: true }).waitFor({ state: "detached" });
  assert.ok(await checkout.isEnabled());
  await page.getByTestId("cart-state").getByText("1", { exact: true }).waitFor();
  await page.getByRole("button", { name: /^إزالة كريم مرطّب من السلة$/ }).click();
  await page.getByTestId("cart-state").getByText("0", { exact: true }).waitFor();
  assert.equal(await page.getByTestId("cart-state").getAttribute("aria-label"), "السلة، 0 قطعة", "the cart mark stays visible to react to deletion");
  await page.getByRole("button", { name: "تراجع", exact: true }).click();
  await page.getByTestId("cart-state").getByText("1", { exact: true }).waitFor();
  await checkout.waitFor();
  await account.click();
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
  await page.getByRole("heading", { name: "تأكيد تسجيل الخروج", exact: true }).waitFor();
  await page.getByText(/تُحفظ مسودة السلة على هذا الجهاز/).waitFor();
  await page.getByRole("button", { name: "البقاء", exact: true }).click();
  await page.getByRole("heading", { name: "تأكيد تسجيل الخروج", exact: true }).waitFor({ state: "hidden" });
  await newOrder.click();
  await checkout.click();
  await page.getByRole("heading", { name: "إتمام الطلب", exact: true }).waitFor();
  await page.getByRole("button", { name: "اختاري زبون سابق", exact: true }).click();
  await page.getByRole("textbox", { name: "بحث في زبون سابق", exact: true }).fill("٠٩٣٣١٠٠١٩٩");
  await page.getByText("\u202A0933 100 199\u202C", { exact: true }).waitFor();
  await shot("05b-customer-picker");
  await page.getByRole("radio", { name: "ريم القبّاني", exact: true }).click();
  // A pick closes the picker with its own exit; until it is gone its focus trap keeps the focus (react-native-web's Modal).
  await page.getByRole("textbox", { name: "بحث في زبون سابق", exact: true, includeHidden: true }).waitFor({ state: "detached" });
  assert.equal(await page.getByRole("textbox", { name: "رقم موبايل الزبون", exact: true }).inputValue(), "0933100199");
  await page.fill('input[aria-label="اسم الزبون"]', "سلمى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000111");
  await page.click('[aria-label="التالي"]');
  // The place sheet's search finds the area in every governorate, however it is typed («مزه» for «المزة»).
  await page.getByRole("button", { name: "اختاري المحافظة", exact: true }).click();
  await page.getByRole("textbox", { name: "ابحثي عن منطقة أو محافظة", exact: true }).fill("مزه");
  await page.getByRole("radio", { name: "المزة، دمشق", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الجامع");
  await page.click('[aria-label="مراجعة السعر وأجرة التوصيل"]');
  await page.waitForSelector("text=المطلوب من الزبون");
  await shot("06-review");
  await page.click('[aria-label="تأكيد وإرسال الطلب"]');
  const retry = page.getByRole("button", { name: "تأكيد الإرسال والتحقق", exact: true });
  await retry.waitFor();
  await page.getByText(/تعذّر الاتصال بالنظام\. تحققي من الإنترنت وأعيدي المحاولة/).filter({ visible: true }).first().waitFor();
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await account.click();
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
  await page.getByText(/يمكنك متابعة التحقق من نفس الطلب/).waitFor();
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).last().click();
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await newOrder.click();
  await retry.click();
  await page.waitForSelector("text=استلم النظام طلبك");
  await page.waitForSelector("text=أُرسل الطلب");
  assert.ok(await page.getByRole("button", { name: "أُرسل الطلب", exact: true }).isDisabled());
  await page.getByText("55,000 ل.س", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(500); await shot("07-order-sent");
  if (followup) {
    await page.getByText("تأكيد الزبون اختياري ولا يؤخّر التوصيل.", {exact:true}).waitFor();
    assert.equal(draftRequests,0);
    // Stub both navigations. The journey must never contact WhatsApp or a real order service.
    await page.evaluate(() => {
      window.originalOpen = window.open;
      window.open = () => ({location:{replace(url){window.receiptTarget=url;}}, close(){}});
    });
    try {
      const follow = page.getByTestId("follow-up-customer-whatsapp");
      await follow.click();
      await page.waitForFunction(()=>window.receiptTarget?.startsWith("https://wa.me/"));
      const target = new URL(await page.evaluate(()=>window.receiptTarget));
      assert.equal(target.pathname,"/963933111222");
      assert.equal(target.searchParams.get("text"), message);
      assert.equal(draftRequests,1);
      await page.getByTestId("watch-customer-order").click();
      await page.waitForFunction(()=>window.receiptTarget?.includes("#watch/"));
      assert.equal(await page.evaluate(()=>window.receiptTarget),"https://order.nature-care.net/#watch/"+ticket);
      assert.equal(draftRequests,1);
      assert.ok(await follow.isVisible());
      response="confirmed";
      await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
      await page.getByText("أكّد الزبون المنتجات والكميات والمبلغ",{exact:true}).first().waitFor({timeout:20000});
      assert.equal(await follow.count(),0);
      console.log("Receipt follow-up, monitoring and customer confirmation verified");
    } finally {
      await page.evaluate(()=>{window.open=window.originalOpen;delete window.originalOpen;delete window.receiptTarget;});
    }
  }
  // A dispute on a revised order. No live signal, customer revisit or captain action follows settlement.
  if (followup) response = "dispute";
  await page.getByRole("button", { name: "فتح تفاصيل الطلب", exact: true }).click();
  if (followup) {
    const action = name => page.getByRole("button", { name, exact:true }).filter({ visible:true }).first();
    const warning = page.getByText("اعتراض على المبلغ · التنفيذ موقوف", { exact:true }).first();
    await warning.waitFor();
    await action("حل الاعتراض").click();
    assert.equal(await action("تم حل الاعتراض").isDisabled(), true);
    await action("توضيح سوء فهم").click();
    assert.equal(settled,0);
    await action("تم حل الاعتراض").click();
    await warning.waitFor({state:"hidden",timeout:6000});
    await page.getByText("تم حل الاعتراض",{exact:true}).first().waitFor({timeout:6000});
    assert.equal(settled,1);
    assert.equal(await action("حل الاعتراض").count(),0);
    console.log("Seller resolved the dispute once. Detail refreshed without a live signal.");
  }
  assert.equal(submitted, 1);
  assert.equal(submissionIds.length, 3);
  assert.equal(new Set(submissionIds).size, 1);
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await page.getByRole("button", { name: "تصفية وترتيب", exact: true }).click();
  await page.getByRole("button", { name: "من تاريخ", exact: true }).click();
  await page.getByRole("button", { name: "الشهر السابق", exact: true }).click();
  await page.getByRole("button", { name: "الشهر التالي", exact: true }).click();
  await shot("07a-calendar");
  await page.getByRole("button", { name: "اليوم", exact: true }).last().click();
  await page.getByTestId("orders-apply-filters").click();
  // «تطبيق» closes the sheet with its own exit; until it is gone its focus trap keeps the focus (react-native-web's Modal).
  await page.locator('[aria-label="تصفية وترتيب الطلبات"]').waitFor({ state: "detached" });
  await page.getByRole("textbox", { name: "بحث", exact: true }).fill("سلمى");
  await shot("07b-orders-compact");
  await page.getByRole("button", { name: "طلب 102، سلمى، بانتظار الإسناد", exact: true }).click();
  await shot("07c-order-detail");
  await page.getByRole("button", { name: "عرض كل المراحل (3)", exact: true }).click();
  assert.equal(await page.getByText("أُرسل الطلب", { exact: true }).filter({ visible: true }).count(), 1);
  await page.getByRole("button", { name: "اختصار المراحل", exact: true }).click();
  assert.equal(await page.getByText("أُرسل الطلب", { exact: true }).filter({ visible: true }).count(), 0);
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  assert.equal(await page.getByRole("textbox", { name: "بحث", exact: true }).inputValue(), "سلمى");
  await page.getByRole("textbox", { name: "بحث", exact: true }).fill("");

  await page.click('[role=tab]:has-text("حسابي")');
  await page.waitForSelector("text=أرباحي");
  await page.getByText("سعر الزبون من – إلى", { exact: true }).filter({ visible: true }).waitFor();
  await shot("08-account");
  await page.getByRole("button", { name: "تفضيلات العرض", exact: true }).click();
  assert.ok(await page.getByRole("radio", { name: "سعر الزبون من – إلى", exact: true }).isChecked());
  assert.ok(await page.getByRole("radio", { name: "الاختصارات أولاً", exact: true }).isChecked());
  assert.equal(await page.getByRole("switch", { name: "تحريك الإعلانات تلقائياً", exact: true }).isChecked(), false);
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  for (const name of ["الاهتزاز عند التفاعل", "السحب بين التبويبات"]) {
    assert.equal(await page.getByRole("switch", { name, exact: true }).isChecked(), false);
  }
  // Closing with a choice not applied asks first; leaving without saving keeps what was applied.
  await page.getByRole("switch", { name: "الاهتزاز عند التفاعل", exact: true }).click();
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByText("لم تُعتمد تغييراتك بعد (تغيير واحد). اعتماديها قبل الخروج؟", { exact: true }).waitFor();
  await page.waitForTimeout(300); await shot("08a-preferences-leaving");
  await page.getByRole("button", { name: "الخروج دون حفظ", exact: true }).click();
  await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "تفضيلات العرض", exact: true }).click();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  assert.equal(await page.getByRole("switch", { name: "الاهتزاز عند التفاعل", exact: true }).isChecked(), false);
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "مظهر التطبيق", exact: true }).click();
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "مظهر التطبيق", exact: true }).click();
  for (const name of ["ناتشر كير", "زيتوني وعاجي", "وردي وسماوي", "أزرق وغرافيت", "باذنجاني وضبابي", "بنفسجي وذهبي", "ليلي"]) {
    const swatch = page.getByRole("radio", { name, exact: true });
    await swatch.click();
    assert.ok(await swatch.isChecked());
    await page.getByText(`معاينة ${name}`, { exact: true }).waitFor();
  }
  await page.getByRole("textbox", { name: "جرّبي الكتابة بهذا المظهر", exact: true }).fill("معاينة ليلية");
  await page.getByRole("button", { name: "جرّبي الزر", exact: true }).click();
  await page.getByText("هكذا تظهر رسالة التأكيد في المظهر المختار.", { exact: true }).waitFor();
  await shot("08b-night-preview");
  await page.getByRole("radio", { name: "وردي وسماوي", exact: true }).click();
  await page.getByRole("radio", { name: "أكبر", exact: true }).click();
  await page.getByRole("radio", { name: "حادة", exact: true }).click();
  await page.getByText("معاينة وردي وسماوي", { exact: true }).waitFor();
  await page.getByTestId("changes-bar").getByText("3 تغييرات", { exact: true }).waitFor();
  await shot("08b-appearance");
  await page.getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
  await page.getByRole("heading", { name: "مراجعة التغييرات", exact: true }).waitFor();
  for (const name of ["الألوان: من ناتشر كير إلى وردي وسماوي", "حجم النص: من عادي إلى أكبر", "الحواف: من هادئة إلى حادة"])
    await page.getByLabel(name, { exact: true }).waitFor();
  await page.getByRole("button", { name: "التراجع عن تغيير حجم النص", exact: true }).click();
  await page.getByLabel("حجم النص: من عادي إلى أكبر", { exact: true }).waitFor({ state: "hidden" });
  assert.ok(await page.getByRole("radio", { name: "عادي", exact: true }).isChecked(), "undoing one change returns that option");
  await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
  await page.getByRole("heading", { name: "مراجعة التغييرات", exact: true }).waitFor({ state: "hidden" });
  await page.getByTestId("changes-bar").getByText("تغييران", { exact: true }).waitFor();
  await page.getByRole("radio", { name: "أكبر", exact: true }).click();
  await page.getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
  await shot("08b2-appearance-review");
  await page.getByRole("button", { name: "اعتماد المظهر", exact: true }).click();
  await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "مظهر التطبيق", exact: true }).click();
  assert.ok(await page.getByRole("radio", { name: "وردي وسماوي", exact: true }).isChecked());
  assert.ok(await page.getByRole("radio", { name: "أكبر", exact: true }).isChecked());
  assert.ok(await page.getByRole("radio", { name: "حادة", exact: true }).isChecked());
  await page.getByRole("radio", { name: "ناتشر كير", exact: true }).click();
  await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
  await page.getByRole("button", { name: "تجاهل التغييرات", exact: true }).click();
  await page.getByTestId("changes-bar").waitFor({ state: "hidden" });
  assert.ok(await page.getByRole("radio", { name: "وردي وسماوي", exact: true }).isChecked());
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("button", { name: "الرصيد وكشف الحركات", exact: true }).click();
  await page.getByRole("heading", { name: "كشف الحركات", exact: true }).waitFor();
  await shot("08c-wallet");
  await page.getByRole("textbox", { name: "بحث في السجل", exact: true }).fill("إيداع");
  await page.getByRole("button", { name: "إيداع من الإدارة", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "ربح طلب مسلّم، طلب 103", exact: true }).count(), 0);
  await page.getByRole("textbox", { name: "بحث في السجل", exact: true }).fill("");

  // The statement view has no create button any more; the pickups view carries the hanging tag.
  assert.equal(await page.getByRole("button", { name: "طلب قبض جديد", exact: true }).count(), 0, "no create button on the statement");
  await page.getByRole("button", { name: "سجل طلبات القبض", exact: true }).click();
  await page.getByRole("button", { name: "طلب قبض جديد", exact: true }).click();
  const amount = page.getByRole("textbox", { name: "المبلغ بالليرة السورية", exact: true });
  await amount.fill("130000");
  assert.ok(await page.getByRole("button", { name: "مراجعة وتأكيد", exact: true }).isDisabled());
  assert.equal(withdrawalIds.size, 0);
  await amount.fill("5000");
  await page.getByRole("button", { name: "مراجعة وتأكيد", exact: true }).click();
  await page.getByRole("button", { name: "إرسال طلب القبض", exact: true }).click();
  await page.getByText("استُلم طلب القبض وحُجز المبلغ.", { exact: true }).waitFor();
  assert.equal(withdrawalIds.size, 1);
  await page.getByRole("button", { name: "كشف الحركات", exact: true }).click();
  // react-native-web reads a row's size in a timer. On a slow machine the next filter shortens the statement before the
  // timers of its rows end, and FlashList threw for the places it no longer has. They are held here until the list is short.
  await page.evaluate(() => {
    const start = window.setTimeout, stop = window.clearTimeout, held = new Map();
    let next = 1e9;
    window.setTimeout = (run, wait, ...rest) => { if (wait) return start(run, wait, ...rest); held.set(++next, () => run(...rest)); return next; };
    window.clearTimeout = (id) => { if (!held.delete(id)) stop(id); };
    window.releaseTimers = () => { window.setTimeout = start; window.clearTimeout = stop; for (const run of held.values()) start(run, 0); return held.size; };
  });
  await page.getByRole("button", { name: "طلبات القبض", exact: true }).click();
  await page.getByText("تم الصرف", { exact: true }).waitFor();
  await page.getByText("قيد المراجعة", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "الإيداعات", exact: true }).click();
  await page.getByRole("button", { name: "إيداع من الإدارة", exact: true }).waitFor();
  assert.ok(await page.evaluate(() => window.releaseTimers()) > 0, "the rows reported their sizes");
  await page.waitForTimeout(200);
  assert.deepEqual(errors, [], "a row's old place never reaches the shorter list");
  console.log("checked: a row's late size never reaches a shorter list");
  await page.getByRole("button", { name: "إيداع من الإدارة", exact: true }).click();
  await page.getByText("إيداع مسجل", { exact: true }).waitFor();
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByRole("button", { name: "فتح كشف الرصيد من بطاقتي", exact: true }).getByText(/115,000/).waitFor();
  await page.getByRole("button", { name: "العملاء", exact: true }).click();
  await page.getByRole("button", { name: "طلبات ريم القبّاني", exact: true }).click();
  await page.getByRole("button", { name: "طلب 103، ريم القبّاني، تم التسليم", exact: true }).click();
  await page.getByText("النقاط المحصّلة بعد التسليم", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  await page.getByRole("button", { name: "الملف الشخصي", exact: true }).click();
  await page.getByRole("button", { name: "تعديل الاسم", exact: true }).click();
  await page.fill('input[aria-label="الاسم الكامل"]', "ليلى أحمد");
  await page.getByRole("button", { name: "حفظ التغيير", exact: true }).click();
  await page.getByText("حُفظ الاسم.", { exact: true }).waitFor();
  await page.getByText("\u202A0912 345 678\u202C", { exact: true }).waitFor();
  await shot("09-account-settings");
  // Verify the new surfaces with the same ordinary navigation as the released app.
  modern = true;
  await page.reload();
  await page.getByRole("button", { name: /^بانتظار تسعيرك/ }).click();
  await page.getByRole("button", { name: "مراجعة المنتجات المضافة", exact: true }).click();
  await page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)", exact: true }).fill("2000");
  await page.getByRole("button", { name: "اعتماد الربح والإضافات", exact: true }).click();
  await page.getByText("اعتُمدت الإضافات", { exact: true }).waitFor();
  assert.deepEqual(priceDecision.p_profits, { p2: 2000 });
  await shot("10-pricing-confirmed");
  await page.getByRole("button", { name: "رجوع إلى الطلب", exact: true }).click();
  await page.getByText("مراحل الطلب", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  const bell = page.getByRole("button", { name: /^الإشعارات، 2/ });
  await bell.click();
  await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "الإشعارات", exact: true }).count(), 1, "the notification surface has one title");
  await shot("10b-notification-center");
  const noticeCard = await page.getByRole("button", { name: /طلب 101.*فتح التفاصيل/ }).boundingBox();
  // Measured against the centre's own surface: a phone's is the full width, a wide window keeps a 560dp panel.
  const noticeSurface = await page.getByTestId("notice-surface").boundingBox();
  assert.ok(noticeSurface.width >= Math.min(page.viewportSize().width - 16, 560) - 1, "the centre settles at its final width");
  assert.ok(noticeCard.width >= noticeSurface.width - 60, "notification cards measure the full surface after the bell transition");
  // The type is chosen in a sheet from the pinned «النوع» button; the read tabs and the button never scroll away.
  await page.getByTestId("notice-kind").click();
  await page.getByTestId("notice-kind-points").click();
  await page.getByRole("button", { name: /نقاط ستنتهي قريباً.*فتح التفاصيل/ }).waitFor();
  await page.getByRole("button", { name: "النوع: نقاط", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: /طلب 101.*فتح التفاصيل/ }).count(), 0);
  await page.getByRole("button", { name: "إغلاق مركز الإشعارات", exact: true }).click();
  await page.getByRole("heading", { name: "الإشعارات", exact: true }).waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("الإشعارات، 2"));
  await bell.click();
  await page.getByRole("button", { name: /نقاط ستنتهي قريباً.*فتح التفاصيل/ }).waitFor();
  assert.equal(await page.getByRole("button", { name: /طلب 101.*فتح التفاصيل/ }).count(), 0, "closing and reopening keeps the selected type");
  await page.getByRole("button", { name: /نقاط ستنتهي قريباً.*فتح التفاصيل/ }).click();
  // The level, its garden and its challenges are «مستواي» in «مكافآتي».
  await page.getByRole("tab", {name:"مستواي",exact:true}).click();
  await page.getByRole("button", { name: "عرض الأهداف", exact: true }).waitFor();
  assert.equal(pointsRead, true, "a points notification opens its real programme and marks only that event read");
  assert.equal(noticeRead, false);
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByTestId("notice-kind").click();
  await page.getByTestId("notice-kind-order").click();
  await page.getByRole("button", { name: /طلب 101.*فتح التفاصيل/ }).click();
  await page.getByRole("button", { name: "أكّد الزبون الطلب", exact: true }).click();
  await page.getByRole("button", { name: "أكّد الزبون الطلب", exact: true }).waitFor({ state: "hidden" });
  assert.ok(resolved && noticeRead);
  await account.click();
  await page.getByRole("button", { name: "NatureCare Plus", exact: true }).click();
  await page.getByRole("tab", { name: "الأهداف", exact: true }).click();
  await page.getByText("هدف العناية", { exact: true }).waitFor();
  await shot("11-programme");
  // NatureCare Plus: the store is a section of «مكافآتي».
  await page.getByRole("tab", {name:"مكافآتي",exact:true}).click();
  await page.getByRole("tab", {name:"المتجر",exact:true}).click();
  await page.getByRole("button",{name:/^مجموعة العناية،/}).click();
  await page.getByRole("button",{name:"هذه مكافأتي القادمة",exact:true}).click();
  await page.getByRole("button",{name:"إزالة من هدفي",exact:true}).waitFor();
  await page.getByRole("button",{name:"إغلاق",exact:true}).click();
  await page.getByRole("button",{name:"إضافة إلى المفضلة: مجموعة العناية",exact:true}).click();
  // The heart turns only after the server accepted the favourite; reading the mock before that raced the request
  // (journeys (landscape) on run 48829311025 saw [] while the request was still in flight).
  await page.getByRole("button",{name:"إزالة من المفضلة: مجموعة العناية",exact:true}).waitFor();
  await page.getByRole("button",{name:"مفضّلتي",exact:true}).click();
  assert.equal(club.preferences.target_reward,"gift-kit");
  assert.deepEqual(club.favourites,["gift-kit"]);
  await shot("11a-club-target");
  await page.getByRole("button",{name:/^مجموعة العناية،/}).click();
  await page.getByRole("textbox",{name:"اسم مستلمة الجائزة",exact:true}).fill("ليلى حسن");
  await page.getByRole("textbox",{name:"رقم التواصل",exact:true}).fill("0933123456");
  await page.getByRole("button", { name: "اختاري المحافظة", exact: true }).click();
  await page.getByRole("button", { name: "دمشق", exact: true }).click();
  await page.getByRole("radio", { name: "المزة", exact: true }).click();
  await page.getByRole("heading", { name: "أين يصل الطلب؟", exact: true }).waitFor({ state: "detached" });
  await page.getByRole("textbox",{name:"عنوان استلام الجائزة",exact:true}).fill("المزة، بجانب الحديقة، بناء 5");
  await page.getByRole("textbox", { name: "ملاحظة الطلب (اختياري)", exact: true }).fill("الاتصال قبل الوصول");
  await shot("11b-club-confirmation");
  await page.getByRole("button",{name:"تأكيد الاستبدال",exact:true}).click();
  await page.getByText("رحلة جائزتكِ #900",{exact:true}).waitFor();
  assert.equal(club.claims.length,1);assert.equal(club.available,10);assert.equal(club.level_points,600);
  assert.deepEqual([club.claims[0].province_id, club.claims[0].area_id, club.claims[0].note], ["pr1", "a1", "الاتصال قبل الوصول"]);
  await shot("11c-club-receipt");
  await page.getByRole("button",{name:"تم",exact:true}).click();
  // The «خطوتكِ الأقرب» section prioritises the voucher that ends soonest.
  await page.getByRole("tab", { name: "خطوتكِ الأقرب", exact: true }).click();
  await page.getByTestId("plus-nearest-step").getByText("قسيمة تنتهي قريباً", { exact: true }).waitFor();
  // The goal opens its issued voucher in «قسائمي».
  await page.getByRole("tab", { name: "الأهداف", exact: true }).click();
  await page.getByText(/^قسيمة نسبة · 10%/).waitFor();
  await page.getByTestId("company-goals-gallery-next").click();
  await page.getByTestId("company-goals-gallery-title").filter({ hasText: "تحدي سيروم الورد" }).waitFor();
  const arrival = page.getByTestId("company-goal-arrival");
  if (await arrival.isVisible()) await arrival.getByRole("button", { name: "متابعة", exact: true }).click();
  await page.getByTestId("company-goals-gallery-details-cue").click();
  // The prize vouchers above her goal vouchers answer (here: refuse) while she presses «القسائم السابقة»: their message
  // waits for her finger, so the button stays under it and one press opens the list.
  const prizeVouchers = /\/rpc\/marketer_(reward|supervisor)_vouchers/;
  let answerPrizeVouchers;
  const prizeAnswer = new Promise((resolve) => { answerPrizeVouchers = resolve; });
  const prizeAsks = [];
  await page.route(prizeVouchers, async (route) => { prizeAsks.push(route.request().url()); await prizeAnswer; await route.fulfill({ status: 500, json: { message: "unavailable" } }); });
  await page.getByRole("button", { name: "فتح قسائمي", exact: true }).click();
  await page.getByText("قسيمتان جاهزتان للاستخدام", { exact: true }).waitFor();
  // Used and expired vouchers are folded under «القسائم السابقة» while some are usable.
  const pastVouchers = page.getByRole("button", { name: "القسائم السابقة، 2", exact: true });
  await page.getByText("جارٍ تحميل القسائم…", { exact: true }).waitFor();
  for (let wait = 0; prizeAsks.length < 2 && wait < 100; wait++) await page.waitForTimeout(100);
  assert.equal(prizeAsks.length, 2, "both lists above are still being read");
  // Still for ten frames, then the press at its middle, which the smaller drawing of a pressed control does not move.
  const pastMiddle = () => pastVouchers.evaluate((node) => { const box = node.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; });
  await pastVouchers.evaluate(async (node) => {
    node.scrollIntoView({ block: "center", behavior: "instant" });
    for (let before, still = 0; still < 10;) { const now = node.getBoundingClientRect().y; still = now === before ? still + 1 : 0; before = now; await new Promise(requestAnimationFrame); }
  });
  await page.mouse.move(...await pastMiddle());
  await page.mouse.down();
  await page.waitForTimeout(150);
  const pastPressed = await pastMiddle();
  const prizesAnswered = Promise.all(["reward", "supervisor"].map((kind) => page.waitForResponse((r) => r.url().includes(`/rpc/marketer_${kind}_vouchers`))));
  answerPrizeVouchers();
  await prizesAnswered;
  await page.waitForTimeout(400);
  const pastDuring = await pastMiddle();
  await page.mouse.up();
  assert.ok(pastPressed.every((at, i) => Math.abs(at - pastDuring[i]) <= 1), `«القسائم السابقة» stays under her finger (${pastPressed.map(Math.round)} → ${pastDuring.map(Math.round)})`);
  for (const message of ["تعذّر تحميل قسائم مشرفتكِ. تحققي من الاتصال وأعيدي المحاولة.", "تعذّر تحميل قسائم الجوائز. تحققي من الاتصال وأعيدي المحاولة."]) await page.getByText(message, { exact: true }).waitFor();
  await page.unroute(prizeVouchers);
  // The previous vouchers are mounted by Collapsible after the click. Wait for the
  // actual badges before checking visibility and exact counts, including duplicates.
  for (const label of ["مستخدمة", "منتهية"]) await page.getByLabel(label, { exact: true }).first().waitFor();
  // The active list shows exception pills only («فعّالة» is implied there).
  assert.equal(await page.getByLabel("فعّالة", { exact: true }).count(), 0, "no pill for a plain active voucher");
  for (const label of ["تنتهي قريباً", "مستخدمة", "منتهية"]) assert.equal(await page.getByLabel(label, { exact: true }).count(), 1, "badge " + label);
  await shot("11d-goal-vouchers");
  await page.getByRole("button", { name: "اختاري طلباً", exact: true }).click();
  const best = page.getByRole("radio", { name: "طلب 105، تضيف القسيمة 20,000 ل.س", exact: true });
  await best.waitFor();
  assert.equal(await best.getAttribute("aria-checked"), "true", "the best order is preselected");
  await page.getByRole("radio", { name: "طلب 104، تضيف القسيمة 8,600 ل.س", exact: true }).click();
  await shot("11e-voucher-percent");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await best.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "أضيفي إلى رصيدي", exact: true }).click();
  await page.getByRole("button", { name: "تأكيد استخدام القسيمة", exact: true }).waitFor();
  await shot("11f-voucher-fixed");
  await page.getByRole("button", { name: "تأكيد استخدام القسيمة", exact: true }).click();
  await page.getByText("أُضيفت قيمة القسيمة إلى رصيدك", { exact: true }).waitFor();
  assert.deepEqual(voucherCalls, [{ p_voucher: "voucher-fixed", p_order: null }]);
  // The used voucher joins the past list (still open), so two vouchers now read «مستخدمة».
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="مستخدمة"]').length === 2);
  await shot("11g-voucher-used");
  await page.getByRole("tab", {name:"مستواي",exact:true}).click();
  await page.getByRole("button",{name:"تفضيلات NatureCare Plus",exact:true}).click();
  await page.getByRole("radio",{name:"إخفاء الحديقة",exact:true}).click();
  await page.getByRole("switch",{name:"تنبيه انتهاء النقاط",exact:true}).click();
  // Nothing reaches the server before she reviews and applies.
  await page.getByTestId("changes-bar").getByText("تغييران",{exact:true}).waitFor();
  assert.equal(club.preferences.garden,"compact");assert.equal(club.preferences.expiry_reminders,true);
  await page.getByRole("button",{name:"مراجعة التغييرات",exact:true}).click();
  await page.getByRole("button",{name:"اعتماد التفضيلات",exact:true}).click();
  await page.getByRole("heading",{name:"تفضيلات NatureCare Plus",exact:true}).waitFor({state:"hidden"});
  // Both changes travel together in one request.
  assert.deepEqual(clubSaves.at(-1),{garden:"hide",expiry_reminders:false});
  assert.equal(club.preferences.garden,"hide");assert.equal(club.preferences.expiry_reminders,false);
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  // The account entry and the wallet shortcut both expose history while new requests are paused.
  statement.settings.enabled = false;
  await page.getByRole("button", { name: "الرصيد وكشف الحركات", exact: true }).click();
  await page.getByRole("button", { name: "سجل طلبات القبض", exact: true }).click();
  await page.getByRole("heading", { name: "سجل طلبات القبض", exact: true }).waitFor();
  await page.getByText("إنشاء طلبات القبض غير مفعّل من الإدارة حالياً.", { exact: true }).waitFor();
  const createPickup = page.getByRole("button", { name: "طلب قبض جديد", exact: true });
  assert.ok(await createPickup.isDisabled());
  await page.getByRole("button", { name: "المصروفة", exact: true }).click();
  await page.getByText(/تم الصرف ·/).waitFor();
  assert.equal(await page.getByText(/قيد المراجعة ·/).count(), 0);
  await page.getByRole("button", { name: "المرفوضة", exact: true }).click();
  await page.getByText("لا توجد طلبات بهذه الحالة.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByRole("button", { name: "الرصيد وكشف الحركات", exact: true }).waitFor();
  statement.settings.enabled = true;
  statement.balance = 0;
  await page.getByRole("button", { name: "طلبات القبض", exact: true }).click();
  await page.getByText("تحتاجين إلى رصيد متاح لإنشاء طلب قبض.", { exact: true }).waitFor();
  assert.ok(await createPickup.isDisabled());
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  statement.balance = 70425;
  const pickupOpeningHold = statement.held;
  statement.settings.min = 5000;
  statement.settings.fee = 2000;
  statement.settings.pickup_version = 2;
  statement.recipient = { name: "ليلى أحمد", phone: "0933123456" };
  await page.getByRole("button", { name: "طلبات القبض", exact: true }).click();
  await page.getByRole("heading", { name: "سجل طلبات القبض", exact: true }).waitFor();
  await shot("11b-pickup-history");
  await createPickup.click();
  await page.getByRole("textbox", { name: "اسم المستلم", exact: true }).fill("ليلى المستلمة");
  const chooseMazza = async () => {
    await page.getByRole("button", { name: "اختاري المحافظة", exact: true }).click();
    await page.getByRole("button", { name: "دمشق", exact: true }).click();
    await page.getByRole("radio", { name: "المزة", exact: true }).click();
    await page.getByRole("heading", { name: "أين تستلمين المبلغ؟", exact: true }).waitFor({ state: "detached" });
  };
  await chooseMazza();
  await page.getByRole("button", { name: "استخدام رقم بديل", exact: true }).click();
  const recipientPhone = page.getByRole("textbox", { name: "رقم التواصل", exact: true });
  await recipientPhone.fill("+963 933 123 456");
  assert.equal(await recipientPhone.evaluate((element) => getComputedStyle(element).direction), "ltr",
    "the international phone retains its direction in the delivery step");
  await page.getByRole("textbox", { name: "ملاحظة التسليم", exact: true }).fill("عند المدخل");
  await shot("11c-pickup-delivery");
  await page.getByRole("button", { name: "متابعة إلى المبلغ", exact: true }).click();
  // «عدّاد الكازية» sits right above the amount field and follows the typing and the quick picks (one element speaks
  // for it: what is available to take, then what stays available after the request, under one name everywhere). Over
  // the available amount it only changes colour; the field says by how much.
  const meter = page.getByTestId("pump-meter");
  await meter.waitFor();
  assert.equal(await meter.count(), 1, "one pump meter on the amount step");
  const meterSays = async (label) => page.waitForFunction(([label]) => {
    const meters = document.querySelectorAll('[data-testid="pump-meter"]');
    return meters.length === 1 && meters[0].getAttribute("aria-label") === label;
  }, [label]);
  await meterSays("المتاح للقبض 70,425 ليرة سورية");
  await meter.getByText("المتاح للقبض", { exact: true }).waitFor();
  await meter.getByText(/^من أصل 70,425\sل\.س$/).waitFor();
  {
    // The meter's fold takes its height from its content's first layout after the step mounts (and glides 200 ms on a
    // re-measure, e.g. once the drums' font settles); until then its clipped content overlaps what follows. Judge the
    // settled layout, not the first frame (a slow runner measured mid-way).
    let above, field;
    for (const end = Date.now() + 3000; ;) {
      above = await meter.boundingBox();
      field = await amount.boundingBox();
      if (above.y + above.height <= field.y || Date.now() > end) break;
      await page.waitForTimeout(100);
    }
    assert.ok(above.y + above.height <= field.y, "the meter sits above the amount field");
  }
  assert.equal(await page.getByText("المتاح بعد الحجز", { exact: true }).count(), 0, "the amount step no longer repeats the available row");
  // The fee and the minimum sit under the field, and the quick picks share one row that never wraps.
  await page.getByText(/^الحد الأدنى 5,000\sل\.س · الأجرة 2,000\sل\.س$/).waitFor();
  {
    // Measured together in one frame: the meter's fold above can still be gliding (200 ms after a re-measure), which
    // moves the whole row; three separate measurements on a slow runner then caught it at three heights.
    // The quick picks fade out of the footer (100ms) when they return to the form: one row once that ends.
    await page.waitForFunction(() => [...document.querySelectorAll('[role="button"]')].filter((b) => b.textContent.trim() === "ربع المتاح").length === 1);
    const chips = await Promise.all(["ربع المتاح", "نصف المتاح", "كل المتاح"].map((name) => page.getByRole("button", { name, exact: true }).elementHandle()));
    const tops = await page.evaluate((elements) => elements.map((element) => element.getBoundingClientRect().top), chips);
    assert.ok(tops.every((top) => Math.abs(top - tops[0]) < 1), "the quick picks share one row");
  }
  // Thousands separators while typing; the plain figure is what the form keeps.
  await amount.fill("50000");
  assert.equal(await amount.inputValue(), "50,000");
  await meterSays("المتاح بعد الطلب 20,425 ليرة سورية");
  await meter.getByText("المتاح بعد الطلب", { exact: true }).waitFor();
  await page.getByRole("button", { name: "ربع المتاح", exact: true }).click();
  assert.equal(await amount.inputValue(), "17,000");
  await meterSays("المتاح بعد الطلب 53,425 ليرة سورية");
  await amount.fill("80000");
  await meterSays("المبلغ المطلوب أكثر من المتاح بـ 9,575 ليرة سورية");
  await page.getByText(/^أكثر من المتاح بـ\s9,575\sل\.س$/).waitFor();
  assert.equal(await meter.getByText(/^أكثر من المتاح/).count(), 0, "the meter shows colour only; the field gives the words");
  await shot("11d-pickup-meter-over");
  await amount.fill("3000");
  await page.getByText(/^أقل من الحد الأدنى للقبض \(5,000\sل\.س\)$/).waitFor();
  // The quick picks docked on the footer fade out (100ms) as they return to the form: one row once that ends.
  await page.waitForFunction(() => [...document.querySelectorAll('[role="button"]')].filter((b) => b.textContent.trim() === "كل المتاح").length === 1);
  await page.getByRole("button", { name: "كل المتاح", exact: true }).click();
  assert.equal(await amount.inputValue(), "70,425");
  await meterSays("المتاح بعد الطلب 0 ليرة سورية");
  await amount.fill("٥٠٠٠٠");
  assert.equal(await amount.inputValue(), "50,000");
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  assert.equal(await page.getByRole("textbox", { name: "ملاحظة التسليم", exact: true }).inputValue(), "عند المدخل");
  await page.getByRole("button", { name: "متابعة إلى المبلغ", exact: true }).click();
  assert.equal(await amount.inputValue(), "50,000");
  await page.getByText("48,000 ل.س", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.getByRole("button", { name: "مراجعة وتأكيد", exact: true }).click();
  await page.getByText("20,425 ل.س", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.getByText("المتاح بعد الطلب", { exact: true }).filter({ visible: true }).first().waitFor();
  assert.equal(await page.getByRole("button", { name: "تأكيد بالضغط", exact: true }).count(), 0, "no tap alternative under the slide");
  {
    // The slide floats over the content: scrolled to the end, the last line of the step sits clear of it. The hero
    // belongs to the delivery step and stays folded here.
    await page.waitForFunction(() => {
      const hero = document.querySelector('[data-testid="composer-hero"]');
      return !!hero && hero.getBoundingClientRect().height < 1;
    });
    const last = page.getByText(/^يُحجز المبلغ من رصيدك حتى التسليم/);
    // The end itself moves while the step still settles (the slide's height becomes the content's padding once it is
    // measured, later on a slow machine), so the view is brought to its end again until the line is clear of the slide.
    let line, slide;
    for (const end = Date.now() + 5000; ;) {
      await last.evaluate((element) => {
        let view = element.parentElement;
        while (view && !(view.scrollHeight > view.clientHeight && /auto|scroll/.test(getComputedStyle(view).overflowY))) view = view.parentElement;
        if (view) view.scrollTop = view.scrollHeight;
      });
      await page.waitForTimeout(250);
      line = await last.boundingBox();
      slide = await page.getByTestId("pickup-slide").boundingBox();
      if (line.y + line.height <= slide.y || Date.now() > end) break;
    }
    assert.ok(line.y + line.height <= slide.y, `the last line is not hidden under the slide (${line.y + line.height} > ${slide.y})`);
  }
  await shot("12-pickup-preview");
  // The slide is one accessible button: focused from the keyboard, Space sends (as TalkBack's activate action does).
  const confirmPickup = page.getByRole("button", { name: "إرسال طلب القبض", exact: true });
  assert.equal(await confirmPickup.count(), 1);
  await confirmPickup.focus();
  await page.keyboard.press("Space");
  await page.getByText("تم إرسال طلب القبض", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "تفاصيل طلب القبض", exact: true }).waitFor();
  assert.deepEqual([statement.balance, statement.held], [20425, pickupOpeningHold + 50000]);
  await shot("12b-pickup-confirmed");
  await page.getByRole("button", { name: "عرض طلبات القبض", exact: true }).click();
  await page.getByRole("button", { name: /طلب قبض، طلب قبض 45/ }).click();
  await page.getByText("ليلى المستلمة", { exact: true }).waitFor();
  await page.getByRole("button", { name: "تعديل طلب القبض", exact: true }).click();
  await page.getByRole("textbox", { name: "ملاحظة التسليم", exact: true }).fill("الباب الثاني");
  await page.getByRole("button", { name: "متابعة إلى المبلغ", exact: true }).click();
  await amount.fill("٥٥٠٠٠");
  assert.equal(await amount.inputValue(), "55,000");
  await page.waitForTimeout(400);
  await shot("12c-pickup-edit-amount");
  await page.getByRole("button", { name: "مراجعة وتأكيد", exact: true }).click();
  // Editing keeps a button: the slide is for a new request only.
  assert.equal(await page.getByTestId("pickup-slide").count(), 0, "an edit confirms with a button");
  await page.getByRole("button", { name: "حفظ تعديل طلب القبض", exact: true }).click();
  await page.getByText("حُفظ تعديل طلب القبض وسُوّي الحجز.", { exact: true }).waitFor();
  assert.equal(statement.withdrawals[0].amount, 55000);
  await page.getByRole("button", { name: /طلب قبض، طلب قبض 45/ }).click();
  await page.getByRole("button", { name: "إلغاء طلب القبض", exact: true }).click();
  await page.getByRole("button", { name: "الاحتفاظ بالطلب", exact: true }).click();
  assert.equal(statement.withdrawals[0].status, "pending");
  await page.getByRole("button", { name: "إلغاء طلب القبض", exact: true }).click();
  await page.getByRole("button", { name: "تأكيد إلغاء طلب القبض", exact: true }).click();
  await page.getByText("ملغى بطلبك", { exact: true }).waitFor();
  await page.getByRole("button", { name: "تم", exact: true }).click();
  assert.deepEqual([statement.balance, statement.held], [70425, pickupOpeningHold]);
  await createPickup.click();
  await chooseMazza();
  await page.getByRole("button", { name: "متابعة إلى المبلغ", exact: true }).click();
  await amount.fill("٥٠٠٠٠");
  await page.getByRole("button", { name: "مراجعة وتأكيد", exact: true }).click();
  const thumb = page.getByTestId("pickup-slide-thumb");
  await thumb.scrollIntoViewIfNeeded();
  // The thumb at rest at the start (right) end, after its one arrival nudge.
  const thumbAtRest = () => page.waitForFunction(() => {
    const rail = document.querySelector('[data-testid="pickup-slide"]').getBoundingClientRect();
    const knob = document.querySelector('[data-testid="pickup-slide-thumb"]').getBoundingClientRect();
    return Math.abs(rail.right - 4 - knob.right) < 1;
  });
  await page.waitForTimeout(1300);
  await thumbAtRest();
  const knob = await thumb.boundingBox();
  const x = knob.x + knob.width / 2, y = knob.y + knob.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 42, y, { steps: 5 });
  await page.mouse.up();
  assert.equal(pickupCount, 1, "an incomplete swipe cannot submit");
  await page.waitForFunction((expected) => {
    const knob = document.querySelector('[data-testid="pickup-slide-thumb"]').getBoundingClientRect();
    return Math.abs(knob.x + knob.width / 2 - expected) < 2;
  }, x);
  // Without dragging: one tap glides the thumb to the end and asks for a second; left alone, it glides home.
  await thumb.click();
  await page.getByText("اضغطي مرة أخرى للإرسال", { exact: true }).filter({ visible: true }).first().waitFor();
  await page.waitForFunction((start) => {
    const knob = document.querySelector('[data-testid="pickup-slide-thumb"]').getBoundingClientRect();
    return knob.x + knob.width / 2 < start - 100;
  }, x);
  assert.equal(pickupCount, 1, "one tap does not send");
  await page.waitForTimeout(3300);
  await thumbAtRest();
  assert.equal(pickupCount, 1, "the tap window lapses without sending");
  const rail = await page.getByTestId("pickup-slide").boundingBox();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(rail.x + knob.width / 2 + 4, y, { steps: 18 });
  await page.mouse.up();
  await page.getByText("تم إرسال طلب القبض", { exact: true }).waitFor();
  assert.equal(pickupCount, 2);
  await page.getByRole("button", { name: "عرض كشف الحركات", exact: true }).click();
  await page.getByRole("heading", { name: "كشف الحركات", exact: true }).waitFor();
  Object.assign(statement.withdrawals[0], { status: "paid", decided_at: new Date().toISOString() });
  statement.held -= statement.withdrawals[0].amount;
  assert.deepEqual([statement.balance, statement.held], [20425, pickupOpeningHold]);
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByRole("heading", { name: "كشف الحركات", exact: true }).waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "الرصيد وكشف الحركات", exact: true }).waitFor();
  await page.getByRole("button", { name: "طلبات القبض", exact: true }).click();
  await page.getByRole("button", { name: /طلب قبض، طلب قبض 46/ }).click();
  await page.getByRole("heading", { name: "إيصال طلب القبض رقم 46", exact: true }).waitFor();
  await shot("13-pickup-receipt");
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByRole("button", { name: "العملاء", exact: true }).click();
  await page.getByRole("button", { name: "طلبات ريم القبّاني", exact: true }).click();
  await page.getByRole("button", { name: "اطلبي له مجدداً", exact: true }).click();
  await page.getByRole("button", { name: "إنشاء مسودة من الطلب", exact: true }).click();
  await page.getByRole("button", { name: "إتمام الطلب", exact: true }).waitFor();
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await openAllProducts(page);
  await page.getByRole("button", { name: "كريم مرطّب", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "مشاركة ومساعدة البيع", exact: true }).click();
  await page.getByRole("button", { name: "بطاقة مشاركة المنتج", exact: true }).click();
  await page.getByRole("button", { name: "حفظ الصورة", exact: true }).waitFor();
  await shot("14-share-card");
  const savedCard = page.waitForEvent("download");
  await page.getByRole("button", { name: "حفظ الصورة", exact: true }).click();
  const savedFile = await savedCard;
  assert.equal(savedFile.suggestedFilename(), "NatureCare-product.png");
  const imageBytes = fs.readFileSync(await savedFile.path());
  assert.equal(imageBytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.ok(imageBytes.readUInt32BE(16) >= 240 && imageBytes.readUInt32BE(20) >= 180);
  console.log("page errors:", errors.length ? errors : "none");
  if (errors.length) throw Error(errors.join("\n"));
  } catch (problem) {
    await Promise.allSettled([
      page.screenshot({ path: path.join(out, "99-failure.png") }),
      page.content().then((html) => fs.writeFileSync(path.join(out, "99-failure.html"), html)),
    ]);
    console.error(problem);
    if (errors.length) console.error("page errors:", errors);
    if (logged.length) console.error("console errors:", logged.slice(-5));
    process.exitCode = 1;
  } finally {
    // The context is closed first: a recording (RECORD_MOTION) is written when its context closes.
    await ctx.close().catch((e) => console.error("closing the context failed:", e.message));
    await browser.close(); server.close();
  }
});
