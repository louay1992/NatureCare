import { corsHeaders } from "../_shared/admin-set-password.ts";
import { adminSetupOrigin, businessRequestOrigin } from "../_shared/app-origins.ts";

// The invite link an owner sends to an ads funding agency. The invitee has no account yet, so this endpoint takes only the
// invite's secret token, hashes it, and answers through narrow service functions: it shows the agency and a masked email,
// and asks hosted Auth to send the verification email to the invited address. It never returns a link, a token or the
// full email address.

type Rpc = (name: string, args: Record<string, unknown>) => Promise<{ data?: unknown; error?: { message?: string } | null }>;
type Deps = {
  allowedOrigin: string;
  service: { rpc: Rpc; auth: { admin: { inviteUserByEmail(email: string, options: unknown): Promise<any> } } };
  publicAuth: { resetPasswordForEmail(email: string, options: unknown): Promise<any> };
};

const tokenPattern = /^[0-9a-f]{64}$/;

async function sha256(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

function asData(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function createPartnerInviteHandler({ allowedOrigin, service, publicAuth }: Deps) {
  return async (req: Request): Promise<Response> => {
    const origin = businessRequestOrigin(req.headers.get("origin"), allowedOrigin);
    const headers = { ...corsHeaders(origin || allowedOrigin), "content-type": "application/json", "referrer-policy": "no-referrer" };
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (!origin) return json({ error: "غير مسموح" }, 403);
    if (req.method === "OPTIONS") return new Response(null, { headers });
    if (req.method !== "POST") return json({ error: "طلب غير صالح" }, 405);
    try {
      const raw = await req.text();
      if (raw.length > 1024) return json({ error: "طلب غير صالح" }, 400);
      let body: Record<string, unknown>;
      try { body = asData(JSON.parse(raw)); } catch { return json({ error: "طلب غير صالح" }, 400); }
      if (typeof body.token !== "string" || !tokenPattern.test(body.token)) return json({ error: "رابط الدعوة غير مكتمل. افتح الرابط كما وصلك." }, 400);
      const hash = await sha256(body.token);

      if (body.action === "open") {
        const { data, error } = await service.rpc("ads_partner_invite_open", { p_token_hash: hash });
        if (error) return json({ error: "تعذّر قراءة الدعوة الآن. أعد المحاولة بعد قليل." }, 503);
        const invite = asData(data);
        return json({ status: invite.status, partner_name: invite.partner_name ?? null, email_hint: invite.email_hint ?? null,
          expires_at: invite.expires_at ?? null });
      }
      if (body.action !== "send") return json({ error: "طلب غير صالح" }, 400);

      const { data, error } = await service.rpc("ads_partner_invite_send", { p_token_hash: hash });
      if (error) {
        const message = error.message || "";
        if (/انتظر دقيقة/.test(message)) return json({ error: message }, 429);
        if (/لم تعد صالحة/.test(message)) return json({ error: message }, 410);
        if (/مراجعة من NatureCare/.test(message)) return json({ error: message }, 409);
        return json({ error: "تعذّر تجهيز رابط التحقق. أعد المحاولة بعد قليل." }, 503);
      }
      const invite = asData(data);
      if (typeof invite.invite_id !== "string" || typeof invite.email !== "string") {
        return json({ error: "تعذّر تجهيز رابط التحقق. أعد المحاولة بعد قليل." }, 503);
      }
      const email = invite.email;
      const options = { redirectTo: adminSetupOrigin(allowedOrigin) + "/account-setup.html" };
      let sent: any;
      try {
        sent = invite.existing_user === true
          ? await publicAuth.resetPasswordForEmail(email, options)
          : await service.auth.admin.inviteUserByEmail(email, options);
        // The address may have registered between the reservation and this call: it then gets a password link instead.
        if (sent?.error && ["email_exists", "user_already_exists"].includes(sent.error.code)) {
          sent = await publicAuth.resetPasswordForEmail(email, options);
        }
      } catch {
        sent = { error: true };
      }
      const recorded = await service.rpc("ads_partner_invite_sent", { p_invite: invite.invite_id, p_success: !sent?.error,
        p_auth_user: sent?.data?.user?.id ?? null });
      if (sent?.error) return json({ error: "تعذّر إرسال رسالة التحقق الآن. انتظر دقيقة ثم أعد المحاولة، أو تواصل مع NatureCare." }, 502);
      if (recorded.error || recorded.data !== true) return json({ error: "أُرسلت الرسالة لكن تعذّر تأكيد تسجيلها. أعد المحاولة بعد دقيقة." }, 503);
      return json({ ok: true });
    } catch {
      return json({ error: "تعذّر إكمال الطلب. أعد المحاولة بعد قليل." }, 503);
    }
  };
}
