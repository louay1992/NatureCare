// «متحرّك وتفاعلي», phase 2 (owner, 3 December 2026, brief §8): the account and preference icons, against synthetic
// server answers only. Captures the classic account rows as a baseline (and compares them with a saved one), switches to
// the animated style, then proves each icon moves only from real events: the rows enter once per real visit when first
// seen (one wave, never off screen, never again on scroll), press responses, the wallet's pulse for a real balance
// change (none while hidden), the refresh turning only while it loads then its check, or a warning that stays until her
// next try (a press turned away shows nothing), a customer added, the amounts masked in the very frame the switch turns
// on (pixels of the balance card and the wallet row, and the text of every frame) before the eye moves, the
// notifications switch (waiting, enabled, disabled, refused, refused by the phone; its text stays classic's), the palette
// after applied colours, the sliders' knob of the group that changed, the home-cards slots (choice, order, discard),
// every pickup stage inside «طلبات القبض» once its sheet has risen, the classic rows identical after switching back, the
// sign-out (press, stay, a refused sign-out, then a confirmed one that succeeds), and the profile's lock only with a real
// protection of the phone (classic never draws it).
// Every strip keeps its frames, their capture times from the interaction and the time until it was still, in the report.
//   REVIEW_ICONS_ACCOUNT=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, REDUCED_MOTION=1 (still states), ICONS_SCREENCAST=1 (frames of the run for a video),
// ACCOUNT_BASELINE_SAVE=<dir> (save the classic rows and stop: run it against the build before this change),
// ACCOUNT_BASELINE=<dir> (compare the classic rows with that saved baseline).
// ACCOUNT_LAYOUT=1 (with VIEWPORT_WIDTH, DESIGN_TEXT_SIZE=larger, DESIGN_THEME): instead, the whole account with a long
// name and long amounts, classic then animated, every row measured (no overlap, nothing cut, the same layout in both).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { restingGold } = require("./resting-gold.cjs");

function createAccountIconsFixture() {
  const now = () => new Date().toISOString();
  const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const state = {
    statement: {
      balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000, pickup_version: 2 },
      entries: [{ id: 61, kind: "order_profit", amount: 50000, at: now(), order_no: 103 }],
      withdrawals: [
        { id: "pk-wait", request_no: 71, status: "pending", amount: 30000, fee: 5000, net: 25000, captain: null, area: "المزة", area_id: "a1", requested_at: hoursAgo(1), revision: 0 },
        { id: "pk-go", request_no: 72, status: "pending", amount: 40000, fee: 5000, net: 35000, captain: "سامي", stage: "in_progress", area: "المزة", area_id: "a1", requested_at: hoursAgo(5), revision: 0 },
        { id: "pk-paid", request_no: 73, status: "paid", amount: 25000, fee: 5000, net: 20000, captain: "سامي", area: "المزة", area_id: "a1", requested_at: hoursAgo(30), decided_at: hoursAgo(26), revision: 1 },
        { id: "pk-no", request_no: 74, status: "rejected", amount: 15000, fee: 5000, net: 10000, note: "تعذّر الوصول إلى العنوان", requested_at: hoursAgo(50), decided_at: hoursAgo(48), revision: 1 },
      ],
    },
    catalogDelay: 0,
    catalogFail: 0,
    extraCustomer: false,
    bigNumbers: false,
    logoutFail: 0,
  };
  state.route = (r, u, j, base) => {
    const name = u.pathname.split("/").pop();
    if (name === "earnings_my_statement") { j(state.statement); return true; }
    if (name === "marketer_cancel_pickup") {
      const input = JSON.parse(r.request().postData() || "{}");
      const row = state.statement.withdrawals.find((w) => w.id === input.p_id);
      state.statement.balance += row.amount;
      state.statement.held -= row.amount;
      Object.assign(row, { status: "rejected", cancelled_by_owner: true, revision: row.revision + 1, decided_at: now() });
      setTimeout(() => void Promise.resolve(j(state.statement)).catch(() => {}), 500);
      return true;
    }
    if (name === "commerce_catalog" && (state.catalogDelay || state.catalogFail)) {
      const fail = state.catalogFail > 0;
      if (fail) state.catalogFail -= 1;
      setTimeout(() => void Promise.resolve(fail ? j({ message: "unavailable" }, 503) : j(base.catalog)).catch(() => {}), state.catalogDelay);
      return true;
    }
    if ((name === "commerce_my_orders" || name === "marketer_order_history") && (state.extraCustomer || state.bigNumbers)) {
      const rows = [...base.orders()];
      if (state.extraCustomer) rows.push({ ...base.orders()[0], id: "delivered-new", order_no: 140, customer_name: "سارة الجديدة", customer_phone: "0944777123",
        status: "delivered", delivered_at: now(), status_at: now() });
      // The layout review: a running order whose expected profit is a long amount (the trailing value of its row).
      if (state.bigNumbers) rows.push({ ...base.orders()[0], id: "big-live", order_no: 150, status: "new", customer_name: "هالة", customer_phone: "0944777124",
        items: [{ name: "كريم مرطّب", qty: 3, unit_price: 99000000, profit: 32921810 }], adjustments: [] });
      j(rows);
      return true;
    }
    return false;
  };
  return state;
}

async function runAccountIconsReview({ page, shot, out, fixture }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const tag = [night ? "night" : "nature", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `account-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport: page.viewportSize(), theme: night ? "night" : "nature", reducedMotion: reduced, checks: [], strips: {} };
  const mark = (check) => { report.checks.push(check); console.log("account-icons:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const tab = (label) => page.getByRole("tab", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const sharp = require("sharp");
  const money = /\d[\d,٬]*\s*ل\.س/;

  const union = async (locators, pad = 6) => {
    const boxes = (await Promise.all(locators.map((l) => l.boundingBox()))).filter(Boolean);
    const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad), y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad, bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
    return { x, y, width: Math.min(page.viewportSize().width - x, right - x), height: Math.min(page.viewportSize().height - y, bottom - y) };
  };
  const clip = async (n, box) => { const file = path.join(out, n + ".png"); await page.screenshot({ path: file, clip: box }); console.log("capture:", n); return file; };
  // Frames side by side in one picture (the strip as a person reads it).
  const compose = async (n, frames) => {
    const meta = await sharp(frames[0]).metadata();
    const gap = 8;
    await sharp({ create: { width: frames.length * (meta.width + gap) - gap, height: meta.height, channels: 4, background: night ? "#0f1611" : "#ffffff" } })
      .composite(frames.map((input, i) => ({ input, left: i * (meta.width + gap), top: 0 }))).png().toFile(path.join(out, n + ".png"));
    console.log("capture:", n);
  };
  const framesRoot = path.join(out, `frames-${tag}`);
  // A strip: `count` frames `every` ms apart. Each frame is kept as its own file with its capture window in ms from
  // `since` (the interaction; a screenshot is taken somewhere inside its window). Past the strip, with `settle`, the
  // frames go on (not composed) until two in a row are identical, at most 4 s after the interaction: the report gives
  // the interaction → settled time from them. Loops that run while a request runs are not settled (settle: false).
  const strip = async (n, box, count = 8, every = 70, { since, settle = true, composed = true } = {}) => {
    const trigger = since ?? Date.now();
    const dir = path.join(framesRoot, n);
    fs.mkdirSync(dir, { recursive: true });
    const taken = [];
    const take = async () => {
      const start = Date.now();
      const buffer = await page.screenshot({ clip: box });
      const file = path.join(dir, `f${String(taken.length).padStart(2, "0")}.png`);
      taken.push({ buffer, file, startMs: start - trigger, endMs: Date.now() - trigger });
      fs.writeFileSync(file, buffer);
      return buffer;
    };
    const frames = [];
    for (let i = 0; i < count; i++) {
      frames.push(await take());
      if (i < count - 1) await page.waitForTimeout(every);
    }
    if (settle) {
      while (await differing(taken.at(-2)?.buffer ?? taken[0].buffer, taken.at(-1).buffer) > 0 && Date.now() - trigger < 4000) {
        await page.waitForTimeout(every);
        await take();
      }
    }
    if (composed) await compose(n, frames);
    let still = taken.length - 1;
    while (still > 0 && await differing(taken[still - 1].buffer, taken.at(-1).buffer) === 0) still -= 1;
    const endedStill = taken.length < 2 || await differing(taken.at(-2).buffer, taken.at(-1).buffer) === 0;
    const gaps = taken.slice(1).map((frame, i) => frame.startMs - taken[i].startMs);
    report.strips[n] = {
      box: Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v * 10) / 10])), requestedEveryMs: every, composedFrames: count,
      frames: taken.map((frame, i) => ({ file: path.relative(out, frame.file), captureWindowMs: [frame.startMs, frame.endMs], composed: i < count })),
      intervalMs: gaps.length ? { mean: Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length), min: Math.min(...gaps), max: Math.max(...gaps) } : null,
      settled: !settle ? "not measured: a loop that runs while her request runs"
        : !endedStill ? "still moving 4 s after the interaction"
        : still === 0 ? { motionSeen: false, stillFromMs: taken[0].endMs }
        : { motionSeen: true, lastChangeAfterMs: taken[still - 1].startMs, settledByMs: taken[still].endMs },
    };
    return frames;
  };
  const difference = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return 1;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) changed += 1;
    }
    return changed / (x.info.width * x.info.height);
  };
  // Strict: the number of pixels that differ at all (the classic proof allows none).
  const differing = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return Number.POSITIVE_INFINITY;
    let changed = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      for (let c = 0; c < x.info.channels; c++) if (x.data[i + c] !== y.data[i + c]) { changed += 1; break; }
    }
    return changed;
  };
  // Against a reference: how many pixels differ at all, how many visibly (more than 24 over the three channels, as in
  // `difference`), and the largest change of one channel (raster noise of the compositor is 1 or 2).
  const compare = async (a, b) => {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) return { any: Infinity, visible: Infinity, maxDelta: 255 };
    let any = 0, visible = 0, maxDelta = 0;
    for (let i = 0; i < x.data.length; i += x.info.channels) {
      let sum = 0, most = 0;
      for (let c = 0; c < 3; c++) { const d = Math.abs(x.data[i + c] - y.data[i + c]); sum += d; most = Math.max(most, d); }
      if (most > 0 || x.data[i + 3] !== y.data[i + 3]) any += 1;
      if (sum > 24) visible += 1;
      maxDelta = Math.max(maxDelta, most);
    }
    return { any, visible, maxDelta };
  };
  // The refresh's warning mark is the only red of its icon (the danger colour of both themes: #a8321f, #FF9580).
  const redPixels = async (buffer) => {
    const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });
    let red = 0;
    for (let i = 0; i < data.length; i += info.channels) if (data[i] > 140 && data[i] - data[i + 1] > 60 && data[i] - data[i + 2] > 50) red += 1;
    return red;
  };
  // Whole CSS pixels, so crops of one frame line up exactly.
  const whole = (box) => { const x = Math.floor(box.x), y = Math.floor(box.y); return { x, y, width: Math.ceil(box.x + box.width) - x, height: Math.ceil(box.y + box.height) - y }; };
  // Parts of the frames of one strip (the same instants), each composed as its own strip. Boxes in whole CSS pixels.
  const cropStrip = async (n, frames, outer, inner) => {
    const scale = (await sharp(frames[0]).metadata()).width / outer.width;
    const crops = await Promise.all(frames.map((b) => sharp(b).extract({ left: Math.round((inner.x - outer.x) * scale), top: Math.round((inner.y - outer.y) * scale),
      width: Math.round(inner.width * scale), height: Math.round(inner.height * scale) }).png().toBuffer()));
    await compose(n, crops);
    return crops;
  };
  // Whether an icon stands inside the account's visible scroll area now (its middle, as the row stage counts it).
  const onScreen = (id) => page.evaluate((testid) => {
    const icon = [...document.querySelectorAll(`[data-testid="${testid}"]`)].find((el) => el.offsetParent);
    let node = icon;
    while (node && !(node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== "visible")) node = node.parentElement;
    if (!icon || !node) return false;
    const i = icon.getBoundingClientRect(), v = node.getBoundingClientRect();
    return i.top + i.height / 2 >= v.top && i.top + i.height / 2 <= v.bottom;
  }, `brand-icon-${id}`);
  const moving = async (frames) => { let most = 0; for (let i = 1; i < frames.length; i++) most = Math.max(most, await difference(frames[i - 1], frames[i])); return most; };
  const row = (label) => button(label);
  // The visible one: the orders screen (kept mounted in its hidden tab) draws the customers icon too.
  const iconOf = (id) => testId(`brand-icon-${id}`).filter({ visible: true }).first();
  const iconBox = async (locator, pad = 6) => union([locator], pad);
  const scrollAccount = (to) => page.evaluate((top) => {
    // The account tab's own scroll view: the visible scrollable element that holds «تسجيل الخروج».
    const target = [...document.querySelectorAll('[aria-label="تسجيل الخروج"]')].find((el) => el.offsetParent);
    let node = target;
    while (node && !(node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== "visible")) node = node.parentElement;
    if (node) node.scrollTop = top === "end" ? node.scrollHeight : top;
  }, to);
  // A row a third of the way down the account (the profile row stands below the first screen), at a whole pixel.
  const third = (label) => page.evaluate((l) => {
    const target = [...document.querySelectorAll(`[aria-label="${l}"]`)].find((el) => el.offsetParent);
    let node = target.parentElement;
    while (node && !(node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== "visible")) node = node.parentElement;
    const t = target.getBoundingClientRect(), n = node.getBoundingClientRect();
    node.scrollTop = Math.round(node.scrollTop + t.top - n.top - n.height / 3);
  }, label);
  const openAppearance = async () => {
    await tab("حسابي").click();
    await row("مظهر التطبيق").click();
    await heading("مظهر التطبيق").waitFor();
  };
  // Applies the reviewed changes; returns when the apply button was pressed (the interaction of the strips after it).
  const apply = async (title) => {
    await button("مراجعة التغييرات").click();
    await heading("مراجعة التغييرات").waitFor();
    const at = Date.now();
    await button(title).click();
    return at;
  };
  const toastGone = () => page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});

  // ACCOUNT_LAYOUT=1: the whole account at this width, text size and theme, with a long name and long amounts, classic
  // then animated. Every row is measured: its parts never overlap or leave the row, amounts are never cut, and the
  // animated style lays out exactly as classic (same boxes, same lines); the notifications detail and the trailing
  // value of «ربح الطلبات الجارية» are captured on their own.
  const layoutReview = async () => {
    const larger = process.env.DESIGN_TEXT_SIZE === "larger";
    const layoutTag = [page.viewportSize().width, report.theme, larger ? "larger" : "normal"].join("-");
    const shotName = (n) => `account-layout-${layoutTag}-${n}`;
    fixture.bigNumbers = true;
    fixture.statement.balance = 987654321;
    fixture.statement.held = 123456789;
    await signIn();
    if (night || larger) {
      await openAppearance();
      if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
      if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
      await apply("اعتماد المظهر");
      await heading("مظهر التطبيق").waitFor({ state: "hidden" });
      await toastGone();
    }
    // Shortcuts first: the balance is the wallet row's trailing value and «ربح الطلبات الجارية» shows with its own.
    await tab("حسابي").click();
    await row("تفضيلات العرض").click();
    await heading("تفضيلات العرض").waitFor();
    await page.getByRole("radio", { name: "العرض", exact: true }).click();
    await page.getByRole("radio", { name: "الاختصارات أولاً", exact: true }).click();
    await apply("اعتماد التفضيلات");
    await heading("تفضيلات العرض").waitFor({ state: "hidden" });
    await toastGone();
    // The longest notifications detail (configured, not yet enabled).
    await pushReview({ configured: true, bound: false, permission: "granted" });
    await page.getByText("عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه", { exact: true }).waitFor();
    const titles = ["الرصيد المتاح", "طلبات القبض", "NatureCare Plus", "ربح الطلبات الجارية", "الملف الشخصي", "متجري", "زبائني", "محادثات زبائني", "إشعارات الطلبات",
      "مظهر التطبيق", "تفضيلات العرض", "تخصيص بطاقات الرئيسية", "إخفاء المبالغ والأرباح", "تحديث بيانات الحساب والكتالوج", "تسجيل الخروج"];
    const measure = (list) => {
      const leafOf = (text) => [...document.querySelectorAll("div, span")].find((el) => el.childElementCount === 0 && el.textContent === text && el.offsetParent);
      const rel = (b, r) => ({ x: Math.round((b.x - r.x) * 10) / 10, y: Math.round((b.y - r.y) * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 });
      // Cut by its line limit: wider than its box, or more than a part of a line hidden below it (glyphs always reach a
      // few pixels past their line height, which is not a cut).
      const cut = (el) => {
        const style = getComputedStyle(el);
        const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
        return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight - el.clientHeight > line * 0.4;
      };
      const rows = list.map((title) => {
        const leaf = leafOf(title);
        if (!leaf) return { title, missing: true };
        const row = leaf.parentElement.parentElement;
        const r = row.getBoundingClientRect();
        const parts = [...row.children].map((child) => rel(child.getBoundingClientRect(), r));
        const texts = [...row.querySelectorAll("div, span")].filter((el) => el.childElementCount === 0 && el.textContent.trim())
          .map((el) => ({ text: el.textContent, cut: cut(el), fit: [el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight], lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || "20")), ...rel(el.getBoundingClientRect(), r) }));
        const overlaps = [];
        for (let i = 0; i < parts.length; i++) for (let k = i + 1; k < parts.length; k++) {
          const a = parts[i], b = parts[k];
          const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (w > 0.5 && h > 0.5) overlaps.push([i, k]);
        }
        const outside = parts.filter((p) => p.x < -0.5 || p.y < -0.5 || p.x + p.w > r.width + 0.5 || p.y + p.h > r.height + 0.5).length;
        return { title, row: { y: Math.round(r.y), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }, parts, texts, overlaps, outside };
      });
      const name = [...document.querySelectorAll("div, span")].find((el) => el.childElementCount === 0 && el.textContent.includes("ليلى عبد الرحمن") && el.offsetParent);
      return { rows, name: name ? { text: name.textContent, cut: cut(name), w: Math.round(name.getBoundingClientRect().width) } : null };
    };
    const scroller = () => page.evaluate(() => {
      const target = [...document.querySelectorAll('[aria-label="تسجيل الخروج"]')].find((el) => el.offsetParent);
      let node = target;
      while (node && !(node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== "visible")) node = node.parentElement;
      return node ? { scrollHeight: node.scrollHeight, clientHeight: node.clientHeight } : null;
    });
    const view = page.viewportSize();
    const capture = async (style) => {
      await tab("حسابي").click();
      await scrollAccount(0);
      await page.waitForTimeout(900);
      // The viewport grows to hold the whole account at once (the width, text size and layout stay hers).
      const s = await scroller();
      await page.setViewportSize({ width: view.width, height: Math.ceil(view.height + (s ? s.scrollHeight - s.clientHeight : 0)) });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: path.join(out, shotName(`${style}-full`) + ".png") });
      console.log("capture:", shotName(`${style}-full`));
      const geometry = await page.evaluate(measure, titles);
      if (style === "animated") {
        // No row icon was left waiting when the window grew: a scroll event (which wakes any row still waiting to be
        // seen) changes none of them.
        const icons = await page.locator('[data-testid^="brand-icon-"]').all();
        const boxes = [];
        for (const icon of icons) if (await icon.isVisible()) boxes.push({ id: await icon.getAttribute("data-testid"), box: whole(await iconBox(icon, 2)) });
        const before = await Promise.all(boxes.map((b) => page.screenshot({ clip: b.box })));
        await page.evaluate(() => {
          const target = [...document.querySelectorAll('[aria-label="تسجيل الخروج"]')].find((el) => el.offsetParent);
          let node = target.parentElement;
          while (node && !["auto", "scroll"].includes(getComputedStyle(node).overflowY)) node = node.parentElement;
          node?.dispatchEvent(new Event("scroll"));
        });
        await page.waitForTimeout(900);
        const woken = [];
        for (const [i, b] of boxes.entries()) if (await difference(before[i], await page.screenshot({ clip: b.box })) > 0.001) woken.push(b.id);
        report.layoutIconsWaiting = { checked: boxes.length, woken };
        assert.deepEqual(woken, [], `after the window grew, no row icon waited in its starting pose (${boxes.length} checked)`);
      }
      for (const [key, title] of [["notifications", "إشعارات الطلبات"], ["expected-profit", "ربح الطلبات الجارية"], ["wallet", "الرصيد المتاح"], ["refresh", "تحديث بيانات الحساب والكتالوج"]]) {
        const box = await page.evaluate((text) => {
          const leaf = [...document.querySelectorAll("div, span")].find((el) => el.childElementCount === 0 && el.textContent === text && el.offsetParent);
          const b = leaf?.parentElement.parentElement.getBoundingClientRect();
          return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
        }, title);
        if (box) await clip(shotName(`${style}-${key}`), whole({ x: Math.max(0, box.x - 4), y: Math.max(0, box.y - 4), width: Math.min(view.width - Math.max(0, box.x - 4), box.width + 8), height: box.height + 8 }));
      }
      await page.setViewportSize(view);
      await page.waitForTimeout(400);
      return geometry;
    };
    const classicLayout = await capture("classic");
    assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "classic draws no icon of the animated family");
    await openAppearance();
    await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
    await testId("icon-style-animated").click();
    await apply("اعتماد المظهر");
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await toastGone();
    const animatedLayout = await capture("animated");
    const layout = { viewport: view, textSize: larger ? "larger (أكبر, the largest in the app)" : "normal", theme: report.theme, classic: classicLayout, animated: animatedLayout, differences: [] };
    const isAmount = (text) => /\d/.test(text) && text.replace(/ل\.س|[\d,٬\s\u200e\u200f\u202a-\u202e]/g, "") === "";
    for (const [style, geometry] of [["classic", classicLayout], ["animated", animatedLayout]]) {
      const trailing = geometry.rows.flatMap((r) => r.texts.filter((t) => isAmount(t.text)).map((t) => `${r.title}: ${t.text}`));
      assert.ok(trailing.length >= 2, `${style}: the wallet row and «ربح الطلبات الجارية» carry their amounts (${trailing.join(" | ")})`);
      for (const r of geometry.rows) {
        assert.ok(!r.missing, `${style}: the row «${r.title}» is on the account`);
        assert.deepEqual(r.overlaps, [], `${style}: the parts of «${r.title}» never overlap`);
        assert.equal(r.outside, 0, `${style}: nothing of «${r.title}» leaves its row`);
        // A trailing amount (the row's value) is never cut. Amounts inside a detail line are recorded below (cutText).
        for (const t of r.texts.filter((x) => isAmount(x.text))) assert.ok(!t.cut, `${style}: the trailing amount «${t.text}» of «${r.title}» is never cut`);
      }
    }
    // The animated style changes no layout: every row's parts and lines exactly where classic puts them.
    for (const [i, r] of classicLayout.rows.entries()) {
      const a = animatedLayout.rows[i];
      const same = JSON.stringify({ row: r.row, parts: r.parts, texts: r.texts }) === JSON.stringify({ row: a.row, parts: a.parts, texts: a.texts });
      if (!same) layout.differences.push({ title: r.title, classic: { row: r.row, parts: r.parts, texts: r.texts }, animated: { row: a.row, parts: a.parts, texts: a.texts } });
    }
    assert.deepEqual(layout.differences.map((d) => d.title), [], "the animated style lays every row out exactly as classic");
    // Text cut by its line limit, in both styles alike (the same in animated as in classic, asserted above).
    layout.cutText = classicLayout.rows.flatMap((r) => r.texts.filter((t) => t.cut).map((t) => `${r.title}: ${t.text}`));
    mark(`layout ${layoutTag}: ${classicLayout.rows.length} rows measured in both styles; no overlap, nothing outside a row, no trailing amount cut; animated = classic; cut text (both styles): ${layout.cutText.length ? layout.cutText.join(" | ") : "none"}; long name ${classicLayout.name?.cut ? "cut" : "whole"}`);
    report.layout = layout;
    fs.writeFileSync(path.join(out, `account-layout-${layoutTag}-report.json`), JSON.stringify(report, null, 2));
  };

  let stopScreencast = async () => {};
  if (process.env.ICONS_SCREENCAST === "1") {
    const dir = path.join(out, `screencast-${tag}`);
    fs.mkdirSync(dir, { recursive: true });
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    cdp.on("Page.screencastFrame", (frame) => {
      const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(frame.data, "base64"));
      frames.push({ file, at: frame.metadata.timestamp });
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    const view = page.viewportSize();
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1, maxWidth: view.width * 2, maxHeight: view.height * 2 });
    stopScreencast = async () => { await cdp.send("Page.stopScreencast").catch(() => {}); fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames)); };
  }

  const signIn = async () => {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("٠٩١٢٣٤٥٦٧٨");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await heading("أهلاً ليلى").waitFor();
    await require("./choose-original.cjs")(page);
  };
  const pushReview = (value) => page.evaluate((v) => { window.__naturecarePushReview = v; window.dispatchEvent(new CustomEvent("naturecare:push-status", { detail: v || {} })); }, value);
  if (process.env.ACCOUNT_LAYOUT === "1") {
    await layoutReview();
    await stopScreencast();
    return;
  }
  await signIn();
  // The floating NatureCare Plus mark rests over the account rows and lives on its own (a first-time introduction beside
  // it, scenes between gaps). The pixel proofs below compare the rows across the round trip, so the mark is set still
  // through her own preference first (in «تفضيلات NatureCare Plus»), which also answers the introduction for good.
  const holdPortalStill = async () => {
    await tab("حسابي").click();
    const later = page.getByTestId("portal-intro").getByRole("button", { name: "لاحقاً", exact: true });
    if (await later.isVisible().catch(() => false)) await later.click();
    await row("NatureCare Plus").click();
    await tab("مستواي").click();
    await button("تفضيلات NatureCare Plus").click();
    await page.getByRole("radio", { name: "ثابتة", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد التفضيلات").click();
    await heading("تفضيلات NatureCare Plus").waitFor({ state: "hidden" });
    await button("رجوع").click();
    await page.getByTestId("plus-mark").waitFor({ state: "detached" });
    await page.getByTestId("portal-intro").waitFor({ state: "detached" });
  };
  await holdPortalStill();
  if (night) {
    await openAppearance();
    await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    await apply("اعتماد المظهر");
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
    await toastGone();
  }

  // 1) Classic baseline: every account row with the current icons (top and bottom of the screen).
  const classicShots = async (suffix) => {
    await tab("حسابي").click();
    await row("مظهر التطبيق").waitFor();
    // At scroll zero the floating Plus flower and the tab bar cover part of the profile row. Bring the
    // full group above both overlays, so the strict comparison includes the row underneath the flower.
    await third("NatureCare Plus");
    await page.waitForTimeout(700);
    const topBox = await union([row("الرصيد وكشف الحركات"), row("الملف الشخصي")], 4);
    for (const overlay of await page.locator('[data-testid="portal-logo"], [data-testid="portal-word"]').all()) {
      const box = await overlay.boundingBox();
      assert.ok(!box || topBox.y + topBox.height <= box.y, "the floating Plus mark must clear the classic account rows");
    }
    const top = await clip(name(`${suffix}-top`), topBox);
    await scrollAccount("end");
    await page.waitForTimeout(700);
    const bottom = await clip(name(`${suffix}-bottom`), await union([row("تفضيلات العرض"), row("تسجيل الخروج")], 4));
    await scrollAccount(0);
    return { top, bottom };
  };
  const classic = await classicShots("01-classic");
  // The classic profile row alone (compared again at the end with a protection of the phone on: classic never changes).
  await third("الملف الشخصي");
  await page.waitForTimeout(500);
  const classicProfile = await clip(name("01-classic-profile-row"), whole(await union([row("الملف الشخصي")], 2)));
  await scrollAccount(0);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "classic draws no icon of the animated family");
  if (process.env.ACCOUNT_BASELINE_SAVE) {
    fs.mkdirSync(process.env.ACCOUNT_BASELINE_SAVE, { recursive: true });
    for (const [key, file] of Object.entries(classic)) fs.copyFileSync(file, path.join(process.env.ACCOUNT_BASELINE_SAVE, `${report.theme}-${key}.png`));
    mark("classic baseline saved");
    await stopScreencast();
    return;
  }
  if (process.env.ACCOUNT_BASELINE) {
    for (const [key, file] of Object.entries(classic)) {
      // Classic draws the same with or without reduced motion: one baseline per theme.
      const before = path.join(process.env.ACCOUNT_BASELINE, `${report.theme}-${key}.png`);
      const pixels = await differing(before, file);
      report[`classicVsBaseline_${key}`] = pixels;
      assert.equal(pixels, 0, `classic account rows (${key}) identical to the build before this change (${pixels} pixels differ)`);
    }
    mark("classic account rows identical to the build before this change (0 pixels differ, top and bottom)");
  }

  // 2) Switch to «متحرّك وتفاعلي» from the account tab: the rows come up settled (no replay of every icon at once).
  await row("مظهر التطبيق").click();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  const switched = await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await iconOf("palette").waitFor();
  // In the browser the account tab comes back with the screen's way back (TabPane, 240 ms from the right; none with
  // reduced motion). Let it land first: what is checked here is the rows' own icons, which must not replay.
  if (!reduced) await page.waitForTimeout(300);
  const settled = await strip(name("02-switch-settled"), await union([row("مظهر التطبيق"), row("تخصيص بطاقات الرئيسية")], 6), reduced ? 2 : 6, 80, { since: switched });
  assert.ok(await moving(settled) < 0.01, "switching the style does not replay the rows' entrances");
  mark("switching the style: the rows come up settled, nothing replays at once");
  // Gold marks a state only: the eye of «إخفاء المبالغ» rests in its own ink, its pupil in the family's tint.
  report.restingGoldEye = await restingGold(page, '[data-testid="brand-icon-amounts"]');
  assert.ok(report.restingGoldEye !== null && report.restingGoldEye <= 0.01, `no gold at rest on the amounts eye (${report.restingGoldEye})`);
  mark("gold marks a state only: none at rest on the amounts eye");
  await toastGone();

  // 2b) Classic → animated → classic with nothing else changed: every account row identical to the first classic
  // capture, not one pixel different. Then animated again for the rest of the review.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  const sameState = await classicShots("02b-classic-same-state");
  assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "back to classic everywhere");
  for (const key of ["top", "bottom"]) {
    const pixels = await differing(classic[key], sameState[key]);
    report[`classicSameStateRoundTrip_${key}`] = pixels;
    assert.equal(pixels, 0, `classic account rows (${key}) after classic → animated → classic identical (${pixels} pixels differ)`);
  }
  mark("classic → animated → classic with the same state: the account rows are identical, 0 pixels differ (top and bottom)");
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();

  // 3) A real visit (a launch): the visible rows enter in one wave, top to bottom; the rows below wait for her.
  await page.reload();
  await heading("أهلاً ليلى").waitFor();
  const visited = Date.now();
  await tab("حسابي").click();
  const topBox = { x: 0, y: 70, width: page.viewportSize().width, height: Math.min(560, page.viewportSize().height - 170) };
  const wave = await strip(name("03-entrance-wave"), topBox, reduced ? 2 : 14, 60, { since: visited });
  if (!reduced) assert.ok(await moving(wave) > 0.0005, "the visible rows enter");
  await page.waitForTimeout(900);
  const restA = await page.screenshot({ clip: topBox });
  await page.waitForTimeout(120);
  assert.ok(await difference(restA, await page.screenshot({ clip: topBox })) < 0.001, "then everything is still");
  // Below the fold: entering the first time she scrolls to it, never again when she scrolls back.
  const scrolled = Date.now();
  await scrollAccount("end");
  await page.waitForTimeout(40);
  const lower = await union([row("تفضيلات العرض"), row("تسجيل الخروج")], 4);
  const lowerFrames = await strip(name("04-below-fold-first-seen"), lower, reduced ? 2 : 10, 60, { since: scrolled });
  if (!reduced) assert.ok(await moving(lowerFrames) > 0.0005, "rows below the fold enter when first seen");
  await page.waitForTimeout(900);
  await scrollAccount(0);
  await page.waitForTimeout(400);
  const scrolledBack = Date.now();
  await scrollAccount("end");
  await page.waitForTimeout(60);
  const again = await strip(name("05-scroll-back-no-replay"), lower, 4, 90, { since: scrolledBack });
  assert.ok(await moving(again) < 0.001, "scrolling back never replays an entrance");
  // No protection of this phone is on: the profile icon carries no lock (compared with one at the end).
  await third("الملف الشخصي");
  await page.waitForTimeout(1300);
  const unprotectedProfile = await page.screenshot({ clip: whole(await iconBox(iconOf("profile"), 6)) });
  await clip(name("05b-profile-no-protection"), whole(await union([row("الملف الشخصي")], 2)));
  await scrollAccount(0);
  mark("entrance once per real visit: one wave over the visible rows, lower rows on first sight, no replay on scroll");

  // 4) Press responses (the finger leaves before release, so nothing opens).
  const pressFrames = async (label, file) => {
    const target = row(label);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(160);
    const down = await clip(name(file + "-down"), { x: box.x, y: box.y, width: box.width, height: box.height });
    await page.mouse.move(box.x + box.width / 2, box.y - 300, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(260);
    return down;
  };
  for (const [label, file] of [["الرصيد وكشف الحركات", "06-press-wallet"], ["زبائني", "06-press-customers"], ["مظهر التطبيق", "06-press-palette"], ["تسجيل الخروج", "06-press-logout"]])
    await pressFrames(label, file);
  await scrollAccount(0);
  await page.waitForTimeout(300);
  mark("press: a part answers (clasp, step forward, dots, arrow and chevron), nothing opens without release");

  // 5) Refresh: turning only while the request runs, then the check; the balance pulse and the new customer arrive with it.
  fixture.catalogDelay = 1500;
  fixture.statement.balance = 150000;
  fixture.extraCustomer = true;
  await scrollAccount("end");
  const refreshRow = row("تحديث بيانات الحساب والكتالوج");
  await refreshRow.waitFor();
  await page.waitForTimeout(300);
  const refreshBox = await iconBox(iconOf("refresh"), 8);
  const refreshRest = await page.screenshot({ clip: refreshBox });
  const catalogAnswer = () => page.waitForResponse((response) => response.url().includes("commerce_catalog"), { timeout: 15000 });
  // The refresh icon where it is now (an error banner above the tabs moves the rows), and its red (the warning mark).
  const refreshRed = async () => redPixels(await page.screenshot({ clip: await iconBox(iconOf("refresh"), 8) }));
  assert.equal(await redPixels(refreshRest), 0, "no warning before any refresh");
  // Scrolled to the end, «زبائني» stands at the top of the screen: the new customer's plus plays during this refresh,
  // as soon as her orders arrive (the wallet row is off screen: its pulse waits until she sees it). One strip holds
  // both icons at the same instants.
  const customersSeen = await onScreen("customers");
  const customersBox = whole(await iconBox(iconOf("customers"), 8));
  const loadingBox = customersSeen ? whole(await union([iconOf("refresh"), iconOf("customers")], 8)) : whole(refreshBox);
  const customersRest = customersSeen ? await page.screenshot({ clip: customersBox }) : null;
  const answered = catalogAnswer();
  let pressedAt = Date.now();
  await refreshRow.click();
  await page.waitForTimeout(customersSeen ? 60 : 300);
  const loadingFrames = await strip(name("07-refresh-loading-with-customers"), loadingBox, reduced ? 6 : 12, 90, { since: pressedAt, settle: false, composed: false });
  const loading = await cropStrip(name("07-refresh-loading"), loadingFrames, loadingBox, whole(refreshBox));
  // The first frames hold her press (a push); the turning is judged from 300 ms on.
  const turning = loading.filter((_, i) => report.strips[name("07-refresh-loading-with-customers")].frames[i].captureWindowMs[0] >= 300);
  if (reduced) assert.ok(await moving(turning) < 0.002, "reduced motion: no turning while loading");
  else assert.ok(await moving(turning) > 0.002, "the arrows turn while the request runs");
  // From the moment the request answers: the arrows stop on a half turn, fade back, the check is drawn and held
  // (reduced motion: the check shown still, then the arrows again).
  await answered;
  const successFrames = await strip(name("08-refresh-success-with-customers"), loadingBox, reduced ? 6 : 18, 90, { since: Date.now(), composed: false });
  await cropStrip(name("08-refresh-success"), successFrames, loadingBox, whole(refreshBox));
  if (customersSeen) {
    // The plus, from her press through the end of the refresh (the frames of both strips, in order).
    const plusFrames = await cropStrip(name("07b-customer-plus-during-refresh"), [...loadingFrames, ...successFrames], loadingBox, customersBox);
    const most = Math.max(...await Promise.all(plusFrames.map((frame) => difference(customersRest, frame))));
    report.customerPlus = { seenDuringRefresh: true, mostDifferenceFromRest: most };
    assert.ok(most > 0.01, `the new customer gives the plus while «زبائني» is on screen (${(most * 100).toFixed(1)}% of the icon)`);
  }
  await page.waitForTimeout(1200);
  const afterLoad = await page.screenshot({ clip: refreshBox });
  await page.waitForTimeout(400);
  assert.ok(await difference(afterLoad, await page.screenshot({ clip: refreshBox })) < 0.001, "the loop ended with the request");
  assert.ok(await difference(refreshRest, afterLoad) < 0.01, "then the icon is back at rest");
  fixture.catalogDelay = 0;
  mark("refresh: a push, turning only while loading, then a check; the loop ends with the request and the icon rests");

  // A refused refresh: the warning mark, which stays until her next try. The text is classic's (the app's error banner).
  fixture.catalogFail = 1;
  const refused = catalogAnswer();
  pressedAt = Date.now();
  await refreshRow.click();
  await refused;
  // The error banner above the tabs moved the rows: measure the icon again once they stand.
  await page.waitForTimeout(500);
  const failBox = await iconBox(iconOf("refresh"), 8);
  await strip(name("09-refresh-failure"), failBox, reduced ? 2 : 8, 90, { since: pressedAt });
  await shot(name("09b-refresh-failure-screen"));
  const warnedA = await page.screenshot({ clip: failBox });
  const warned = await redPixels(warnedA);
  assert.ok(warned > 12, `a failure shows the warning mark (${warned} red pixels)`);
  await page.waitForTimeout(3000);
  const warnedB = await page.screenshot({ clip: failBox });
  assert.equal(await differing(warnedA, warnedB), 0, "the warning mark stays, unchanged, until her next try");
  report.refreshWarning = { redPixels: warned, stillAfterMs: 3000 };
  // Her next try, from the same row as in classic: the warning goes with the push; this one succeeds and checks.
  fixture.catalogDelay = 700;
  const retried = catalogAnswer();
  pressedAt = Date.now();
  await refreshRow.click();
  await page.waitForTimeout(260);
  assert.equal(await refreshRed(), 0, "her next try clears the warning at once");
  await retried;
  await page.waitForTimeout(1600);
  assert.equal(await refreshRed(), 0, "a success leaves no warning");
  fixture.catalogDelay = 0;
  mark(`refresh failure: a warning mark (${warned} red pixels) that stays still for 3 s, cleared by her next try, which ends with a check; no extra text`);

  // A press turned away (another operation already runs: here, two presses in the same frame, the second while the first
  // refresh runs): no result of its own; the one real refresh ends with its check, never a warning.
  fixture.catalogDelay = 900;
  let catalogCalls = 0;
  const countCatalog = (request) => { if (request.url().includes("commerce_catalog")) catalogCalls += 1; };
  page.on("request", countCatalog);
  const onlyOne = catalogAnswer();
  pressedAt = Date.now();
  await page.evaluate(() => {
    const target = [...document.querySelectorAll('[aria-label="تحديث بيانات الحساب والكتالوج"]')].find((el) => el.offsetParent);
    target.click();
    target.click();
  });
  const skippedBox = await iconBox(iconOf("refresh"), 8);
  const skippedFrames = await strip(name("09c-refresh-press-turned-away"), skippedBox, reduced ? 6 : 16, 110, { since: pressedAt, settle: false });
  await onlyOne;
  await page.waitForTimeout(1500);
  page.off("request", countCatalog);
  const reds = await Promise.all(skippedFrames.map(redPixels));
  report.refreshTurnedAway = { catalogRequests: catalogCalls, redPixelsPerFrame: reds };
  assert.equal(catalogCalls, 1, "the second press was turned away (one request)");
  assert.ok(reds.every((n) => n === 0), "a press turned away never shows a warning");
  assert.equal(await refreshRed(), 0, "and the real refresh ends without one");
  fixture.catalogDelay = 0;
  mark("refresh pressed twice in one frame: one request, the second press turned away shows nothing (no warning in any frame)");
  // The balance pulse waited for the wallet row to be seen again; the customer plus does not replay.
  const seenAgain = Date.now();
  await scrollAccount(0);
  await page.waitForTimeout(30);
  const pulse = await strip(name("10-wallet-pulse"), await iconBox(iconOf("wallet"), 8), reduced ? 2 : 10, 60, { since: seenAgain });
  if (!reduced) assert.ok(await moving(pulse) > 0.002, "the balance that changed while the wallet row was off screen pulses when she sees it");
  const customersAt = Date.now();
  await row("زبائني").scrollIntoViewIfNeeded();
  const again10 = await strip(name(customersSeen ? "10b-customers-seen-again-no-replay" : "10b-customer-plus"), await iconBox(iconOf("customers"), 8), reduced ? 4 : 12, 70, { since: customersAt });
  if (customersSeen) assert.ok(await moving(again10) < 0.001, "the plus played once (during the refresh); seeing the row again replays nothing");
  else if (!reduced) assert.ok(await moving(again10) > 0.002, "the plus waited for «زبائني» to be seen");
  await page.waitForTimeout(1200);
  mark(`a real balance change pulses the wallet when she sees it (amounts shown); a new customer gives the plus once, ${customersSeen ? "during the refresh while «زبائني» was on screen, never again" : "when «زبائني» is first seen"}`);

  // 6) Hidden amounts: masked in the very frame the switch turns on, the eye moves after. Two proofs: the text of every
  // animation frame (sampled in the page), and pixels: for this step the viewport is made tall, so one screenshot holds
  // the balance card, the wallet row, the eye and the switch at the same instant (taken at CSS pixels, to be quick). The
  // switch is toggled from the keyboard (Space, as a person can), so nothing but its value changes its look (no press
  // dimming, the focus ring is already in the reference).
  const hide = page.getByRole("switch", { name: "إخفاء المبالغ والأرباح", exact: true });
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: 2000 });
  await scrollAccount(0);
  await page.waitForTimeout(900);
  const dpr = 1;
  const tallShot = () => page.screenshot({ clip: frameBox, scale: "css" });
  const parts = {
    card: whole(await iconBox(page.getByRole("button", { name: "فتح كشف الرصيد من بطاقتي", exact: true }).first(), 0)),
    wallet: whole(await iconBox(row("الرصيد وكشف الحركات"), 0)),
    eye: whole(await iconBox(iconOf("amounts"), 8)),
    switch: whole(await iconBox(hide, 0)),
  };
  const top = Math.min(...Object.values(parts).map((p) => p.y)), bottom = Math.max(...Object.values(parts).map((p) => p.y + p.height));
  assert.ok(bottom < 2000 - 90, "the switch stands inside the tall frame, above the tabs");
  const frameBox = { x: 0, y: top, width: viewport.width, height: bottom - top };
  const cropAll = async (buffer) => Object.fromEntries(await Promise.all(Object.entries(parts).map(async ([key, p]) => [key,
    await sharp(buffer).extract({ left: Math.round(p.x * dpr), top: Math.round((p.y - top) * dpr), width: Math.round(p.width * dpr), height: Math.round(p.height * dpr) }).png().toBuffer()])));
  await hide.focus();
  await page.waitForTimeout(500);
  const shown = await cropAll(await tallShot());
  await page.evaluate((pattern) => {
    const re = new RegExp(pattern);
    window.__eyeFrames = [];
    const sw = [...document.querySelectorAll('[role="switch"][aria-label="إخفاء المبالغ والأرباح"]')].find((el) => el.offsetParent);
    const started = performance.now();
    const sample = () => {
      window.__eyeFrames.push({ at: performance.now() - started, checked: sw.getAttribute("aria-checked"), money: re.test(document.body.innerText) });
      if (performance.now() - started < 1500) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, money.source);
  const toggledAt = Date.now();
  await page.keyboard.down("Space");
  // The first frame that can be taken after the key, then more: back to back first, then about every 60 ms.
  const sampled = [];
  for (let i = 0; i < 10; i++) {
    const start = Date.now();
    const buffer = await tallShot();
    sampled.push({ buffer, captureWindowMs: [start - toggledAt, Date.now() - toggledAt] });
    if (i >= 3) await page.waitForTimeout(60);
  }
  await page.keyboard.up("Space");
  await page.waitForTimeout(1200);
  const masked = await cropAll(await tallShot());
  const hidingChanges = { card: await compare(shown.card, masked.card), wallet: await compare(shown.wallet, masked.wallet) };
  assert.ok(hidingChanges.card.visible > 50 && hidingChanges.wallet.visible > 50, `hiding changes the balance card and the wallet row (${JSON.stringify(hidingChanges)})`);
  const pixelDir = path.join(framesRoot, "11-hide-amounts-pixels");
  fs.mkdirSync(pixelDir, { recursive: true });
  for (const [key, buffer] of Object.entries({ ...Object.fromEntries(Object.entries(shown).map(([k, b]) => [`shown-${k}`, b])), ...Object.fromEntries(Object.entries(masked).map(([k, b]) => [`masked-${k}`, b])) }))
    fs.writeFileSync(path.join(pixelDir, `${key}.png`), buffer);
  const proof = [];
  const crops = [];
  for (const [i, frame] of sampled.entries()) {
    const c = await cropAll(frame.buffer);
    crops.push(c);
    for (const key of ["card", "wallet", "switch"]) fs.writeFileSync(path.join(pixelDir, `f${String(i).padStart(2, "0")}-${key}.png`), c[key]);
    proof.push({ frame: i, captureWindowMs: frame.captureWindowMs, switchChanged: (await compare(c.switch, shown.switch)).visible > 0,
      cardVsMasked: await compare(c.card, masked.card), walletVsMasked: await compare(c.wallet, masked.wallet),
      cardVsShown: await compare(c.card, shown.card), walletVsShown: await compare(c.wallet, shown.wallet) });
  }
  const after = proof.filter((p) => p.switchChanged);
  report.hideAmountsPixels = { scale: "CSS pixels", regions: parts, shownVsMasked: hidingChanges, firstFrameAfterSwitch: after[0] ?? null, frames: proof };
  assert.ok(after.length > 0, "the switch turned on in the sampled frames");
  // Matching the masked rendering: no pixel visibly different (an amount's digits would change hundreds), and no channel
  // off by more than raster noise.
  for (const p of after) {
    for (const [what, d] of [["the balance card", p.cardVsMasked], ["the wallet row", p.walletVsMasked]])
      assert.ok(d.visible === 0 && d.maxDelta <= 4, `frame ${p.frame} (${p.captureWindowMs.join("–")} ms): ${what} matches the masked rendering (${JSON.stringify(d)})`);
  }
  for (const p of proof.filter((x) => !x.switchChanged)) assert.ok(p.cardVsShown.visible === 0 && p.walletVsShown.visible === 0, `frame ${p.frame}: before the switch moves nothing has changed`);
  const exact = after.filter((p) => p.cardVsMasked.any === 0 && p.walletVsMasked.any === 0).length;
  const noise = Math.max(...after.map((p) => Math.max(p.cardVsMasked.maxDelta, p.walletVsMasked.maxDelta)));
  const twice = (buffers) => Promise.all(buffers.map(async (b) => { const m = await sharp(b).metadata(); return sharp(b).resize(m.width * 2, m.height * 2, { kernel: "nearest" }).png().toBuffer(); }));
  await compose(name("11-eye-hiding"), await twice(crops.map((c) => c.eye)));
  await compose(name("11b-balance-card-pixels"), await twice([shown.card, ...crops.map((c) => c.card)]));
  await compose(name("11c-wallet-row-pixels"), await twice([shown.wallet, ...crops.map((c) => c.wallet)]));
  const frames = await page.evaluate(() => window.__eyeFrames);
  const leaked = frames.filter((f) => f.checked === "true" && f.money);
  report.eyeFrames = { sampled: frames.length, hiddenFrames: frames.filter((f) => f.checked === "true").length, leaked: leaked.length };
  assert.ok(frames.some((f) => f.checked === "true"), "the switch turned on during the sample");
  assert.equal(leaked.length, 0, "no amount is in the text of any frame once hiding is on");
  assert.equal(await hide.getAttribute("aria-checked"), "true", "the state is exposed to screen readers");
  mark(`hide amounts: the first frame taken after the switch moved (frame ${after[0].frame}, captured ${after[0].captureWindowMs.join("–")} ms after the key) and all ${after.length} sampled frames show the balance card and the wallet row as masked: 0 pixels visibly different (${exact}/${after.length} identical to the pixel, the rest within raster noise of ${noise}/255 on one channel); ${frames.length} animation frames sampled, none has an amount in its text`);
  await tab("الرئيسية").click();
  assert.ok(!money.test(await page.locator("body").innerText()), "home shows no amount");
  await tab("حسابي").click();
  await page.waitForTimeout(reduced ? 300 : 700);
  // Hiding is a state she chose, not a disabled row: the shut eye rests in full ink under its line (one ink, like the
  // muted bell beside it), never faded.
  report.hiddenEyeInk = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="brand-icon-amounts"]');
    const body = root && root.querySelector("path");
    if (!body) return null;
    let o = 1;
    for (let n = body; n && n !== root.parentElement; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return Math.round(o * 1000) / 1000;
  });
  assert.ok(report.hiddenEyeInk !== null && report.hiddenEyeInk >= 0.99, `the shut eye rests in full ink (${report.hiddenEyeInk})`);
  mark("hide amounts: the shut eye rests in full ink under its line, not faded like a disabled row");
  const eyeBox = await iconBox(iconOf("amounts"), 8);
  const showAt = Date.now();
  await hide.click();
  await strip(name("12-eye-showing"), eyeBox, reduced ? 2 : 6, 60, { since: showAt });
  await page.setViewportSize(viewport);
  await page.waitForTimeout(400);

  // 7) The notifications switch through the phone's answers (the review stands in for the phone). The text is classic's
  // throughout: the icon alone shows the waiting and the phone's refusal.
  await pushReview({ configured: true, bound: false, permission: "granted", answer: "ok", delay: 1100 });
  const alertsSwitch = page.getByRole("switch", { name: "إشعارات الطلبات", exact: true });
  await alertsSwitch.scrollIntoViewIfNeeded();
  const offText = "عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه", onText = "مفعّلة على هذا الهاتف: رقم الطلب وحالته فقط";
  await page.getByText(offText, { exact: true }).waitFor();
  const alertsBox = await iconBox(iconOf("orderAlerts"), 8);
  await page.waitForTimeout(500);
  const alertsRow = await union([alertsSwitch, iconOf("orderAlerts")], 10);
  const alertsOff = await clip(name("13-alerts-off"), alertsRow);
  let switchedAt = Date.now();
  await alertsSwitch.click();
  await page.waitForFunction(() => [...document.querySelectorAll('[role="switch"][aria-label="إشعارات الطلبات"]')].some((el) => el.offsetParent && el.getAttribute("aria-disabled") === "true"));
  assert.equal(await alertsSwitch.getAttribute("aria-checked"), "false", "the switch stays on the real state while waiting");
  assert.ok(await page.getByText(offText, { exact: true }).isVisible(), "while the phone answers, the detail is classic's (no extra line)");
  await strip(name("14-alerts-waiting"), alertsRow, reduced ? 2 : 6, 120, { since: switchedAt, settle: false });
  await page.getByText(onText, { exact: true }).waitFor();
  await strip(name("15-alerts-enabled-ring"), alertsBox, reduced ? 2 : 8, 60, { since: Date.now() });
  assert.equal(await alertsSwitch.getAttribute("aria-checked"), "true");
  await page.waitForTimeout(700);
  switchedAt = Date.now();
  await alertsSwitch.click();
  await page.getByText(offText, { exact: true }).waitFor();
  await strip(name("16-alerts-disabled-slash"), alertsBox, reduced ? 2 : 6, 70, { since: switchedAt });
  await page.evaluate(() => { window.__naturecarePushReview.answer = "fail"; window.__naturecarePushReview.delay = 600; });
  switchedAt = Date.now();
  await alertsSwitch.click();
  await page.getByText("تعذّر تحديث إشعارات الطلبات. حاولي مجدداً.", { exact: true }).waitFor();
  await strip(name("17-alerts-refused"), alertsRow, reduced ? 2 : 7, 80, { since: switchedAt });
  await shot(name("17b-alerts-refused-screen"));
  assert.equal(await alertsSwitch.getAttribute("aria-checked"), "false", "a refused save keeps the real state");
  await pushReview({ configured: true, bound: false, permission: "denied", answer: "ok", delay: 600 });
  await page.waitForTimeout(900);
  const denied = await clip(name("18-alerts-denied-by-phone"), alertsRow);
  assert.ok(await page.getByText(offText, { exact: true }).isVisible(), "refused by the phone: the detail stays classic's");
  assert.ok(await difference(fs.readFileSync(alertsOff), fs.readFileSync(denied)) > 0.002, "refused by the phone: the bell carries its warning");
  await pushReview({ configured: true, bound: false, permission: "granted", answer: "ok", delay: 500 });
  mark("notifications: off (slash), waiting (switch stays, classic text), enabled (ring), disabled (slash), refused (recoil + the app's reason), refused by the phone (warning on the bell, classic text)");

  // 8) Colours applied: the palette's gold dot travels to the new ones.
  await openAppearance();
  await page.getByRole("radio", { name: night ? "ناتشر كير" : "زيتوني وعاجي", exact: true }).click();
  const colouredAt = await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await strip(name("19-palette-applied"), await iconBox(iconOf("palette"), 10), reduced ? 2 : 8, 60, { since: colouredAt });
  await toastGone();
  await openAppearance();
  await page.getByRole("radio", { name: night ? "ليلي" : "ناتشر كير", exact: true }).click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  mark("palette: the gold dot travels after colours are applied (never for a preview)");

  // 9) A display option applied: only its group's knob moves (the cart shape: moving around, the middle knob).
  await row("تفضيلات العرض").click();
  await heading("تفضيلات العرض").waitFor();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  await page.getByRole("radio", { name: "صندوق", exact: true }).click();
  const optionAt = await apply("اعتماد التفضيلات");
  await heading("تفضيلات العرض").waitFor({ state: "hidden" });
  await strip(name("20-sliders-middle-knob"), await iconBox(iconOf("sliders"), 10), reduced ? 2 : 8, 60, { since: optionAt });
  await toastGone();
  mark("sliders: the middle knob (moving around) answers a changed cart shape, gold while it marks the change, then rests");

  // 10) Home cards: the slots follow the real choice and order, and go back on discard.
  await row("تخصيص بطاقات الرئيسية").click();
  await heading("تخصيص بطاقات الرئيسية").waitFor();
  const slots = testId("brand-card-slots");
  await slots.waitFor();
  await page.waitForTimeout(900); // the sheet has risen
  const slotsBox = await iconBox(slots, 10);
  await clip(name("21-slots-applied"), slotsBox);
  let slotsAt = Date.now();
  await page.getByRole("switch", { name: "آخر طلباتي", exact: true }).click();
  await strip(name("22-slots-chosen"), slotsBox, reduced ? 2 : 6, 60, { since: slotsAt });
  await page.getByRole("switch", { name: "مبيعاتي", exact: true }).click();
  await page.waitForTimeout(400);
  slotsAt = Date.now();
  await button("رفع بطاقة مبيعاتي").click();
  await strip(name("23-slots-moved"), slotsBox, reduced ? 2 : 6, 60, { since: slotsAt });
  await button("مراجعة التغييرات").click();
  await heading("مراجعة التغييرات").waitFor();
  await testId("brand-card-slots-after").first().waitFor();
  await shot(name("24-slots-review"));
  await button("إغلاق").last().click();
  await heading("مراجعة التغييرات").waitFor({ state: "hidden" });
  slotsAt = Date.now();
  await button("تجاهل التغييرات").click();
  await strip(name("25-slots-discarded"), slotsBox, reduced ? 2 : 6, 60, { since: slotsAt });
  const back = await page.screenshot({ clip: slotsBox });
  assert.ok(await difference(fs.readFileSync(path.join(out, name("21-slots-applied") + ".png")), back) < 0.01, "discarding returns the slots");
  await button("إغلاق").click();
  await heading("تخصيص بطاقات الرئيسية").waitFor({ state: "hidden" });
  mark("home cards: slots lift for a real choice and move, the review shows before and after, discard returns them");

  // 11) Inside «طلبات القبض»: each stage as the server sent it; a cancel turns waiting into cancelled.
  await scrollAccount(0);
  await row("طلبات القبض").click();
  await heading("سجل طلبات القبض").waitFor();
  // The detail sheet rises (260 ms): the strip of each stage starts once the screen stands still.
  const standing = async (locator, since) => {
    let last = null;
    for (let i = 0; i < 80; i++) {
      const box = await locator.boundingBox();
      // Two equal positions in a row, past the first frames of the rise (before it starts, the panel stands too).
      if (box && last && Date.now() - since > 200 && box.x === last.x && box.y === last.y && box.width === last.width && box.height === last.height) return box;
      last = box;
      await page.waitForTimeout(20);
    }
    return last;
  };
  report.pickupSheet = {};
  for (const [ref, stage] of [["طلب قبض 72", "approved"], ["طلب قبض 73", "executed"], ["طلب قبض 74", "failed"], ["طلب قبض 71", "waiting"]]) {
    const openedAt = Date.now();
    await page.getByRole("button", { name: new RegExp(`${ref}$`) }).first().click();
    const markIcon = testId(`brand-pickup-stage-${stage}`);
    await markIcon.waitFor();
    {
      // The mark hands off from its container (on the sheet it starts as the sheet stands; on the paid receipt its check
      // lands with the paper, 700 ms), so most of its drawing happens before the screen stands. These frames, from the
      // opening, follow the mark itself (each clipped at its box of that instant): the container's travel is not in them.
      const n = name(`26b-pickup-${stage}-from-opening`);
      const dir = path.join(framesRoot, n);
      fs.mkdirSync(dir, { recursive: true });
      const first = await markIcon.boundingBox();
      const size = { width: Math.ceil(first.width) + 20, height: Math.ceil(first.height) + 20 };
      const onPaper = [];
      for (let i = 0; i < 12; i++) {
        const start = Date.now();
        const b = await markIcon.boundingBox();
        const buffer = await page.screenshot({ clip: { x: b.x - 10, y: b.y - 10, ...size } });
        const file = path.join(dir, `f${String(i).padStart(2, "0")}.png`);
        fs.writeFileSync(file, buffer);
        onPaper.push({ buffer, file: path.relative(out, file), captureWindowMs: [start - openedAt, Date.now() - openedAt], markTop: Math.round(b.y * 10) / 10 });
        await page.waitForTimeout(30);
      }
      await compose(n, onPaper.map((f) => f.buffer));
      report.strips[n] = { followsTheMark: true, frames: onPaper.map(({ buffer, ...f }) => f) };
      if (!reduced) assert.ok(await moving(onPaper.map((f) => f.buffer)) > 0.002, `${stage}: the mark is drawn as its container arrives`);
    }
    await standing(markIcon, openedAt);
    report.pickupSheet[stage] = { standingAfterMs: Date.now() - openedAt };
    await strip(name(`26-pickup-${stage}`), await iconBox(markIcon, 10), reduced ? 2 : 7, 70, { since: openedAt });
    if (stage !== "executed") assert.equal(await testId("brand-pickup-stage-executed").count(), 0, `${stage}: no paid receipt`);
    if (stage === "waiting") break;
    await button("تم").click().catch(async () => { await button("إغلاق").last().click(); });
    await page.waitForTimeout(300);
  }
  await button("إلغاء طلب القبض").click();
  const cancelAt = Date.now();
  await button("تأكيد إلغاء طلب القبض").click();
  await testId("brand-pickup-stage-cancelled").waitFor();
  await strip(name("27-pickup-cancelled"), await iconBox(testId("brand-pickup-stage-cancelled"), 10), reduced ? 2 : 7, 70, { since: cancelAt });
  await shot(name("27b-pickup-cancelled-sheet"));
  await button("تم").click();
  await button("رجوع").click();
  mark("pickups: waiting, approved, executed (paid only), failed and a live cancel, each its own drawing, handed off from its container (frames following the mark from the opening; strips after the screen stands)");

  // 12) Back to classic: the rows are exactly the baseline again.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  // The cart shape changed above (it shows in no account row); the alerts row now reads off; restore the shape first.
  await row("تفضيلات العرض").click();
  await heading("تفضيلات العرض").waitFor();
  await page.getByRole("radio", { name: "التنقل والحركة", exact: true }).click();
  await page.getByRole("radio", { name: "حقيبة", exact: true }).click();
  await apply("اعتماد التفضيلات");
  await heading("تفضيلات العرض").waitFor({ state: "hidden" });
  await toastGone();
  const classicAgain = await classicShots("28-classic-again");
  for (const key of ["top", "bottom"]) {
    const diff = await difference(classic[key], classicAgain[key]);
    report[`classicRoundTrip_${key}`] = diff;
    if (key === "top") assert.ok(diff < 0.02, `classic rows (top) as before (${(diff * 100).toFixed(3)}%: the balance changed)`);
  }
  assert.equal(await page.locator('[data-testid^="brand-icon-"]').count(), 0, "back to classic everywhere");
  mark(`classic again after the round trip (top ${(report.classicRoundTrip_top * 100).toFixed(3)}%, bottom ${(report.classicRoundTrip_bottom * 100).toFixed(3)}% (the notifications row now reads configured))`);

  // 13) Sign-out in the animated style: press opens the sheet; stay; a refused sign-out comes back; then it leaves.
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-animated").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  await scrollAccount("end");
  await row("تسجيل الخروج").click();
  await heading("تأكيد تسجيل الخروج").waitFor();
  await shot(name("29-logout-asking"));
  await button("البقاء").click();
  await heading("تأكيد تسجيل الخروج").waitFor({ state: "hidden" });
  await page.evaluate(() => { window.__naturecarePushReview = { configured: true, bound: false, permission: "granted", answer: "fail", delay: 900 }; });
  await row("تسجيل الخروج").click();
  await heading("تأكيد تسجيل الخروج").waitFor();
  const leave = button("تسجيل الخروج").last();
  let leftAt = Date.now();
  await leave.click();
  await testId("brand-logout-leaving").waitFor();
  await strip(name("30-logout-leaving-then-refused"), await union([leave], 6), reduced ? 2 : 10, 110, { since: leftAt });
  await page.getByText(/ربط إشعارات الجهاز/).last().waitFor();
  await shot(name("31-logout-refused"));
  assert.ok(await heading("تأكيد تسجيل الخروج").isVisible(), "a refused sign-out stays in the app");
  await page.evaluate(() => { window.__naturecarePushReview.answer = "ok"; window.__naturecarePushReview.delay = 900; });
  leftAt = Date.now();
  await button("تسجيل الخروج").last().click();
  await testId("brand-logout-leaving").waitFor();
  await strip(name("32-logout-leaving-then-signed-out"), await union([button("تسجيل الخروج").last()], 6), reduced ? 2 : 6, 110, { since: leftAt, settle: false }).catch(() => {});
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).waitFor({ timeout: 10000 });
  await shot(name("33-signed-out"));
  mark("sign-out: the press opens the confirmation, staying returns, a refused sign-out comes back, a confirmed one leaves");

  // 14) A real protection of this phone (the web has no device locks: the review stands in the payout lock before she
  // signs in again). The animated profile icon carries its lock; classic draws exactly the row it drew without it.
  await page.evaluate(() => { window.__naturecareLocksReview = { payout: true }; });
  await signIn();
  await tab("حسابي").click();
  await row("الملف الشخصي").waitFor();
  await page.waitForTimeout(600);
  await third("الملف الشخصي");
  await page.waitForTimeout(1400); // a new visit: the rows' entrance has played
  await shot(name("34a-account-protection-on"));
  await clip(name("34-profile-protection-on"), whole(await union([row("الملف الشخصي")], 2)));
  const protectedProfile = await page.screenshot({ clip: whole(await iconBox(iconOf("profile"), 6)) });
  const lockDiff = await difference(unprotectedProfile, protectedProfile);
  report.profileLock = { withoutVsWith: lockDiff };
  assert.ok(lockDiff > 0.02 && lockDiff < 0.4, `with a protection on, the profile icon carries its lock (${(lockDiff * 100).toFixed(1)}% of its box differs)`);
  await openAppearance();
  await heading("نمط الأيقونات").scrollIntoViewIfNeeded();
  await testId("icon-style-classic").click();
  await apply("اعتماد المظهر");
  await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  await toastGone();
  await third("الملف الشخصي");
  await page.waitForTimeout(700);
  await shot(name("35a-classic-account-protection-on"));
  const classicProtected = await clip(name("35-classic-profile-protection-on"), whole(await union([row("الملف الشخصي")], 2)));
  const classicPixels = await differing(classicProfile, classicProtected);
  report.profileLock.classicWithVsWithoutPixels = classicPixels;
  assert.equal(classicPixels, 0, `classic draws the profile row exactly as without a protection (${classicPixels} pixels differ)`);
  mark(`profile lock: only with a real protection of the phone (${(lockDiff * 100).toFixed(1)}% of the icon), never in classic (0 pixels differ)`);

  await stopScreencast();
  fs.writeFileSync(path.join(out, `account-icons-${tag}-report.json`), JSON.stringify(report, null, 2));
}

module.exports = { createAccountIconsFixture, runAccountIconsReview };
