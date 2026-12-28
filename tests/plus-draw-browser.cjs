// Run with node tests/plus-draw-browser.cjs. No remote requests or live prizes.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const { drawMarkup, mountDraw } = await import("../apps/marketer/src/live/plus/unified/drawDocument.js");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    await page.route("**/*", (route) => route.abort());
    await page.setContent("<style>body{margin:0}</style><main></main>");
    await page.addScriptTag({ content: "window.mountDraw=" + mountDraw.toString() });
    await page.evaluate((markup) => {
      const shadow = document.querySelector("main").attachShadow({ mode: "open" });
      shadow.innerHTML = markup;
      const scope = {
        querySelector: shadow.querySelector.bind(shadow),
        querySelectorAll: shadow.querySelectorAll.bind(shadow),
        getElementById: shadow.getElementById.bind(shadow),
        createElementNS: document.createElementNS.bind(document),
        addEventListener: document.addEventListener.bind(document),
        removeEventListener: document.removeEventListener.bind(document),
        get hidden() {
          return document.hidden;
        },
      };
      const date = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
      const state = (window.state = {
        id: "draw",
        active: true,
        phase: "open",
        now: date(0),
        tickets: [1, 2, 3].map((id) => ({ uid: "t" + id, code: "NC-" + id, id, amount: 600, deposited: false })),
        count: 0,
        waiting: 3,
        total: 0,
        people: 0,
        result: [],
        rounds: [{ id: "draw", name: "السحب", phase: "open" }],
        cfg: {
          name: "قرعة المبيعات",
          start: date(-120),
          end: date(60),
          close: date(75),
          draw: date(90),
          show: date(95),
          rule: "order",
          min: 500,
          prizes: [{ type: "gift", name: "هاتف", grand: true, count: 1, amount: 0, image: "" }],
        },
        played: false,
        watchAt: 0,
        eligibleSales: 1800,
        weightedSales: 1800,
      });
      window.calls = [];
      window.draw = window.mountDraw({}, scope, {
        drawRequest: async (action, payload) => {
          window.calls.push([action, payload]);
          if (action === "deposit") {
            if (window.calls.length === 1) throw Error("offline");
            for (const t of state.tickets) {
              if (payload.all || payload.uid === t.uid) t.deposited = true;
            }
            state.waiting = state.tickets.filter((t) => !t.deposited).length;
            state.count = 3 - state.waiting;
          }
          if (action === "claim") state.result[0].stage = "requested";
          if (action === "replay") state.played = payload.played;
          return structuredClone(state);
        },
        endDraw() {},
        sound() {
          throw Error("muted");
        },
      });
      window.draw.open(structuredClone(state), true, true, true);
    }, drawMarkup);
    const click = (key) =>
      page
        .locator('[data-act="' + key + '"]')
        .first()
        .click();
    const inside = () => page.locator("#inside").textContent();
    for (const width of [320, 375, 720]) {
      await page.setViewportSize({ width, height: 812 });
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    }
    assert.ok(!(await page.locator("#promo").innerText()).includes("١٬٨٠٠"));
    await click("info");
    await click("close");
    await page.locator("#coupon").click();
    assert.equal(await inside(), "٠", "a rejected request never displays a deposit");
    await click("put");
    assert.equal(await inside(), "١");
    await click("all");
    assert.equal(await inside(), "٣");
    assert.deepEqual(await page.evaluate(() => window.calls.at(-1)[1].uids), ["t2", "t3"]);
    await page.evaluate(() => {
      window.state.result = [
        { index: 0, code: "NC-1", uid: "t1", fullName: "<span>اسم</span>", mine: true, stage: "pending" },
      ];
      window.state.phase = "away";
      window.draw.leave();
      window.draw.open(structuredClone(window.state), true, true, true);
    });
    await click("enter");
    assert.equal(await page.locator(".draw-name").first().innerText(), "<span>اسم</span>");
    await click("claim");
    await click("confirmClaim");
    assert.equal(await page.evaluate(() => window.calls.some(([k]) => k === "claim")), false);
    await page.locator("#recipient").fill("مشاركة الاختبار");
    await page.locator("#phone").fill("٠٩٠٠٠٠٠٠٠١");
    await page.locator("#address").fill("عنوان الاختبار");
    await click("confirmClaim");
    await click("close");
    await click("results");
    await click("close");
    assert.deepEqual(await page.evaluate(() => window.calls.map(([k]) => k)), [
      "deposit",
      "deposit",
      "deposit",
      "replay",
      "claim",
    ]);
    await page.evaluate(() => {
      window.draw.leave();
      window.state.played = false;
      window.draw.open({ ...structuredClone(window.state), phase: "held", result: [] }, true, true, true);
      window.draw.refresh(structuredClone(window.state));
      window.draw.refresh(structuredClone(window.state));
    });
    assert.equal(await page.locator('[data-act="enter"]').count(), 0, "live reveal needs no replay tap");
    assert.equal(await page.evaluate(() => window.calls.filter(([k]) => k === "replay").length), 2);
    await page.evaluate(() => window.draw.leave());
    assert.deepEqual(errors, []);
    console.log(
      "Plus draw browser: widths, offline rollback, single and group deposits, reduced replay, escaping and guarded gift claim passed.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
