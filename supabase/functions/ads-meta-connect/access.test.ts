import { test } from "node:test";
import assert from "node:assert/strict";
import { pageAccess } from "./access.ts";
import { adsMetaConnectHandler } from "./handler.ts";

const appId = "11111", actor = "22222", account = "33333", business = "44444", page = "55555";
const member = "testing-member-token", token = "testing-system-token";
const settings = { appId, appSecret: "test-secret-value", graphVersion: "v27.0",
  company: { businessId: business, systemUserId: actor, accessToken: token } };
const grants = ["business_management","ads_read","pages_show_list","pages_manage_metadata","pages_manage_ads"];
const owner = "10000000-0000-4000-8000-000000000001", localId = "10000000-0000-4000-8000-000000000002";

function scenario(options: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const rpc = async (name: string, args: Record<string,unknown>) => {
    assert.ok(!JSON.stringify(args).includes(member));
    if (name === "ads_page_access_due") return [{ owner_id: owner, page_id: localId }];
    assert.equal(args.p_owner, owner);
    assert.equal(args.p_page, localId);
    calls.push(String(args.p_step));
    if (args.p_step === "reserve") return { reserved: !options.stale };
    if (args.p_step === "finish") return { state: args.p_outcome };
    return { lease: "lease", account, metaId: page, canSend: args.p_step === "consent", sent: options.sent, seen: options.seen };
  };
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input)), path = url.pathname.substring(7);
    assert.equal(url.origin, "https://graph.facebook.com");
    assert.equal(init?.redirect, "error");
    const headers = new Headers(init?.headers);
    const list = (yes: unknown) => Response.json({ data: yes ? [{ id: page, tasks: ["ADVERTISE"] }] : [] });
    if (init?.method === "POST") {
      calls.push("POST");
      assert.equal(path, business + "/client_pages");
      assert.equal(headers.get("authorization"), "Bearer " + token);
      assert.deepEqual(Object.fromEntries(new URLSearchParams(String(init.body))), { page_id: page, permitted_tasks: '["ADVERTISE"]' });
      assert.ok(url.searchParams.get("appsecret_proof"));
      if (options.timeout) throw Error("offline");
      return Response.json(options.result ?? { access_status: "PENDING" });
    }
    calls.push(path);
    switch (path) {
      case "debug_token": {
        const isUser = url.searchParams.get("input_token") === member;
        return Response.json({ data: { app_id: isUser && options.wrongApp ? "99999" : appId, type: isUser ? "USER" : "SYSTEM_USER",
          user_id: isUser ? "12345" : actor, expires_at: 0, scopes: options.scopes ?? grants, is_valid: true } });
      }
      case "me": return Response.json({ id: actor });
      case "act_" + account: return Response.json({ id: "act_" + account, account_id: account, account_status: options.inactive ? 2 : 1,
        business: { id: business }, currency: "AED", name: "Test", timezone_name: "Asia/Damascus" });
      case "act_" + account + "/assigned_users": return Response.json({ data: [{ id: actor, tasks: ["ADVERTISE"] }] });
      case actor + "/assigned_pages": return list(options.assigned);
      case "act_" + account + "/promote_pages": return list(options.promote);
      case business + "/system_users": return Response.json({ data: [{ id: actor, role: options.employee ? "EMPLOYEE" : "ADMIN" }] });
      case business + "/owned_pages": return list(options.owned);
      case business + "/client_pages": return list(options.client);
      case business + "/pending_client_pages":
        if (options.offline) throw Error("timeout");
        return list(options.pending);
      case "me/accounts": return Response.json({ data: [{ id: page, tasks: [options.partial ? "ADVERTISE" : "MANAGE"] }] });
      case page:
        assert.equal(headers.get("authorization"), "Bearer " + member);
        return Response.json({ id: page, business: options.unowned ? null : { id: "66666" } });
      default: throw Error("unexpected " + path);
    }
  };
  return { calls, ...pageAccess(settings, rpc, request) };
}

for (const [label, opts, expected] of [
  ["missing sender scopes", { scopes: ["business_management", "ads_read"] }, "permissions"],
  ["inactive account", { inactive: true }, "account"],
  ["employee system user", { employee: true }, "permissions"],
  ["Page already owned", { owned: true }, "assignment"],
  ["agency already approved", { client: true }, "assignment"],
  ["existing request", { pending: true }, "pending"],
  ["pending check failed", { offline: true }, "retry"],
  ["request disappeared", { seen: true }, "manual_review"],
  ["lost acknowledgment", { sent: true }, "unknown"],
  ["Page without business", { unowned: true }, "ineligible"],
  ["insufficient Page control", { partial: true }, "ineligible"],
  ["member token for another app", { wrongApp: true }, "ineligible"],
  ["account changed at reservation", { stale: true }, "manual_review"],
  ["Page alone insufficient", { assigned: true }, "assignment"],
  ["account and Page match", { assigned: true, promote: true }, "verified"],
] as const) {
  test("no write: " + label, async () => {
    const flow = scenario(opts);
    assert.equal(await flow.run(owner, localId, true, member), expected);
    assert.ok(!flow.calls.includes("POST"));
  });
}

test("only explicit consent can reserve one agency advertising request, never ownership or a campaign", async () => {
  for (const [opts, outcome] of [[{}, "pending"], [{ timeout: true }, "unknown"], [{ result: { success: true } }, "unknown"],
    [{ result: { access_status: "CONFIRMED" } }, "assignment"]] as const) {
    const flow = scenario(opts);
    assert.equal(await flow.run(owner, localId, true, member), outcome);
    assert.deepEqual(flow.calls.slice(-3), ["reserve", "POST", "finish"]);
    assert.equal(flow.calls.filter(c=>c==="POST").length, 1);
  }
});

test("periodic refresh cannot send even with an unsent job", async () => {
  const flow = scenario();
  assert.equal(await flow.poll(), 1);
  assert.ok(!flow.calls.includes("POST") && !flow.calls.includes("reserve"));
});

test("authenticated handler takes the owner from the live session and requires explicit consent", async () => {
  const calls: unknown[] = [];
  const handler = adsMetaConnectHandler({
    authenticate: async () => owner, allowedOrigin: () => true, rpc: async () => null,
    nativeRedirect: "naturecare-marketer://ads-meta-callback",
    provider: { authorizationUrl: () => "", discover: async () => [], companyMayAdvertise: async () => false },
    pageAccess: async (...args) => { calls.push(args); return "pending"; },
  });
  const call = (extra: object) => handler(new Request("https://example.test/", { method: "POST",
    headers: { authorization: "Bearer mock.business.session" },
    body: JSON.stringify({ action: "request_page_access", pageId: localId, owner: "spoofed", accessToken: member, ...extra }) }));
  assert.equal((await call({})).status, 400);
  assert.equal((await call({ consent: "agency_advertise_v1" })).status, 200);
  assert.equal((await call({ action: "refresh_page_access" })).status, 200);
  assert.deepEqual(calls, [[owner, localId, true, member],[owner, localId, false, undefined]]);
});

test("native Page activation defers legacy verification until the separate member request", async () => {
  const key = "facebook:" + page;
  const handler = adsMetaConnectHandler({
    authenticate: async () => owner, allowedOrigin: () => true,
    nativeRedirect: "naturecare-marketer://ads-meta-callback",
    provider: {
      authorizationUrl: () => "", discover: async () => [], discoverToken: async () => [],
      appLogin: { appId, clientToken: "test-client-token", permissions: ["pages_show_list"] },
      companyMayAdvertise: async () => { throw Error("unexpected legacy verification"); },
    },
    rpc: async (name, args) => {
      if (name === "ads_meta_eligible") return true;
      if (name === "ads_meta_app_begin") return { attemptId: localId };
      if (name === "ads_meta_candidate") return { key, platform: "facebook", metaId: page, name: "Test" };
      if (name === "ads_meta_attach") {
        assert.equal(args.p_company_verified, false);
        return { pageId: localId, status: "pending" };
      }
      throw Error(name);
    },
    pageAccess: async () => { throw Error("no activation on attach"); },
  });
  const call = (body: object) => handler(new Request("https://example.test/", { method: "POST",
    headers: { authorization: "Bearer mock.business.session" }, body: JSON.stringify(body) }));
  assert.equal((await (await call({ action: "availability" })).json()).automaticAccess, true);
  assert.equal((await (await call({ action: "start", surface: "meta_app" })).json()).automaticAccess, true);
  const response = await call({ action: "connect", attemptId: localId, keys: [key], deferVerification: true });
  assert.deepEqual(await response.json(), { pages: [{ key, pageId: localId, status: "pending" }] });
});
