// The exported app and the console controller share a fresh database. Meta
// approvals, identities and receipts are synthetic. Optional Meta Connect
// coverage intercepts the Edge requests and authorization popup locally.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const { company, id } = require("../../../../tests/goals-fixture.cjs");
const { createPlusFixture } = require("./review-plus.cjs");
const { createMetaConnectFixture, runMetaConnectReview } = require("./review-ads-meta-connect.cjs");

const repo = path.resolve(__dirname, "../../../..");
const approvedLabel = "متجر ليلى للعناية";
const metaIdentity = "164000001";
const approvedBudget = 100000;
const spent = 82000;
const deliveredOrderProfit = 2;

async function createAdReview() {
  const market = await company("adsreview");
  const { db } = market;
  try {
    await market.marketer("member", id(400), id(401), "ليلى حسن", "0912345678", market.teams.A, "sup");
    await market.raw("insert into public.subscription_owners(user_id) values ($1)", [market.who("admin").uid]);
    await market.raw("update public.settings set value='ل.س' where key='currency'");
    await market.call("admin", "select public.earnings_admin_adjust($1,$2,'reward',150000,'رصيد فحص معزول')", [id(402), id(401)]);
  } catch (error) {
    await db.close();
    throw error;
  }

  // A single PGlite connection carries session claims. Serialize changing
  // identities and running RPCs so a background refresh cannot borrow a role.
  let tail = Promise.resolve();
  function rpc(role, name, args = {}) {
    const run = tail.then(async () => {
      if (name === "ads_admin_workspace" || name === "ads_member_workspace") {
        return market.call(role, name === "ads_admin_workspace" ? "select public.ads_admin_workspace()" : "select public.ads_member_workspace()");
      }
      if (name === "ads_admin_action" || name === "ads_member_action") {
        const sql = name === "ads_admin_action"
          ? "select public.ads_admin_action($1,$2::uuid,$3::jsonb,$4::uuid)"
          : "select public.ads_member_action($1,$2::uuid,$3::jsonb,$4::uuid)";
        return market.call(role, sql, [args.p_action, args.p_id ?? null, JSON.stringify(args.p_payload ?? {}), args.p_request_id ?? null]);
      }
      throw new Error("RPC outside isolated ads journey: " + name);
    });
    tail = run.catch(() => {});
    return run;
  }

  const plus = createPlusFixture();
  plus.mode = "ok";
  const metaConnect = createMetaConnectFixture(rpc, process.env.REVIEW_ADS_META_CONNECT === "1");
  let missQuoteResponseOnce = false;
  const quoteAttempts = [];
  return {
    rpc,
    metaConnect,
    quoteAttempts,
    loseNextQuoteResponse() { missQuoteResponseOnce = true; },
    async verifyDeliveredAttributedOrder(code, campaignId) {
      const order = await market.place("member", randomUUID(), [{ product_id: id(1), qty: 1, profit: deliveredOrderProfit }],
        { note: "استفسار من الإعلان " + code });
      const { order_no: orderNo } = (await market.raw("select order_no from public.orders where id=$1", [order]))[0];
      await market.deliver(order);
      await market.call("admin", "select public.ads_link_delivered_order($1,$2)", [campaignId, orderNo]);
      return orderNo;
    },
    async close() { await tail; await db.close(); },
    async route(r, u, respond) {
      if (await metaConnect.route(r, u, respond)) return true;
      const match = u.pathname.match(/\/rpc\/(ads_member_workspace|ads_member_action)$/);
      if (!match) return plus.route(r, u, respond);
      try {
        const args = r.request().postDataJSON() ?? {};
        const value = await rpc("member", match[1], args);
        if (args.p_action === "accept_quote") {
          quoteAttempts.push(args.p_request_id);
          if (missQuoteResponseOnce) {
            missQuoteResponseOnce = false;
            await respond({ code: "PGRST000", message: "The result did not reach the device" }, 503);
            return true;
          }
        }
        await respond(value);
      } catch (error) {
        await respond({ code: error.code ?? "P0001", message: error.message }, 400);
      }
      return true;
    },
  };
}

async function openConsole(context, fixture) {
  const page = await context.newPage();
  // newPage() inherits the member context's phone viewport.
  await page.setViewportSize({ width: Number(process.env.ADS_CONSOLE_WIDTH || 1200), height: Number(process.env.ADS_CONSOLE_HEIGHT || 900) });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.exposeFunction("adsSql", (name, args) => fixture.rpc("admin", name, args));
  await page.route("https://ads-console.test/**", route => {
    const resource = new URL(route.request().url()).pathname;
    if (resource === "/") {
      return route.fulfill({ contentType: "text/html", body: '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/console.css"><div id="host"></div></html>' });
    }
    const dist = path.join(repo, "dist");
    const filename = path.resolve(dist, "." + resource);
    if (!filename.startsWith(dist + path.sep) || !fs.existsSync(filename) || !fs.statSync(filename).isFile()) return route.abort();
    return route.fulfill({ path: filename });
  });
  await page.goto("https://ads-console.test/");
  await page.evaluate(async () => {
    const { createAdFunding } = await import("/console-ad-funding.js");
    window.adsConsole = createAdFunding({ backend: { rpc: window.adsSql }, setBusy() {} });
    window.adsConsole.mount(document.querySelector("#host"));
  });
  await page.locator(".ads-flower").first().evaluate(flower => flower.decode());
  return { page, errors };
}

async function runAdReview({ page, shot, fixture, out }) {
  const member = (name, args) => fixture.rpc("member", name, args);
  const admin = (action, data, campaignId) => fixture.rpc("admin", "ads_admin_action", {
    p_action: action, p_id: campaignId, p_payload: data, p_request_id: randomUUID(),
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const tab = name => page.getByRole("tab", { name, exact: true });
  const ui = name => page.getByTestId("ads-" + name);
  const adsTab = page.getByTestId("plus-nav-ads");
  const insideViewport = async (control, surface, name) => {
    await control.scrollIntoViewIfNeeded();
    const [bounds, viewport] = await Promise.all([
      control.boundingBox(),
      surface.evaluate(() => ({ width: innerWidth, height: innerHeight })),
    ]);
    assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 &&
      bounds.x + bounds.width <= viewport.width + 1 && bounds.y + bounds.height <= viewport.height + 1,
      `${name} must remain reachable without horizontal scrolling`);
  };
  const openPlus = async () => {
    await tab("حسابي").click();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
  };
  const openAds = async () => {
    await adsTab.click();
    await page.getByRole("heading", { name: "إعلاناتي", exact: true }).waitFor();
    await ui("home").waitFor();
    await ui("available").waitFor();
    assert.equal(await ui("entry").count(), 0, "the Ads tab opens the workspace directly");
    assert.equal(await button("إدارة الإعلانات").count(), 0, "opening ads requires no second tap");
  };
  const getWorkspace = () => member("ads_member_workspace");
  const waitForWorkspace = async (check) => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const value = await getWorkspace();
      if (check(value)) return value;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.fail("ad funding workspace never reached the expected state");
  };
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await tab("حسابي").click();
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
  }
  assert.equal((await getWorkspace()).enabled, false);
  const initialAvailability = page.waitForResponse(response => response.url().endsWith("/rpc/ads_member_workspace"));
  await openPlus();
  await initialAvailability;
  await adsTab.waitFor({ state: "hidden" });
  await ui("entry").waitFor({ state: "hidden" });
  await button("رجوع").click();
  await admin("update_settings", { enabled: true, min_budget: 10000, max_budget: 500000, max_duration_days: 14 });
  await openPlus();
  await adsTab.waitFor();
  assert.equal(await adsTab.getAttribute("aria-label"), "إعلاناتي");
  for (const [label, key] of [["أهدافي", "goals"], ["استثماري", "invest"], ["مكافآتي", "rewards"]]) {
    await tab(label).click();
    await page.getByTestId(`plus-tab-${key}`).waitFor();
    assert.equal(await ui("entry").count(), 0, `the ads entry stays out of ${label}`);
  }
  await shot("00-plus-with-direct-ads-tab");
  await tab("أهدافي").click();
  await page.getByTestId("plus-tab-goals").waitFor();
  await openAds();
  await button("رجوع").click();
  await page.getByTestId("plus-tab-goals").waitFor();
  assert.equal(await tab("أهدافي").getAttribute("aria-selected"), "true", "Back restores the selected non-default Plus tab");
  await openAds();
  for (const key of ["tab-home", "tab-pages", "tab-campaigns"]) {
    await insideViewport(ui(key), page, key);
  }
  for (const key of ["open-campaigns", "open-statement", "open-results", "open-help"]) {
    await ui(key).waitFor();
  }
  await shot("01-ads-home");
  if (fixture.metaConnect.available) {
    await runMetaConnectReview({ page, shot, fixture: fixture.metaConnect, getWorkspace });
    return;
  }
  await ui("tab-pages").click();
  assert.equal(await ui("meta-open-pages").count(), 0, "unconfigured Meta Connect leaves the manual page route available");
  await ui("add-page").click();
  await ui("platform-facebook").click();
  await shot("02-ads-page-sheet");
  await ui("page-url").fill("https://www.facebook.com/layla.care.example");
  await ui("page-label").fill(approvedLabel);
  await ui("page-request").click();
  const delegated = (await waitForWorkspace(w => w.pages?.length)).pages[0];
  assert.equal(delegated.status, "pending");

  const console = await openConsole(page.context(), fixture);
  const consolePage = console.page;
  try {
    await consolePage.locator("[data-ads-tab=pages]").click();
    await consolePage.locator(`[data-ads-action=page][data-ads-id="${delegated.id}"]`).click();
    const closeDetails = () => consolePage.locator("dialog[data-ads-dialog][open] [data-ads-action=close]").click();
    const perform = async (action, fields) => {
      await consolePage.locator(`[data-ads-action=${action}]`).click();
      const form = consolePage.locator("dialog[data-ads-dialog][open] form[data-ads-command]");
      for (const [name, value] of Object.entries(fields)) {
        const field = form.locator(`[name="${name}"]`);
        if (await field.count()) await field.fill(String(value));
      }
      const submit = form.locator('button[type="submit"]');
      await insideViewport(submit, consolePage, action);
      await submit.click();
      await form.waitFor({ state: "hidden" });
    };
    await perform("page_awaiting_meta", { note: "طلب شريك اصطناعي لاختبار الواجهة" });
    await closeDetails();
    await page.bringToFront();
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await openPlus();
    await openAds();
    await ui("tab-pages").click();
    await ui(`page-confirm-${delegated.id}`).click();
    await waitForWorkspace(w => w.pages[0]?.status === "verification");
    await consolePage.bringToFront();
    await consolePage.evaluate(() => window.adsConsole.reload());
    await consolePage.locator(`[data-ads-action=page][data-ads-id="${delegated.id}"]`).click();
    await perform("page_verify", { meta_page_id: metaIdentity, label: approvedLabel, note: "ظهرت هوية صفحة الاختبار في معاينة المشغّل" });
    assert.equal((await getWorkspace()).pages[0].status, "verified");
    // Save visual evidence of the console mounted with the real confirmed identity.
    await consolePage.screenshot({ path: path.join(out, "02-ads-console-pages.png"), fullPage: true });
    await closeDetails();

    await page.bringToFront();
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await openPlus();
    await openAds();
    await ui("create").click();
    await ui("mode-quick").click();
    await ui(`identity-${delegated.id}`).click();
    await shot("02-ads-composer-identity");
    await ui("title").fill("عرض سيروم العناية");
    await ui("creative-url").fill("https://www.facebook.com/layla.care.example/posts/95111");
    await ui("next").click();
    await ui("region").fill("دمشق");
    await ui("destination").fill("https://m.me/layla.care.example");
    await ui("next").click();
    await ui("budget").fill(String(approvedBudget));
    await ui("duration").fill("3");
    await insideViewport(ui("submit"), page, "composer submit with a focused field");
    await shot("02-ads-composer-budget");
    await ui("save").click();
    await waitForWorkspace(w => w.campaigns.some(c => c.status === "draft"));
    await ui("details").waitFor();
    await ui("submit").click();
    const campaign = (await waitForWorkspace(w => w.campaigns.some(c => c.status === "submitted"))).campaigns[0];
    assert.equal(campaign.page_label, approvedLabel);
    await ui("details").waitFor();
    await shot("03-ads-member-submitted");
    assert.equal(await page.getByText("تعذّر عرض هذه الصفحة", { exact: true }).count(), 0);

    await consolePage.evaluate(() => window.adsConsole.reload());
    await consolePage.locator("[data-ads-tab=campaigns]").click();
    await consolePage.locator(`[data-ads-action=campaign][data-ads-id="${campaign.id}"]`).click();
    await perform("quote", {
      media_budget: approvedBudget, fee: 0, tax: 0, currency: "SYP", fx_rate: 1,
      expires_at: new Date(Date.now() + 86400000).toISOString().slice(0, 16), note: "عرض اختبار يطابق هوية المسوّقة",
    });

    await page.bringToFront();
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await openPlus();
    await openAds();
    await ui("tab-campaigns").click();
    await ui(`campaign-${campaign.id}`).click();
    fixture.loseNextQuoteResponse();
    await ui("accept-quote").click();
    const fullViewport = page.viewportSize();
    if (fullViewport) await page.setViewportSize({ width: fullViewport.width, height: 420 });
    await insideViewport(ui("accept-review"), page, "wallet confirmation with a constrained viewport");
    await ui("accept-review").click();
    const funded = await waitForWorkspace(w => w.wallet.reserved === approvedBudget);
    await page.getByText("تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.").first().waitFor();
    await ui("accept-review").click();
    await ui("accept-review").waitFor({ state: "hidden" });
    if (fullViewport) await page.setViewportSize(fullViewport);
    assert.equal(fixture.quoteAttempts.length, 2);
    assert.equal(new Set(fixture.quoteAttempts).size, 1, "the recovered acceptance reuses its request id");
    assert.equal(funded.wallet.available, 50000);
    await ui("details").waitFor();
    await shot("04-ads-member-held");
    assert.equal(await page.getByText("تعذّر عرض هذه الصفحة", { exact: true }).count(), 0);

    // Meta itself is represented by observations recorded by authorized roles.
    // These are actual RPC calls against the ledger, with no live advertising.
    const note = "إثبات معزول لحملة الاختبار";
    const evidence = "https://business.facebook.com/adsmanager/manage/campaigns";
    await admin("meta_review", {
      meta_campaign_id: "770000001", meta_identity_id: metaIdentity, note, evidence_url: evidence,
    }, campaign.id);
    await admin("activate", { note, evidence_url: evidence }, campaign.id);
    const tracking = (await getWorkspace()).campaigns[0].tracking_code;
    assert.ok(tracking);
    await fixture.verifyDeliveredAttributedOrder(tracking, campaign.id);
    await admin("report", { spent, impressions: 2700, clicks: 75, messages: 23, note, evidence_url: evidence }, campaign.id);
    await admin("stop_confirm", { note, evidence_url: evidence }, campaign.id);
    await admin("settle", { spent, fee: 0, tax: 0, note, evidence_url: evidence }, campaign.id);
    const settled = await getWorkspace();
    assert.equal(settled.wallet.available, 150000 + deliveredOrderProfit - spent);
    assert.equal(settled.wallet.reserved, 0);
    assert.equal(settled.campaigns[0].receipt.released, 18000);
    assert.equal(settled.campaigns[0].delivered_orders, 1);
    assert.equal(settled.campaigns[0].cost_per_delivered_order, spent);
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await openPlus();
    await openAds();
    await ui("tab-campaigns").click();
    await ui(`campaign-${campaign.id}`).click();
    await ui("receipt").scrollIntoViewIfNeeded();
    await shot("05-ads-member-settled");
    const download = page.waitForEvent("download");
    await button("نزّلي الإيصال").click();
    const receiptFile = await download;
    assert.equal(receiptFile.suggestedFilename(), `NatureCare-Ads-${campaign.id.slice(0, 8)}.txt`);
    const exportedReceipt = fs.readFileSync(await receiptFile.path(), "utf8");
    assert.match(exportedReceipt, /82,000/);
    assert.match(exportedReceipt, /18,000/);
    await button("رجوع").click();
    await ui("tab-home").click();
    for (const [target, title] of [["results", "النتائج"], ["statement", "كشف التمويل"], ["help", "المساعدة"]]) {
      await ui(`open-${target}`).click();
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      await button("رجوع").click();
      await ui("home").waitFor();
    }
    await admin("update_settings", { enabled: false });
    await button("رجوع").click();
    await adsTab.waitFor();
    assert.equal(await ui("home").count(), 0, "closing Ads removes its previous workspace before reopening");
    await openAds();
    await ui("home").waitFor();
    assert.equal(await ui("create").count(), 0, "existing campaigns stay available with new requests switched off");
    assert.deepEqual(console.errors, [], "the console emits no browser runtime errors");
  } finally {
    await consolePage.close();
  }
}

module.exports = { createAdReview, runAdReview };
