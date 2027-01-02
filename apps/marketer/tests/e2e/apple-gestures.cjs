// The shop's gestures after the Apple pass (P3 of the native/Apple plan, 8 December 2026), in the production marketer
// web: served like web.nature-care.net (every path the page, /marketer/* as files, the site's CSP from netlify.toml),
// against a fake NatureCare server. Nothing reaches the real backend: the browser's proxy refuses every host but this
// machine and page.route answers the NatureCare server.
//
//   node tests/e2e/apple-gestures.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>
//   DEVICE=iphone (WebKit 390 × 844) | iphone-se (WebKit 375 × 667) | android (Chromium 412 × 915, default) |
//          android-small (360 × 800) | narrow (320 × 568) | desktop (1280 × 800)
//   REDUCED_MOTION=1 (the system setting), TEXT_SIZE=larger (the app's «أكبر»), SCALE=2 (screenshots at 2×)
//
// Checks, in one visit, with the mouse in both engines (and two fingers in Chromium, through the DevTools protocol):
// - Home's stage (main's HeroStage, #272, in place of the Apple pass's welcome carousel) follows the finger one to one;
//   a slow short drag springs home on the same panel; a flick turns it.
// - A sheet's handle pulls the panel one to one; a pull up gives with the rubber band; a slow release comes back and is
//   caught where it is drawn on the way (no run under a held finger); a drag on the content leaves the panel alone; a
//   flick down closes it.
// - The product page's deck (main's SwipeDeck, #270s, in place of the Apple pass's paging stage): the front card leaves
//   one to one under the finger, a slow short drag brings it back, a flick throws it, and a page dot moves the deck.
//   (Main's deck rounds a caught settle to the nearest picture by design, so the old mid-spring catch is not asked.)
// - The full-screen viewer grows out of the card and goes back into it (a fade with reduced motion); a double tap zooms
//   to 2.5×, a pan past the edge gives and comes back inside it, a pinch zooms (Chromium), a flick at 1× turns to the
//   next picture, and the browser's Back closes it.
// - With reduced motion every release lands at once while the finger still moves things.
// PLAYWRIGHT_PATH: a Playwright install whose browsers are present (default: require("playwright")).
/* global Buffer */
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const { openAllProducts } = require("./products-entry.cjs");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/apple-gestures");
fs.mkdirSync(out, { recursive: true });
if (!process.argv[4]) throw Error("usage: node tests/e2e/apple-gestures.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const csp = fs.readFileSync(path.resolve(process.argv[4]), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
const device = process.env.DEVICE || "android";
const reduced = process.env.REDUCED_MOTION === "1";
const larger = process.env.TEXT_SIZE === "larger";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
// Generated product pictures (a numbered bottle on the brand's greens), so each page of the gallery is told apart.
const tones = [["#0f5a46", "#2f8f6b"], ["#7a5b1f", "#c9a24a"], ["#24584f", "#6fb39a"]];
const picture = (n) => {
  const [a, b] = tones[(n - 1) % tones.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="900" height="900" fill="url(#g)"/>` +
    `<rect x="360" y="230" width="180" height="470" rx="60" fill="#f6f1e4"/><rect x="400" y="160" width="100" height="90" rx="22" fill="#f6f1e4"/>` +
    `<circle cx="450" cy="470" r="62" fill="${a}"/><text x="450" y="496" font-size="76" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#f6f1e4">${n}</text></svg>`;
};
const img = (n) => `https://img.test/p${n}.svg`;
const product = (i, name, price, cat, media) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, summary: "للعناية اليومية", price, max_profit: 5000, max_order_qty: 20,
  media: media || [{ kind: "image", url: img(((i - 1) % 3) + 1) }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1", [1, 2, 3].map((n) => ({ kind: "image", url: img(n), alt: `كريم مرطّب، الصورة ${n}` }))),
    product(2, "شامبو بالأعشاب الطبيعية", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1"), product(4, "زيت الأرغان", 52000, "c2")] };
const statement = { balance: 120000, held: 0, settings: { enabled: true, min: 100, note: "", fee: null }, entries: [], withdrawals: [] };
const calls = {};

async function answer(u) {
  const name = u.pathname.split("/").pop();
  calls[name] = (calls[name] || 0) + 1;
  if (u.pathname.endsWith("/auth/v1/token")) return { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user };
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];
  const rpc = {
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], marketer_scheduled_cards: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: ["balance"], goal: null }, marketer_order_edit_requests: [], earnings_my_statement: statement,
    marketer_activity: { notices: [], unread: 0, followups: [] }, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_save_profit_preference: null, marketer_account: { id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: [], marketer_order_history: [], commerce_my_order_events: [],
    commerce_checkout_options: { door_enabled: true, door_fee: 3000, shamcash_enabled: false, methods: ["cash"] },
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_google_signup_status: { available: false, eligible: false },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const devices = {
  iphone: { engine: "webkit", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  "iphone-se": { engine: "webkit", viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA },
  android: { engine: "chromium", viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  "android-small": { engine: "chromium", viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  narrow: { engine: "chromium", viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA },
  desktop: { engine: "chromium", viewport: { width: 1280, height: 800 } },
};
const size = devices[device];
if (!size) throw Error("unknown DEVICE " + device);

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), async () => {
  const base = "http://localhost:" + server.address().port;
  const browser = await playwright[size.engine].launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const { engine: _engine, ...options } = size;
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: Number(process.env.SCALE || 1), locale: "ar", serviceWorkers: "block",
    reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  const desktop = device === "desktop";
  const page = await ctx.newPage();
  // Timers run normally except for the timed sheet catches below. Install before the app so every spring frame uses
  // the same clock; protocol latency must not carry a moving handle away from a mouse press aimed at its last rect.
  await page.clock.install();
  const errors = [];
  page.on("pageerror", (e) => { if (!(size.engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  await page.route("https://img.test/**", (r) => r.fulfill({ body: picture(Number(new URL(r.request().url()).pathname.match(/\d+/)?.[0] || 1)), contentType: "image/svg+xml" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const result = await answer(new URL(r.request().url()));
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers }).catch(() => {});
  });
  const tag = `${device}${larger ? "-larger" : ""}${reduced ? "-reduced" : ""}`;
  const shot = async (name, wait = 0) => { if (wait) await page.waitForTimeout(wait); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = async (locator) => { await locator.scrollIntoViewIfNeeded().catch(() => {}); return desktop || size.engine === "webkit" ? locator.click() : locator.tap(); };
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true });
  const near = (actual, expected, slack, what) => assert.ok(Math.abs(actual - expected) <= slack, `${what}: ${actual.toFixed(1)} (expected ${expected.toFixed(1)} ± ${slack})`);
  const settleTime = reduced ? 120 : 900;

  // A drag with the mouse: down at (x, y), moved by (dx, dy) in `steps`, then held still for `hold` ms before the release
  // (a still finger lets go with no speed); `hold` 0 is a flick. `halfway` runs after half the steps and `during` at the
  // end, while the button is still down: { half, end }. The responder takes the finger once it has moved past its slop
  // and moves the view from there, so one to one is the view's move between the two readings.
  const drag = async (x, y, dx, dy, { steps = 8, hold = 300, halfway, during } = {}) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    let half;
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps);
      if (hold) await page.waitForTimeout(16);
      if (halfway && i === steps / 2) { await page.waitForTimeout(32); half = await halfway(); }
    }
    if (hold) await page.waitForTimeout(hold);
    const end = during ? await during() : undefined;
    await page.mouse.up();
    return halfway ? { half, end } : end;
  };
  // A flick for Gesture Handler's pans, which read the speed from the moves' times: the finger takes the view with a
  // first short move past its slop, then four quick moves 8 ms apart carry it on (a drag with no pause at all can reach
  // it as one move, with no speed) and it lifts while moving. Gesture Handler's speed counts only moves less than 40 ms
  // apart, so the first move's work (the view taking the finger and drawing it) stays out of the quick ones: the app's
  // frame is waited for first. Short of a turn's distance, so only the speed turns.
  const flick = async (x, y, dx) => {
    const take = Math.sign(dx) * 14;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + take, y);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    for (let i = 1; i <= 4; i++) { await page.mouse.move(x + take + ((dx - take) * i) / 4, y); await page.waitForTimeout(8); }
    await page.mouse.up();
  };
  const centre = async (locator) => { const box = await locator.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }; };

  // Where things are drawn (the transforms the gestures write).
  // SalesTrack moves the whole face, including perspective and scale. Track the visible edge of
  // the current face. A neighbour is mounted after it during a drag and cannot be used as the anchor.
  // The original HeroStage animates the content inside its last panel instead.
  const carouselOffset = () => page.evaluate(() => {
    const frame = [...document.querySelectorAll('[data-testid="home-stage-frame"]')].find((el) => el.getBoundingClientRect().width > 0);
    const rail = frame.querySelector('[data-testid="stage-track"]');
    if (rail) {
      const faces = rail.querySelectorAll(':scope > [data-place="0"][aria-hidden="false"]');
      if (faces.length !== 1 || faces[0].dataset.face !== rail.dataset.card || !faces[0].getBoundingClientRect().width)
        throw Error("the sales track must have one visible current panel");
      return faces[0].getBoundingClientRect().left - rail.getBoundingClientRect().left;
    }
    const body = [...frame.querySelectorAll("div")].find((el) => el.children.length && [...el.children].every((layer) => getComputedStyle(layer).position === "absolute" && getComputedStyle(layer).overflow === "hidden"));
    const content = body.lastElementChild.lastElementChild;
    return new DOMMatrix(getComputedStyle(content).transform).e;
  });
  // The panel's place only («البطاقة 2»), not the count after it: the home's panels can still arrive during the drags.
  const carouselPlace = () => page.evaluate(() => {
    const frame = [...document.querySelectorAll('[data-testid="home-stage-frame"]')].find((el) => el.getBoundingClientRect().width > 0);
    const label = frame.querySelector('[aria-label^="البطاقة "][aria-label*=" من "]')?.getAttribute("aria-label");
    return label ? label.replace(/ من \d+$/, "") : frame.textContent.slice(0, 60);
  });
  // The deck: the front card leaving to the right is the only one moved sideways over it (DeckCard: translateX of the drag).
  const deckOffset = () => page.evaluate(() => {
    const deck = [...document.querySelectorAll('[data-testid="product-deck"]')].find((el) => el.getBoundingClientRect().width > 0);
    // The card thrown before it waits out of view (DECK_THROW × its width): only a card still over the deck counts.
    const wide = deck.getBoundingClientRect().width;
    return Math.max(0, ...[...deck.children].map((card) => new DOMMatrix(getComputedStyle(card).transform).e).filter((x) => x < wide));
  });
  const grabTop = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="sheet-grab"]')].find((el) => el.getBoundingClientRect().height > 0)?.getBoundingClientRect().y ?? null);
  // The media as drawn: the zoom surface (it fills the picture's box) under the viewer's grow-out transform (MediaViewer's body).
  const viewerFrame = () => page.evaluate(() => {
    const viewer = document.querySelector('[data-testid="media-viewer"]');
    const surface = viewer && [...viewer.querySelectorAll('[data-testid="viewer-zoom-surface"]')][0];
    if (!surface) return null;
    const box = surface.getBoundingClientRect();
    let opacity = 1;
    for (let el = surface; el && el !== viewer; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity);
    return { x: box.x, y: box.y, width: box.width, height: box.height, opacity };
  });
  const zoomState = () => page.evaluate(() => {
    const surface = [...document.querySelectorAll('[data-testid="viewer-zoom-surface"]')].find((el) => el.getBoundingClientRect().width > 0);
    // The camera (the picture's transform) is drawn just before the gesture's surface, which Gesture Handler wraps.
    const m = new DOMMatrix(getComputedStyle(surface.parentElement.previousElementSibling).transform);
    const box = surface.getBoundingClientRect();
    return { scale: m.a, x: m.e, y: m.f, width: box.width, height: box.height, left: box.x, top: box.y };
  });

  try {
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');
    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]').last());

    if (larger) {
      await tap(page.getByRole("tab", { name: "حسابي", exact: true }));
      await tap(button("مظهر التطبيق").first());
      await tap(page.getByRole("radio", { name: "أكبر", exact: true }));
      await tap(button("مراجعة التغييرات").last());
      await tap(button("اعتماد المظهر").last());
      await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
      await tap(page.getByRole("tab", { name: "الرئيسية", exact: true }));
    }

    // 1. Home's stage: one to one under the finger, a slow short drag comes home, a flick turns the panel. Its autoplay
    // is paused first, so the panel in front is the one she drags.
    const swipe = page.getByTestId("home-stage-frame").filter({ visible: true }).first();
    await swipe.waitFor({ timeout: 20000 });
    await button("البطاقة التالية").first().waitFor({ timeout: 15000 });
    // The panels turn by themselves once the home is on screen and in front (HomeStage's autoplay; never with reduced
    // motion, where the stage draws no pause button): her pause button stops them, and the stage says so by offering
    // to play again. Waited for, not looked for once, so a stage whose autoplay starts a moment later is paused too.
    if (!reduced) {
      await button("إيقاف التنقل التلقائي").first().waitFor({ timeout: 15000 });
      await tap(button("إيقاف التنقل التلقائي").first());
      await button("تشغيل التنقل التلقائي").first().waitFor({ timeout: 3000 });
    } else assert.equal(await button("إيقاف التنقل التلقائي").count(), 0, "with reduced motion the panels never turn by themselves");
    // The home's panels arrive with its data (a panel that arrives before the one in front moves its place): wait until
    // the stage's place and count, and its paused autoplay, have held still for a while.
    const stageState = () => page.evaluate(() => {
      const frame = [...document.querySelectorAll('[data-testid="home-stage-frame"]')].find((el) => el.getBoundingClientRect().width > 0);
      const place = frame?.querySelector('[aria-label^="البطاقة "][aria-label*=" من "]')?.getAttribute("aria-label");
      const play = frame?.querySelector('[aria-label="إيقاف التنقل التلقائي"], [aria-label="تشغيل التنقل التلقائي"]')?.getAttribute("aria-label");
      return `${place} ${play || "no autoplay"}`;
    });
    let still = 0;
    for (let last = await stageState(), tries = 0; still < 1500 && tries < 60; tries++) {
      await page.waitForTimeout(250);
      const now = await stageState();
      still = now === last ? still + 250 : 0;
      last = now;
    }
    assert.ok(still >= 1500, `the stage settles before it is dragged (${await stageState()})`);
    if (!reduced) assert.match(await stageState(), /تشغيل التنقل التلقائي$/, "and its autoplay stays paused");
    const card = await centre(swipe);
    const rest = await carouselOffset();
    const before = await carouselPlace();
    const held = await drag(card.x, card.y, 80, 0, { halfway: carouselOffset, during: async () => { const at = await carouselOffset(); await shot("01-carousel-drag"); return at; } });
    near(held.end - held.half, 40, 3, "the panel follows the finger one to one");
    assert.ok(held.end - rest >= 80 - 21, `and trails it by no more than the claim's slop and one step (${(held.end - rest).toFixed(1)} of 80)`);
    await page.waitForTimeout(reduced ? 60 : 800);
    near(await carouselOffset(), rest, 2, "a slow short drag springs home");
    assert.equal(await carouselPlace(), before, "and stays on the same panel");
    await flick(card.x, card.y, 96);
    if (!reduced) { await page.waitForTimeout(110); await shot("02-carousel-flick-midway"); }
    await page.waitForTimeout(settleTime);
    assert.notEqual(await carouselPlace(), before, "a flick turns the panel");
    near(await carouselOffset(), rest, 2, "the next panel comes to rest");
    await shot("03-carousel-turned");

    // 2. A sheet's handle: one to one down, the rubber band up, a slow release comes back, the content does not pull it,
    // a flick down closes it.
    await tap(page.getByRole("tab", { name: "المنتجات", exact: true }));
    await openAllProducts(page);
    await tap(page.getByRole("button", { name: /^الفلاتر والترتيب/ }).filter({ visible: true }).first());
    const sheetTitle = page.getByText("تصفية وترتيب المنتجات", { exact: true }).filter({ visible: true });
    await sheetTitle.waitFor();
    await page.waitForTimeout(700);
    const grab = page.getByTestId("sheet-grab").filter({ visible: true }).first();
    const handle = await centre(grab);
    const top = await grabTop();
    const pulled = await drag(handle.x, handle.y, 0, 96, { halfway: grabTop, during: async () => { const at = await grabTop(); await shot("04-sheet-pull"); return at; } });
    near(pulled.end - pulled.half, 48, 3, "the panel follows the handle one to one");
    assert.ok(pulled.end - top >= 96 - 13, `and trails it by no more than the claim's slop and one step (${(pulled.end - top).toFixed(1)} of 96)`);
    await page.waitForTimeout(reduced ? 80 : 800);
    near(await grabTop(), top, 2, "a slow release brings the panel back");
    assert.ok(await sheetTitle.isVisible(), "and the sheet stays open");
    if (!reduced) {
      // Caught on its way home, 40 ms and 120 ms after a slow release at 150 px: the touch stops it where it is drawn (no
      // run home under a held finger), and the next move carries it from there one to one (QA, 8 December 2026).
      // Pause while the finger is still holding the panel, release, and run every animation frame for the requested
      // interval. Keep time paused only across the rect read and the real mouse press: with a live clock, their round
      // trips can move the handle out from under that point and press the content instead. Then advance all frames
      // for the held-finger assertion, so a spring that failed to stop still fails it. No animation/handler is stubbed.
      for (const after of [40, 120]) {
        await drag(handle.x, handle.y, 0, 150, { steps: 10, during: async () => {
          // A future instant avoids racing the pause command itself; the still-held panel has no spring to skip.
          await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
        } });
        await page.clock.runFor(after);
        const drawn = await grabTop();
        await page.evaluate(() => {
          window.__sheetCatch = null;
          addEventListener("pointerdown", (event) => {
            const grab = [...document.querySelectorAll('[data-testid="sheet-grab"]')].find((el) => el.getBoundingClientRect().height > 0);
            window.__sheetCatch = { onHandle: !!grab && grab.contains(event.target), trusted: event.isTrusted };
          }, { capture: true, once: true });
        });
        await page.mouse.move(handle.x, drawn + (handle.y - top));
        await page.mouse.down();
        const press = await page.evaluate(() => window.__sheetCatch);
        assert.deepEqual(press, { onHandle: true, trusted: true }, "the catch really presses the moving handle");
        const caught = await grabTop();
        assert.ok(caught - top > 20, `the panel is still on its way home when caught (${(caught - top).toFixed(1)} px)`);
        await page.clock.runFor(110);
        near(await grabTop(), caught, 3, `a panel caught ${after} ms into its way home stays under the still finger`);
        for (let i = 1; i <= 4; i++) { await page.mouse.move(handle.x, drawn + (handle.y - top) + 5 * i); await page.clock.runFor(16); }
        near(await grabTop(), caught + 20, 4, "and follows the next move from where it was caught");
        await page.clock.runFor(300);
        await page.mouse.up();
        await page.clock.runFor(800);
        near(await grabTop(), top, 2, "let go still, it comes home");
        assert.ok(await sheetTitle.isVisible(), "and the sheet stays open");
        await page.clock.resume();
      }
    }
    const lifted = await drag(handle.x, handle.y, 0, -140, { during: grabTop });
    assert.ok(top - lifted > 4 && top - lifted < 56, `a pull up gives with the rubber band (${(top - lifted).toFixed(1)} px for 140)`);
    await page.waitForTimeout(reduced ? 80 : 800);
    near(await grabTop(), top, 2, "and comes back");
    const content = await centre(page.getByTestId("sheet-footer").filter({ visible: true }).first());
    const below = handle.y + (content.y - handle.y) / 2;
    const untouched = await drag(handle.x, below, 0, 80, { during: grabTop });
    near(untouched, top, 2, "a drag on the content leaves the panel where it is");
    await page.waitForTimeout(300);
    // A mouse's move goes to the element under it (a finger's stays with the view it started on), so the flick's first
    // step stays on the handle for the handle to take it; the steps come with no pause, as a flick does.
    await drag(handle.x, handle.y, 0, 150, { steps: 6, hold: 0 });
    await sheetTitle.waitFor({ state: "hidden", timeout: 2500 });
    await shot("05-sheet-flicked-closed", 300);

    // 3. The product page's deck: the front card leaves one to one under the finger (to the right: forward in Arabic), a
    // slow short drag brings it back, a flick throws it to the next picture, and a page dot moves the deck.
    await tap(page.getByRole("button", { name: /كريم مرطّب/ }).filter({ visible: true }).first());
    const stage = page.getByTestId("product-deck").filter({ visible: true }).first();
    await stage.waitFor({ timeout: 15000 });
    await stage.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1600);
    const counter = (n) => page.getByTestId("deck-counter").filter({ hasText: `${n} من 3` }).filter({ visible: true });
    await counter(1).waitFor();
    const spot = await centre(stage);
    const start = await deckOffset();
    near(start, 0, 1, "the front card rests in the deck");
    const ahead = await drag(spot.x, spot.y, 64, 0, { halfway: deckOffset, during: async () => { const at = await deckOffset(); await shot("06-stage-drag"); return at; } });
    near(ahead.end - ahead.half, 32, 3, "the front card follows the finger one to one");
    assert.ok(ahead.end - start >= 64 - 25, `and trails it by no more than the claim's slop and one step (${(ahead.end - start).toFixed(1)} of 64)`);
    await page.waitForTimeout(reduced ? 120 : 900);
    near(await deckOffset(), start, 2, "a slow short drag brings the card back");
    await counter(1).waitFor({ timeout: 1000 });
    await drag(spot.x, spot.y, 110, 0, { steps: 3, hold: 0 });
    await counter(2).waitFor({ timeout: 2000 });
    await page.waitForTimeout(settleTime);
    near(await deckOffset(), 0, 2, "the next card comes to rest in front");
    if (!reduced) {
      await drag(spot.x, spot.y, 110, 0, { steps: 3, hold: 0 });
      await counter(3).waitFor({ timeout: 2000 });
      await page.waitForTimeout(settleTime);
      await tap(button("صورة 2 من 3"));
      await counter(2).waitFor({ timeout: 2000 });
    }
    await page.waitForTimeout(settleTime);
    await shot("07-stage-second");

    // 4. The viewer grows out of the card (fades with reduced motion), zooms, pans with a rubber band, turns at 1×, and
    // goes back into the card.
    const stageBox = await stage.boundingBox();
    await tap(button("فتح المعاينة بملء الشاشة"));
    await page.getByTestId("media-viewer").waitFor({ timeout: 3000 });
    // The first frame drawn with a size (the window lays the media out a frame after it mounts).
    // Waited for in the page, frame by frame, so the reading is the first sized frame and not one a round trip later.
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="viewer-zoom-surface"]')].some((el) => el.getBoundingClientRect().width > 0), null, { polling: "raf", timeout: 3000 });
    const early = await viewerFrame();
    const { width, height } = size.viewport;
    if (reduced) {
      near(early.width, width, 2, "with reduced motion the viewer does not grow");
      await page.waitForTimeout(60);
      await shot("08-viewer-fading");
    } else {
      assert.ok(early.width < width - 8, `the viewer starts as the card (${early.width.toFixed(0)} px wide of ${width})`);

      await page.waitForTimeout(90);
      await shot("08-viewer-growing");
    }
    await page.waitForTimeout(700);
    const open = await viewerFrame();
    near(open.width, width, 2, "the viewer fills the screen's width");
    if (!reduced) {
      // Main's viewer scales its whole media area about the card's centre (MediaViewer's body): it starts centred
      // between the card and where it rests, nearer the card.
      const startsAt = early.y + early.height / 2, cardAt = stageBox.y + stageBox.height / 2, restsAt = open.y + open.height / 2;
      // The card centre can be below the viewer centre on short screens.
      // Measure toward the card with the same 8 px margin in either direction.
      const towardCard = Math.sign(cardAt - restsAt);
      assert.ok((startsAt - restsAt) * towardCard > 8 && (startsAt - cardAt) * towardCard < 8,
        `and grew from where the card is (centre ${startsAt.toFixed(0)}: card ${cardAt.toFixed(0)}, rest ${restsAt.toFixed(0)})`);
    }
    // Main's viewer keeps its header and its navigation row above and below the media (MediaViewer).
    assert.ok(open.height > height * 0.5 && open.y + open.height <= height + 1, `and most of its height (${open.height.toFixed(0)} of ${height})`);
    assert.ok(open.opacity > 0.99, "and is opaque");
    await page.getByTestId("viewer-counter").filter({ hasText: "2 من 3" }).filter({ visible: true }).waitFor();
    await shot("09-viewer-open");
    const surface = page.getByTestId("viewer-zoom-surface").filter({ visible: true }).first();
    const pic = await centre(surface);
    near((await zoomState()).scale, 1, 0.01, "the picture opens at 1×");
    await page.mouse.dblclick(pic.x, pic.y);
    await page.waitForTimeout(settleTime);
    const zoomed = await zoomState();
    near(zoomed.scale, 2.5, 0.05, "a double tap zooms to 2.5×");
    await shot("10-viewer-zoomed");
    const bound = (zoomed.scale - 1) * zoomed.width / 2;
    // From the picture's left edge to its right one: further than the 2.5× picture can move, so the last part gives.
    const from = zoomed.left + 8;
    const travelled = zoomed.left + zoomed.width - 6 - from;
    assert.ok(zoomed.x + travelled > bound + 20, `the drag reaches past the edge (${travelled.toFixed(0)} px, edge ${bound.toFixed(0)})`);
    const pastEdge = await drag(from, pic.y, travelled, 0, { during: zoomState });
    assert.ok(pastEdge.x > bound - 1 && pastEdge.x < zoomed.x + travelled - 10, `past the edge the picture gives (${pastEdge.x.toFixed(0)}, edge ${bound.toFixed(0)})`);
    await page.waitForTimeout(settleTime);
    near((await zoomState()).x, bound, 2, "and comes back to the edge");
    await page.mouse.dblclick(pic.x, pic.y);
    await page.waitForTimeout(settleTime);
    near((await zoomState()).scale, 1, 0.02, "a double tap at 2.5× goes back to 1×");
    let pinched = size.engine === "webkit" ? "not tried (WebKit has no multi-touch in Playwright)" : "not tried (no touch screen)";
    if (size.engine === "chromium" && size.hasTouch) {
      const cdp = await ctx.newCDPSession(page);
      // On the diagonal (the fingers 2 × gap apart), so a wide spread stays on the screen.
      const points = (gap) => [{ x: pic.x - gap * 0.6, y: pic.y - gap * 0.8, id: 0 }, { x: pic.x + gap * 0.6, y: pic.y + gap * 0.8, id: 1 }];
      // The pinch counts from where Gesture Handler takes it (main's viewer: once the fingers have spread past its
      // threshold), so no jump when the second finger lands; the readings allow for that start.
      const spread = async (from, to) => {
        for (let gap = from; gap <= to; gap += 10) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(gap) });
          await page.waitForTimeout(16);
        }
        return zoomState();
      };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(40) });
      const inside = await spread(50, 120);
      assert.ok(inside.scale > 1.4 && inside.scale < 3.1, `two fingers zoom with the pinch (${inside.scale.toFixed(2)})`);
      const beyond = await spread(130, 330);
      assert.ok(beyond.scale > 4.01 && beyond.scale < 5, `past 4× the pinch gives with the rubber band (${beyond.scale.toFixed(2)})`);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(settleTime);
      near((await zoomState()).scale, 4, 0.02, "let go, it comes back to 4×");
      await page.mouse.dblclick(pic.x, pic.y);
      await page.waitForTimeout(settleTime);
      near((await zoomState()).scale, 1, 0.02, "and a double tap brings it back to 1×");
      pinched = `pinched to ${inside.scale.toFixed(2)}×, ${beyond.scale.toFixed(2)}× past the limit, rest 4×`;
    }
    await flick(pic.x, pic.y, 110);
    if (!reduced) { await page.waitForTimeout(140); await shot("11-viewer-next-arriving"); }
    await page.getByTestId("viewer-counter").filter({ hasText: /3 من 3$/ }).filter({ visible: true }).first().waitFor({ timeout: 2000 });
    await page.waitForTimeout(settleTime);
    near((await zoomState()).x, 0, 2, "the next picture comes to rest");
    await tap(button("إغلاق المعاينة"));
    if (!reduced) {
      await page.waitForTimeout(110);
      const leaving = await viewerFrame();
      assert.ok(leaving && leaving.width < width - 4, "the viewer goes back into the card");
      await shot("12-viewer-closing");
    }
    await page.getByTestId("media-viewer").waitFor({ state: "detached", timeout: 2000 });
    await counter(3).waitFor({ timeout: 1000 });
    await tap(button("فتح المعاينة بملء الشاشة"));
    await page.getByTestId("media-viewer").waitFor();
    await page.waitForTimeout(500);
    await page.goBack();
    await page.getByTestId("media-viewer").waitFor({ state: "detached", timeout: 2000 });
    assert.ok(await stage.isVisible(), "Back closes the viewer and stays on the product");

    assert.deepEqual(errors, [], "no browser runtime errors");
    console.log(JSON.stringify({ device, engine: size.engine, larger, reduced, pinch: pinched, ok: true, calls: Object.keys(calls).length }));
  } catch (error) {
    await page.screenshot({ path: path.join(out, `${tag}-failure.png`) }).catch(() => {});
    console.error(errors.join("\n"));
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
});
