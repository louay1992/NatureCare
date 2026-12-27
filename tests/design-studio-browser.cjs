// Exercise the actual console entry and the migration on a fresh isolated database.
const { chromium } = require("playwright");
const { company, id } = require("./goals-fixture.cjs");
const assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  http = require("node:http");

(async () => {
  const root = path.resolve(__dirname, "..", "dist"),
    c = await company("arttest");
  const types = { js: "application/javascript", css: "text/css", svg: "image/svg+xml", ttf: "font/ttf", webp: "image/webp" };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://local");
      if (url.pathname === "/") {
        res.setHeader("Content-Type", "text/html");
        res.end(
          '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-design-studio.css"><main id="club" style="padding:20px"></main><dialog id="confirm"></dialog></html>',
        );
        return;
      }
      const f = path.join(root, url.pathname);
      res.setHeader("Content-Type", types[f.split(".").pop()] || "application/octet-stream");
      res.end(await fs.readFile(f));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    await c.marketer("Mira", id(20), id(120), "ليلى", "0900000401", c.teams.A, "sup");
    await c.raw("insert into public.subscription_owners(user_id) values($1)", [c.who("admin").uid]);
    browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined });
    const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, locale: "ar" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => { errors.push("a window of the browser: " + d.message()); void d.dismiss(); });
    page.setDefaultTimeout(7500);
    const calls = [];
    await page.exposeFunction("rpc", async (name, args) => {
      calls.push(name);
      if (name === "admin_marketer_programme") throw Error("canceling statement due to statement timeout");
      const call = (q, v) => c.call("admin", q, v);
      if (name === "admin_design_studio") return call("select admin_design_studio()");
      if (name === "admin_design_change")
        return call("select admin_design_change($1,$2,$3,$4,$5::jsonb,$6::uuid[])", [
          args.p_action,
          args.p_id,
          args.p_serial,
          args.p_revision,
          args.p_data ? JSON.stringify(args.p_data) : null,
          args.p_members ?? null,
        ]);
      if (name === "admin_club_members") return call("select admin_club_members($1)", [args.p_query]);
      return {};
    });
    await c.raw("insert into public.product_categories(id,name,position,active) values($1,'سيرومات البشرة',200,true)", [id(991)]);
    await c.raw("update public.products set category_id=$1,app_published=true where id=$2", [id(991), id(1)]);
    await c.raw("insert into public.product_media(product_id,kind,url,position) values($1,'image','https://example.org/test.png',0)", [
      id(1),
    ]);
    await page.route("https://example.org/test.png", (r) =>
      r.fulfill({
        path: path.join(__dirname, "../apps/marketer/assets/marketer-mark.png"),
        headers: { "access-control-allow-origin": "*" },
      }),
    );
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate(async () => {
      const { createClubCentre } = await import("/console-club-centre.js");
      const { createDialogs } = await import("/console-feedback.js");
      const centre = createClubCentre({
        ask: createDialogs().ask,
        backend: { rpc: window.rpc, read: async () => [] },
        section: "design-studio",
        verifyOwner: async () => true,
      });
      window.centre = centre;
      centre.mount(document.querySelector("#club"));
    });
    const button = (n) => page.getByRole("button", { name: n, exact: true });
    const title = page.locator('.ds [name="title"]');
    await title.waitFor();
    assert.deepEqual(calls, ["admin_design_studio"], "a direct studio visit only needs its own library");
    await page.setViewportSize({ width: 390, height: 844 });
    await title.fill("مسودة محفوظة في المحرر");
    const section = async (key) => {
      await page.locator(".club-nav-menu summary").click();
      await page.locator('.club-nav-menu [data-club-section="' + key + '"]').click();
    };
    await page.evaluate(() => window.centre.reload());
    assert.equal(await title.inputValue(), "مسودة محفوظة في المحرر", "background refresh keeps an unsaved template");
    await section("overview");
    await page.locator(".club-error").waitFor();
    assert.doesNotMatch(await page.locator(".club-error").innerText(), /statement timeout/);
    await section("design-studio");
    await title.waitFor();
    assert.equal(await title.inputValue(), "مسودة محفوظة في المحرر");
    assert.equal(await page.locator(".club-error").count(), 0);
    assert.equal(calls.filter(name => name === "admin_design_studio").length, 1);
    if (process.env.STUDIO_SHOTS) {
      await page.evaluate(async () => {
        await Promise.all(document.querySelector("[data-club-body]").getAnimations().map(a => a.finished));
        window.scrollTo(0, 0);
      });
      await page.screenshot({ path: path.join(process.env.STUDIO_SHOTS, "phone.png") });
    }
    await page.setViewportSize({ width: 1360, height: 960 });
    await title.fill("مجموعة الربيع");
    await page.locator('.ds [name="query"]').fill("ليلى");
    await page.locator(".ds [data-design=add]").first().click();
    await page.locator('.ds [name="rights"]').check();
    await page.locator('.ds canvas[data-ready="1"]').waitFor();
    await button("حفظ إصدار للمراجعة").click();
    await button("اعتماد للمجموعة").click();
    await button("تأكيد اعتماد الإصدار 1").click();
    await button("إيقاف النشر").waitFor();
    const view = () => c.call("Mira", "select marketer_design_studio()");
    assert.equal((await view())[0].spec.title, "مجموعة الربيع");
    if (process.env.STUDIO_SHOTS) await page.screenshot({ path: path.join(process.env.STUDIO_SHOTS, "admin.png"), fullPage: true });
    await title.fill("تعديل العنوان");
    await page.locator('.ds [name="rights"]').check();
    // The edit redraws the preview, and saving waits for it (commit() refuses until canvas[data-ready="1"]).
    await page.locator('.ds canvas[data-ready="1"]').waitFor();
    await button("حفظ إصدار للمراجعة").click();
    await button("اعتماد للمجموعة").waitFor();
    assert.equal((await view())[0].revision, 1);
    await page.locator('.ds [name="version"]').selectOption("1");
    await button("إيقاف النشر").click();
    await button("تأكيد إيقاف النشر").click();
    await button("اعتماد للمجموعة").waitFor();
    assert.deepEqual(await view(), []);
    // A template with unsaved changes is left only after the console's own question.
    await title.fill("عنوان لم يُحفظ");
    await page.locator('.ds [name="version"]').selectOption("1");
    const ask = page.locator("#confirm");
    await ask.getByRole("button", { name: "متابعة التعديل" }).click();
    assert.equal(await page.locator('.ds [name="version"]').inputValue(), "2");
    assert.equal(await title.inputValue(), "عنوان لم يُحفظ");
    await button("قالب جديد").click();
    await ask.getByRole("button", { name: "مغادرة" }).click();
    await title.fill("مكتبة جميع التصنيفات");
    const studio = page.locator(".ds");
    await studio.locator("[data-sample]").selectOption(id(991));
    for (const kind of ["offer", "bundle", "gift", "product"]) {
      await studio.locator("[data-kind]").selectOption(kind);
      await studio.locator('canvas[data-ready="1"][data-product="1"]').waitFor();
    }
    await studio.locator('[name="scope"]').selectOption("all");
    assert.equal(await studio.locator("[data-pilot]").isVisible(), false);
    await studio.locator('[name="rights"]').check();
    await studio.locator('canvas[data-ready="1"]').waitFor();
    await button("حفظ إصدار للمراجعة").click();
    await button("مراجعة النشر العام").click();
    assert.deepEqual(await view(), []);
    await button("تأكيد اعتماد الإصدار 1").click();
    assert.deepEqual(await view(), []);
    await studio.locator("[data-reviewed]").check();
    await button("تأكيد اعتماد الإصدار 1").click();
    await button("إيقاف النشر").waitFor();
    assert.equal((await c.call("sup", "select supervisor_design_studio()"))[0].spec.collection, "library");
    assert.equal((await view())[0].spec.collection, "library");
    for (const [width, height] of [
      [320, 692],
      [375, 810],
      [390, 844],
      [844, 390],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 390), true);
    // Open the studio while the general query is still pending. Its eventual
    // timeout must not replace the working form, blink the preview or steal focus.
    await page.evaluate(async () => {
      window.centre.destroy();
      const { createClubCentre } = await import("/console-club-centre.js");
      const centre = createClubCentre({
        section: "overview",
        backend: {
          read: async () => [],
          rpc: (name, args) => name === "admin_marketer_programme"
            ? new Promise((_, reject) => { window.failSummary = () => reject(Error("statement timeout")); })
            : window.rpc(name, args),
        },
      });
      centre.mount(document.querySelector("#club"));
    });
    await section("design-studio");
    await title.fill("قبل انتهاء المهلة");
    await page.evaluate(() => window.failSummary());
    await page.waitForFunction(() => document.activeElement?.name === "title");
    assert.equal(await title.inputValue(), "قبل انتهاء المهلة");
    assert.equal(await page.locator(".club-error").count(), 0);
    for (const [width, height] of [[320, 700], [412, 900], [844, 390], [768, 1024]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "editor fits " + width);
    }
    assert.deepEqual(errors, []);
    console.log("Studio: pilot, preview, publication, revision and withdrawal passed");
  } finally {
    await browser?.close();
    server.close();
    await c.db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
