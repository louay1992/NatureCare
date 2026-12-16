const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const token = "12341234-abcd-4321-9988-111111111111";
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-dev-shm-usage"],
  });
  try {
    for (const width of [320, 412]) {
      const page = await browser.newPage({
        viewport: { width, height: 750 },
        reducedMotion: width === 320 ? "reduce" : "no-preference",
      });
      page.setDefaultTimeout(5000);
      const errors = [],
        actions = [];
      page.on("pageerror", (e) => errors.push(e.message));
      let state = {
        amount: 5400,
        number: 38,
        phase: "offered",
        approval: "pending",
        revision: 2,
        due: "2026-12-16T13:00:00Z",
      };
      await page.route("**/*", async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.pathname === "/rest/v1/rpc/express_track") {
          const body = req.postDataJSON();
          if (body.p_token !== token) errors.push("Invalid token");
          actions.push(body.p_action);
          if (body.p_action === "rate") {
            state.rated = true;
            assert.equal(body.p_rating.captain, "5");
          } else if (body.p_action !== "read") {
            assert.equal(body.p_revision, 2);
            state.approval = body.p_action;
          }
          return route.fulfill({ json: state });
        }
        if (url.hostname !== "test.local" || url.href.includes(token)) {
          errors.push("Unexpected request");
          return route.abort();
        }
        if (url.pathname === "/admin")
          return route.fulfill({
            contentType: "text/html",
            body: '<html dir="rtl"><meta charset="utf-8"><link rel="stylesheet" href="/console-express.css"><body></body></html>',
          });
        if (url.pathname === "/order/config.js")
          return route.fulfill({
            contentType: "text/javascript",
            body: 'globalThis.DELIVERY_CONFIG={supabaseUrl:location.origin,supabaseAnonKey:"mock"}',
          });
        const file = url.pathname === "/" ? "/order/index.html" : url.pathname;
        if (
          !/^\/(order\/(index.html|flower.svg|page.(js|css))|console-(express.(js|css)|model.js))$/.test(
            file,
          )
        ) {
          errors.push(file);
          return route.abort();
        }
        return route.fulfill({ path: "dist" + file });
      });
      await page.goto("https://test.local/#" + token);
      await page.waitForSelector("#approve");
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      await page.click("#approve");
      await page.click("#cancel");
      assert.deepEqual(actions, ["read"]);
      const choice = width === 320 ? "confirmed" : "dispute";
      await page.click("[data-choice=" + choice + "]");
      await page.click("#submit");
      await page.waitForSelector("#decision");
      assert.deepEqual(actions, ["read", choice]);
      state = { ...state, phase: "completed", approval: "confirmed" };
      await page.click("#reload");
      for (const k of ["captain", "products", "seller"])
        await page.selectOption("[name=" + k + "]", "5");
      await page.click("#rating button");
      await page.waitForSelector("#rating", { state: "hidden" });
      assert.equal(actions.at(-1), "rate");
      await page.goto("https://test.local/admin");
      await page.evaluate(async () => {
        const m = await import("/console-express.js");
        m.expressPanel(
          {
            rpc: async (_, x) => {
              window.saved = x;
              return { orders: [], policies: {}, transport: false };
            },
          },
          { areas: [{ name: "المزة", id: "a", active: true }], captains: [] },
        );
      });
      await page.click("#ex-edit");
      await page.selectOption("#ex-area", "a");
      await page.waitForSelector("#ex-window");
      assert.match(await page.textContent("#ex-window"), /18:00/);
      await page.fill("input[name=reply]", "45");
      assert.ok(await page.isDisabled("button[type=submit]"));
      await page.fill("input[name=reply]", "12");
      await page.click("button[type=submit]");
      assert.equal(await page.evaluate(() => window.saved.p_data.reply), 12);
      assert.deepEqual(errors, []);
      await page.close();
      console.log("Verified customer and admin at " + width + "px");
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
