import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { adsMetaConnectHandler } from "./handler.ts";
import { createPartnerMetaProvider, PartnerConnectError, partnerMetaSettings } from "./partner.ts";

const base = "https://example.supabase.co/functions/v1/ads-meta-connect";
const consoleOrigin = "https://dashboard.nature-care.net";
const validJwt = "Bearer verified.business.session";
const rep = "20000000-0000-4000-8000-000000000001";
const attemptId = "20000000-0000-4000-8000-000000000002";
const accountRef = "20000000-0000-4000-8000-000000000003";
const quoteId = "20000000-0000-4000-8000-000000000004";
const campaignId = "20000000-0000-4000-8000-000000000005";
const partnerToken = "EAAGpartner" + "x".repeat(40);

const env: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  META_ADS_APP_ID: "111111",
  META_ADS_APP_SECRET: "unused-test-secret-0000",
  META_ADS_PARTNER_CONFIG_ID: "999999",
};
const settings = partnerMetaSettings({ get: key => env[key] });
if (!settings) throw Error("Missing partner test configuration");

const grant = { token: partnerToken, token_type: "system_user", meta_user_id: "770000000001",
  scopes: ["ads_management", "business_management"], expires_at: null };
const assets = { businesses: [{ id: "880000000001", name: "Diaa Business" }], accounts: [{ business_id: "880000000001",
  business_name: "Diaa Business", account_id: "990000000001", name: "Diaa Main", currency: "USD", timezone_name: "Asia/Damascus",
  account_status: 1, disable_reason: 0, access: "advertise", billing: "ready" }] };

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const post = (payload: Record<string, unknown>, origin = consoleOrigin) =>
  new Request(base, { method: "POST", headers: { authorization: validJwt, origin }, body: JSON.stringify(payload) });
const target = (input: Parameters<typeof fetch>[0]) => new URL(input instanceof Request ? input.url : input);

type Deps = Parameters<typeof adsMetaConnectHandler>[0];
function handlerWith(overrides: Partial<Deps>) {
  return adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async bearer => bearer === validJwt ? rep : null,
    allowedOrigin: origin => origin === consoleOrigin,
    provider: null,
    environment: "production",
    async rpc(name) { throw Error(`unexpected ${name}`); },
    ...overrides,
  });
}

test("an agency representative starts the official Meta login with a one-time state bound to the console and environment", async () => {
  let stored = "";
  const handler = handlerWith({
    partnerProvider: {
      authorizationUrl: state => `https://www.facebook.com/v27.0/dialog/oauth?config_id=999999&state=${state}`,
      async connect() { throw Error("not here"); }, async checkAccount() { throw Error("not here"); },
      async verifyLaunch() { return false; },
    },
    async rpc(name, args) {
      assert.equal(name, "ads_partner_connect_begin");
      assert.equal(args.p_user, rep);
      assert.equal(args.p_return_origin, consoleOrigin);
      assert.equal(args.p_environment, "production");
      stored = String(args.p_state_hash);
      return { attempt_id: attemptId };
    },
  });
  const response = await handler(post({ action: "partner_start" }));
  assert.equal(response.status, 200);
  const body = await response.json();
  const state = new URL(body.authorizationUrl).searchParams.get("state") || "";
  assert.match(state, /^p[0-9a-f]{64}$/);
  assert.equal(stored, sha(state));
  assert.deepEqual(Object.keys(body).sort(), ["attemptId", "authorizationUrl"]);
});

test("without the agency login configuration or an agency membership the start is refused with a clear reason", async () => {
  const unavailable = await handlerWith({ partnerProvider: null })(post({ action: "partner_start" }));
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /ربط Meta لوسطاء التمويل غير مفعّل بعد/);
  const outsider = await handlerWith({
    partnerProvider: { authorizationUrl: () => "https://www.facebook.com/", async connect() { return { grant, assets }; },
      async checkAccount() { return {}; }, async verifyLaunch() { return false; } },
    async rpc() { throw Error("ADS_META_STATE"); },
  })(post({ action: "partner_start" }));
  assert.equal(outsider.status, 403);
  assert.match((await outsider.json()).error, /لممثلي وسطاء التمويل المعتمدين فقط/);
  const noOrigin = await handlerWith({ partnerProvider: { authorizationUrl: () => "", async connect() { return { grant, assets }; },
    async checkAccount() { return {}; }, async verifyLaunch() { return false; } } })(
    new Request(base, { method: "POST", headers: { authorization: validJwt }, body: JSON.stringify({ action: "partner_start" }) }));
  assert.equal(noOrigin.status, 400);
});

test("the Meta callback claims the agency state once, stores the grant on the server and returns to the console without secrets", async () => {
  const state = "p" + "a".repeat(64);
  let claimed = false, finished: Record<string, unknown> | null = null, codes: string[] = [];
  const handler = handlerWith({
    partnerProvider: { authorizationUrl: () => "", async connect(code) { codes.push(code); return { grant, assets }; },
      async checkAccount() { return {}; }, async verifyLaunch() { return false; } },
    async rpc(name, args) {
      if (name === "ads_partner_connect_claim") {
        assert.equal(args.p_state_hash, sha(state));
        if (claimed) return null;
        claimed = true;
        return { attempt_id: attemptId, return_origin: consoleOrigin, environment: "production" };
      }
      assert.equal(name, "ads_partner_connect_finish");
      finished = args;
      return true;
    },
  });
  const response = await handler(new Request(`${base}?state=${state}&code=meta-code`));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `${consoleOrigin}/#ad-partner`);
  assert.deepEqual(codes, ["meta-code"]);
  assert.deepEqual(finished, { p_attempt: attemptId, p_outcome: "ready", p_assets: assets, p_grant: grant, p_reason: null });
  const replay = await handler(new Request(`${base}?state=${state}&code=meta-code`));
  assert.equal(replay.status, 400);
  assert.deepEqual(codes, ["meta-code"]);
});

test("a cancelled or under-permitted Meta login finishes the attempt without a grant, and a foreign return origin is never followed", async () => {
  const outcomes: unknown[] = [];
  let origin = consoleOrigin;
  const handler = handlerWith({
    partnerProvider: { authorizationUrl: () => "",
      async connect() { throw new PartnerConnectError("missing_permission"); },
      async checkAccount() { return {}; }, async verifyLaunch() { return false; } },
    async rpc(name, args) {
      if (name === "ads_partner_connect_claim") return { attempt_id: attemptId, return_origin: origin, environment: "production" };
      outcomes.push([args.p_outcome, args.p_reason, args.p_grant, args.p_assets]);
      return true;
    },
  });
  await handler(new Request(`${base}?state=p${"b".repeat(64)}&error=access_denied&error_reason=user_denied`));
  await handler(new Request(`${base}?state=p${"c".repeat(64)}&code=meta-code`));
  assert.deepEqual(outcomes, [["cancelled", "cancelled", {}, {}], ["failed", "missing_permission", {}, {}]]);
  origin = "https://evil.example";
  const foreign = await handler(new Request(`${base}?state=p${"d".repeat(64)}&code=meta-code`));
  assert.equal(foreign.status, 200);
  assert.equal(foreign.headers.get("location"), null);
});

test("a re-check reads the agency token on the server only, and stores Meta facts or the lost grant", async () => {
  const stored: unknown[] = [];
  let secret: string | null = partnerToken;
  const handler = handlerWith({
    async callerRpc(bearer, name, args) {
      assert.equal(bearer, validJwt);
      assert.equal(name, "ads_partner_check_target");
      return args.p_account === accountRef ? { account_ref: accountRef, account_id: "990000000001", business_id: "880000000001",
        currency: "USD", simulated: false } : null;
    },
    partnerProvider: { authorizationUrl: () => "", async connect() { return { grant, assets }; },
      async checkAccount(token, account) { assert.deepEqual([token, account], [partnerToken, "990000000001"]); return { ...assets.accounts[0] }; },
      async verifyLaunch() { return false; } },
    async rpc(name, args) {
      if (name === "ads_partner_account_secret") return secret;
      assert.equal(name, "ads_partner_store_check");
      stored.push(args.p_facts);
      return true;
    },
  });
  const checked = await handler(post({ action: "partner_check", account: accountRef }));
  const body = await checked.text();
  assert.equal(checked.status, 200);
  assert.equal(body.includes(partnerToken), false);
  assert.deepEqual(JSON.parse(body), { checked: true });
  secret = null;
  await handler(post({ action: "partner_check", account: accountRef }));
  assert.deepEqual(stored, [assets.accounts[0], { error: "grant_invalid" }]);
  const other = await handler(post({ action: "partner_check", account: attemptId }));
  assert.equal(other.status, 403);
});

test("a simulated agency account re-checks from its simulated facts and never calls Meta", async () => {
  const calls: string[] = [];
  const handler = handlerWith({
    async callerRpc() { return { account_ref: accountRef, account_id: "829000000011", business_id: "819000000001", currency: "USD", simulated: true }; },
    partnerProvider: null,
    async rpc(name, args) { calls.push(name); assert.equal(args.p_account, accountRef); return true; },
  });
  const response = await handler(post({ action: "partner_check", account: accountRef }));
  assert.deepEqual([response.status, await response.json(), calls], [200, { checked: true }, ["ads_partner_simulated_check"]]);
});

test("launch verification of an agency-funded campaign uses that agency's token for the pinned account", async () => {
  const saved: unknown[] = [];
  const handler = handlerWith({
    async callerRpc(_bearer, name) {
      assert.equal(name, "ads_account_campaign_target");
      return { quote_id: quoteId, account_id: "990000000001", partner_account: accountRef, meta_campaign_id: null,
        platform: "facebook", identity_id: "123456" };
    },
    partnerProvider: { authorizationUrl: () => "", async connect() { return { grant, assets }; }, async checkAccount() { return {}; },
      async verifyLaunch(token, account, campaign) { return token === partnerToken && account === "990000000001" && campaign === "12345678"; } },
    async rpc(name, args) {
      if (name === "ads_partner_account_secret") { assert.equal(args.p_account, accountRef); return partnerToken; }
      assert.equal(name, "ads_store_launch_verification");
      saved.push(args);
      return true;
    },
  });
  const response = await handler(post({ action: "verify_launch", campaign_id: campaignId, meta_campaign_id: "12345678" }));
  assert.deepEqual(await response.json(), { verified: true });
  assert.deepEqual(saved, [{ p_quote: quoteId, p_meta_campaign_id: "12345678" }]);
});

test("the agency provider exchanges the code, proves the grant and maps access, billing and status from Meta", async () => {
  const seen: string[] = [];
  const provider = createPartnerMetaProvider(settings, async (input, options) => {
    const url = target(input);
    const path = url.pathname.slice("/v27.0/".length);
    seen.push(path + (url.searchParams.get("fields")?.includes("funding_source_details") ? "+funding" : ""));
    assert.equal(options?.redirect, "error");
    switch (path) {
      case "oauth/access_token":
        assert.equal(url.searchParams.get("redirect_uri"), base);
        return Response.json({ access_token: partnerToken });
      case "debug_token":
        return Response.json({ data: { app_id: "111111", type: "SYSTEM_USER", user_id: "770000000001", is_valid: true, expires_at: 0,
          scopes: ["ads_management", "business_management", "ads_read"] } });
      case "me/adaccounts":
        assert.match(url.searchParams.get("appsecret_proof") || "", /^[a-f0-9]{64}$/);
        if (url.searchParams.get("fields")?.includes("funding_source_details")) return Response.json({ error: { code: 200 } }, { status: 403 });
        return Response.json({ data: [
          { id: "act_990000000001", account_id: "990000000001", name: "Diaa Main", currency: "USD", timezone_name: "Asia/Damascus",
            account_status: 1, disable_reason: 0, user_tasks: ["MANAGE", "ADVERTISE", "ANALYZE"], business: { id: "880000000001", name: "Diaa Business" } },
          { id: "act_990000000002", account_id: "990000000002", name: "Diaa Reports", currency: "USD", timezone_name: "Asia/Damascus",
            account_status: 3, disable_reason: 0, user_tasks: ["ANALYZE"], business: { id: "880000000001", name: "Diaa Business" } },
          { id: "act_990000000009", account_id: "990000000009", name: "Personal", currency: "USD", timezone_name: "Asia/Damascus",
            account_status: 1, user_tasks: ["MANAGE"] },
        ] });
      default: throw Error(path);
    }
  });
  const { grant: proved, assets: found } = await provider.connect("meta-code");
  assert.deepEqual(proved, { token: partnerToken, token_type: "system_user", meta_user_id: "770000000001",
    scopes: ["ads_management", "business_management", "ads_read"], expires_at: null });
  assert.deepEqual(found, { businesses: [{ id: "880000000001", name: "Diaa Business" }], accounts: [
    { ...assets.accounts[0], billing: "unknown" },
    { business_id: "880000000001", business_name: "Diaa Business", account_id: "990000000002", name: "Diaa Reports", currency: "USD",
      timezone_name: "Asia/Damascus", account_status: 3, disable_reason: 0, access: "read_only", billing: "unknown" }] });
  assert.deepEqual(seen, ["oauth/access_token", "debug_token", "me/adaccounts+funding", "me/adaccounts"]);
});

test("a grant without the minimal scopes or for another app is refused, and re-checks classify a lost grant or account", async () => {
  let scopes = ["ads_read"], appId = "111111", accountError: Record<string, unknown> | null = null;
  const provider = createPartnerMetaProvider(settings, async input => {
    const url = target(input);
    switch (url.pathname.slice("/v27.0/".length)) {
      case "oauth/access_token": return Response.json({ access_token: partnerToken });
      case "debug_token": return Response.json({ data: { app_id: appId, type: "USER", user_id: "770000000001", is_valid: true,
        expires_at: 4102444800, scopes } });
      case "act_990000000001":
        if (accountError) return Response.json({ error: accountError }, { status: 400 });
        return Response.json({ id: "act_990000000001", account_id: "990000000001", name: "Diaa Main", currency: "USD",
          timezone_name: "Asia/Damascus", account_status: 1, disable_reason: 0, user_tasks: ["ADVERTISE"],
          business: { id: "880000000001", name: "Diaa Business" }, funding_source_details: { id: "1", type: 1 } });
      default: throw Error(url.pathname);
    }
  });
  await assert.rejects(provider.connect("meta-code"), (error: unknown) => error instanceof PartnerConnectError && error.reason === "missing_permission");
  scopes = ["ads_management", "business_management"]; appId = "222222";
  await assert.rejects(provider.connect("meta-code"), (error: unknown) => error instanceof PartnerConnectError && error.reason === "exchange_failed");
  assert.deepEqual(await provider.checkAccount(partnerToken, "990000000001"), { ...assets.accounts[0] });
  accountError = { code: 190 };
  assert.deepEqual(await provider.checkAccount(partnerToken, "990000000001"), { error: "grant_invalid" });
  accountError = { code: 100, error_subcode: 33 };
  assert.deepEqual(await provider.checkAccount(partnerToken, "990000000001"), { error: "not_found" });
  accountError = { code: 2 };
  assert.deepEqual(await provider.checkAccount(partnerToken, "990000000001"), { error: "unavailable" });
});

test("the agency login needs its own configuration id and builds the official dialog with the server callback", () => {
  assert.equal(partnerMetaSettings({ get: key => key === "META_ADS_PARTNER_CONFIG_ID" ? undefined : env[key] }), null);
  const url = new URL(createPartnerMetaProvider(settings).authorizationUrl("p" + "e".repeat(64)));
  assert.equal(url.origin + url.pathname, "https://www.facebook.com/v27.0/dialog/oauth");
  assert.deepEqual(Object.fromEntries(url.searchParams), { client_id: "111111", config_id: "999999", redirect_uri: base,
    state: "p" + "e".repeat(64), response_type: "code", override_default_response_type: "true" });
});
