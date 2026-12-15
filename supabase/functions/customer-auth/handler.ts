import { validateSyrianMobile } from "../_shared/syrian-mobile.ts";
import { readBoundedFormText } from "../_shared/request-body.ts";
// Sign-in for the customer app (docs/customer-app-plan.ar.md, section 4.2). Customers have no password: a one-time
// code for the purpose 'customer' gives a ticket, and the ticket gives a session. The database judges every step
// (customer_otp_start, the shared marketer_otp_resend/verify, customer_otp_session; service role only). This handler
// validates input, sends the code through the configured provider, creates the Auth user of a new customer from her
// sign-up (Auth's insert turns it into the customer account) and returns a one-time sign-in token that the app
// exchanges for its session (supabase.auth.verifyOtp with type 'magiclink').

type Data = Record<string, unknown>;
export type CodeMessage = { phone: string; code: string; channel: "sms" | "whatsapp"; purpose: string };

export type Dependencies = {
  // Service-role RPC; throws on a transport or database error.
  rpc(name: string, params: Data): Promise<unknown>;
  // Create the Auth user of a new customer, carrying her sign-up. True on success.
  createUser(email: string, signup: string): Promise<boolean>;
  // A one-time sign-in token (hashed) for an existing customer address, or null.
  signInToken(email: string): Promise<string | null>;
  // Deliver the code with a real provider (the channel that carried it, or true), false when none could; null until a
  // provider is connected.
  send: null | ((message: CodeMessage & { phoneNumber: string; challenge: string }) => Promise<boolean | "sms" | "whatsapp">);
  // The allowed CORS origin for a browser origin, or null when refused.
  allowedOrigin(origin: string): string | null;
  clientKey(request: Request): Promise<string>;
  corsHeaders(origin: string): Record<string, string>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ticketPattern = /^[0-9a-f]{64}$/;
const customerAddress = /^09[0-9]{8}@customer\.naturecare\.local$/;

export const customerErrors: Record<string, { status: number; error: string }> = {
  mismatch: { status: 400, error: "الرمز غير صحيح." },
  locked: { status: 429, error: "تجاوزت عدد المحاولات. اطلب رمزاً جديداً." },
  expired: { status: 410, error: "انتهت صلاحية الرمز. اطلب رمزاً جديداً." },
  wait: { status: 429, error: "انتظر قليلاً قبل طلب رمز جديد." },
  limit: { status: 429, error: "طلبت رموزاً كثيرة. أعد المحاولة بعد ساعة." },
  name: { status: 422, error: "اكتب اسمك (من حرفين إلى 80 حرفاً)." },
  suspended: { status: 403, error: "هذا الحساب موقوف. تواصل مع الدعم." },
  invalid: { status: 400, error: "الطلب غير صالح أو انتهت صلاحيته. ابدأ من جديد." },
  unavailable: { status: 503, error: "تعذّر إكمال الدخول الآن. أعد المحاولة بعد قليل." },
};

function data(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function attemptsLeft(left: number): string {
  if (left === 1) return "بقيت لك محاولة واحدة.";
  if (left === 2) return "بقيت لك محاولتان.";
  return `بقيت لك ${left} محاولات.`;
}

export function customerAuthHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const sent = request.headers.get("origin");
    const origin = sent ? deps.allowedOrigin(sent) : "*";
    const headers = deps.corsHeaders(origin || "");
    const reply = (body: Data, status = 200) => Response.json(body, { status, headers });
    const fail = (code: string, extra: Data = {}, error?: string) => {
      const known = customerErrors[code] || customerErrors.invalid;
      let message = error || known.error;
      if (code === "mismatch" && typeof extra.left === "number") message = `الرمز غير صحيح. ${attemptsLeft(extra.left)}`;
      if (code === "wait" && typeof extra.resend_in === "number") message = `انتظر ${extra.resend_in} ثانية قبل طلب رمز جديد.`;
      return reply({ error: message, code: customerErrors[code] ? code : "invalid", ...extra }, known.status);
    };
    if (!origin) return reply({ error: "غير مسموح", code: "invalid" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return fail("invalid");

    // Start/resend reply: the plain code goes to the provider, or (fixed provider only) back as demo_code.
    const challengeReply = async (result: Data, asked?: unknown) => {
      if (!result.ok) return fail(String(result.code), result.code === "wait" ? { resend_in: result.resend_in } : {});
      const fixed = result.provider === "fixed";
      let channel = result.channel === "whatsapp" && asked !== "sms" ? "whatsapp" : "sms";
      if (!fixed) {
        if (!deps.send) return fail("unavailable");
        const delivered = await deps.send({ phone: String(result.phone), phoneNumber: String(result.to), code: String(result.code),
          channel: channel as "sms" | "whatsapp", purpose: String(result.purpose), challenge: String(result.challenge) }).catch(() => false);
        if (!delivered) return fail("unavailable");
        if (delivered === "sms" || delivered === "whatsapp") channel = delivered;
      } else channel = String(result.channel);
      return reply({ challenge: result.challenge, phone: result.phone, channel, expires_in: result.expires_in,
        resend_in: result.resend_in, ...(fixed ? { demo_code: result.code } : {}) });
    };

    try {
      const raw = await readBoundedFormText(request, 2048);
      if (raw === null) return fail("invalid", {}, "طلب كبير.");
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch { return fail("invalid"); }
      const body = data(parsed);

      if (body.action === "start") {
        const phone = validateSyrianMobile(typeof body.phone === "string" ? body.phone : "");
        if (!phone.valid) return fail("invalid", { field: "phone", phone_error: phone.error }, phone.message ?? undefined);
        return challengeReply(data(await deps.rpc("customer_otp_start", { p_phone: phone.local, p_client: await deps.clientKey(request) })));
      }

      if (body.action === "resend") {
        if (typeof body.challenge !== "string" || !uuid.test(body.challenge)) return fail("invalid");
        return challengeReply(data(await deps.rpc("marketer_otp_resend", { p_challenge: body.challenge, p_user: null, p_session: null })),
          body.channel);
      }

      if (body.action === "verify") {
        if (typeof body.challenge !== "string" || !uuid.test(body.challenge)) return fail("invalid");
        if (typeof body.code !== "string" || !/^[0-9]{6}$/.test(body.code.trim()))
          return fail("mismatch", {}, "اكتب الرمز المكوّن من 6 أرقام.");
        const result = data(await deps.rpc("marketer_otp_verify",
          { p_challenge: body.challenge, p_code: body.code.trim(), p_user: null, p_session: null }));
        if (!result.ok || typeof result.ticket !== "string")
          return fail(String(result.code ?? "invalid"), result.code === "mismatch" ? { left: result.left } : {});
        return reply({ verified: true, ticket: result.ticket });
      }

      if (body.action === "session") {
        if (typeof body.ticket !== "string" || !ticketPattern.test(body.ticket)) return fail("invalid");
        const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : null;
        const result = data(await deps.rpc("customer_otp_session", { p_ticket: body.ticket, p_name: name }));
        if (!result.ok) return fail(String(result.code));
        const email = String(result.email ?? "");
        if (!customerAddress.test(email)) return fail("unavailable");
        if (result.created === true) {
          if (typeof result.signup !== "string" || !await deps.createUser(email, result.signup).catch(() => false)) return fail("unavailable");
        }
        const token = await deps.signInToken(email).catch(() => null);
        if (!token) return fail("unavailable");
        return reply({ email, token_hash: token, created: result.created === true });
      }

      return fail("invalid");
    } catch {
      return fail("unavailable");
    }
  };
}
