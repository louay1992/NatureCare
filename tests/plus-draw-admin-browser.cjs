// Exercises the real Plus admin module and its club host against a local owner fixture.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const root = require("node:path").resolve(__dirname, "..");
const fs = require("node:fs/promises");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", (e) => {
        errors.push(e.message);
      });
      await page.route("**/*", async (r) => {
        const url = new URL(r.request().url());
        if (url.origin !== "https://localhost") return r.abort();
        const f = url.pathname;
        if (f === "/")
          return r.fulfill({
            contentType: "text/html",
            body: '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><link rel="stylesheet" href="/console.css"><div id="club"></div></html>',
          });
        const type = {
          js: "application/javascript",
          css: "text/css",
          ttf: "font/ttf",
          woff2: "font/woff2",
          svg: "image/svg+xml",
        }[f.split(".").at(-1)];
        try {
          const body = await fs.readFile(root + f);
          return r.fulfill({ body, contentType: type });
        } catch {
          return r.fulfill({ status: 404 });
        }
      });
      await page.goto("https://localhost/");
      await page.evaluate(async () => {
        const { createClubCentre } = await import("/console-club-centre.js");
        window.calls = [];
        window.challenge = 0;
        const time = (d) => new Date(Date.now() + d * 864e5).toISOString();
        const st = (window.st = {
          id: null,
          active: false,
          phase: null,
          cfg: null,
          now: time(0),
          rounds: [],
          count: 0,
          total: 0,
          waiting: 0,
          people: 0,
          excluded: 0,
          result: [],
          tickets: [],
          activities: { wheel: "w", wheelVisible: true, month: "m", monthVisible: true },
        });
        const backend = {
          rpc: async (name, args) => {
            if (name === "admin_reward_wheels" || name === "admin_monthly_activities")
              return [
                {
                  state: "active",
                  id: name === "admin_reward_wheels" ? "w" : "m",
                  title: "نشاط",
                  starts_at: time(-1),
                  ends_at: time(1),
                },
              ];
            if (name !== "admin_plus_draw") throw Error("wrong RPC " + name);
            if (window.away) throw new TypeError("Failed to fetch");
            await window.hold;
            window.calls.push([name, args]);
            if (args.p_action === "create") {
              st.id = "draft1";
              st.cfg = args.p_data.cfg;
              st.phase = "draft";
              st.rounds = [{ id: "draft1", name: st.cfg.name, phase: "draft" }];
            }
            if (args.p_action === "visibility")
              st.activities[args.p_data.activity + "Visible"] = args.p_data.visible;
            if (args.p_action === "publish") st.phase = "scheduled";
            return structuredClone(st);
          },
        };
        const club = createClubCentre({
          backend,
          notify: (text) => (window.said = text),
          section: "plus-draw",
          data: () => ({ products: [{ id: "id1", price: 340, name: "منتج" }] }),
          canManageRewardWheels: () => true,
          verifyOwner: async () => {
            window.challenge++;
            return true;
          },
        });
        club.mount(document.querySelector("#club"));
        window.club = club;
      });
      const button = (act) =>
        page
          .locator('[data-draw-op="' + act + '"]')
          .last()
          .click();
      const da = (act) =>
        page
          .locator('[data-da="' + act + '"]')
          .first()
          .click();
      const input = (key, val) => page.locator('[data-f="' + key + '"]').fill(val);
      await page.locator("[data-draw-op=new]").first().waitFor();
      // The bar is drawn again after each press, and the keyboard keeps its place on it.
      for (const act of ["monitor", "new", "home", "refresh"]) {
        await page.locator('nav [data-draw-op="' + act + '"]').focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(200);
        assert.equal(
          await page.evaluate(() => document.querySelector("[data-draw-host] section").shadowRoot.activeElement?.dataset.drawOp),
          act,
          "the keyboard keeps its place after " + act,
        );
      }
      const confirm = () => page.locator("[data-answer=yes]").last().click();
      await button("toggle-wheel");
      await confirm();
      await page.locator("[data-draw-op=toggle-wheel][aria-checked=false]").waitFor();
      assert.deepEqual(await page.evaluate(() => window.calls.find(([, a]) => a.p_action === "visibility")[1]), {
        p_action: "visibility",
        p_campaign: "w",
        p_data: { activity: "wheel", visible: false },
      });
      await button("new");
      await da("stage1");
      await page.locator("#daError").waitFor();
      await da("reset");
      assert.equal(await page.locator("[data-da=cancel]").textContent(), "رجوع", "a button that only closes is «رجوع»");
      await da("cancel");
      await input("name", "هديّة <img>");
      await input("min", "٥٠٠");
      assert.equal(await page.evaluate(() => window.club.draft), true, "closing the page asks about the round being written");
      for (const [i, t] of ["start", "end", "close", "draw", "show"].entries())
        await input(t, "2027-05-01T1" + i + ":00");
      await da("stage1");
      await input("prize.0.name", "هاتف جديد");
      await input("prize.0.cost", "15000");
      await da("stage2");
      // One kind of digits and of time, as everywhere in the console, and one first title on the page.
      const said = await page.evaluate(() => document.querySelector("[data-draw-host] section").shadowRoot.querySelector("main").innerText);
      assert.doesNotMatch(said, /[٠-٩]/);
      assert.match(said, /1 أيار 2027، 10:00/);
      assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
      // The way out of a question is «رجوع», and it leaves the round as it was.
      await da("reset");
      await page.locator("[data-da=resetYes]").waitFor();
      await page.getByRole("button", { name: "رجوع", exact: true }).click();
      assert.equal(await page.locator("[data-da=resetYes]").count(), 0);
      await da("start");
      await confirm();
      await page.locator("[data-draw-op=publish]").waitFor();
      assert.equal(await page.evaluate(() => window.st.cfg.min), 500);
      assert.equal(await page.evaluate(() => window.st.cfg.start), "2027-05-01T07:00:00.000Z");
      assert.equal(await page.evaluate(() => window.challenge), 1);
      assert.equal(await page.evaluate(() => window.st.phase), "draft");
      // A failure is said in Arabic, and a save without an answer is not called a failure.
      await page.evaluate(() => { window.away = true; window.said = ""; });
      await button("publish");
      await confirm();
      await page.waitForFunction(() => window.said);
      assert.match(await page.evaluate(() => window.said), /لم يصل جواب الخادم/);
      await page.evaluate(() => { window.away = false; window.hold = new Promise((done) => (window.release = done)); });
      await button("publish");
      await confirm();
      assert.equal(await page.locator("[data-draw-op=publish][aria-busy=true]").textContent(), "جارٍ النشر…", "the button says what it is doing");
      await page.evaluate(() => window.release());
      await page.locator("[data-draw-op=pause]").waitFor();
      assert.equal(await page.evaluate(() => window.challenge), 3);
      assert.equal(await page.evaluate(() => window.st.phase), "scheduled");
      // «نسخ القالب» asks before it takes the place of a round that is being written.
      await button("new");
      await input("name", "قرعة ثانية");
      await button("monitor");
      await button("copy");
      assert.equal(await page.locator("[data-club-confirm][open]").count(), 1, "the question comes before the copy");
      await page.locator("[data-answer=no]").last().click();
      await button("new");
      assert.equal(await page.locator('[data-f="name"]').inputValue(), "قرعة ثانية", "a no keeps what was written");
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
      console.log(
        "Plus admin: activity visibility, validation, Damascus time, draft and separate owner-approved publication passed at",
        width,
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
