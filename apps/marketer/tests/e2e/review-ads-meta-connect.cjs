// Facebook and Instagram connection, reviewed in the browser (REVIEW_ADS=1 REVIEW_ADS_META_CONNECT=1). On a phone the
// consent opens inside the official Facebook app; here a stand-in for that app (window.__naturecareMetaLoginReview)
// returns the answer the test chooses, and the ads-meta-connect function is replaced by a fixture that follows its
// contract: an attempt bound to the draft, one verification per attempt, a Page saved with its linked Instagram account
// from one confirmation, and repeated saves that never add a channel twice. Pages are created through the real member
// and admin actions of the isolated database. Nothing here reaches Meta.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const functionPath = "/functions/v1/ads-meta-connect";
const token = "EAAReview" + "x".repeat(48);
const permissions = ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"];
const shop = { key: "facebook:164000001", platform: "facebook", name: "متجر ليلى للعناية", pictureUrl: "https://img.test/meta-page.svg" };
const linked = { key: "instagram:178414000000001", platform: "instagram", name: "layla.care", pictureUrl: "https://img.test/meta-ig.svg", pageKey: shop.key };
const plain = { key: "facebook:164000003", platform: "facebook", name: "صفحة ليلى الثانية للعروض والتخفيضات الموسمية الطويلة" };
const plainLinked = { key: "instagram:178414000000003", platform: "instagram", name: "layla.offers", pageKey: plain.key };
// Page and account pictures as Meta would return them (drawn here, so the review shows real avatars, not placeholders).
const pictures = {
  "https://img.test/meta-page.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#f3e7d3"/>'
    + '<rect x="27" y="30" width="26" height="32" rx="6" fill="#c9a46a"/><rect x="30" y="22" width="20" height="10" rx="3" fill="#7a5a32"/>'
    + '<path d="M40 38c-6 4-7 12-2 17 6-3 8-11 2-17z" fill="#2f6b4a"/></svg>',
  "https://img.test/meta-ig.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#dfe9df"/>'
    + '<circle cx="40" cy="40" r="20" fill="#f6efe2"/><path d="M40 24c5 7 5 14 0 18-5-4-5-11 0-18zM24 40c7-5 14-5 18 0-4 5-11 5-18 0zM56 40c-7 5-14 5-18 0 4-5 11-5 18 0zM40 56c-5-7-5-14 0-18 5 4 5 11 0 18z" fill="#3d7a55"/>'
    + '<circle cx="40" cy="40" r="4" fill="#c99a3d"/></svg>',
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The stand-in for the Facebook app: the test resolves each consent itself.
const bridge = () => {
  window.__naturecareMetaLoginReview = {
    facebookAppInstalled: () => window.__metaReviewInstalled !== false,
    login: (appId, clientToken, permissions) => new Promise((resolve) => { window.__metaReviewLogin = { appId, clientToken, permissions, resolve }; }),
  };
};

function createMetaConnectFixture(rpc, available) {
  const attempts = new Map();
  const connected = new Map();
  const starts = [];
  const cancelled = [];
  let next = [shop];
  let failNext = false;
  const pageAction = (role, p_action, p_id, p_payload) => rpc(role, `ads_${role}_action`, { p_action, p_id, p_payload, p_request_id: randomUUID() });

  // Like ads_meta_attach: the same Meta identity is found again, never added twice.
  async function attach(asset) {
    if (connected.has(asset.key)) return connected.get(asset.key);
    const [, metaId] = asset.key.split(":");
    const domain = asset.platform === "facebook" ? "www.facebook.com" : "www.instagram.com";
    const { selected_id: pageId } = await pageAction("member", "request_page", null, {
      label: asset.name, platform: asset.platform, url: `https://${domain}/${asset.platform === "facebook" ? metaId : asset.name}`,
    });
    // NatureCare's ad account may advertise with the Page; the Instagram account still waits for that permission.
    let status = "pending";
    if (asset.platform === "facebook") {
      await pageAction("admin", "page_awaiting_meta", pageId, { note: "تفويض معزول" });
      await pageAction("admin", "page_verify", pageId, { note: "هوية معزولة", meta_page_id: metaId, label: asset.name });
      status = "verified";
    }
    const row = { key: asset.key, pageId, status };
    connected.set(asset.key, row);
    return row;
  }

  return {
    available, starts, cancelled, connected,
    offer(assets) { next = assets; },
    failNextFinish() { failNext = true; },
    markReady(attemptId, assets) { const attempt = attempts.get(attemptId); attempt.status = "ready"; attempt.assets = assets; },
    async route(route, url, respond) {
      if (url.pathname !== functionPath) return false;
      const request = route.request();
      assert.equal(request.method(), "POST");
      const body = request.postDataJSON() ?? {};
      const { action, attemptId } = body;
      if (action === "availability") return respond({ available, app: available }), true;
      assert.ok(available, "the connection runs only where the server offers it");
      if (action === "start") {
        assert.equal(body.surface, "meta_app", "the app never asks for a browser sign-in");
        assert.ok(body.draftId === undefined || uuid.test(body.draftId));
        const id = randomUUID();
        attempts.set(id, { status: "pending", assets: [], draftId: body.draftId ?? null, verified: 0 });
        starts.push({ id, draftId: body.draftId ?? null });
        await respond({ attemptId: id, appId: "1234567890", clientToken: "0123456789abcdef0123456789abcdef", permissions });
        return true;
      }
      const attempt = attempts.get(attemptId);
      assert.ok(attempt, "every call uses a server-issued attempt");
      if (action === "cancel") {
        if (attempt.status === "pending" || attempt.status === "ready") attempt.status = "cancelled";
        cancelled.push(attemptId);
        await respond({ cancelled: true });
      } else if (action === "app_finish") {
        if (attempt.status !== "pending") {
          await respond({ status: attempt.status, assets: attempt.status === "ready" ? attempt.assets : [] });
        } else if (body.result === "cancelled") {
          attempt.status = "cancelled";
          await respond({ status: "cancelled", assets: [] });
        } else {
          assert.equal(body.result, "token");
          assert.equal(body.accessToken, token, "the Facebook app's token reaches the server once, unchanged");
          attempt.verified++;
          if (failNext) {
            failNext = false;
            attempt.status = "failed";
            await respond({ status: "failed", assets: [], error: "ما قدرنا نتأكد من موافقة فيسبوك. أعيدي الربط من تطبيق فيسبوك." });
          } else {
            attempt.status = "ready";
            attempt.assets = next;
            await respond({ status: "ready", assets: next });
          }
        }
      } else if (action === "status") {
        await respond({ status: attempt.status, assets: attempt.status === "ready" ? attempt.assets : [] });
      } else {
        assert.equal(action, "connect");
        assert.equal(attempt.status, "ready", "saving needs a verified consent");
        const keys = body.keys;
        assert.ok(Array.isArray(keys) && keys.length >= 1 && keys.length <= 2);
        if (keys.length === 2) {
          assert.ok(keys[0].startsWith("facebook:") && keys[1].startsWith("instagram:"));
          assert.equal(attempt.assets.find((asset) => asset.key === keys[1])?.pageKey, keys[0], "a pair is a Page and its own Instagram account");
        }
        const pages = [];
        for (const key of keys) {
          const asset = attempt.assets.find((candidate) => candidate.key === key);
          assert.ok(asset, "only a returned channel is saved");
          pages.push(await attach(asset));
        }
        await respond({ pages });
      }
      return true;
    },
  };
}

async function runMetaConnectReview({ page, shot, fixture, getWorkspace, openPlus, openAds }) {
  const ui = (name) => page.getByTestId(`ads-${name}`);
  for (const [url, body] of Object.entries(pictures)) await page.route(url, (route) => route.fulfill({ body, contentType: "image/svg+xml" }));
  const sheetClose = () => page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
  const reopen = async () => {
    await page.reload();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    await openPlus();
    await openAds();
  };
  await page.addInitScript(bridge);
  await reopen();

  async function consent(answer) {
    const opened = await page.waitForFunction(() => window.__metaReviewLogin && {
      appId: window.__metaReviewLogin.appId, permissions: window.__metaReviewLogin.permissions });
    const request = await opened.jsonValue();
    assert.equal(request.appId, "1234567890");
    assert.deepEqual(request.permissions, permissions, "the app asks Meta for exactly what the server allows");
    await page.evaluate((value) => { const login = window.__metaReviewLogin; window.__metaReviewLogin = null; login.resolve(value); }, answer);
  }
  const success = { status: "success", accessToken: token, userId: "10001", granted: permissions, declined: [] };

  // 1. From «صفحاتي»: one consent, a Page with its Instagram account, one confirmation.
  await ui("tab-pages").click();
  await ui("connect-facebook").click();
  await ui("connect-sheet-facebook").waitFor();
  await ui("connect-begin").waitFor();
  await shot("02-meta-intro");
  const windows = page.context().pages().length;
  fixture.offer([shop, linked, plain]);
  await ui("connect-begin").click();
  await ui("connect-stop").waitFor();
  await page.getByText("وافقي من تطبيق فيسبوك", { exact: true }).waitFor();
  assert.equal(fixture.starts.at(-1).draftId, null, "from «صفحاتي» the attempt has no draft");
  await shot("03-meta-consent-waiting");
  assert.equal(page.context().pages().length, windows, "no browser window or tab opens");
  await consent(success);
  await ui(`connect-page-${shop.key}`).waitFor();
  assert.ok(await ui("connect-save").isDisabled(), "two Pages need her choice before saving");
  await ui(`connect-page-${shop.key}`).click();
  assert.equal(await ui("connect-save").innerText(), "احفظي الصفحة وإنستغرام");
  await shot("04-meta-choose-pair");
  await ui("connect-save").click();
  await ui("connect-saved").waitFor();
  assert.deepEqual([...fixture.connected.keys()], [shop.key, linked.key], "one confirmation saved the Page and its Instagram account");
  await page.getByText("متصل · جاهزة للإعلان", { exact: true }).waitFor();
  await page.getByText("متصل · بانتظار صلاحية الإعلان", { exact: true }).waitFor();
  await shot("05-meta-saved-pair");
  await ui("connect-finish").click();
  await ui("connect-sheet-facebook").waitFor({ state: "hidden" });
  await ui("tab-pages").waitFor();
  assert.equal((await getWorkspace()).pages.length, 2);

  // 2. Connecting again (a repeated consent and save) never duplicates a channel.
  await ui("connect-instagram").click();
  await ui("connect-begin").click();
  await consent(success);
  await ui(`connect-page-${shop.key}`).click();
  await ui("connect-save").click();
  await ui("connect-saved").waitFor();
  await ui("connect-finish").click();
  assert.equal((await getWorkspace()).pages.length, 2, "the same Page and Instagram account are found again, not added");

  // 3. From the wizard: the draft is saved first and the attempt is bound to it; cancelling returns to the same draft.
  await ui("tab-home").click();
  await ui("create").click();
  const title = "عرض الشتاء من الربط";
  await ui("title").fill(title);
  await ui("wizard-facebook").click();
  await ui(`identity-${fixture.connected.get(shop.key).pageId}`).click();
  await ui("wizard-instagram").click();
  await ui("wizard-connect-instagram").click();
  await ui("connect-sheet-instagram").waitFor();
  await page.getByText("إنستغرام بيمرّ من صفحتكِ", { exact: true }).waitFor();
  await shot("06-meta-instagram-intro");
  const starting = fixture.starts.length;
  await ui("connect-begin").click();
  await page.waitForFunction(() => !!window.__metaReviewLogin);
  assert.equal(fixture.starts.length, starting + 1);
  const draftId = fixture.starts.at(-1).draftId;
  assert.match(draftId ?? "", uuid, "the attempt from the wizard is bound to the saved draft");
  assert.ok((await getWorkspace()).campaigns.some((campaign) => campaign.id === draftId && campaign.title === title));
  await consent({ status: "cancelled" });
  await page.getByText("ألغيتِ الموافقة", { exact: true }).waitFor();
  await ui("connect-retry").waitFor();
  await shot("07-meta-cancelled");
  await sheetClose();
  await ui("connect-sheet-instagram").waitFor({ state: "hidden" });
  assert.equal(await ui("title").inputValue(), title, "cancelling returns to the same draft and step");

  // 4. A Page without Instagram is saved alone, with the way to link Instagram and «تحقّقي من الربط» from the same Page.
  await ui("wizard-facebook").click();
  await ui("wizard-connect-facebook").click();
  fixture.offer([plain]);
  await ui("connect-begin").click();
  await consent(success);
  await ui(`connect-page-${plain.key}`).waitFor();
  assert.equal(await ui("connect-save").isDisabled(), false, "the only Page offered is chosen for her");
  assert.equal(await ui("connect-save").innerText(), "احفظي الصفحة");
  await ui("connect-save").click();
  await ui("connect-check-instagram").waitFor();
  await shot("08-meta-saved-no-instagram");
  fixture.offer([shop, plain, plainLinked]);
  await ui("connect-check-instagram").click();
  await consent(success);
  await ui(`connect-page-${plain.key}`).waitFor();
  assert.equal(await ui("connect-save").innerText(), "احفظي الصفحة وإنستغرام", "the Page she came back for is chosen again, now with Instagram");
  await ui("connect-save").click();
  await ui("connect-saved").waitFor();
  await shot("09-meta-instagram-linked");
  await ui("connect-finish").click();
  const plainPage = fixture.connected.get(plain.key).pageId;
  await ui(`identity-${plainPage}`).waitFor();
  // Back in the draft, the connected Page is chosen for her.
  await ui(`identity-${plainPage}`).and(page.locator('[aria-checked="true"]')).waitFor();
  assert.equal(await ui("title").inputValue(), title);
  await shot("10-meta-back-to-draft");

  // 5. The screen closed while she was in Facebook (wallet lock, or Android restarted the app): it reopens where she started.
  await ui("wizard-connect-facebook").click();
  fixture.offer([shop, linked]);
  await ui("connect-begin").click();
  await page.waitForFunction(() => !!window.__metaReviewLogin);
  const resumed = fixture.starts.at(-1);
  fixture.markReady(resumed.id, [shop, linked]);
  await page.reload();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await openPlus();
  await page.getByTestId("plus-nav-ads").click();
  await ui("connect-sheet-facebook").waitFor();
  await ui(`connect-page-${shop.key}`).waitFor();
  assert.equal(await ui("title").inputValue(), title, "the wizard under the sheet is the same draft");
  await shot("11-meta-resumed");
  await sheetClose();

  // 6. Meta's answer fails the server's check: nothing is saved, and the link review stays available.
  await ui("wizard-connect-facebook").click();
  fixture.failNextFinish();
  await ui("connect-begin").click();
  await consent(success);
  await ui("outcome-problem").waitFor();
  await shot("12-meta-failed");
  await ui("connect-manual").click();
  await ui("page-url").waitFor();
  await sheetClose();

  // 7. Without the Facebook app: install it from the store or use the link review; nothing opens a browser.
  await page.evaluate(() => { window.__metaReviewInstalled = false; });
  await ui("wizard-connect-facebook").click();
  await page.getByText("تطبيق فيسبوك مو مثبت على هالجهاز", { exact: false }).first().waitFor();
  assert.equal(await ui("connect-begin").count(), 0);
  await shot("13-meta-facebook-missing");
  await sheetClose();
  assert.equal(page.context().pages().length, windows, "the whole journey opened no browser window or tab");
}

module.exports = { createMetaConnectFixture, runMetaConnectReview };
