import assert from "node:assert/strict";
import { test } from "node:test";
import { adsMetaConnectHandler } from "./handler.ts";
import { createMetaProvider, metaSettings } from "./provider.ts";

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
    url: "https://www.instagram.com/naturecare.ig/", pictureUrl: undefined,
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
