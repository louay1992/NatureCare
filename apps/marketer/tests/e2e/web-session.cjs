// Session and sign-in journeys of the production marketer web (web.nature-care.net) against a fake backend: the
// vault shared by tabs and relaunches, the one-time notice after the earlier browser vault, Arabic connection errors
// (WebKit says "Load failed"), the approval waiting screen, Google's same-origin round trip (sign-in, cancel, link
// from «حسابي»), the RTL page turn to registration, and the forms password managers read. Also the failures: the account
// that cannot be read after sign-in, a «تحديث الحالة» that cannot reach the server, a Google link that fails, and a
// browser that refuses storage (Safari's «Block All Cookies»).
// Usage: node tests/e2e/web-session.cjs <base url of the production build served like Netlify> <screenshots dir>
// BROWSER=webkit (iPhone, 390x844) or chromium (Android, 412x915); NODE_PATH must reach playwright.
// Build with NATURECARE_MARKETER_GOOGLE_WEB=1 for the Google steps; GOOGLE_WEB=0 checks a build without it instead
// (every Google entry stays hidden until the owner adds the redirect URL, docs/google-sign-in.ar.md).
// Never reaches the real backend: every request to the production Supabase host is answered here.
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("node:assert/strict");
// PLAYWRIGHT_MODULE picks another Playwright install (one whose browsers are present) over the app's own.
const playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = (process.argv[2] || "http://localhost:4741").replace(/\/$/, "");
const out = path.resolve(process.argv[3] || "shots-session");
fs.mkdirSync(out, { recursive: true });
const engine = process.env.BROWSER === "webkit" ? "webkit" : "chromium";
const device = engine === "webkit"
  ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }
  : { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const SUPABASE = "https://kppfaheorfkpifihjcpw.supabase.co";
const SESSION_KEY = "naturecare-marketer-session";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const session = () => ({ access_token: jwt, refresh_token: "r" + Math.random(), token_type: "bearer", expires_in: 3600, expires_at: exp, user });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [{ id: "p1", name: "كريم مرطّب", category_id: "c1", description: "وصف", price: 45000, max_profit: 5000, max_order_qty: 20, media: [] }] };

const googleWeb = process.env.GOOGLE_WEB !== "0";
const state = { membership: "pending", profileDelay: 0, profileFail: false, offline: false, linked: false, pkce: [], linkAuthorize: 0, googleError: null };
const shots = [];
async function shot(page, name) {
  const file = path.join(out, `${engine}-${name}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
}

async function mock(context) {
  await context.route(SUPABASE + "/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    const p = url.pathname;
    // Google's page, as the browser would see it: the provider's answer is a redirect back to the app.
    if (p === "/auth/v1/authorize" || p === "/auth/v1/fake-google") {
      const back = state.googleError ? `${base}/?error=access_denied&error_description=${encodeURIComponent(state.googleError)}`
        : `${base}/?code=${p === "/auth/v1/authorize" ? "signin-code" : "link-code"}`;
      assert.equal(url.searchParams.get("redirect_to") ?? `${base}/`, `${base}/`, "Google returns to the app's own origin and root");
      // WebKit cannot fulfil a route with a redirect status: the provider's page sends her back with a script instead.
      return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><script>location.replace(${JSON.stringify(back)})</script>` });
    }
    if (p === "/auth/v1/user/identities/authorize") {
      state.linkAuthorize++;
      assert.equal(request.headers().authorization, "Bearer " + jwt);
      assert.equal(url.searchParams.get("redirect_to"), `${base}/`);
      return json({ url: `${SUPABASE}/auth/v1/fake-google?redirect_to=${encodeURIComponent(base + "/")}` });
    }
    if (p === "/auth/v1/token") {
      if (state.offline) return route.abort("failed");
      const grant = url.searchParams.get("grant_type");
      const body = JSON.parse(request.postData() || "{}");
      if (grant === "pkce") {
        state.pkce.push(body);
        await new Promise((resolve) => setTimeout(resolve, 900));
        if (!body.code_verifier) return json({ error: "invalid_request", error_description: "code verifier missing" }, 400);
        if (body.auth_code === "link-code") state.linked = true;
        return json(session());
      }
      if (grant === "refresh_token") return json(session());
      return body.password === "good" ? json(session()) : json({ error: "invalid_grant", error_description: "Invalid login credentials" }, 400);
    }
    if (p === "/auth/v1/settings") return json({ external: { google: true }, disable_signup: true });
    if (p === "/auth/v1/user") return json({ ...user, identities: state.linked ? [{ id: "g1", identity_id: "g1", user_id: "u1", provider: "google", identity_data: { email: "layla@gmail.com" } }] : [] });
    if (p === "/auth/v1/logout") return route.fulfill({ status: 204 });
    if (p.endsWith("/staff_my_profile")) {
      if (state.profileDelay) await new Promise((resolve) => setTimeout(resolve, state.profileDelay));
      if (state.profileFail) return route.abort("failed");
      return json({ name: "ليلى حسن", role: "marketer", team: "فريق دمشق", membership: state.membership, province: "دمشق", must_change_password: false });
    }
    if (p.endsWith("/marketer_google_signup_status")) return json({ available: true, eligible: true });
    if (p.endsWith("/commerce_catalog")) return json(catalog);
    if (p.endsWith("/marketer_order_history") || p.endsWith("/commerce_my_orders")) return json([]);
    if (p.endsWith("/marketer_deputy_space")) return json({ post: null, posts: [], history: [] });
    if (p.endsWith("/marketer_account")) return json({ id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: null });
    if (p.endsWith("/app-diagnostics")) return json({ accepted: true }, 202);
    if (p.endsWith("/marketer_register_provinces")) return json([{ id: "pr1", name: "دمشق" }, { id: "pr2", name: "حلب" }]);
    if (p.endsWith("/marketer_home_card_feed") || p.endsWith("/marketer_live_orders")) return json([]);
    if (p.startsWith("/rest/v1/rpc/")) return json({});
    if (p.startsWith("/storage/")) return route.fulfill({ status: 404 });
    return json([], 200);
  });
}

// The install invitation (src/live/web/InstallInvite.tsx) opens by itself on a first visit; these journeys are about
// other things, so it is marked as already installed (tests/e2e/web-pwa.cjs covers it).
const skipInstallInvite = () => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } };
async function launch(dir) {
  // Nothing may reach the real backend: the worker (web/sw.js, tests/e2e/web-pwa.cjs) is kept out, because once it
  // controls the page WebKit sends the page's requests through it past every route, and the browser's proxy refuses
  // every host but this machine.
  const context = await playwright[engine].launchPersistentContext(dir, { ...device, locale: "ar", serviceWorkers: "block", proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" }, reducedMotion: process.env.REDUCED_MOTION === "1" ? "reduce" : "no-preference" });
  await mock(context);
  await context.addInitScript(skipInstallInvite);
  return context;
}

const signIn = async (page, password = "good") => {
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill(password);
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
};
const shell = (page) => page.getByRole("tab", { name: "حسابي", exact: true }).waitFor({ timeout: 30000 })
  .catch(async (problem) => { await page.screenshot({ path: path.join(out, `${engine}-failed.png`) }).catch(() => {}); throw problem; });

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-session-"));
  let context = await launch(dir);
  let page = context.pages()[0] || await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A render error caught by the app's error screen is only logged: printed to explain a failed run.
  page.on("console", (m) => { if (m.type() === "error" && process.env.DEBUG_SESSION) console.error("console:", m.text().slice(0, 600)); });

  // 1. A browser that had a session in the earlier vault (key in sessionStorage): cleared once, asked once with a reason.
  await page.goto(base + "/marketer/manifest.webmanifest");
  await page.evaluate((key) => {
    localStorage.setItem("nc-marketer-v2:" + key, "c2VhbGVkLWJ5LWEtbG9zdC1rZXk=");
    localStorage.setItem("nc-marketer-v2:appearance.u1", "c2VhbGVkLWJ5LWEtbG9zdC1rZXk=");
    localStorage.setItem("unrelated", "kept");
  }, SESSION_KEY);
  await page.goto(base + "/");
  await page.getByTestId("auth-notice").getByText("حدّثنا طريقة حفظ دخولك", { exact: false }).waitFor({ timeout: 30000 });
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("nc-marketer-v2:"))), []);
  assert.equal(await page.evaluate(() => localStorage.getItem("unrelated")), "kept");
  // Browsers' password managers see a real form with the right hints.
  assert.equal(await page.locator('form input[autocomplete="username"]').count(), 1);
  assert.equal(await page.locator('form input[autocomplete="current-password"]').count(), 1);
  await page.waitForTimeout(400); await shot(page, "01-vault-updated");
  await page.reload();
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).waitFor();
  assert.equal(await page.getByTestId("auth-notice").count(), 0, "the vault notice is shown once");

  // 2. No connection at sign-in: Arabic, never the engine's English ("Load failed" in Safari, "Failed to fetch").
  state.offline = true;
  await signIn(page);
  await page.getByText("تعذر الاتصال بالنظام. تحققي من الإنترنت.", { exact: true }).waitFor();
  assert.equal(await page.getByText(/Load failed|Failed to fetch|NetworkError/).count(), 0);
  await page.waitForTimeout(300); await shot(page, "02-offline-sign-in");
  state.offline = false;

  // 3. The RTL page turn to registration: forward leaves to the right; back leaves to the left.
  if (process.env.REDUCED_MOTION !== "1") {
    const turnX = () => page.evaluate(() => {
      // The glass card turns alone; the scene and the app's name around it stay still (AuthPages.tsx).
      const turning = document.querySelector('[data-testid="auth-turn"]');
      return new DOMMatrixReadOnly(getComputedStyle(turning).transform === "none" ? undefined : getComputedStyle(turning).transform).m41;
    });
    await page.getByRole("button", { name: "إنشاء حساب جديد", exact: true }).click();
    await page.waitForTimeout(140);
    const forward = await turnX();
    await shot(page, "03a-turn-forward");
    await page.getByRole("textbox", { name: "الاسم الكامل", exact: true }).waitFor();
    assert.ok(forward > 0, "forward turn leaves to the right, got translateX " + forward);
    assert.equal(await page.locator('form input[autocomplete="new-password"]').count(), 2);
    assert.equal(await page.locator('form input[autocomplete="username"]').count(), 1, "registration phone is the saved username");
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "لديّ حساب — تسجيل الدخول", exact: true }).click();
    await page.waitForTimeout(140);
    const back = await turnX();
    await shot(page, "03b-turn-back");
    assert.ok(back < 0, "back turn leaves to the left, got translateX " + back);
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).waitFor();
    await page.waitForTimeout(500);
  }

  // 4a. Signed in, but the account cannot be read: the designed screen with its own retry, never a bare page.
  state.membership = "pending";
  state.profileFail = true;
  await signIn(page);
  await page.getByText("تعذّر فتح حسابك الآن", { exact: true }).waitFor({ timeout: 30000 });
  await page.getByText("دخولك محفوظ على هذا الجهاز", { exact: false }).waitFor();
  assert.equal(await page.getByText(/Load failed|Failed to fetch|NetworkError/).count(), 0);
  await page.waitForTimeout(400); await shot(page, "04a-account-load-error");
  state.profileDelay = 1500;
  await page.getByRole("button", { name: "إعادة تحميل الحساب", exact: true }).click();
  await page.getByTestId("account-load-result").getByText("جارٍ تحميل حسابك…", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "إعادة تحميل الحساب", exact: true }).getAttribute("aria-disabled"), "true",
    "the retry shows its own waiting state");
  await shot(page, "04b-account-load-retrying");
  await page.getByTestId("account-load-result").getByText("لم يكتمل التحميل بعد", { exact: false }).waitFor();
  await page.waitForTimeout(300); await shot(page, "04c-account-load-still-failing");
  state.profileFail = false;
  state.profileDelay = 0;
  await page.getByRole("button", { name: "إعادة تحميل الحساب", exact: true }).click();

  // 4. Pending approval: the waiting screen in the auth frame, «تحديث الحالة» waits and says what it found.
  await page.getByText("بانتظار موافقة المشرفة", { exact: true }).waitFor();
  await page.getByText("الفريق: فريق دمشق", { exact: true }).waitFor();
  await page.waitForTimeout(500); await shot(page, "04-waiting");
  state.profileDelay = 1500;
  await page.getByRole("button", { name: "تحديث الحالة", exact: true }).click();
  await page.getByText("جارٍ التحقق من حالة طلبك…", { exact: true }).waitFor();
  await shot(page, "05-waiting-checking");
  await page.getByText(/لا يزال طلبك قيد المراجعة · آخر تحقق/).waitFor();
  assert.equal(await page.getByTestId("waiting-result").getAttribute("aria-live"), "polite");
  await page.waitForTimeout(300); await shot(page, "06-waiting-result");
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
    await page.waitForTimeout(300); await shot(page, `06-waiting-result-${width}`);
  }
  await page.setViewportSize(device.viewport);
  // A refresh that cannot reach the server keeps the screen and says so in the same line, with the last good check.
  state.profileFail = true;
  state.profileDelay = 600;
  await page.getByRole("button", { name: "تحديث الحالة", exact: true }).click();
  await page.getByTestId("waiting-result").getByText(/^تعذّر التحقق الآن · آخر تحقق ناجح/).waitFor();
  assert.equal(await page.getByText("بانتظار موافقة المشرفة", { exact: true }).count(), 1, "the waiting screen stays");
  assert.equal(await page.getByText("الفريق: فريق دمشق", { exact: true }).count(), 1);
  assert.equal(await page.getByText("إعادة تحميل الحساب", { exact: true }).count(), 0, "never the bare fallback");
  if (googleWeb) assert.equal(await page.getByRole("button", { name: "المتابعة باستخدام Google" }).count(), 1, "the Google step stays");
  assert.equal(await page.getByRole("button", { name: "تحديث الحالة", exact: true }).isEnabled(), true);
  await page.waitForTimeout(300); await shot(page, "06b-waiting-refresh-failed");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(300); await shot(page, "06b-waiting-refresh-failed-320");
  await page.setViewportSize(device.viewport);
  state.profileFail = false;
  state.profileDelay = 0;
  await page.getByRole("button", { name: "تحديث الحالة", exact: true }).click();
  await page.getByTestId("waiting-result").getByText(/^لا يزال طلبك قيد المراجعة · آخر تحقق/).waitFor();

  // 4c. Google linked from the waiting screen of a new account (registration): she comes back to the same screen.
  if (googleWeb) {
    await page.getByRole("button", { name: "المتابعة باستخدام Google" }).click();
    await page.getByText("جارٍ إكمال الدخول بحساب Google…", { exact: true }).waitFor({ timeout: 20000 });
    await page.getByText("بانتظار موافقة المشرفة", { exact: true }).waitFor({ timeout: 30000 });
    await page.getByText("تم ربط حساب Google", { exact: true }).waitFor({ timeout: 15000 });
    assert.equal(new URL(page.url()).search, "", "the code leaves the address");
    await page.waitForTimeout(400); await shot(page, "06c-signup-google-linked");
    state.linked = false;
  } else {
    assert.equal(await page.getByRole("button", { name: "المتابعة باستخدام Google" }).count(), 0, "no Google before the owner's switch");
  }
  state.profileDelay = 300;
  state.membership = "approved";
  await page.getByRole("button", { name: "تحديث الحالة", exact: true }).click();
  if (googleWeb) await page.getByRole("button", { name: "متابعة", exact: true }).click({ timeout: 15000 });
  await shell(page);
  state.profileDelay = 0;

  // 5. Another tab of the same browser opens signed in (one vault for every tab), and a relaunch (sessionStorage gone,
  //    as when iOS ends the home-screen app) too.
  const second = await context.newPage();
  await second.goto(base + "/");
  await shell(second);
  assert.equal(await second.getByRole("textbox", { name: "رقم الموبايل", exact: true }).count(), 0);
  await second.close();
  await context.close();
  context = await launch(dir);
  page = context.pages()[0] || await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/");
  assert.equal(await page.evaluate(() => sessionStorage.length), 0);
  await shell(page);
  await page.waitForTimeout(600); await shot(page, "07-relaunch-signed-in");
  const vaultEntries = await page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("naturecare-marketer");
    open.onsuccess = () => {
      const tx = open.result.transaction(["keys", "sealed"]);
      const key = tx.objectStore("keys").get("vault");
      const all = tx.objectStore("sealed").getAllKeys();
      tx.oncomplete = () => resolve({ extractable: key.result.extractable, type: key.result.constructor.name, names: all.result });
    };
  }));
  assert.equal(vaultEntries.extractable, false, "the vault key cannot be exported");
  assert.ok(vaultEntries.names.includes(SESSION_KEY), "the session is sealed in IndexedDB");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null, "no session in plain localStorage");

  // 6. Google from «حسابي»: the page goes to Google and comes back linked, with the result shown over the app.
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  await page.getByRole("button", { name: "الملف والأمان", exact: true }).click();
  // «تغيير كلمة المرور»: a form whose hidden username is her phone, so the saved entry is updated, not duplicated.
  await page.getByRole("button", { name: "تغيير كلمة المرور", exact: true }).click();
  await page.locator('form input[autocomplete="username"]').waitFor({ state: "attached" });
  assert.equal(await page.locator('form input[autocomplete="username"]').inputValue(), "0912345678");
  assert.equal(await page.locator('form input[autocomplete="current-password"]').count(), 1);
  assert.equal(await page.locator('form input[autocomplete="new-password"]').count(), 2);
  await page.getByRole("button", { name: "إغلاق", exact: true }).click();
  if (!googleWeb) {
    await page.waitForTimeout(1500);
    assert.equal(await page.getByTestId("google-account").count(), 0, "no «حساب Google» row before the owner's switch");
  } else {
  const linkRow = page.getByRole("button", { name: "ربط حساب Google", exact: true });
  await linkRow.waitFor({ timeout: 15000 });
  await linkRow.scrollIntoViewIfNeeded();
  await page.getByText("تنتقلين إلى صفحة Google", { exact: false }).first().waitFor();
  await shot(page, "08-link-explained");
  // A link that fails on Google's side: back on the same row of «الملف والأمان», the reason shown there.
  // Nothing of Google's answer stays in the address (a reload never sends it twice); the address may name the screen
  // she is on (web/routes.ts writes «?s=…»).
  const googleLeftovers = (url) => /(^|[?&#])(code|error|error_code|error_description|state)=/.test(url.search + url.hash);
  const landedOnSecurity = async () => {
    await page.getByTestId("google-account").waitFor({ timeout: 30000 })
      .catch(async (problem) => { await page.screenshot({ path: path.join(out, `${engine}-failed.png`) }).catch(() => {}); throw problem; });
    assert.ok(await page.getByText("الملف والأمان", { exact: true }).count() >= 1, "«الملف والأمان» is open again");
    await page.waitForTimeout(700);
    // The page itself never scrolls (only the screen's own scroller). With dir="rtl" on <html> the browser lets the
    // sliding screen push the page sideways; the page is lang="ar" without dir (owner's decision), so x is checked then.
    const [x, y, dir] = await page.evaluate(() => [Math.round(window.scrollX), Math.round(window.scrollY), document.documentElement.dir]);
    assert.equal(y, 0, "the page itself never scrolls");
    if (!dir) assert.equal(x, 0, "the page itself never scrolls sideways");
    assert.equal(await page.getByRole("tab", { name: "الرئيسية", exact: true }).getAttribute("aria-selected"), "false", "not dropped on «الرئيسية»");
  };
  state.googleError = "Identity is already linked to another user";
  await linkRow.click();
  // No code to exchange: the launch finishes at once (no «جارٍ إكمال…» to wait for).
  await page.waitForURL(/fake-google/, { waitUntil: "commit", timeout: 30000 });
  await page.waitForURL((url) => url.origin === base && !googleLeftovers(url), { timeout: 30000 });
  await landedOnSecurity();
  await page.getByTestId("google-account").getByText("حساب Google هذا مربوط بحساب آخر.", { exact: true }).waitFor();
  assert.equal(googleLeftovers(new URL(page.url())), false, "the error leaves the address");
  assert.equal(new URL(page.url()).search, "?s=account/settings", "the address names «الملف والأمان» (web/routes.ts)");
  await page.waitForTimeout(500); await shot(page, "09a-google-link-failed");
  state.googleError = null;
  await page.getByRole("button", { name: "ربط حساب Google", exact: true }).click();
  await page.getByText("جارٍ إكمال الدخول بحساب Google…", { exact: true }).waitFor();
  await shot(page, "09-google-returning");
  await landedOnSecurity();
  const linkedRow = page.getByTestId("google-account");
  await linkedRow.getByText("رُبط حساب Google", { exact: false }).waitFor();
  await linkedRow.getByText("layla@gmail.com", { exact: true }).waitFor();
  assert.equal(googleLeftovers(new URL(page.url())), false, "the code leaves the address");
  assert.equal(new URL(page.url()).search, "?s=account/settings", "the address names «الملف والأمان» (web/routes.ts)");
  assert.equal(state.linkAuthorize, 3, "registration, the failed link and the link");
  assert.ok(state.pkce.at(-1).code_verifier, "the PKCE verifier survived the round trip in the vault");
  await page.waitForTimeout(500); await shot(page, "10-google-linked");
  // The result is on the row, so nothing more drops over the app.
  await page.waitForTimeout(4200);
  assert.equal(await page.getByTestId("session-notice").count(), 0, "no toast once the row showed the result");
  // Back from «الملف والأمان» goes to «حسابي», where she opened it.
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.includes("حسابي"), null, { timeout: 10000 });
  }

  // 7. Sign-out, then Google sign-in: cancelled on Google's page, then completed.
  await page.goto(base + "/");
  await shell(page);
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).click();
  await page.getByRole("heading", { name: "تأكيد تسجيل الخروج", exact: true }).waitFor();
  await page.getByRole("button", { name: "تسجيل الخروج", exact: true }).last().click();
  if (!googleWeb) {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    assert.equal(await page.getByRole("button", { name: "الدخول بحساب Google المربوط", exact: true }).count(), 0, "no Google sign-in before the owner's switch");
    await shot(page, "11-sign-in-no-google");
  } else {
  await page.getByRole("button", { name: "الدخول بحساب Google المربوط", exact: true }).waitFor({ timeout: 30000 });
  await page.getByText("تنتقلين إلى صفحة Google", { exact: false }).waitFor();
  await shot(page, "11-sign-in-google");
  state.googleError = "User cancelled the login";
  await page.getByRole("button", { name: "الدخول بحساب Google المربوط", exact: true }).click();
  await page.getByTestId("auth-notice").getByText("أُلغي الدخول بحساب Google", { exact: false }).waitFor({ timeout: 30000 });
  assert.equal(new URL(page.url()).search, "");
  await page.waitForTimeout(300); await shot(page, "12-google-cancelled");
  state.googleError = null;
  state.membership = "approved";
  await page.getByRole("button", { name: "الدخول بحساب Google المربوط", exact: true }).click();
  await page.getByText("جارٍ إكمال الدخول بحساب Google…", { exact: true }).waitFor();
  await shell(page);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(state.pkce.at(-1).auth_code, "signin-code");
  await page.waitForTimeout(500); await shot(page, "13-google-signed-in");
  }

  // 8. A browser that refuses storage (Safari's «Block All Cookies»: localStorage and IndexedDB throw): the sign-in
  //    page says she will sign in every time, never a Google message she did not cause, and Google is not offered.
  const blockedDir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-session-blocked-"));
  const blocked = await launch(blockedDir);
  await blocked.addInitScript(() => {
    const deny = () => { throw new DOMException("The operation is insecure.", "SecurityError"); };
    Object.defineProperty(window, "localStorage", { get: deny, configurable: true });
    Object.defineProperty(window, "indexedDB", { get: deny, configurable: true });
  });
  const bare = blocked.pages()[0] || await blocked.newPage();
  bare.on("pageerror", (e) => errors.push(e.message));
  const blockedNotice = async () => {
    await bare.getByTestId("auth-notice").getByText("هذا المتصفح يمنع حفظ الدخول", { exact: false }).waitFor({ timeout: 30000 });
    assert.equal(await bare.getByText("تعذّر إكمال الدخول بحساب Google", { exact: false }).count(), 0);
    assert.equal(await bare.getByRole("button", { name: "الدخول بحساب Google المربوط", exact: true }).count(), 0);
  };
  await bare.goto(base + "/");
  await blockedNotice();
  await bare.waitForTimeout(300);
  await bare.screenshot({ path: path.join(out, `${engine}-14-storage-blocked.png`) }); shots.push(path.join(out, `${engine}-14-storage-blocked.png`));
  state.membership = "approved";
  await signIn(bare);
  await shell(bare);
  await bare.reload();
  await blockedNotice();
  await blocked.close();
  fs.rmSync(blockedDir, { recursive: true, force: true });

  // WebKit reports requests cut off by the page leaving for Google as "… due to access control checks".
  assert.deepEqual(errors.filter((message) => !/due to access control checks/.test(message)), [], "no page errors");
  await context.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(JSON.stringify({ engine, shots }, null, 1));
})().catch((problem) => { console.error(problem); process.exit(1); });
