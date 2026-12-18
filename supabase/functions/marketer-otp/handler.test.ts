import assert from "node:assert/strict";
import { test } from "node:test";
import { hashedClientKey } from "../_shared/client-address.ts";
import { marketerOtpHandler, type Dependencies } from "./handler.ts";

const base = "https://example.supabase.co/functions/v1/marketer-otp";
const user = "10000000-0000-4000-8000-000000000001";
const session = "10000000-0000-4000-8000-000000000002";
const challenge = "10000000-0000-4000-8000-000000000003";
const ticket = "a".repeat(64);
const good = "header.payload.signature";
const started = { ok: true, challenge, phone: "09•• ••• 111", to: "0933000111", channel: "sms", provider: "fixed", code: "123456",
  purpose: "register", expires_in: 300, resend_in: 30 };

type Call = { name: string; params: Record<string, unknown> };
function setup(answers: Record<string, unknown | ((p: Record<string, unknown>) => unknown)>, overrides: Partial<Dependencies> = {}) {
  const calls: Call[] = [];
  const handler = marketerOtpHandler({
    async rpc(name, params) {
      calls.push({ name, params });
      const answer = answers[name];
      if (answer instanceof Error) throw answer;
      return typeof answer === "function" ? (answer as (p: Record<string, unknown>) => unknown)(params) : answer;
    },
    identify: async bearer => bearer === good ? { user, session } : null,
    setPassword: async () => true,
    send: null,
    allowedOrigin: origin => origin === "https://dashboard.nature-care.net" ? origin : null,
    clientKey: async () => "client-key-0123456789",
    passwordProblem: password => password.length < 8 ? "كلمة المرور يجب أن تكون 8 أحرف على الأقل" : null,
    corsHeaders: origin => ({ "access-control-allow-origin": origin }),
    ...overrides,
  });
  const post = async (body: unknown, { bearer, origin }: { bearer?: string; origin?: string } = {}) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (bearer) headers.authorization = "Bearer " + bearer;
    if (origin) headers.origin = origin;
    const response = await handler(new Request(base, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  return { calls, post, handler };
}

test("start register returns the masked phone and, for the fixed provider only, the demo code", async () => {
  const { calls, post } = setup({ marketer_otp_start: started });
  const r = await post({ action: "start", purpose: "register", phone: " 0933000111 " });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { challenge, phone: "09•• ••• 111", channel: "sms", expires_in: 300, resend_in: 30, demo_code: "123456" });
  assert.deepEqual(calls[0], { name: "marketer_otp_start",
    params: { p_purpose: "register", p_phone: "0933000111", p_user: null, p_session: null, p_client: "client-key-0123456789" } });
});

test("a real provider sends the code and never returns it; without a sender it is unavailable", async () => {
  const sent: unknown[] = [];
  const sms = { ...started, provider: "sms", code: "482913" };
  let r = await setup({ marketer_otp_start: sms }, { send: async message => { sent.push(message); return true; } })
    .post({ action: "start", purpose: "register", phone: "0933000111" });
  assert.equal(r.status, 200);
  assert.equal(r.body.demo_code, undefined);
  assert.equal(JSON.stringify(r.body).includes("482913"), false);
  assert.deepEqual(sent, [{ phone: "09•• ••• 111", phoneNumber: "0933000111", code: "482913", channel: "sms", purpose: "register", challenge }]);
  r = await setup({ marketer_otp_start: sms }).post({ action: "start", purpose: "register", phone: "0933000111" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
  r = await setup({ marketer_otp_start: sms }, { send: async () => false }).post({ action: "start", purpose: "register", phone: "0933000111" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
});

test("the reply names the channel that carried the code, and a resend may ask for SMS instead of WhatsApp", async () => {
  const whatsapp = { ...started, provider: "whatsapp", channel: "whatsapp", code: "482913" };
  const asked: string[] = [];
  const send = async (message: { channel: string }) => { asked.push(message.channel); return message.channel === "whatsapp" ? "whatsapp" as const : "sms" as const; };
  let r = await setup({ marketer_otp_start: whatsapp }, { send }).post({ action: "start", purpose: "register", phone: "0933000111" });
  assert.deepEqual([r.status, r.body.channel], [200, "whatsapp"]);
  // WhatsApp could not deliver and SMS took over: the app says where to look.
  r = await setup({ marketer_otp_start: whatsapp }, { send: async () => "sms" as const }).post({ action: "start", purpose: "register", phone: "0933000111" });
  assert.equal(r.body.channel, "sms");
  r = await setup({ marketer_otp_resend: whatsapp }, { send }).post({ action: "resend", challenge, channel: "sms" });
  assert.deepEqual([r.status, r.body.channel], [200, "sms"]);
  // An SMS-only setup never turns into WhatsApp because the app asked.
  r = await setup({ marketer_otp_resend: { ...whatsapp, provider: "sms", channel: "sms" } }, { send }).post({ action: "resend", challenge, channel: "whatsapp" });
  assert.equal(r.body.channel, "sms");
  assert.deepEqual(asked, ["whatsapp", "sms", "sms"]);
});

test("a verified session can remember its device, and the device token verifies a later session of the same account", async () => {
  const token = "b".repeat(64);
  const answers = {
    marketer_otp_remember: (p: Record<string, unknown>) => p.p_session === session ? { ok: true, token, days: 30 } : { ok: false, code: "auth" },
    marketer_otp_trust: (p: Record<string, unknown>) => p.p_token === token ? { ok: true } : { ok: false, code: "invalid" },
  };
  const { post, calls } = setup(answers);
  assert.deepEqual((await post({ action: "remember" }, { bearer: good })).body, { token, days: 30 });
  assert.deepEqual(calls.at(-1), { name: "marketer_otp_remember", params: { p_user: user, p_session: session } });
  let r = await post({ action: "remember" });
  assert.deepEqual([r.status, r.body.code], [401, "auth"], "signed out: no device to remember");

  assert.deepEqual((await post({ action: "trust", token }, { bearer: good })).body, { verified: true });
  assert.deepEqual(calls.at(-1), { name: "marketer_otp_trust", params: { p_token: token, p_user: user, p_session: session } });
  r = await post({ action: "trust", token: "c".repeat(64) }, { bearer: good });
  assert.deepEqual([r.status, r.body.code], [400, "invalid"]);
  r = await post({ action: "trust", token: "short" }, { bearer: good });
  assert.deepEqual([r.status, r.body.code], [400, "invalid"]);
  r = await post({ action: "trust", token });
  assert.deepEqual([r.status, r.body.code], [401, "auth"]);
});

test("refusals map to the agreed codes and statuses with Arabic messages", async () => {
  const cases: [Record<string, unknown>, number, string][] = [
    [{ ok: false, code: "registered" }, 409, "registered"],
    [{ ok: false, code: "unknown" }, 404, "unknown"],
    [{ ok: false, code: "limit" }, 429, "limit"],
    [{ ok: false, code: "invalid" }, 400, "invalid"],
  ];
  for (const [answer, status, code] of cases) {
    const r = await setup({ marketer_otp_start: answer }).post({ action: "start", purpose: "reset", phone: "0933000111" });
    assert.deepEqual([r.status, r.body.code], [status, code]);
    assert.match(String(r.body.error), /[؀-ۿ]/);
  }
  const wait = await setup({ marketer_otp_resend: { ok: false, code: "wait", resend_in: 12 } }).post({ action: "resend", challenge });
  assert.deepEqual([wait.status, wait.body.code, wait.body.resend_in], [429, "wait", 12]);
  const mismatch = await setup({ marketer_otp_verify: { ok: false, code: "mismatch", left: 3 } }).post({ action: "verify", challenge, code: "000000" });
  assert.deepEqual([mismatch.status, mismatch.body.code, mismatch.body.left], [400, "mismatch", 3]);
  assert.match(String(mismatch.body.error), /3/);
  const locked = await setup({ marketer_otp_verify: { ok: false, code: "locked" } }).post({ action: "verify", challenge, code: "000000" });
  assert.deepEqual([locked.status, locked.body.code], [429, "locked"]);
  const expired = await setup({ marketer_otp_verify: { ok: false, code: "expired" } }).post({ action: "verify", challenge, code: "123456" });
  assert.deepEqual([expired.status, expired.body.code], [410, "expired"]);
});

test("input is validated before the database is asked", async () => {
  const { calls, post } = setup({});
  for (const body of [{ action: "start", purpose: "register", phone: "12345" }, { action: "start", purpose: "admin", phone: "0933000111" },
    { action: "resend", challenge: "nope" }, { action: "verify", challenge, code: "12" }, { action: "reset", ticket: "short", password: "Secret-pass1" },
    { action: "reset", ticket, password: "short" }, { action: "claim", ticket: "x", }, { action: "other" }, "not json"]) {
    const r = await post(body, { bearer: good });
    assert.ok(r.status === 400, JSON.stringify(body) + " → " + r.status);
    assert.ok(typeof r.body.code === "string");
  }
  assert.equal(calls.length, 0);
  const big = await post({ action: "start", purpose: "register", phone: "0933000111", pad: "x".repeat(3000) });
  assert.equal(big.status, 400);
  const refused = await post({ action: "start", purpose: "register", phone: "0933000111" }, { origin: "https://evil.example" });
  assert.equal(refused.status, 403);
});

test("login steps are bound to the caller's verified session", async () => {
  const { calls, post } = setup({ marketer_otp_start: { ...started, purpose: "login" }, marketer_otp_verify: { ok: true },
    marketer_otp_resend: { ...started, purpose: "login" } });
  let r = await post({ action: "start", purpose: "login" });
  assert.deepEqual([r.status, r.body.code], [401, "auth"]);
  r = await post({ action: "start", purpose: "login" }, { bearer: "forged.jwt.token" });
  assert.deepEqual([r.status, r.body.code], [401, "auth"]);
  r = await post({ action: "start", purpose: "login" }, { bearer: "sb_publishable_signed_out_app_key" });
  assert.deepEqual([r.status, r.body.code], [401, "auth"], "a signed-out app's publishable key names no session");
  assert.equal(calls.length, 0);
  r = await post({ action: "start", purpose: "login", phone: "0999999999" }, { bearer: good });
  assert.equal(r.status, 200);
  assert.deepEqual(calls[0].params, { p_purpose: "login", p_phone: null, p_user: user, p_session: session, p_client: "client-key-0123456789" });
  r = await post({ action: "resend", challenge }, { bearer: good });
  assert.deepEqual(calls[1].params, { p_challenge: challenge, p_user: user, p_session: session });
  r = await post({ action: "verify", challenge, code: "123456" }, { bearer: good });
  assert.deepEqual([r.status, r.body], [200, { verified: true }]);
  assert.deepEqual(calls[2].params, { p_challenge: challenge, p_code: "123456", p_user: user, p_session: session });
  // Without a session the database receives nulls and refuses a login challenge itself.
  await post({ action: "verify", challenge, code: "123456" });
  assert.deepEqual(calls[3].params, { p_challenge: challenge, p_code: "123456", p_user: null, p_session: null });
});

test("verify for register returns the one-time ticket", async () => {
  const r = await setup({ marketer_otp_verify: { ok: true, ticket } }).post({ action: "verify", challenge, code: "123456" });
  assert.deepEqual([r.status, r.body], [200, { verified: true, ticket }]);
});

test("reset spends the ticket, sets the password, then signs the account out; a failed password gives the ticket back", async () => {
  let passwords: [string, string][] = [];
  let ctx = setup({ marketer_otp_ticket_use: { ok: true, user_id: user, phone: "0933000111" }, marketer_otp_reset_done: { ok: true } },
    { setPassword: async (u, p) => { passwords.push([u, p]); return true; } });
  let r = await ctx.post({ action: "reset", ticket, password: "New-secret1" });
  assert.deepEqual([r.status, r.body], [200, { reset: true }]);
  assert.deepEqual(passwords, [[user, "New-secret1"]]);
  assert.deepEqual(ctx.calls.map(c => c.name), ["marketer_otp_ticket_use", "marketer_otp_reset_done", "transition_password_set"]);
  assert.deepEqual(ctx.calls[0].params, { p_ticket: ticket, p_purpose: "reset", p_phone: null });
  assert.deepEqual(ctx.calls[1].params, { p_user: user });
  assert.deepEqual(ctx.calls[2].params, { p_user: user });

  passwords = [];
  ctx = setup({ marketer_otp_ticket_use: { ok: true, user_id: user }, marketer_otp_ticket_release: null }, { setPassword: async () => false });
  r = await ctx.post({ action: "reset", ticket, password: "New-secret1" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
  assert.deepEqual(ctx.calls.map(c => c.name), ["marketer_otp_ticket_use", "marketer_otp_ticket_release"]);

  ctx = setup({ marketer_otp_ticket_use: { ok: false, code: "expired" } });
  r = await ctx.post({ action: "reset", ticket, password: "New-secret1" });
  assert.deepEqual([r.status, r.body.code], [410, "expired"]);
  assert.equal(ctx.calls.length, 1);
});

test("claim needs the session and marks it verified through the database", async () => {
  const ctx = setup({ marketer_otp_claim: (p: Record<string, unknown>) => p.p_session === session ? { ok: true } : { ok: false, code: "invalid" } });
  let r = await ctx.post({ action: "claim", ticket });
  assert.deepEqual([r.status, r.body.code], [401, "auth"]);
  r = await ctx.post({ action: "claim", ticket }, { bearer: good });
  assert.deepEqual([r.status, r.body], [200, { claimed: true }]);
  assert.deepEqual(ctx.calls[0].params, { p_ticket: ticket, p_user: user, p_session: session });
});

test("a database failure is a retryable error, and CORS preflight is answered", async () => {
  const r = await setup({ marketer_otp_start: new Error("down") }).post({ action: "start", purpose: "register", phone: "0933000111" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
  const { handler } = setup({});
  const preflight = await handler(new Request(base, { method: "OPTIONS", headers: { origin: "https://dashboard.nature-care.net" } }));
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://dashboard.nature-care.net");
});

test("the client key is a salted hash of the first forwarded address", async () => {
  const request = new Request(base, { headers: { "x-forwarded-for": "10.0.0.1, 10.0.0.2" } });
  const key = await hashedClientKey(request, "salt");
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(key, await hashedClientKey(new Request(base, { headers: { "x-forwarded-for": "10.0.0.1" } }), "salt"));
  assert.notEqual(key, await hashedClientKey(request, "other"));
});

test("the Edge endpoint shares normalization, field errors and legacy-reset policy with the app", async () => {
  const { calls, post } = setup({ marketer_otp_start: started });
  for (const phone of ["0941234567", "٠٩٤١٢٣٤٥٦٧", "+963 941-234-567", "+٩٦٣ ٩٤١-٢٣٤-٥٦٧", "\u200f٠9٤12٣٤5٦7\u2069"]) {
    assert.equal((await post({ action: "start", purpose: "register", phone })).status, 200);
    assert.equal(calls.at(-1)?.params.p_phone, "0941234567");
  }
  const count = calls.length;
  for (const [phone, code] of [["094123456", "too_short"], ["09412345678", "too_long"], ["09412x34567", "characters"],
    ["+964941234567", "prefix"], ["7654321490", "prefix"], ["0941234567+", "direction"], ["0911234567", "prefix"]]) {
    const r = await post({ action: "start", purpose: "register", phone });
    assert.equal(r.status, 400);
    assert.equal(r.body.field, "phone");
    assert.equal(r.body.phone_error, code);
    assert.ok(typeof r.body.error === "string" && r.body.error.length > 10);
  }
  assert.equal(calls.length, count, "invalid inputs never start a challenge or send a code");
  assert.equal((await post({ action: "start", purpose: "reset", phone: "+٩٦٣ ٩١١-٢٣٤-٥٦٧" })).status, 200);
  assert.equal(calls.at(-1)?.params.p_phone, "0911234567", "historical account recovery still uses its existing identity");
});

test("owner-paired tests never echo the code or send it, and reset stays on the provider", async () => {
  const device = "c".repeat(64);
  const sent: string[] = [];
  const paired = { ...started, provider: "owner_test" };
  const { calls, post } = setup({
    marketer_otp_test_start: paired, marketer_otp_resend: paired,
    marketer_otp_start: { ...started, provider: "whatsapp", channel: "whatsapp", purpose: "reset" },
  }, { send: async m => { sent.push(m.purpose); return true; } });
  for (const body of [
    { action: "start", purpose: "register", phone: "0933000111", test_device: device },
    { action: "start", purpose: "login", test_device: device },
    { action: "resend", challenge, channel: "sms" },
  ]) {
    const r = await post(body, { bearer: good });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { challenge, phone: started.phone, channel: "owner_test", expires_in: 300, resend_in: 30 });
  }
  assert.equal(calls[0].params.p_device, device);
  assert.equal(calls[1].params.p_user, user);
  assert.equal(calls[1].params.p_session, session);
  assert.deepEqual(sent, []);
  assert.equal((await post({ action: "start", purpose: "login", test_device: device })).status, 401);
  assert.equal((await post({ action: "start", purpose: "register", test_device: "bad", phone: "0933000111" })).status, 400);
  const reset = await post({ action: "start", purpose: "reset", test_device: device, phone: "0933000111" });
  assert.equal(reset.body.channel, "whatsapp");
  assert.equal(calls.at(-1)?.name, "marketer_otp_start");
  assert.equal(calls.at(-1)?.params.p_device, undefined);
  assert.deepEqual(sent, ["reset"]);
});

test("transition does not expose identity or purpose, and routes only by verified ticket", async () => {
  for (const purpose of ["register", "reset"]) {
    const ctx = setup({
      transition_start: { ...started, provider: "whatsapp", channel: "whatsapp", purpose, user_id: user },
      transition_route: { step: "password" },
      transition_claim: { ok: true },
    }, { send: async () => "whatsapp" });
    const first = await ctx.post({ action: "transition", channel: "web", phone: "+٩٦٣ ٩٣٣ ٠٠٠ ١١١" });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { challenge, phone: started.phone, channel: "whatsapp", expires_in: 300, resend_in: 30 });
    assert.equal(ctx.calls[0].params.p_phone, "0933000111");
    assert.equal((await ctx.post({ action: "route" })).status, 400);
    assert.deepEqual((await ctx.post({ action: "route", ticket })).body, { step: "password" });
    assert.deepEqual(ctx.calls[1].params, { p_ticket: ticket, p_help: false });
    assert.equal((await ctx.post({ action: "claim", transition: true, ticket })).status, 401);
    assert.equal((await ctx.post({ action: "claim", transition: true, ticket }, { bearer: good })).status, 200);
    assert.deepEqual(ctx.calls[2], { name: "transition_claim", params: { p_ticket: ticket, p_user: user, p_session: session } });
  }
  const ctx = setup({ transition_start: { ok: false, code: "mode_off" }, transition_route: { ok: false, code: "expired" } });
  assert.equal((await ctx.post({ action: "transition", channel: "supervisor", phone: "0933000111" })).status, 409);
  assert.equal((await ctx.post({ action: "help", ticket })).status, 410);
  assert.deepEqual(ctx.calls[1].params, { p_ticket: ticket, p_help: true });
});

test("owner delivery policy controls starts, choice before challenge, transition and resend",async()=>{
  const real={...started,provider:"whatsapp",channel:"whatsapp",code:"012345"};
  const request={action:"start",purpose:"register",phone:"0933000111",surface:"web"};
  const sent: Parameters<NonNullable<Dependencies["send"]>>[0][]=[];
  let mode="choice";
  const api=setup({marketer_otp_start:real,transition_start:real,marketer_otp_resend:real},{
    delivery:async()=>mode,send:async m=>{ sent.push(m);return m.channel; }
  });
  assert.equal((await api.post(request)).body.choose,true);
  assert.equal(api.calls.length,0);
  assert.equal((await api.post({...request,delivery:"sms"})).body.channel,"sms");
  assert.equal(sent[0].surface,"web");
  assert.equal(sent[0].fallback,undefined);
  mode="sms_first";
  await api.post({...request,action:"transition",channel:"supervisor",surface:"supervisor"});
  assert.equal(sent[1].fallback,"whatsapp");
  mode="sms_only";
  await api.post({action:"resend",challenge,surface:"web",delivery:"whatsapp"});
  assert.equal(sent[2].channel,"sms");
  assert.equal(sent[2].fallback,undefined);
  mode="whatsapp_first";
  await api.post({...request,delivery:"sms"});
  assert.equal(sent[3].channel,"whatsapp");
  assert.equal((await api.post({...request,surface:"bad"})).status,400);
  assert.equal(sent.length,4);
});
