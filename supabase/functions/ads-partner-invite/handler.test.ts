import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createPartnerInviteHandler } from "./handler.ts";

const origin = "https://dashboard.nature-care.net";
const token = "a1".repeat(32);
const inviteId = "30000000-0000-4000-8000-000000000001";
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const post = (body: unknown, from = origin) => new Request("https://example.supabase.co/functions/v1/ads-partner-invite",
  { method: "POST", headers: { origin: from, "content-type": "application/json" }, body: JSON.stringify(body) });

function handlerWith({ rpc, invite, reset }: {
  rpc: (name: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null };
  invite?: (email: string, options: unknown) => { data?: unknown; error?: { code?: string } | null };
  reset?: (email: string, options: unknown) => { data?: unknown; error?: unknown };
}) {
  return createPartnerInviteHandler({
    allowedOrigin: origin,
    service: {
      rpc: async (name: string, args: Record<string, unknown>) => ({ error: null, ...rpc(name, args) }),
      auth: { admin: { inviteUserByEmail: async (email: string, options: unknown) => ({ error: null, ...(invite?.(email, options) ?? {}) }) } },
    },
    publicAuth: { resetPasswordForEmail: async (email: string, options: unknown) => ({ error: null, ...(reset?.(email, options) ?? {}) }) },
  });
}

test("the invite page shows the agency, a masked email and the expiry from the hashed token only", async () => {
  const handler = handlerWith({ rpc(name, args) {
    assert.equal(name, "ads_partner_invite_open");
    assert.deepEqual(args, { p_token_hash: sha(token) });
    return { data: { status: "pending", partner_name: "وكالة الضياء", email_hint: "r•••@diaa.example", expires_at: "2026-12-07T10:00:00Z" } };
  } });
  const response = await handler(post({ action: "open", token }));
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await response.json(), { status: "pending", partner_name: "وكالة الضياء", email_hint: "r•••@diaa.example",
    expires_at: "2026-12-07T10:00:00Z" });
  assert.equal((await handler(post({ action: "open", token: "short" }))).status, 400);
  assert.equal((await handler(post({ action: "open", token }, "https://evil.example"))).status, 403);
});

test("sending the verification link uses hosted Auth for the invited email and records the result without returning a link", async () => {
  const calls: unknown[] = [];
  const handler = handlerWith({
    rpc(name, args) {
      calls.push([name, args]);
      if (name === "ads_partner_invite_send") return { data: { invite_id: inviteId, email: "rep@diaa.example", existing_user: false } };
      return { data: true };
    },
    invite(email, options) { calls.push(["invite", email, options]); return { data: { user: { id: "30000000-0000-4000-8000-000000000009" } } }; },
  });
  const response = await handler(post({ action: "send", token }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body, { ok: true });
  assert.deepEqual(calls, [
    ["ads_partner_invite_send", { p_token_hash: sha(token) }],
    ["invite", "rep@diaa.example", { redirectTo: "https://dashboard.nature-care.net/account-setup.html" }],
    ["ads_partner_invite_sent", { p_invite: inviteId, p_success: true, p_auth_user: "30000000-0000-4000-8000-000000000009" }],
  ]);
});

test("an existing account gets a password link, a taken email falls back to it, and refusals keep their reason", async () => {
  const sent: string[] = [];
  let existing = true, message: string | null = null;
  const handler = handlerWith({
    rpc(name) {
      if (name === "ads_partner_invite_send") {
        return message ? { error: { message } } : { data: { invite_id: inviteId, email: "rep@diaa.example", existing_user: existing } };
      }
      return { data: true };
    },
    invite() { sent.push("invite"); return { error: { code: "email_exists" } }; },
    reset() { sent.push("reset"); return {}; },
  });
  assert.equal((await handler(post({ action: "send", token }))).status, 200);
  existing = false;
  assert.equal((await handler(post({ action: "send", token }))).status, 200);
  assert.deepEqual(sent, ["reset", "invite", "reset"]);
  message = "أُرسل رابط التحقق للتو. انتظر دقيقة قبل طلب رابط جديد";
  const cooling = await handler(post({ action: "send", token }));
  assert.deepEqual([cooling.status, (await cooling.json()).error], [429, message]);
  message = "الدعوة لم تعد صالحة. اطلب من NatureCare دعوة جديدة";
  assert.equal((await handler(post({ action: "send", token }))).status, 410);
  message = "تحتاج الدعوة مراجعة من NatureCare قبل التفعيل";
  assert.equal((await handler(post({ action: "send", token }))).status, 409);
  message = "relation does not exist";
  const broken = await handler(post({ action: "send", token }));
  assert.deepEqual([broken.status, /relation/.test((await broken.json()).error)], [503, false]);
});

test("a failed email is recorded as failed and reported without the address", async () => {
  const recorded: unknown[] = [];
  const handler = handlerWith({
    rpc(name, args) {
      if (name === "ads_partner_invite_send") return { data: { invite_id: inviteId, email: "rep@diaa.example", existing_user: false } };
      recorded.push(args);
      return { data: true };
    },
    invite() { return { error: { code: "over_email_send_rate_limit" } }; },
  });
  const response = await handler(post({ action: "send", token }));
  const text = await response.text();
  assert.equal(response.status, 502);
  assert.equal(text.includes("rep@diaa.example"), false);
  assert.deepEqual(recorded, [{ p_invite: inviteId, p_success: false, p_auth_user: null }]);
});
