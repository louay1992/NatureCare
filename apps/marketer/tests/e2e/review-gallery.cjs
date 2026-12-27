// The two views of the rewards store in «مكافآتي» (owner's brief, 6 December 2026): the moving gallery of cards opens by
// default; a slow drag follows the finger, can stop halfway and turn back, and settles; the backdrop changes with the
// card; «عرض المكافأة» opens the reward in the middle and closing it keeps her place; the filters and search keep the
// view; switching to «قائمة» on the third reward of «قريبة مني» shows that reward's row; the choice survives a reload
// (the app closed and opened again) and «تفضيلات العرض» brings the cards back. Synthetic server answers and generated
// pictures only.
// The owner's example: 3,300 redeemable points and a 5,000-point reward → «ينقصكِ 1,700 نقطة» (the 8,300 achievement
// points belong to the level and never count in the store).
// REVIEW_GALLERY=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH=320, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, RECORD_MOTION=1.
const assert = require("node:assert/strict");

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const days = (d) => hoursAgo(-d * 24);
const picture = (n) => `https://img.test/reward-${n}.png`;

function galleryClub() {
  const reward = (n, fields) => ({ id: `r${n}`, sort_order: n * 10, badge: null, description: "مكافأة من متجر النقاط", kind: "gift", category: "gift", cash: 0, quantity: 20,
    terms: "للاستعمال الشخصي", delivery_method: "توصيل مع الكابتن دون أجرة إضافية", image_url: picture(n), ...fields });
  return {
    club_schema: 1, voucher_schema: 1, available: 3300, expected: 0, reserved: 0, expiring: 0, debt: 0, level_days: 30, level_points: 8300, tier_up: null,
    preferences: { target_reward: null, account_target: false, garden: "compact", expiry_reminders: true, remind_days: 7 }, favourites: ["r2"], target: null,
    tiers: [{ id: 1, title: "بداية", threshold: 0, benefits: "" }, { id: 2, title: "متألقة", threshold: 500, benefits: "" }, { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" }],
    rewards: [
      reward(1, { name: "العرض الاول", badge: "new", kind: "cash", category: "cash", points: 5000, cash: 100000 }),
      reward(2, { name: "مجموعة العناية الفاخرة بزيت الأرغان والورد الدمشقي", badge: "featured", kind: "product", category: "product", points: 3000 }),
      reward(3, { name: "حقيبة عرض المنتجات", category: "sales", points: 3600 }),
      reward(4, { name: "سيروم فيتامين سي", badge: "limited", kind: "product", category: "product", points: 4200, quantity: 3 }),
      reward(5, { name: "رصيد للمحفظة", kind: "cash", category: "cash", points: 6000, cash: 150000 }),
      reward(6, { name: "قناع الطين المغربي", kind: "product", category: "product", points: 900, quantity: 0 }),
    ],
    goals: [], vouchers: [], voucher_orders: [], point_adjustments: [], lots: [{ order_id: "o-103", order_no: 103, earned: 3300, remaining: 3300, earned_at: hoursAgo(5), expires_at: days(200) }],
    claims: [],
  };
}

/** Product-like pictures drawn here (no image is stored in the repository): a soft ground, a box and a leaf, one hue each. */
async function pictures() {
  const sharp = require("sharp");
  const hues = [210, 35, 150, 18, 265, 95];
  const files = {};
  for (let n = 1; n <= hues.length; n++) {
    const h = hues[n - 1];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,82%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360},60%,62%)"/></linearGradient></defs>
      <rect width="600" height="600" fill="url(#g)"/>
      <circle cx="430" cy="150" r="110" fill="hsl(${h},80%,92%)" opacity="0.7"/>
      <rect x="170" y="190" width="260" height="300" rx="28" fill="hsl(${h},45%,30%)"/>
      <rect x="200" y="230" width="200" height="90" rx="14" fill="hsl(${h},70%,88%)"/>
      <path d="M300 360 C 250 380, 240 450, 300 470 C 360 450, 350 380, 300 360 Z" fill="hsl(${(h + 120) % 360},55%,55%)"/>
      <text x="300" y="290" font-size="44" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="hsl(${h},45%,25%)">NC ${n}</text>
    </svg>`;
    files[`reward-${n}.png`] = await sharp(Buffer.from(svg)).png().toBuffer();
  }
  return files;
}

function createGalleryFixture() {
  const state = { club: galleryClub(), favourites: [] };
  state.route = (r, u, j) => {
    const name = u.pathname.split("/").pop();
    if (name === "marketer_club_refresh" || name === "marketer_programme") { j(state.club); return true; }
    if (name === "marketer_club_preference") {
      const input = JSON.parse(r.request().postData());
      if (input.p_action === "favourite") {
        state.club.favourites = input.p_value === "true" ? [...new Set([...state.club.favourites, input.p_reward])] : state.club.favourites.filter((id) => id !== input.p_reward);
        state.favourites.push(input.p_reward);
      }
      j(state.club);
      return true;
    }
    return false;
  };
  return state;
}

async function runGalleryReview({ page, shot, fixture }) {
  const w = page.viewportSize()?.width ?? 390;
  const reduced = process.env.REDUCED_MOTION === "1";
  const tag = [w, process.env.DESIGN_THEME === "night" ? "night" : "", process.env.DESIGN_TEXT_SIZE === "larger" ? "large" : "", reduced ? "reduced" : ""].filter(Boolean).join("-");
  const snap = (n) => shot(`gallery-${tag}-${n}`);
  // The window's size in CSS pixels (a recording at the device scale runs without an emulated viewport).
  const screenSize = async () => page.viewportSize() ?? page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const radio = (name) => page.getByRole("radio", { name, exact: true });
  const files = await pictures();
  await page.route("https://img.test/reward-*.png", (r) => r.fulfill({ body: files[new URL(r.request().url()).pathname.slice(1)], contentType: "image/png" }));

  const login = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  };
  // The programme's answers wait until the loading capture of step 0 is taken (released there).
  let release;
  const gate = new Promise((ok) => { release = ok; });
  const clubCall = (u) => u.pathname.endsWith("/marketer_club_refresh");
  const held = async (r) => { await gate; await r.fallback(); };
  await page.route(clubCall, held);
  await login();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await radio("ليلي").click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await radio("أكبر").click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  }
  const openStore = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
    if (!(await tab("المتجر").count())) await tab("مكافآتي").click();
    await tab("المتجر").click();
  };
  const gallery = page.getByTestId("rewards-gallery");
  const card = page.getByTestId("rewards-gallery-card");
  const label = () => card.getAttribute("aria-label");
  // The dots under the cards (reference 2.50 «Dots»): one per reward, first on the right; the reward in front is a bar.
  const dot = (at) => page.getByTestId(`rewards-gallery-dots-${at}`);
  const dotWidths = () => page.evaluate(() => [...document.querySelectorAll('[data-testid^="rewards-gallery-dots-"]')]
    .map((e) => { const r = e.firstElementChild.getBoundingClientRect(); return { w: r.width, x: r.x }; }));
  const currentDot = async () => {
    const all = await page.locator('[data-testid^="rewards-gallery-dots-"]').all();
    const found = [];
    for (let i = 0; i < all.length; i++) if (((await all[i].getAttribute("aria-label")) ?? "").endsWith("، الحالية")) found.push(i);
    return found;
  };
  // The stage as it is on screen now, and a height to drag at that is on the cards and above the bottom bar (a tall card
  // at 320 px with large text can run past the screen).
  const stage = async () => {
    const box = await gallery.locator(":scope > div").first().boundingBox();
    const bottom = Math.min(box.y + box.height - 24, (await screenSize()).height - 140);
    return { x: box.x, y: box.y, w: box.width, h: box.height, cy: Math.max(box.y + 40, Math.min(box.y + box.height * 0.45, bottom)) };
  };
  /** One quick drag across the stage (from and to as fractions of its width), then the settle. */
  const swipe = async (from, to) => {
    await gallery.scrollIntoViewIfNeeded();
    const at = await stage();
    await page.mouse.move(at.x + at.w * from, at.cy); await page.mouse.down();
    await page.mouse.move(at.x + at.w * to, at.cy, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(450);
  };
  /** The tilt of the card nearest the middle, read from its transform, and the backdrop layers' opacities. */
  const pose = () => page.evaluate(() => {
    // The cards are the stage's own children that move (the backdrop's layers sit one level deeper).
    const stage = document.querySelector('[data-testid="rewards-gallery"]').firstElementChild;
    const cards = [...stage.children].filter((e) => e.style.transform);
    return cards.map((e) => ({ hidden: e.getAttribute("aria-hidden") === "true" ? "true" : "false", transform: e.style.transform }));
  });

  // 0. While «مكافآتي» loads (a slow first answer), the rewards wait in the shape of the default view: the toggle and a
  //    card in the middle with its neighbours' edges, never rows that the tall gallery then replaces. (The answers have
  //    been held since sign-in: once the overview has a copy, Plus shows it while it refreshes, rightly without a skeleton.)
  await tab("حسابي").click();
  await button("NatureCare Plus").click();
  await page.getByTestId("plus-mark").waitFor();
  if (!(await page.getByTestId("rewards-skeleton").count())) await tab("مكافآتي").click();
  await page.getByTestId("rewards-skeleton").waitFor({ timeout: 2500 });
  await page.getByTestId("rewards-skeleton").scrollIntoViewIfNeeded();
  await snap("loading-cards");
  release();
  await page.unroute(clubCall, held);
  // Plus has its own dock. Leave the skeleton visit before re-entering from the profile.
  await page.getByTestId("shell-header").getByRole("button", { name: "رجوع", exact: true }).click();
  await page.getByTestId("plus-mark").waitFor({ state: "detached" });

  // 1. Default: an account with no saved choice opens the store with the cards.
  await openStore();
  await gallery.waitFor();
  assert.equal(await radio("بطاقات").getAttribute("aria-checked"), "true", "«بطاقات» is the default view");
  assert.match(await label(), /^العرض الاول، 5,000 نقطة، ينقصكِ 1,700 نقطة، الجائزة 1 من 6$/, "the owner's example reads 1,700 short");
  await page.getByText("ينقصكِ 1,700 نقطة", { exact: true }).first().waitFor();
  await page.getByText("6 جوائز", { exact: true }).waitFor();
  // Even at the end of the page, the last gallery action must stay fully above the Plus dock.
  const viewSize = await screenSize();
  await page.mouse.move(viewSize.width / 2, viewSize.height / 3);
  await page.mouse.wheel(0, 6000);
  await page.waitForTimeout(800);
  const action = await page.getByTestId("rewards-gallery-open").boundingBox();
  const bar = await page.getByRole("tablist", { name: "أقسام NatureCare Plus", exact: true }).boundingBox();
  assert.ok(bar.y - (action.y + action.height) >= 12, `the action clears the Plus dock: ${JSON.stringify({ action, bar })}`);
  await snap("01-cards-default");
  // Six dots, the first (on the right) the bar and the current one.
  const restDots = await dotWidths();
  assert.equal(restDots.length, 6, `one dot per reward: ${JSON.stringify(restDots)}`);
  assert.ok(restDots[0].w > 16 && restDots.slice(1).every((d) => d.w < 8), `the reward in front is the bar: ${JSON.stringify(restDots)}`);
  assert.ok(restDots[0].x > restDots[5].x, "the first dot is on the right");
  assert.deepEqual(await currentDot(), [0], "the first dot is the current one");
  assert.match(await dot(0).getAttribute("aria-label"), /^الجائزة 1 من 6: العرض الاول، الحالية$/);

  // 2. A slow drag to the right (the next reward waits on the left in Arabic): halfway, both cards are half turned and
  //    the two backdrops are mixed; back again; then all the way, and it settles on the second reward.
  const s = await stage();
  await page.mouse.move(s.x + s.w * 0.3, s.cy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(s.x + s.w * 0.3 + i * (s.w * 0.25) / 12, s.cy, { steps: 2 }); await page.waitForTimeout(30); }
  await page.waitForTimeout(120);
  const half = await pose();
  // Halfway, the bar is shared: the dot she leaves has shrunk and the next one has grown.
  const halfDots = await dotWidths();
  assert.ok(halfDots[0].w < restDots[0].w - 3 && halfDots[1].w > restDots[1].w + 3, `the bar follows the drag: ${JSON.stringify(halfDots)}`);
  await snap("02-drag-halfway");
  // The card in the middle has followed the finger about half a step to the right and is half turned.
  const middle = half.find((p) => p.hidden === "false");
  const moved = Number(/translateX\((-?[0-9.]+)px\)/.exec(middle?.transform || "")?.[1] || 0);
  assert.ok(moved > 40, `the middle card follows the drag: ${JSON.stringify(half)}`);
  if (!reduced) assert.ok(/rotate\((-?[1-9][0-9.]*|-?0\.[1-9][0-9]*)deg\)/.test(middle.transform), `the leaving card leans while dragging: ${JSON.stringify(half)}`);
  else assert.ok(half.every((p) => /rotate\(0deg\)/.test(p.transform)), `reduced motion keeps the cards flat: ${JSON.stringify(half)}`);
  // Reverse: back past the start, slowly, and let go: still on the first reward.
  for (let i = 12; i >= 0; i--) { await page.mouse.move(s.x + s.w * 0.3 + i * (s.w * 0.25) / 12, s.cy, { steps: 2 }); await page.waitForTimeout(30); }
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(450);
  assert.match(await label(), /الجائزة 1 من 6$/, "stopping and turning back stays on the first reward");
  // All the way.
  await page.mouse.move(s.x + s.w * 0.25, s.cy);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(s.x + s.w * 0.25 + i * (s.w * 0.5) / 10, s.cy, { steps: 2 }); await page.waitForTimeout(25); }
  await page.mouse.up();
  await page.waitForTimeout(120);
  await snap("03-settling");
  await page.waitForTimeout(400);
  assert.match(await label(), /^مجموعة العناية الفاخرة.*، 3,000 نقطة، برصيدك الآن، الجائزة 2 من 6$/, "a full drag settles on the next reward");
  await snap("04-second-reward");
  assert.deepEqual(await currentDot(), [1], "the bar settles on the second dot");
  // A tap on a dot moves the gallery there, and back.
  await dot(4).click();
  await page.waitForTimeout(500);
  assert.match(await label(), /الجائزة 5 من 6$/, "a tap on the fifth dot brings the fifth reward");
  assert.deepEqual(await currentDot(), [4]);
  await snap("04b-dot-tapped");
  await dot(1).click();
  await page.waitForTimeout(500);
  assert.match(await label(), /الجائزة 2 من 6$/, "a tap on the second dot goes back");
  // A drag to the left goes back.
  await page.mouse.move(s.x + s.w * 0.75, s.cy);
  await page.mouse.down();
  await page.mouse.move(s.x + s.w * 0.3, s.cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.match(await label(), /الجائزة 1 من 6$/, "a drag to the left brings the previous reward");
  // Past the first reward the gallery resists and comes back.
  await page.mouse.move(s.x + s.w * 0.75, s.cy);
  await page.mouse.down();
  await page.mouse.move(s.x + s.w * 0.2, s.cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.match(await label(), /الجائزة 1 من 6$/, "nothing before the first reward");

  // The keyboard steps as the cards lie (← the next reward, → the previous one; WCAG 2.5.7), and the focus follows the
  // card into the middle instead of staying on the one that left it (hidden once it is an edge).
  const focused = (place) => page.waitForFunction((p) => {
    const e = document.activeElement;
    return e?.getAttribute("data-testid") === "rewards-gallery-card" && (e.getAttribute("aria-label") ?? "").endsWith(`الجائزة ${p} من 6`);
  }, place, { timeout: 3000 });
  await card.focus();
  await page.keyboard.press("ArrowLeft");
  await focused(2);
  await snap("keyboard-focus");
  await page.keyboard.press("ArrowRight");
  await focused(1);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  assert.match(await label(), /الجائزة 1 من 6$/, "the keyboard stops at the first reward");
  await page.evaluate(() => document.activeElement?.blur());

  // 3. «عرض المكافأة» opens the reward in the middle; closing it returns to the same reward and scroll position.
  for (let i = 0; i < 2; i++) await swipe(0.25, 0.75);
  assert.match(await label(), /^حقيبة عرض المنتجات، 3,600 نقطة، ينقصكِ 300 نقطة، الجائزة 3 من 6$/);
  await page.getByTestId("rewards-gallery-open").scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => document.querySelector('[data-testid="rewards-gallery"]').getBoundingClientRect().top);
  await page.getByTestId("rewards-gallery-open").click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor();
  await page.getByText("حقيبة عرض المنتجات", { exact: true }).first().waitFor();
  await snap("05-reward-sheet");
  await button("إغلاق").click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor({ state: "hidden" });
  assert.match(await label(), /الجائزة 3 من 6$/, "back from the details on the same reward");
  const scrollAfter = await page.evaluate(() => document.querySelector('[data-testid="rewards-gallery"]').getBoundingClientRect().top);
  assert.ok(Math.abs(scrollAfter - scrollBefore) < 2, `and the same scroll position (${scrollBefore} → ${scrollAfter})`);
  // The heart on the card.
  await button("إضافة إلى المفضلة: حقيبة عرض المنتجات").click();
  await button("إزالة من المفضلة: حقيبة عرض المنتجات").waitFor();

  // 4. Filters keep the view. «برصيدي الآن» (3,000 and 900 sold out → only the 3,000 one is affordable and in stock).
  await button("برصيدي الآن").click();
  await gallery.waitFor();
  assert.match(await label(), /^مجموعة العناية الفاخرة/, "a new filter starts from its first reward");
  await page.getByText("جائزة واحدة", { exact: true }).waitFor();
  assert.equal(await page.getByText("1 من 1", { exact: true }).count(), 0, "a single reward has no counter");
  assert.equal(await page.locator('[data-testid^="rewards-gallery-dots"]').count(), 0, "and no dots");
  await snap("06-single-reward");
  // «قريبة مني»: the six cheapest rewards she cannot afford yet, in the store's own order (as the list shows them):
  // العرض الاول، حقيبة عرض المنتجات، سيروم فيتامين سي، رصيد للمحفظة.
  await button("قريبة مني").click();
  await page.getByText("4 جوائز", { exact: true }).waitFor();
  for (let i = 0; i < 2; i++) await swipe(0.25, 0.75);
  assert.match(await label(), /^سيروم فيتامين سي، 4,200 نقطة، بقيت 3 قطع فقط، الجائزة 3 من 4$/, "the third reward of «قريبة مني»");
  await snap("07-near-third");
  // A wider filter keeps the reward in front (found by its id), and so does coming back.
  await button("الكل").click();
  await page.getByText("6 جوائز", { exact: true }).waitFor();
  await page.waitForTimeout(300);
  assert.match(await label(), /^سيروم فيتامين سي، 4,200 نقطة، بقيت 3 قطع فقط، الجائزة 4 من 6$/, "«الكل» keeps the reward in front");
  assert.deepEqual(await currentDot(), [3]);
  await button("قريبة مني").click();
  await page.getByText("4 جوائز", { exact: true }).waitFor();
  await page.waitForTimeout(300);
  assert.match(await label(), /الجائزة 3 من 4$/, "and back to «قريبة مني» on the same reward");

  // 5. Switch to the list on that reward: its row is in view, ringed once; the filter is kept.
  await radio("قائمة").click();
  // The row she arrives on rings once (a 2 px brand ring, up within about 200 ms, held, then faded).
  const ring = () => page.evaluate(() => {
    const list = document.querySelector('[data-testid="rewards-list"]');
    const rings = list ? [...list.querySelectorAll("div")].filter((e) => getComputedStyle(e).borderTopWidth === "2px" && getComputedStyle(e).position === "absolute") : [];
    return rings.length ? Number(getComputedStyle(rings[0]).opacity) : 0;
  });
  let ringShown = 0;
  for (let i = 0; i < 10 && ringShown < 0.95; i++) { ringShown = await ring(); if (ringShown < 0.95) await page.waitForTimeout(80); }
  assert.ok(ringShown >= 0.95, `the row she arrives on rings (${ringShown})`);
  await snap("08-list-same-reward");
  const row = page.getByRole("button", { name: /^سيروم فيتامين سي، 4,200 نقطة/ });
  await row.waitFor();
  await page.waitForTimeout(500);
  const box = await row.boundingBox();
  const viewport = await screenSize();
  assert.ok(box.y >= 0 && box.y + box.height <= viewport.height - 100, `the row of the same reward is in view (${box.y}..${box.y + box.height})`);
  // The filter is kept: the same four rewards of «قريبة مني», now as rows.
  await page.getByText("4 جوائز", { exact: true }).waitFor();
  assert.equal(await page.getByTestId("rewards-list").getByRole("button", { name: /، الجائزة|نقطة،/ }).count(), 4, "the filter is kept");
  await page.waitForTimeout(1500);
  assert.equal(await ring(), 0, "the ring leaves after its one glow");
  await snap("08b-list");

  // 6. The choice is kept: close and open the app again (a reload in this browser).
  await page.reload();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 }).catch(async () => login());
  await openStore();
  await page.getByTestId("rewards-list").waitFor();
  assert.equal(await radio("قائمة").getAttribute("aria-checked"), "true", "«قائمة» restored after reopening the app");
  assert.equal(await gallery.count(), 0);
  await snap("09-list-after-reopen");
  // From the list back to the cards on the reward she was on: «سيروم فيتامين سي» opened from its row and closed; its row
  // is still in full view, so the cards open on it.
  await page.getByRole("button", { name: /^سيروم فيتامين سي، 4,200 نقطة/ }).click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor();
  await button("إغلاق").click();
  await page.getByText("مكافأتكِ", { exact: true }).waitFor({ state: "hidden" });
  await radio("بطاقات").click();
  await gallery.waitFor();
  await page.waitForTimeout(400);
  assert.match(await label(), /^سيروم فيتامين سي، 4,200 نقطة، بقيت 3 قطع فقط، الجائزة 4 من 6$/, "the cards open on the reward she was on");
  await snap("09b-cards-from-list-row");
  await radio("قائمة").click();
  await page.getByTestId("rewards-list").waitFor();

  // 7. «تفضيلات العرض» shows the same choice; choosing «بطاقات» there opens the store with the gallery.
  await button("رجوع").click();
  await page.getByTestId("plus-mark").waitFor({ state: "detached" });
  await tab("حسابي").click();
  await button("تفضيلات العرض").click();
  await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor();
  const choice = page.getByRole("radiogroup", { name: "طريقة عرض الجوائز", exact: true });
  await choice.scrollIntoViewIfNeeded();
  assert.equal(await choice.getByRole("radio", { name: "قائمة", exact: true }).getAttribute("aria-checked"), "true", "the store's choice shows in the preferences");
  await snap("10-preferences-list");
  await choice.getByRole("radio", { name: "بطاقات", exact: true }).click();
  await page.waitForTimeout(600);
  await snap("11-preferences-cards");
  await button("مراجعة التغييرات").click();
  await page.getByText("طريقة عرض الجوائز", { exact: true }).last().waitFor();
  await button("اعتماد التفضيلات").click();
  await page.getByRole("heading", { name: "تفضيلات العرض", exact: true }).waitFor({ state: "hidden" });
  await openStore();
  await gallery.waitFor();
  assert.equal(await radio("بطاقات").getAttribute("aria-checked"), "true");
  await snap("12-cards-from-preferences");

  // 8. Search: the results keep the view; a search with one result centres it alone.
  await button("ابحثي عن مكافأة").click();
  await page.getByRole("textbox", { name: "ابحثي عن مكافأة", exact: true }).fill("سيروم");
  await page.getByText("جائزة واحدة", { exact: true }).waitFor();
  assert.match(await label(), /^سيروم فيتامين سي، 4,200 نقطة، بقيت 3 قطع فقط$/);
  await snap("13-search-one");
  return { favourites: fixture.favourites };
}

module.exports = { createGalleryFixture, runGalleryReview, pictures };
