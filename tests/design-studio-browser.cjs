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
          '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-design-studio.css"><main id="club" style="padding:20px"></main></html>',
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
    page.setDefaultTimeout(7500);
    await page.exposeFunction("rpc", async (name, args) => {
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
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate(async () => {
      const { createClubCentre } = await import("/console-club-centre.js");
      const centre = createClubCentre({
        backend: { rpc: window.rpc, read: async () => [] },
        section: "design-studio",
        verifyOwner: async () => true,
      });
      centre.mount(document.querySelector("#club"));
    });
    const button = (n) => page.getByRole("button", { name: n, exact: true });
    const title = page.locator('.ds [name="title"]');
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
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 390), true);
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
