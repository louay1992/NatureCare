// The member connects through the official Facebook app (app switch, never a browser): the server opens an attempt
// bound to her and her draft, the app hands back Meta's user token, and only the server verifies it and reads her Pages
// and their linked Instagram accounts. One confirmation can then save a Page and its Instagram account together.
import assert from "node:assert/strict";
import { test } from "node:test";
import { adsMetaConnectHandler } from "./handler.ts";
import { createMetaProvider, metaSettings, type MetaAsset } from "./provider.ts";

const base = "https://example.supabase.co/functions/v1/ads-meta-connect";
const validJwt = "Bearer verified.business.session";
const owner = "10000000-0000-4000-8000-000000000001";
const attemptId = "10000000-0000-4000-8000-000000000002";
const draftId = "10000000-0000-4000-8000-000000000004";
const userToken = "EAAGuserTokenFromTheFacebookApp0123456789";

const page = {
  key: "facebook:223456789", platform: "facebook" as const, metaId: "223456789", name: "NatureCare Official",
  url: "https://www.facebook.com/naturecare.official", pictureUrl: "https://scontent.fbcdn.net/page.jpg",
};
const instagram = {
  key: "instagram:17841400000000001", platform: "instagram" as const, metaId: "17841400000000001", name: "@naturecare",
  url: "https://www.instagram.com/naturecare/", pictureUrl: "https://scontent.cdninstagram.com/ig.jpg", pageKey: page.key,
};
const otherPage = { ...page, key: "facebook:323456789", metaId: "323456789", name: "Other Page" };

function post(payload: Record<string, unknown>) {
  return new Request(base, { method: "POST", headers: { authorization: validJwt }, body: JSON.stringify(payload) });
}

type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

function appHandler(rpc: Rpc, discoverToken: (token: string) => Promise<MetaAsset[]> = async () => [page, instagram],
  companyMayAdvertise: (asset: { platform: string; metaId: string }) => Promise<boolean> = async () => false) {
  return adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async bearer => bearer === validJwt ? owner : null,
    allowedOrigin: () => false,
    primaryAccount: async () => "444444",
    provider: {
      authorizationUrl: () => { throw Error("the app switch never builds a browser URL"); },
      discover: async () => { throw Error("the app switch never exchanges a browser code"); },
      appLogin: { appId: "111111", clientToken: "0123456789abcdef0123456789abcdef",
        permissions: ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"] },
      discoverToken,
      companyMayAdvertise: async asset => companyMayAdvertise(asset),
    },
    rpc,
  });
}

test("starting from the wizard opens an attempt bound to her draft and gives the app what the Facebook app needs", async () => {
  const calls: string[] = [];
  const handler = appHandler(async (name, args) => {
    calls.push(name);
    if (name === "ads_meta_eligible") return true;
    if (name === "ads_meta_app_begin") {
      assert.equal(args.p_owner, owner);
      assert.equal(args.p_draft, draftId);
      assert.match(String(args.p_state_hash), /^[0-9a-f]{64}$/);
      return { attemptId, draftId };
    }
    throw Error(name);
  });
  const reply = await handler(post({ action: "start", surface: "meta_app", draftId }));
  assert.equal(reply.status, 200);
  assert.deepEqual(await reply.json(), {
    attemptId, appId: "111111", clientToken: "0123456789abcdef0123456789abcdef",
    permissions: ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"],
  });
  assert.deepEqual(calls, ["ads_meta_eligible", "ads_meta_app_begin"]);
  const invalid = await handler(post({ action: "start", surface: "meta_app", draftId: "not-a-draft" }));
  assert.equal(invalid.status, 400);
});

test("a draft that is not hers stops the start with a clear message", async () => {
  const handler = appHandler(async name => {
    if (name === "ads_meta_eligible") return true;
    if (name === "ads_meta_app_begin") throw Error("ADS_META_STATE");
    throw Error(name);
  });
  const reply = await handler(post({ action: "start", surface: "meta_app", draftId }));
  assert.equal(reply.status, 409);
  assert.match((await reply.json()).error, /المسودة/);
});

test("the Facebook app's token is verified once on the server and a repeated delivery reports the stored result", async () => {
  let stored: unknown[] | null = null;
  let verified = 0;
  const handler = appHandler(async (name, args) => {
    if (name === "ads_meta_app_claim") {
      assert.deepEqual(args, { p_owner: owner, p_attempt: attemptId });
      return stored ? { claimed: false, status: "ready" } : { claimed: true, status: "pending" };
    }
    if (name === "ads_meta_finish") {
      assert.equal(args.p_attempt, attemptId);
      assert.equal(args.p_outcome, "ready");
      stored = args.p_assets as unknown[];
      return true;
    }
    if (name === "ads_meta_status") return { status: "ready", assets: stored };
    throw Error(name);
  }, async token => { assert.equal(token, userToken); verified++; return [page, instagram]; });
  const expected = { status: "ready", assets: [
    { key: page.key, platform: "facebook", name: page.name, pictureUrl: page.pictureUrl },
    { key: instagram.key, platform: "instagram", name: instagram.name, pictureUrl: instagram.pictureUrl, pageKey: page.key },
  ] };
  const first = await handler(post({ action: "app_finish", attemptId, result: "token", accessToken: userToken }));
  assert.deepEqual(await first.json(), expected);
  const again = await handler(post({ action: "app_finish", attemptId, result: "token", accessToken: userToken }));
  assert.deepEqual(await again.json(), expected);
  assert.equal(verified, 1);
});

test("cancelling in the Facebook app closes the attempt without verifying anything", async () => {
  let outcome: unknown;
  const handler = appHandler(async (name, args) => {
    if (name === "ads_meta_app_claim") return { claimed: true, status: "pending" };
    if (name === "ads_meta_finish") { outcome = args.p_outcome; assert.deepEqual(args.p_assets, []); return true; }
    throw Error(name);
  }, async () => { throw Error("must not verify a cancelled attempt"); });
  const reply = await handler(post({ action: "app_finish", attemptId, result: "cancelled" }));
  assert.deepEqual(await reply.json(), { status: "cancelled", assets: [] });
  assert.equal(outcome, "cancelled");
});

test("a token Meta does not confirm fails the attempt and is never echoed back", async () => {
  let outcome: unknown;
  const handler = appHandler(async (name, args) => {
    if (name === "ads_meta_app_claim") return { claimed: true, status: "pending" };
    if (name === "ads_meta_finish") { outcome = args.p_outcome; return true; }
    throw Error(name);
  }, async () => { throw Error("META_TOKEN"); });
  const reply = await handler(post({ action: "app_finish", attemptId, result: "token", accessToken: userToken }));
  const body = await reply.text();
  assert.equal(outcome, "failed");
  assert.equal(body.includes(userToken), false);
  const parsed = JSON.parse(body);
  assert.equal(parsed.status, "failed");
  assert.match(parsed.error, /فيسبوك/);
  const malformed = await handler(post({ action: "app_finish", attemptId, result: "token", accessToken: "short" }));
  assert.equal(malformed.status, 400);
});

test("one confirmation saves a Page and its linked Instagram account, each verified for advertising on its own", async () => {
  const attached: string[] = [];
  const reads: unknown[] = [];
  const handler = appHandler(async (name, args) => {
    if (name === "ads_meta_candidates") {
      reads.push(args);
      return [page, instagram];
    }
    if (name === "ads_meta_attach") {
      attached.push(`${args.p_asset_key}:${args.p_company_verified}`);
      return { pageId: args.p_asset_key === page.key ? "10000000-0000-4000-8000-000000000005" : "10000000-0000-4000-8000-000000000006",
        status: args.p_company_verified ? "verified" : "pending" };
    }
    throw Error(name);
  }, undefined, async asset => asset.platform === "facebook");
  const reply = await handler(post({ action: "connect", attemptId, keys: [page.key, instagram.key] }));
  assert.deepEqual(await reply.json(), { pages: [
    { key: page.key, pageId: "10000000-0000-4000-8000-000000000005", status: "verified" },
    { key: instagram.key, pageId: "10000000-0000-4000-8000-000000000006", status: "pending" },
  ] });
  assert.deepEqual(reads, [{ p_owner: owner, p_attempt: attemptId, p_keys: [page.key, instagram.key] }]);
  assert.deepEqual(attached, [`${page.key}:true`, `${instagram.key}:false`]);
});

test("when the Instagram account cannot be saved after its Page, the Page stays saved and the reply names the account", async () => {
  const handler = appHandler(async (name, args) => {
    if (name === "ads_meta_candidates") return [page, instagram];
    if (name === "ads_meta_attach") {
      // For example the account is already verified for another member, or its grant was withdrawn meanwhile.
      if (args.p_asset_key === instagram.key) throw Error("ADS_META_STATE");
      return { pageId: "10000000-0000-4000-8000-000000000005", status: "pending" };
    }
    throw Error(name);
  });
  const reply = await handler(post({ action: "connect", attemptId, keys: [page.key, instagram.key] }));
  assert.equal(reply.status, 409);
  const body = await reply.json();
  assert.deepEqual(body.pages, [{ key: page.key, pageId: "10000000-0000-4000-8000-000000000005", status: "pending" }]);
  assert.match(body.error, /حُفظت الصفحة/);
  assert.match(body.error, /@naturecare/);
});

test("an Instagram account is saved with a Page only when Meta linked it to that Page", async () => {
  const attached: string[] = [];
  const handler = appHandler(async (name, args) => {
    if (name === "ads_meta_candidates") return [otherPage, instagram];
    if (name === "ads_meta_attach") { attached.push(String(args.p_asset_key)); return { pageId: attemptId, status: "pending" }; }
    throw Error(name);
  });
  const mismatch = await handler(post({ action: "connect", attemptId, keys: [otherPage.key, instagram.key] }));
  assert.equal(mismatch.status, 409);
  const twoPages = await handler(post({ action: "connect", attemptId, keys: [page.key, otherPage.key] }));
  assert.equal(twoPages.status, 400);
  assert.deepEqual(attached, []);
});

test("a missing or mismatched entry in the batch never saves the first Page", async () => {
  for (const result of [null, [], [page], [instagram, page], [page, { ...instagram, metaId: "777777" }]]) {
    const calls: string[] = [];
    const handler = appHandler(async name => { calls.push(name); return result; });
    const reply = await handler(post({ action: "connect", attemptId, keys: [page.key, instagram.key] }));
    assert.equal(reply.status, 409);
    assert.deepEqual(calls, ["ads_meta_candidates"]);
  }
});

const appEnv: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  META_ADS_CONNECT_ENABLED: "true",
  META_ADS_APP_ID: "111111",
  META_ADS_APP_SECRET: "unused-test-secret-0000",
  META_ADS_LOGIN_CONFIG_ID: "222222",
  META_ADS_APP_CLIENT_TOKEN: "0123456789abcdef0123456789abcdef",
};

test("without the app's client token the Facebook app login is not offered, while the browser setup is unchanged", () => {
  const settings = metaSettings({ get: key => key === "META_ADS_APP_CLIENT_TOKEN" ? undefined : appEnv[key] });
  assert.ok(settings);
  assert.equal(settings.appLogin, undefined);
  assert.equal(metaSettings({ get: key => key === "META_ADS_APP_CLIENT_TOKEN" ? "not a token" : appEnv[key] })?.appLogin, undefined);
});

test("the server reads the Facebook app's token itself: same app, a user grant with Pages, and Instagram linked to its Page", async () => {
  const settings = metaSettings({ get: key => appEnv[key] });
  if (!settings) throw Error("Missing test configuration");
  assert.deepEqual(settings.appLogin, {
    appId: "111111", clientToken: "0123456789abcdef0123456789abcdef",
    permissions: ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"],
  });
  let appId = "111111";
  const paths: string[] = [];
  const provider = createMetaProvider(settings, async input => {
    const url = new URL(input instanceof Request ? input.url : input);
    paths.push(url.pathname);
    switch (url.pathname.slice("/v27.0/".length)) {
      case "debug_token":
        assert.equal(url.searchParams.get("input_token"), userToken);
        return Response.json({ data: { app_id: appId, type: "USER", user_id: "666666", is_valid: true, expires_at: 4102444800,
          scopes: ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"] } });
      case "me/accounts":
        return Response.json({ data: [{ id: "223456789", name: "NatureCare Official", link: "https://www.facebook.com/naturecare.official",
          tasks: ["ADVERTISE"], instagram_business_account: { id: "17841400000000001", username: "naturecare" } }] });
      default: throw Error(url.pathname);
    }
  });
  const assets = await provider.discoverToken(userToken);
  assert.deepEqual(assets.map(asset => [asset.key, asset.pageKey]), [
    ["facebook:223456789", undefined], ["instagram:17841400000000001", "facebook:223456789"],
  ]);
  assert.equal(paths.some(path => path.endsWith("/oauth/access_token")), false);
  appId = "999999";
  await assert.rejects(provider.discoverToken(userToken), /META_TOKEN/);
});

test("the permissions the app asks for can be narrowed by configuration, never widened beyond the Page and Instagram set", () => {
  const narrowed = metaSettings({ get: key => ({ ...appEnv, META_ADS_APP_PERMISSIONS: "pages_show_list,instagram_basic" })[key] });
  assert.deepEqual(narrowed?.appLogin?.permissions, ["pages_show_list", "instagram_basic"]);
  const widened = metaSettings({ get: key => ({ ...appEnv, META_ADS_APP_PERMISSIONS: "pages_show_list,ads_management" })[key] });
  assert.deepEqual(widened?.appLogin?.permissions, ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"]);
});

test("availability tells the app whether the Facebook app login is ready on this environment", async () => {
  const ready = appHandler(async name => { if (name === "ads_meta_eligible") return true; throw Error(name); });
  assert.deepEqual(await (await ready(post({ action: "availability" }))).json(), { available: true, app: true });
  const browserOnly = adsMetaConnectHandler({
    nativeRedirect: "naturecare-marketer-preview://ads-meta-callback",
    authenticate: async () => owner, allowedOrigin: () => false,
    provider: { authorizationUrl: () => "", discover: async () => [], companyMayAdvertise: async () => false },
    rpc: async name => { if (name === "ads_meta_eligible") return true; throw Error(name); },
  });
  assert.deepEqual(await (await browserOnly(post({ action: "availability" }))).json(), { available: true, app: false });
});
