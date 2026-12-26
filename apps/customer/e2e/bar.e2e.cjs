// The guide keeps its native capsule. The web store moves the flower and the glass edge together.
// Exercise interrupted slides, resizing, back, keyboard and reduced motion.
// The cart stays reachable and the total clears the flower.
// SHOTS=<dir> also keeps pictures.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");

const PORT = 8787, BASE = `http://127.0.0.1:${PORT}`, OIL = "00000000-0000-4000-8000-000000000004";
const KEYS = ["home", "sections", "cart", "orders", "account"];
let server, stores, browser;
before(async () => {
  server = spawn(process.execPath, [path.resolve(__dirname, "../../../scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  stores = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line).stores); });
    server.on("exit", (code) => reject(new Error(`server stopped (${code})`)));
    setTimeout(() => reject(new Error("the local store did not start")), 120000).unref();
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: "/opt/pw-browsers/chromium" });
});
after(async () => { await browser?.close(); server?.kill(); });

async function phone(width, height = 800, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700, locale: "ar-SY", ...extra });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  return page;
}
const id = (page, name) => page.getByTestId(name);
const settled = (page) => page.waitForTimeout(690);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `bar-${name}.png`) }); };

/** What is drawn now: the button's centre, the hollow's (its deepest arc in the outline), each tab's, and what is seen. */
const READ = (name) => {
  const get = (n) => document.querySelector(`[data-testid="${name}-${n}"]`), box = (e) => e.getBoundingClientRect(), mid = (r) => r.left + r.width / 2;
  if (name === "tab") {
    const flower = box(get("flower")), shape = get("shape"), bar = box(document.querySelector("#dock"));
    const arc = /([.\d]+) ([.\d]+) A 23.5 23.5 0 0 0 ([.\d]+) ([.\d]+)/.exec(shape.getAttribute("d"));
    const buttons = [...document.querySelectorAll("#dock .item")];
    return { glass: true, disc: mid(flower), top: flower.top, bottom: flower.bottom, d: flower.width,
      hollow: bar.left + (+arc[1] + +arc[3]) / 2, bar: {left:bar.left,right:bar.right,top:bar.top,bottom:bar.bottom},
      lit: buttons.map(b => Number(b.getAttribute("aria-current") === "page")), tabs: buttons.map(b => mid(box(b))) };
  }
  const disc = box(get("disc")), shape = get("shape"), svg = box(shape.closest("svg"));
  const ring = /A([\d.]+) \1 0 0 0 ([\d.]+) ([\d.]+)/.exec(shape.getAttribute("d")), start = shape.getAttribute("d").slice(0, ring.index).match(/([\d.]+) ([\d.]+)$/);
  // Two ends of the ring and its radius give its centre.
  const [r, x2, y2, x1, y1] = [ring[1], ring[2], ring[3], start[1], start[2]].map(Number), half = Math.hypot(x2 - x1, y2 - y1) / 2;
  const up = Math.sqrt(Math.max(0, r * r - half * half)) / (2 * half);
  const seen = (e) => Number(getComputedStyle(e).opacity);
  return { disc: mid(disc), top: disc.top, bottom: disc.bottom, d: disc.width, hollow: svg.left + (x1 + x2) / 2 + (y2 - y1) * up, hollowY: svg.top + (y1 + y2) / 2 - (x2 - x1) * up, discY: disc.top + disc.height / 2,
    ring: r - disc.width / 2, bar: { left: svg.left, right: svg.right, top: svg.top, bottom: svg.bottom },
    lit: [...get("disc").children].map(seen), tabs: ["home", "sections", "cart", "orders", "account"].map((k) => mid(box(get(k)))) };
};
const read = (page, name = "tab") => page.evaluate(READ, name);
/** Every frame of what follows, for `ms`. */
const film = (page, ms, name = "tab") => page.evaluate(([src, ms, name]) => new Promise((done) => {
  const look = eval(`(${src})`), frames = [], end = performance.now() + ms;
  const step = () => { frames.push(look(name)); if (performance.now() < end) requestAnimationFrame(step); else done(frames); };
  requestAnimationFrame(step);
}), [READ.toString(), ms, name]);

function whole(at, where, key) {
  if (at.glass) {
    assert.ok(Math.abs(at.disc - at.hollow) < .6, where + ": flower detached from the green line");
    assert.ok(at.disc > at.bar.left + 20 && at.disc < at.bar.right - 20);
    if (key != null) {
      assert.ok(Math.abs(at.disc - at.tabs[key]) < .6, where + ": flower missed the tab");
      assert.deepEqual(at.lit, KEYS.map((_, i) => Number(i === key)));
    }
    return;
  }
  assert.ok(Math.abs(at.disc - at.hollow) < 0.6 && Math.abs(at.discY - at.hollowY) < 0.6, `${where}: the button (${at.disc}, ${at.discY}) and its hollow (${at.hollow}, ${at.hollowY}) have parted`);
  assert.ok(at.ring > 3 && at.ring < 4, `${where}: the ring is ${at.ring}`);
  if (key == null) return;
  assert.ok(Math.abs(at.disc - at.tabs[key]) < 0.6, `${where}: the button is at ${at.disc}, its tab at ${at.tabs[key]}`);
  assert.deepEqual(at.lit.map((o) => o > 0.99), KEYS.map((_, i) => i === key), `${where}: only the chosen icon is light`);
}

test("five places at every width: one centre, whole at both ends, a finger's room for each tab, nothing pushed sideways", async () => {
  for (const [width, height] of [[320, 640], [360, 740], [390, 844], [430, 932], [1280, 900]]) {
    const page = await phone(width, height);
    await page.goto(`${BASE}/guide`);
    await id(page, "guide-bar").scrollIntoViewIfNeeded();
    for (const [i, key] of KEYS.entries()) {
      const at = await read(page, `state-${key}`), where = `${width} ${key}`;
      whole(at, where, i);
      assert.ok(at.disc - at.d / 2 > at.bar.left + 4 && at.disc + at.d / 2 < at.bar.right - 4, `${where}: cut at an end`);
      assert.ok(at.bar.left >= 0 && at.bar.right <= width);
      assert.ok(at.tabs.every((x, n) => !n || x < at.tabs[n - 1]), "from the right: الرئيسية … حسابي");
    }
    const boxes = await Promise.all(KEYS.map((k) => id(page, `state-home-${k}`).boundingBox()));
    for (const [i, b] of boxes.entries()) {
      assert.ok(b.width >= 44 && b.height >= 44, `${width}: ${KEYS[i]} is ${b.width}×${b.height}`);
      if (i) assert.ok(boxes[i - 1].x - (b.x + b.width) >= 7.9, `${width}: tabs ${boxes[i - 1].x - (b.x + b.width)} apart`);
    }
    // A count never leaves the bar's side, nor covers more than the icon's corner, whatever it is.
    for (const n of ["state-cart-cart-count", "state-account-account-news", "state-sections-cart-count"]) {
      const b = await id(page, n).boundingBox(), tab = await id(page, n.replace(/-(cart|account)-(count|news)$/, "-$1")).boundingBox();
      assert.ok(b.x > 4 && b.x + b.width < tab.x + tab.width / 2 - 4, `${width} ${n}: ${JSON.stringify(b)}`);
    }
    assert.equal(await id(page, "state-home-cart-count").count(), 0, "no count at zero");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("the hollow is a real one: the page is seen in it, over two pages", async () => {
  const page = await phone(390, 844);
  await page.goto(`${BASE}/guide`);
  await id(page, "guide-bar").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  for (const key of ["sections", "orders", "try"]) {
    const name = key === "try" ? "try" : `state-${key}`, at = await read(page, name);
    // Between the button and the capsule, under the button: what is there without the bar is there with it.
    const point = { x: Math.round(at.disc) - 1, y: Math.round(at.bottom), width: 2, height: 2 };
    const pixel = async () => (await page.screenshot({ clip: point })).toString("base64");
    const shape = () => page.evaluate((n) => { const s = document.querySelector(`[data-testid="${n}-shape"]`); const was = s.style.display; s.style.display = was ? "" : "none"; }, name);
    const withBar = await pixel();
    await shape();
    assert.equal(await pixel(), withBar, `${name}: something is painted in the ring`);
    await shape();
  }
  await page.context().close();
});

test("a move: the button and its hollow are one in every frame, no tab on the way lights, quick taps bend it", async () => {
  const page = await phone(390, 844);
  await page.goto(`${BASE}/guide`);
  await id(page, "guide-bar").scrollIntoViewIfNeeded();
  const go = async (...keys) => {
    const filming = film(page, 700 + 90 * keys.length, "try");
    for (const k of keys) { await id(page, `try-${k}`).dispatchEvent("click"); if (keys.length > 1) await page.waitForTimeout(90); }
    return filming;
  };
  for (const [from, to] of [["cart", "home"], ["home", "account"], ["account", "home"], ["home", "orders"]]) {
    const frames = await go(to), a = KEYS.indexOf(from), b = KEYS.indexOf(to);
    assert.ok(frames.length > 8, `${frames.length} frames`);
    for (const f of frames) {
      whole(f, `${from} → ${to}`);
      f.lit.forEach((o, i) => assert.ok(o < 0.01 || i === a || i === b, `${KEYS[i]} lit on the way`));
      assert.ok(f.lit.filter((o) => o > 0.01).length <= 1, "one light icon at most");
      assert.ok(f.tabs.every((x, i) => Math.abs(x - frames[0].tabs[i]) < 0.1), "the tabs stay where they are");
    }
    const way = Math.sign(frames.at(-1).disc - frames[0].disc);
    for (let i = 1; i < frames.length; i++) assert.ok((frames[i].disc - frames[i - 1].disc) * way >= -0.05, "one way, no bounce");
    whole(frames.at(-1), `at ${to}`, b);
  }
  // Four taps faster than one move: no queue; it ends at the last, never leaves the bar, and never jumps.
  const frames = await go("account", "home", "sections", "cart");
  for (const f of frames) { whole(f, "quick taps"); assert.ok(f.disc - f.d / 2 > f.bar.left && f.disc + f.d / 2 < f.bar.right); }
  await settled(page);
  whole(await read(page, "try"), "after quick taps", KEYS.indexOf("cart"));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("in the store: the route alone chooses; back, a direct link, a new width, typing, the cart and its close", async () => {
  const page = await phone(390, 844);
  const S = `${BASE}/s/${stores.sara}`, selected = async () => page.locator('[data-testid^="tab-"][aria-selected="true"]').evaluateAll((l) => l.map((e) => e.dataset.testid));
  // A direct link: in place in the first frame it is drawn, no run from the first tab.
  await page.addInitScript((src) => {
    window.first = [];
    const look = () => { if (document.querySelector('#dock[aria-hidden="false"] #rim[d]')) window.first.push(eval(`(${src})`)("tab").disc); if (window.first.length < 12) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, READ.toString());
  await page.goto(`${S}/sections`);
  await id(page, "tab-sections").waitFor();
  await settled(page);
  whole(await read(page), "a direct link", 1);
  const first = await page.evaluate(() => window.first);
  assert.ok(first.every((x) => Math.abs(x - first[0]) < 0.6), `it slid in on a direct link: ${first}`);
  assert.deepEqual(await selected(), ["tab-sections"]);

  await id(page, "tab-home").click();
  await page.waitForURL(S);
  await id(page, "tab-account").click();
  await page.waitForURL(/account/);
  await settled(page);
  whole(await read(page), "account", 4);
  await page.goBack();
  await settled(page);
  whole(await read(page), "back", 0);
  await page.setViewportSize({ width: 320, height: 640 });
  await settled(page);
  whole(await read(page), "a new width", 0);
  await shot(page, "320-home");
  await page.setViewportSize({ width: 390, height: 844 });
  await settled(page);
  await shot(page, "390-home");

  // The page ends above the bar: its last line clears the button.
  await id(page, "tab-account").click();
  await settled(page);

  // Out of sight it is out of reach, and it gives the page nothing to scroll to.
  await page.goto(`${S}/p/${OIL}`);
  await id(page, "product-add").waitFor();
  await page.waitForTimeout(400);
  assert.equal(await id(page, "bottom-bar").evaluate((e) => e.inert && e.getAttribute("aria-hidden") === "true" && getComputedStyle(e).pointerEvents === "none"), true);
  assert.ok(await id(page, "tab-flower").evaluate(e => e.getBoundingClientRect().top >= 844), "out of the screen");
  assert.deepEqual(await page.evaluate(() => { const all = [document.scrollingElement, document.body, document.getElementById("root"), document.getElementById("root").firstElementChild]; all.forEach((e) => { e.scrollTop = 200; }); return all.map((e) => e.scrollTop); }), [0, 0, 0, 0], "the hidden bar makes no room to scroll");

  // The cart opens with the press; the bar stays below the total; on closing, the route's tab.
  await id(page, "product-add").click();
  await page.goto(S);
  await id(page, "tab-cart-count").getByText("١").waitFor();
  await id(page, "tab-cart").click();
  await page.waitForURL(/\?cart/, { timeout: 250 });
  await id(page, "cart-checkout").waitFor();
  await settled(page);
  whole(await read(page), "full cart", 2);
  const total = await id(page, "cart-checkout").boundingBox();
  assert.ok((await read(page)).top >= total.y + total.height, "the bar is not over the total");
  await shot(page, "390-cart");
  await page.goBack();
  await settled(page);
  whole(await read(page), "the cart closed", 0);
  assert.deepEqual(await selected(), ["tab-home"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("the last product and its button clear the bar, and the petal lands on the bag", async () => {
  for (const [width, height] of [[320, 640], [390, 844]]) {
    const page = await phone(width, height);
    await page.goto(`${BASE}/s/${stores.sara}`);
    const add = page.locator('[data-testid^="card-"][data-testid$="-add"], [data-testid^="add-"]');
    await id(page, "tab-cart").waitFor();
    await settled(page);
    const scrolled = await page.evaluate(async () => {
      const at = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0];
      for (let i = 0; i < 12; i++) { at.scrollTop = at.scrollHeight; await new Promise((r) => setTimeout(r, 60)); }
      const inside = at.firstElementChild, low = Math.max(...[...inside.querySelectorAll('[role="button"],[role="link"]')].map((e) => e.getBoundingClientRect().bottom));
      return { low, top: document.querySelector('[data-testid="tab-flower"]').getBoundingClientRect().top };
    });
    assert.ok(scrolled.low <= scrolled.top, `${width}: the last control ends at ${scrolled.low}, the button starts at ${scrolled.top}`);
    await shot(page, `${width}-end`);
    if (await add.count()) {
      const to = page.evaluate(() => new Promise((done) => {
        let last = null;
        const step = () => { const p = document.querySelector('[data-testid="petal"]'); if (p) { const r = p.getBoundingClientRect(); last = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } else if (last) return done(last); requestAnimationFrame(step); };
        step(); setTimeout(() => done(last), 5000);
      }));
      await add.last().dispatchEvent("click");
      const landed = await to;
      assert.ok(landed, `${width}: a petal flew`);
      const now = await read(page);
      assert.ok(Math.abs(landed.x - now.tabs[2]) < 14 && landed.y > now.bar.top && landed.y < now.bar.bottom, `${width}: it landed at ${JSON.stringify(landed)}, the bag is at ${now.tabs[2]}`);
      await id(page, "tab-cart-count").getByText("١").waitFor();
    }
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("reduced motion puts it in place at once; the keyboard reaches each tab and shows where it is", async () => {
  const page = await phone(1280, 900, { reducedMotion: "reduce" });
  await page.goto(`${BASE}/s/${stores.sara}`);
  await id(page, "tab-home").waitFor();
  await settled(page);
  await id(page, "tab-home").focus();
  for (const key of ["sections", "cart", "orders", "account"]) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.testid), `tab-${key}`);
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), "none", "the focus is drawn");
  }
  await shot(page, "1280-focus");
  const filming = film(page, 400);
  await page.keyboard.press("Enter");
  const frames = await filming, places = new Set(frames.map((f) => Math.round(f.disc)));
  assert.ok(places.size <= 2, `it slid: ${[...places]}`);
  whole(frames.at(-1), "reduced", 4);
  await page.context().close();
});

test("glass follows a swipe and an interrupted return without covering the labels", async () => {
  const page = await phone(376, 770);
  await page.goto(BASE + "/s/" + stores.sara);
  await id(page, "tab-home").waitFor();
  await settled(page);
  const a = await id(page, "tab-home").boundingBox(), b = await id(page, "tab-account").boundingBox();
  await page.mouse.move(a.x+24, a.y+24);
  await page.mouse.down();
  await page.mouse.move(b.x+24, b.y+24, {steps: 6});
  await page.mouse.up();
  await page.waitForURL(/account/);
  const movie = film(page, 1150);
  await page.waitForTimeout(180);
  await id(page, "tab-sections").click();
  const frames = await movie;
  for (const f of frames) whole(f, "during swipe");
  await page.waitForURL(/sections/);
  await page.waitForFunction(() => {
    const mid = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
    return Math.abs(mid(document.querySelector("#dock .halo")) - mid(document.querySelector("[data-testid=tab-sections]"))) < .6;
  }, null, {timeout: 3500});
  whole(await read(page), "after interruption", 1);
  assert.ok(new Set(frames.map(f => Math.round(f.disc))).size > 2);
  assert.equal(await id(page, "tab-flower").locator("img").evaluate(img => img.naturalWidth), 192);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
