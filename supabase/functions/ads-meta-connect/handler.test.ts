import assert from "node:assert/strict";
import { test } from "node:test";
import { adsMetaConnectHandler } from "./handler.ts";
import { createCompanyMetaProvider, createMetaProvider, metaCompanySettings, metaSettings } from "./provider.ts";

const base = "https://example.supabase.co/functions/v1/ads-meta-connect";
const browserOrigin = "https://preview.example.com";
const validJwt = "Bearer verified.business.session";
const owner = "10000000-0000-4000-8000-000000000001";
const attemptId = "10000000-0000-4000-8000-000000000002";
const pageId = "10000000-0000-4000-8000-000000000003";

const facebookAsset = {
  key: "facebook:123456", platform: "facebook" as const, metaId: "123456", name: "NatureCare Test",
  url: "https://www.facebook.com/naturecare.test", pictureUrl: "https://scontent.fbcdn.net/example.jpg",
};

function post(payload: Record<string, unknown>, bearer = validJwt) {
  return new Request(base, { method: "POST", headers: { authorization: bearer, origin: browserOrigin }, body: JSON.stringify(payload) });
}

test("callback claims a hashed state once and the member only receives display fields", async () => {
  let stateHash = "";
  let claimed = false;
  let completed = false;
  let discoverCount = 0;
  const handler = adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async bearer => bearer === validJwt ? owner : null,
    allowedOrigin: origin => origin === browserOrigin,
    provider: {
      authorizationUrl: state => `https://www.facebook.com/v27.0/dialog/oauth?state=${state}`,
      async discover(code) { assert.equal(code, "callback-code"); discoverCount++; return [facebookAsset]; },
      async companyMayAdvertise() { return false; },
    },
    async rpc(name, args) {
      switch (name) {
        case "ads_meta_eligible": assert.equal(args.p_owner, owner); return true;
        case "ads_meta_begin":
          assert.equal(args.p_owner, owner);
          assert.equal(args.p_surface, "native");
          stateHash = String(args.p_state_hash);
          return { attemptId };
        case "ads_meta_claim":
          assert.equal(args.p_state_hash, stateHash);
          if (claimed) return null;
          claimed = true;
          return { attemptId, surface: "native" };
        case "ads_meta_finish":
          assert.deepEqual(args, { p_attempt: attemptId, p_outcome: "ready", p_assets: [facebookAsset] });
          completed = true;
          return true;
        case "ads_meta_status":
          assert.deepEqual(args, { p_owner: owner, p_attempt: attemptId });
          return completed ? { status: "ready", assets: [facebookAsset] } : null;
        case "ads_meta_candidate":
          assert.deepEqual(args, { p_owner: owner, p_attempt: attemptId, p_asset_key: facebookAsset.key });
          return facebookAsset;
        case "ads_meta_attach":
          assert.deepEqual(args, { p_owner: owner, p_attempt: attemptId, p_asset_key: facebookAsset.key, p_company_verified: false });
          return { pageId, status: "pending" };
        case "ads_meta_cancel": assert.deepEqual(args, { p_owner: owner, p_attempt: attemptId }); return true;
        default: throw Error(name);
      }
    },
  });

  assert.equal((await handler(post({ action: "availability" }, "Bearer invalid.token.value"))).status, 401);
  const reply = await handler(post({ action: "start", surface: "native", owner: "untrusted-owner" }));
  assert.equal(reply.status, 200);
  const authorization = await reply.json();
  const state = new URL(authorization.authorizationUrl).searchParams.get("state");
  assert.match(state, /^[0-9a-f]{64}$/);
  assert.notEqual(state, stateHash);
  assert.equal(authorization.attemptId, attemptId);
  const callback = await handler(new Request(`${base}?state=${state}&code=callback-code`));
  assert.equal(callback.status, 303);
  const redirect = new URL(callback.headers.get("location")!);
  assert.equal(redirect.protocol, "naturecare-marketer-preview:");
  assert.equal(redirect.hostname, "ads-meta-callback");
  assert.deepEqual([...redirect.searchParams], [["attemptId", attemptId]]);
  assert.equal((await handler(new Request(`${base}?state=${state}&code=callback-code`))).status, 400);
  assert.equal(discoverCount, 1);
  const display = await handler(post({ action: "status", attemptId }));
  assert.deepEqual(await display.json(), { status: "ready", assets: [{
    key: facebookAsset.key, platform: facebookAsset.platform, name: facebookAsset.name, pictureUrl: facebookAsset.pictureUrl,
  }] });
  const connected = await handler(post({ action: "connect", attemptId, key: facebookAsset.key, companyVerified: true }));
  assert.deepEqual(await connected.json(), { pageId, status: "pending" });
  const cancelled = await handler(post({ action: "cancel", attemptId }));
  assert.deepEqual(await cancelled.json(), { cancelled: true });
});

test("the preview parent can handle cancelled callback and blocked origins get no CORS grant", async () => {
  let outcome: unknown;
  const handler = adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async () => owner,
    allowedOrigin: origin => origin === browserOrigin,
    provider: {
      authorizationUrl: () => "",
      discover: async () => { throw Error("must not run"); },
      companyMayAdvertise: async () => false,
    },
    async rpc(name, args) {
      if (name === "ads_meta_claim") return { attemptId, surface: "web" };
      if (name === "ads_meta_finish") { outcome = args.p_outcome; return true; }
      throw Error(name);
    },
  });
  const refused = await handler(new Request(base, { method: "OPTIONS", headers: { origin: "https://other.invalid" } }));
  assert.equal(refused.status, 403);
  assert.equal(refused.headers.has("access-control-allow-origin"), false);
  const callback = await handler(new Request(`${base}?state=${"a".repeat(64)}&error=access_denied`));
  assert.equal(callback.status, 200);
  assert.equal(callback.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(outcome, "cancelled");
});

test("the marketer web reaches only the marketer's own Page actions, never the agency or account actions", async () => {
  const marketerWeb = "https://web.nature-care.net";
  const calls: string[] = [];
  const handler = adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer://ads-meta-callback",
    authenticate: async () => owner,
    callerRpc: async (_bearer, name) => { calls.push(name); return []; },
    allowedOrigin: origin => origin === browserOrigin,
    marketerOrigin: origin => origin === marketerWeb,
    provider: {
      authorizationUrl: () => "https://www.facebook.com/dialog/oauth",
      discover: async () => [],
      appLogin: { appId: "1", clientToken: "token", permissions: ["pages_show_list"] },
      discoverToken: async () => [],
      companyMayAdvertise: async () => false,
    },
    partnerProvider: { authorizationUrl: () => "", connect: async () => ({ grant: {}, assets: {} }), checkAccount: async () => ({}), verifyLaunch: async () => false },
    accountProvider: { listAccounts: async () => [], verifyAccount: async () => ({ message: "x" }), verifyLaunch: async () => false },
    async rpc(name) { calls.push(name); if (name === "ads_meta_eligible") return true; if (name === "ads_meta_pages") return []; throw Error(name); },
  });
  const from = (payload: Record<string, unknown>) =>
    handler(new Request(base, { method: "POST", headers: { authorization: validJwt, origin: marketerWeb }, body: JSON.stringify(payload) }));
  const preflight = await handler(new Request(base, { method: "OPTIONS", headers: { origin: marketerWeb } }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), marketerWeb);
  // The Facebook app login cannot run in a browser, so the marketer web is told the Page link path only.
  const availability = await from({ action: "availability" });
  assert.deepEqual(await availability.json(), { available: true, app: false });
  for (const action of ["partner_start", "partner_check", "list_accounts", "verify_account", "verify_launch"]) {
    const refused = await from({ action });
    assert.equal(refused.status, 403, action);
  }
  assert.deepEqual(calls, ["ads_meta_eligible"]);
  // The console origin keeps its agency actions and the Facebook app answer.
  const consoleAvailability = await handler(post({ action: "availability" }));
  assert.deepEqual(await consoleAvailability.json(), { available: true, app: true });
});

const testEnv: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  META_ADS_CONNECT_ENABLED: "true",
  META_ADS_APP_ID: "111111",
  META_ADS_APP_SECRET: "unused-test-secret-0000",
  META_ADS_LOGIN_CONFIG_ID: "222222",
  META_ADS_COMPANY_BUSINESS_ID: "333333",
  META_ADS_COMPANY_AD_ACCOUNT_ID: "act_444444",
  META_ADS_COMPANY_SYSTEM_USER_ID: "555555",
  META_ADS_COMPANY_ACCESS_TOKEN: "company-test-token-unused",
};
const config = metaSettings({ get: key => testEnv[key] });
if (!config) throw Error("Missing test configuration");

function target(input: Parameters<typeof fetch>[0]) {
  return new URL(input instanceof Request ? input.url : input);
}

test("Meta discovery checks the grant, paginates only on Graph, and returns eligible identities without tokens", async () => {
  const seenPaths: string[] = [];
  const provider = createMetaProvider(config, async (input, options) => {
    const url = target(input);
    seenPaths.push(url.pathname);
    assert.equal(url.host, "graph.facebook.com");
    assert.equal(options?.redirect, "error");
    switch (url.pathname.slice("/v27.0/".length)) {
      case "oauth/access_token":
        assert.equal(url.searchParams.get("redirect_uri"), base);
        assert.equal(url.searchParams.get("code"), "oauth-code");
        return Response.json({ access_token: "provider-user-token-unused" });
      case "debug_token":
        assert.equal(url.searchParams.get("input_token"), "provider-user-token-unused");
        return Response.json({ data: { app_id: "111111", type: "USER", user_id: "666666", is_valid: true, expires_at: 4102444800,
          scopes: ["pages_show_list", "pages_read_engagement", "instagram_basic"] } });
      case "me/accounts":
        assert.match((options?.headers as Record<string, string>).authorization, /^Bearer provider-user-token-unused$/);
        assert.match(url.searchParams.get("appsecret_proof") || "", /^[a-f0-9]{64}$/);
        if (url.searchParams.get("after") === "cursor") return Response.json({ data: [
          { id: "654321", name: "Insights Only", tasks: ["ANALYZE"] },
          { id: "678901", name: "Full Control Page", tasks: ["PROFILE_PLUS_FULL_CONTROL"] },
        ] });
        return Response.json({ data: [{ id: "123456", name: "NatureCare Test", link: "https://facebook.com/naturecare.test?tracking=value",
          access_token: "do-not-return", tasks: ["PROFILE_PLUS_ADVERTISE"], picture: { data: { url: facebookAsset.pictureUrl } },
          instagram_business_account: { id: "777777", username: "naturecare.ig", profile_picture_url: "https://graph.facebook.com/picture?access_token=secret" },
        }], paging: { next: "https://not-a-meta-origin.invalid/token", cursors: { after: "cursor" } } });
      default: throw Error(url.pathname);
    }
  });
  assert.deepEqual(await provider.discover("oauth-code"), [facebookAsset, {
    key: "instagram:777777", platform: "instagram", metaId: "777777", name: "@naturecare.ig",
    url: "https://www.instagram.com/naturecare.ig/", pictureUrl: undefined, pageKey: "facebook:123456",
  }, {
    key: "facebook:678901", platform: "facebook", metaId: "678901", name: "Full Control Page",
    url: "https://www.facebook.com/678901", pictureUrl: undefined,
  }]);
  assert.equal(seenPaths.filter(path => path.endsWith("/me/accounts")).length, 2);
});

test("optional Instagram permission errors retain Pages and a revoked login never retries discovery", async () => {
  let code = 200;
  const fields: string[] = [];
  const provider = createMetaProvider(config, async input => {
    const url = target(input);
    switch (url.pathname.slice("/v27.0/".length)) {
      case "oauth/access_token": return Response.json({ access_token: "provider-user-token-unused" });
      case "debug_token": return Response.json({ data: { app_id: "111111", type: "USER", user_id: "666666", is_valid: true, expires_at: 4102444800,
        scopes: ["pages_show_list", "instagram_basic"] } });
      case "me/accounts": {
        const selected = url.searchParams.get("fields") || "";
        fields.push(selected);
        if (selected.includes("instagram_business_account")) return Response.json({ error: { code } }, { status: 400 });
        return Response.json({ data: [{ id: "123456", name: "NatureCare Test", tasks: ["PROFILE_PLUS_ADVERTISE"] }] });
      }
      default: throw Error(url.pathname);
    }
  });
  assert.deepEqual(await provider.discover("oauth-code"), [{
    key: "facebook:123456", platform: "facebook", metaId: "123456", name: "NatureCare Test",
    url: "https://www.facebook.com/123456", pictureUrl: undefined,
  }]);
  assert.equal(fields.length, 2);
  assert.equal(fields[1].includes("instagram_business_account"), false);
  code = 190;
  fields.length = 0;
  await assert.rejects(provider.discover("oauth-code"), /META_RESPONSE/);
  assert.equal(fields.length, 1);
});

test("company proof requires the expected current executor, exact account and a current advertiser grant", async () => {
  let advertiserGrant = "ADVERTISE";
  let actor = "555555";
  const calls: string[] = [];
  const provider = createMetaProvider(config, async input => {
    const url = target(input);
    calls.push(url.pathname);
    switch (url.pathname.slice("/v27.0/".length)) {
      case "me": return Response.json({ id: actor });
      case "act_444444": return Response.json({ id: "act_444444", account_id: "444444", account_status: 1, business: { id: "333333" } });
      case "act_444444/assigned_users":
        assert.equal(url.searchParams.get("business"), "333333");
        return Response.json({ data: [{ id: "555555", tasks: [advertiserGrant], permitted_tasks: ["ADVERTISE"] }] });
      case "555555/assigned_pages": return Response.json({ data: [{ id: facebookAsset.metaId, tasks: ["PROFILE_PLUS_ADVERTISE"] }] });
      case "777777/authorized_adaccounts": return Response.json({ data: [{ id: "act_888888", account_id: "888888" }] });
      default: throw Error(url.pathname);
    }
  });
  assert.equal(await provider.companyMayAdvertise(facebookAsset), true);
  assert.equal(await provider.companyMayAdvertise({ platform: "instagram", metaId: "777777" }), false);
  advertiserGrant = "ANALYZE";
  assert.equal(await provider.companyMayAdvertise(facebookAsset), false);
  advertiserGrant = "ADVERTISE";
  actor = "666666";
  assert.equal(await provider.companyMayAdvertise(facebookAsset), false);
  assert.equal(calls.some(path => path.includes("promote_pages")), false);
});

test("company accounts are read using company credentials without requiring member OAuth configuration", async () => {
  const companyConfig = metaCompanySettings({
    get: key => key === "META_ADS_COMPANY_AD_ACCOUNT_ID" ? undefined : testEnv[key],
  });
  assert.ok(companyConfig);
  assert.equal(companyConfig.company.adAccountId, undefined);
  const newAccount = { account_id: "666666", name: "NatureCare Second", currency: "EUR", timezone_name: "Europe/Paris" };
  let business = "333333";
  let campaignAccount = "666666";
  let instagramAccount = "444444";
  const provider = createCompanyMetaProvider(companyConfig, async (input, options) => {
    const url = target(input);
    assert.equal(url.host, "graph.facebook.com");
    assert.equal((options?.headers as Record<string, string>).authorization, "Bearer company-test-token-unused");
    assert.equal(url.searchParams.has("access_token"), false);
    switch (url.pathname.slice("/v27.0/".length)) {
      case "me": return Response.json({ id: "555555" });
      case "333333/owned_ad_accounts": return Response.json({ data: [
        { ...newAccount, id: "act_666666", access_token: "must-not-be-returned" },
        { ...newAccount, id: "act_123456" },
      ] });
      case "act_666666": return Response.json({ ...newAccount, id: "act_666666", account_status: 1, business: { id: business } });
      case "act_666666/assigned_users": return Response.json({ data: [{ id: "555555", tasks: ["ADVERTISE"] }] });
      case "555555/assigned_pages": return Response.json({ data: [{ id: facebookAsset.metaId, tasks: ["ADVERTISE"] }] });
      case "777777/authorized_adaccounts": return Response.json({ data: [{ account_id: instagramAccount }] });
      case "987654": return Response.json({ id: "987654", account_id: campaignAccount });
      default: throw Error(url.pathname);
    }
  });
  assert.deepEqual(await provider.listAccounts(), [newAccount]);
  assert.deepEqual(await provider.verifyAccount("666666"), { account: newAccount });
  assert.equal(await provider.verifyLaunch(facebookAsset, "666666", "987654"), true);
  assert.equal(await provider.verifyLaunch({ platform: "instagram", metaId: "777777" }, "666666", "987654"), false);
  instagramAccount = "666666";
  assert.equal(await provider.verifyLaunch({ platform: "instagram", metaId: "777777" }, "666666", "987654"), true);
  campaignAccount = "444444";
  assert.equal(await provider.verifyLaunch(facebookAsset, "666666", "987654"), false);
  business = "888888";
  assert.match((await provider.verifyAccount("666666") as { message: string }).message, /حافظة الشركة/);
});

test("account and launch actions use caller authorization and only record the server's pinned target", async () => {
  const account = { account_id: "666666", name: "NatureCare Second", currency: "EUR", timezone_name: "Europe/Paris" };
  const writes: [string, Record<string, unknown>][] = [];
  let callerRole: "owner" | "operator" | "member" = "member";
  let pinned: string | null = "666666";
  let storeSuccessful = true;
  let verificationAvailable = true;
  const handler = adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async () => owner,
    allowedOrigin: origin => origin === browserOrigin,
    provider: null,
    accountProvider: {
      listAccounts: async () => [account],
      verifyAccount: async () => verificationAvailable ? { account } : { message: "فشل التحقق." },
      async verifyLaunch(asset, accountId, campaignId) {
        assert.deepEqual(asset, { platform: "facebook", metaId: "123456" });
        assert.equal(accountId, "666666");
        assert.equal(campaignId, "987654");
        return true;
      },
    },
    async callerRpc(bearer, name, args) {
      assert.equal(bearer, validJwt);
      if (name === "ads_admin_accounts") return callerRole === "owner" ? { accounts: [account] } : null;
      assert.equal(name, "ads_account_campaign_target");
      assert.deepEqual(args, { p_campaign: pageId });
      return callerRole === "operator" ? { quote_id: attemptId, account_id: pinned, platform: "facebook",
        identity_id: "123456", meta_campaign_id: "987654" } : null;
    },
    async rpc(name, args) { writes.push([name, args]); return storeSuccessful; },
  });
  assert.equal((await handler(post({ action: "list_accounts" }))).status, 403);
  assert.equal((await handler(post({ action: "verify_account", account_id: "666666" }))).status, 403);
  assert.equal((await handler(post({ action: "verify_launch", campaign_id: pageId }))).status, 403);
  assert.deepEqual(writes, []);
  callerRole = "owner";
  assert.deepEqual(await (await handler(post({ action: "list_accounts" }))).json(), { accounts: [account] });
  assert.equal((await handler(post({ action: "verify_account", account_id: "444444" }))).status, 409);
  assert.deepEqual(await (await handler(post({ action: "verify_account", account_id: "act_666666" }))).json(), { verified: true });
  assert.deepEqual(writes[0], ["ads_store_account_verification", { p_account_id: "666666", p_name: account.name,
    p_currency: "EUR", p_timezone_name: "Europe/Paris", p_error: null }]);
  verificationAvailable = false;
  assert.deepEqual(await (await handler(post({ action: "verify_account", account_id: "666666" }))).json(),
    { verified: false, message: "فشل التحقق." });
  assert.equal(writes[1][1].p_error, "فشل التحقق.");
  callerRole = "operator";
  assert.equal((await (await handler(post({ action: "verify_launch", campaign_id: pageId, meta_campaign_id: "111111" }))).json()).verified, false);
  assert.deepEqual(await (await handler(post({ action: "verify_launch", campaign_id: pageId, account_id: "444444" }))).json(), { verified: true });
  assert.deepEqual(writes[2], ["ads_store_launch_verification", { p_quote: attemptId, p_meta_campaign_id: "987654" }]);
  storeSuccessful = false;
  assert.equal((await (await handler(post({ action: "verify_launch", campaign_id: pageId }))).json()).verified, false);
  pinned = null;
  assert.deepEqual(await (await handler(post({ action: "verify_launch", campaign_id: pageId }))).json(), { verified: true, legacy: true });
  assert.equal(writes.length, 4);
});

test("a primary account switch during Page verification never attaches a stale readiness result", async () => {
  let primary = "444444";
  const handler = adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async () => owner,
    allowedOrigin: origin => origin === browserOrigin,
    primaryAccount: async () => primary,
    provider: {
      authorizationUrl: () => "",
      discover: async () => [],
      async companyMayAdvertise(_asset, accountId) {
        assert.equal(accountId, "444444");
        primary = "666666";
        return true;
      },
    },
    async rpc(name, params) {
      if (name === "ads_meta_candidate") return facebookAsset;
      assert.equal(name, "ads_meta_attach");
      assert.equal(params.p_company_verified, false);
      return { pageId, status: "pending" };
    },
  });
  assert.deepEqual(await (await handler(post({ action: "connect", attemptId, key: facebookAsset.key }))).json(),
    { pageId, status: "pending" });
});
