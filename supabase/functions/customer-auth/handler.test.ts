import assert from "node:assert/strict";
import { test } from "node:test";
import { customerAuthHandler, type Dependencies } from "./handler.ts";

const base = "https://example.supabase.co/functions/v1/customer-auth";
const challenge = "20000000-0000-4000-8000-000000000003";
const signup = "20000000-0000-4000-8000-000000000004";
const ticket = "d".repeat(64);
const started = { ok: true, challenge, phone: "09•• ••• 111", to: "0933000111", channel: "sms", provider: "fixed", code: "123456",
  purpose: "customer", expires_in: 300, resend_in: 30 };

type Call = { name: string; params: Record<string, unknown> };
function setup(answers: Record<string, unknown | ((p: Record<string, unknown>) => unknown)>, overrides: Partial<Dependencies> = {}) {
  const calls: Call[] = [];
  const created: { email: string; signup: string }[] = [];
  const handler = customerAuthHandler({
    async rpc(name, params) {
      calls.push({ name, params });
      const answer = answers[name];
      if (answer instanceof Error) throw answer;
      return typeof answer === "function" ? (answer as (p: Record<string, unknown>) => unknown)(params) : answer;
    },
    createUser: async (email, id) => { created.push({ email, signup: id }); return true; },
    signInToken: async email => email.endsWith("@customer.naturecare.local") ? "hashed-" + email.slice(0, 10) : null,
    send: null,
    allowedOrigin: origin => origin === "https://shop.nature-care.net" ? origin : null,
    clientKey: async () => "client-key-0123456789",
    corsHeaders: origin => ({ "access-control-allow-origin": origin }),
    ...overrides,
  });
  const post = async (body: unknown, origin?: string) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (origin) headers.origin = origin;
    const response = await handler(new Request(base, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  return { calls, created, post };
}

test("start checks the phone, asks for a customer code and returns the demo code only for the fixed provider", async () => {
  const { calls, post } = setup({ customer_otp_start: started });
  let r = await post({ action: "start", phone: " 0933000111 " });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { challenge, phone: "09•• ••• 111", channel: "sms", expires_in: 300, resend_in: 30, demo_code: "123456" });
  assert.deepEqual(calls[0], { name: "customer_otp_start", params: { p_phone: "0933000111", p_client: "client-key-0123456789" } });
  r = await post({ action: "start", phone: "12345" });
  assert.deepEqual([r.status, r.body.code, r.body.field], [400, "invalid", "phone"]);
  assert.equal(calls.length, 1, "an invalid phone never reaches the database");
});

test("a real provider carries the code, which never comes back to the app", async () => {
  const sent: unknown[] = [];
  const sms = { ...started, provider: "whatsapp", channel: "whatsapp", code: "482913" };
  let r = await setup({ customer_otp_start: sms }, { send: async message => { sent.push(message); return "whatsapp"; } })
    .post({ action: "start", phone: "0933000111" });
  assert.deepEqual([r.status, r.body.channel, r.body.demo_code], [200, "whatsapp", undefined]);
  assert.equal(JSON.stringify(r.body).includes("482913"), false);
  assert.deepEqual(sent, [{ phone: "09•• ••• 111", phoneNumber: "0933000111", code: "482913", channel: "whatsapp", purpose: "customer", challenge }]);
  r = await setup({ customer_otp_start: sms }).post({ action: "start", phone: "0933000111" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
});

test("resend and verify use the shared code functions without a session", async () => {
  const { calls, post } = setup({
    marketer_otp_resend: started,
    marketer_otp_verify: (p: Record<string, unknown>) => p.p_code === "123456" ? { ok: true, ticket } : { ok: false, code: "mismatch", left: 2 },
  });
  assert.equal((await post({ action: "resend", challenge })).status, 200);
  assert.deepEqual(calls[0].params, { p_challenge: challenge, p_user: null, p_session: null });
  assert.deepEqual((await post({ action: "verify", challenge, code: " 123456 " })).body, { verified: true, ticket });
  const wrong = await post({ action: "verify", challenge, code: "000000" });
  assert.deepEqual([wrong.status, wrong.body.code, wrong.body.left], [400, "mismatch", 2]);
  assert.match(String(wrong.body.error), /محاولتان|محاولات/);
  assert.equal((await post({ action: "verify", challenge: "nope", code: "123456" })).body.code, "invalid");
});

test("a new phone gives its name once and gets an account and a sign-in token", async () => {
  const answers = {
    customer_otp_session: (p: Record<string, unknown>) => p.p_name
      ? { ok: true, created: true, email: "0933000111@customer.naturecare.local", signup }
      : { ok: false, code: "name" },
  };
  const { post, created, calls } = setup(answers);
  let r = await post({ action: "session", ticket });
  assert.deepEqual([r.status, r.body.code], [422, "name"]);
  assert.match(String(r.body.error), /اسم/);
  assert.equal(created.length, 0);
  r = await post({ action: "session", ticket, name: "  سلمى " });
  assert.deepEqual(calls.at(-1), { name: "customer_otp_session", params: { p_ticket: ticket, p_name: "سلمى" } });
  assert.deepEqual(created, [{ email: "0933000111@customer.naturecare.local", signup }]);
  assert.deepEqual(r.body, { email: "0933000111@customer.naturecare.local", token_hash: "hashed-0933000111", created: true });
});

test("a known phone signs in without creating anything", async () => {
  const { post, created } = setup({ customer_otp_session: { ok: true, created: false, email: "0944000222@customer.naturecare.local",
    user_id: "20000000-0000-4000-8000-000000000005" } });
  const r = await post({ action: "session", ticket });
  assert.deepEqual(r.body, { email: "0944000222@customer.naturecare.local", token_hash: "hashed-0944000222", created: false });
  assert.equal(created.length, 0);
});

test("a failed account or token is unavailable, and refusals keep their codes", async () => {
  const fresh = { customer_otp_session: { ok: true, created: true, email: "0933000111@customer.naturecare.local", signup } };
  let r = await setup(fresh, { createUser: async () => false }).post({ action: "session", ticket, name: "سلمى" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
  r = await setup(fresh, { signInToken: async () => null }).post({ action: "session", ticket, name: "سلمى" });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"]);
  for (const [code, status] of [["suspended", 403], ["expired", 410], ["invalid", 400]] as const) {
    r = await setup({ customer_otp_session: { ok: false, code } }).post({ action: "session", ticket });
    assert.deepEqual([r.status, r.body.code], [status, code]);
    assert.match(String(r.body.error), /[؀-ۿ]/);
  }
  r = await setup({}).post({ action: "session", ticket: "short" });
  assert.deepEqual([r.status, r.body.code], [400, "invalid"]);
  r = await setup({ customer_otp_session: { ok: true, created: false, email: "x@sales.naturecare.local" } }).post({ action: "session", ticket });
  assert.deepEqual([r.status, r.body.code], [503, "unavailable"], "never a sign-in token for a non-customer address");
});

test("only the shop origin and apps without an origin may call it", async () => {
  const { post } = setup({ customer_otp_start: started });
  assert.equal((await post({ action: "start", phone: "0933000111" }, "https://shop.nature-care.net")).status, 200);
  assert.equal((await post({ action: "start", phone: "0933000111" }, "https://evil.example")).status, 403);
  assert.equal((await post("not json")).body.code, "invalid");
  assert.equal((await post({ action: "nope" })).body.code, "invalid");
});
