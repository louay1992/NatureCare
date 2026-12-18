import { validateSyrianMobile } from "../_shared/syrian-mobile.ts";
import { readBoundedFormText } from "../_shared/request-body.ts";
// One-time codes for the marketer app: registration, two-factor sign-in and password reset. The database judges every
// step (marketer_otp_* functions, service role only); this handler validates input, binds login steps to the caller's
// live session, sends the code through the configured provider and maps outcomes to the app's Arabic messages.
// With provider 'fixed' (no SMS/WhatsApp provider yet) nothing is sent and the reply carries demo_code. The server selects a
// permitted delivery path before sending. The reply names the channel that carried it.

type Data = Record<string, unknown>;
export type Identity = { user: string; session: string };
type Surface = "marketer" | "supervisor" | "web";
export type OtpMessage = { surface?: Surface; fallback?: "whatsapp" | "none"; phone: string; code: string; channel: "sms" | "whatsapp"; purpose: string };

export type Dependencies = {
  delivery?: () => Promise<string>;
  // Service-role RPC; throws on a transport or database error.
  rpc(name: string, params: Data): Promise<unknown>;
  // The caller's user and live session from a verified JWT, or null.
  identify(bearer: string): Promise<Identity | null>;
  // Set the account's password (Auth admin API). True on success.
  setPassword(user: string, password: string): Promise<boolean>;
  // Deliver the code with a real provider: the channel that carried it (or true), false when none could. Null until a
  // provider is connected.
  send: null | ((message: OtpMessage & { phoneNumber: string; challenge: string }) => Promise<boolean | "sms" | "whatsapp">);
  // The allowed CORS origin for a browser origin, or null when refused.
  allowedOrigin(origin: string): string | null;
  clientKey(request: Request): Promise<string>;
  passwordProblem(password: string): string | null;
  corsHeaders(origin: string): Record<string, string>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ticketPattern = /^[0-9a-f]{64}$/;

export const otpErrors: Record<string, { status: number; error: string }> = {
  test_inactive: { status: 403, error: "لم يعد الاختبار مفعّلاً لهذا الجهاز. عودي للدخول وأنهي الربط لاستخدام راسل." },
  mismatch: { status: 400, error: "الرمز غير صحيح." },
  locked: { status: 429, error: "تجاوزتِ عدد المحاولات. اطلبي رمزاً جديداً." },
  expired: { status: 410, error: "انتهت صلاحية الرمز. اطلبي رمزاً جديداً." },
  wait: { status: 429, error: "انتظري قليلاً قبل طلب رمز جديد." },
  limit: { status: 429, error: "طلبتِ رموزاً كثيرة. أعيدي المحاولة بعد ساعة." },
  mode_off: { status: 409, error: "انتهت فترة الانتقال. استخدمي تسجيل الدخول العادي." },
  registered: { status: 409, error: "هذا الرقم مسجّل مسبقاً. سجّلي الدخول، أو استعيدي كلمة المرور." },
  unknown: { status: 404, error: "لا يوجد حساب مسوّقة بهذا الرقم. تأكدي من الرقم." },
  invalid: { status: 400, error: "الطلب غير صالح أو انتهت صلاحيته. ابدئي من جديد." },
  auth: { status: 401, error: "سجّلي الدخول مجدداً." },
  unavailable: { status: 503, error: "تعذّر إرسال الرمز الآن. أعيدي المحاولة بعد قليل." },
};

function data(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

export function marketerOtpHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    const sent = request.headers.get("origin");
    const origin = sent ? deps.allowedOrigin(sent) : "*";
    const headers = deps.corsHeaders(origin || "");
    headers["Cache-Control"] = "no-store";
    const reply = (body: Data, status = 200) => Response.json(body, { status, headers });
    const fail = (code: string, extra: Data = {}, error?: string) => {
      const known = otpErrors[code] || otpErrors.invalid;
      let message = error || known.error;
      if (code === "mismatch" && typeof extra.left === "number") message = `الرمز غير صحيح. بقي لكِ ${extra.left} ${extra.left === 1 ? "محاولة" : "محاولات"}.`;
      if (code === "wait" && typeof extra.resend_in === "number") message = `انتظري ${extra.resend_in} ثانية قبل طلب رمز جديد.`;
      return reply({ error: message, code: otpErrors[code] ? code : "invalid", ...extra }, known.status);
    };
    if (!origin) return reply({ error: "غير مسموح", code: "invalid" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return fail("invalid");

    const bearer = (request.headers.get("authorization") || "").startsWith("Bearer ")
      ? request.headers.get("authorization")!.slice(7) : "";
    // Only a user JWT can name a session; the publishable or anon key an app sends when signed out cannot.
    const caller = async () => bearer.split(".").length === 3 ? await deps.identify(bearer).catch(() => null) : null;

    let surface: Surface | undefined;
    let mode = "legacy";
    let preferred: "whatsapp" | "sms" | undefined;
    // Start/resend reply: the plain code goes to the provider, or (fixed provider only) back as demo_code.
    const challengeReply = async (result: Data, asked?: unknown) => {
      if (!result.ok) return fail(String(result.code), result.code === "wait" ? { resend_in: result.resend_in } : {});
      if (result.provider === "owner_test") {
        if (result.purpose !== "register" && result.purpose !== "login") return fail("invalid");
        return reply({ challenge: result.challenge, phone: result.phone, channel: "owner_test",
          expires_in: result.expires_in, resend_in: result.resend_in });
      }
      const fixed = result.provider === "fixed";
      if (!fixed && !/^[0-9]{6}$/.test(String(result.code ?? ""))) return fail("unavailable");
      let channel = result.channel === "whatsapp" && asked !== "sms" ? "whatsapp" : "sms";
      if (!fixed) {
        if (!deps.send) return fail("unavailable");
        const explicitSms = asked === "sms";
        if (mode === "sms_only" || mode === "sms_first") channel = "sms";
        if (mode === "whatsapp_first" || mode === "choice")
          channel = explicitSms || (mode === "choice" && preferred === "sms") ? "sms" : "whatsapp";
        const fallback = mode === "sms_first" && !explicitSms ? "whatsapp" as const :
          mode === "choice" && preferred === "whatsapp" ? "none" as const : undefined;
        const delivered = await deps.send({ phone: String(result.phone), phoneNumber: String(result.to), code: String(result.code),
          ...(surface ? { surface } : {}), ...(fallback ? { fallback } : {}),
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
      const action = body.action;
      if (action === "start" || action === "transition" || action === "resend") {
        const target = body.surface;
        if (target !== undefined && target !== "web" && target !== "marketer" && target !== "supervisor") return fail("invalid");
        if (target && action === "transition" && body.channel !== target) return fail("invalid");
        surface = target;
        if (body.delivery !== undefined && body.delivery !== "sms" && body.delivery !== "whatsapp") return fail("invalid");
        preferred = body.delivery;
        if (deps.delivery) {
          mode = await deps.delivery();
          if (!["whatsapp_first","sms_first","sms_only","choice","fixed"].includes(mode)) return fail("unavailable");
          // Never issue a challenge while asking. Older clients do not know the choice screen.
          const paired = action === "start" && body.test_device !== undefined && body.purpose !== "reset";
          if (mode === "choice" && surface && !preferred && !paired && action !== "resend") return reply({choose:true});
        }
      }

      if (action === "transition") {
        const phone = validateSyrianMobile(typeof body.phone === "string" ? body.phone : "", { allowLegacyPrefix: true });
        if (!phone.valid || !["marketer","supervisor","web"].includes(String(body.channel))) return fail("invalid");
        return challengeReply(data(await deps.rpc("transition_start", {
          p_channel: body.channel, p_device: typeof body.device === "string" ? body.device : null,
          p_phone: phone.local, p_client: await deps.clientKey(request),
        })));
      }

      if (action === "route" || action === "help") {
        if (typeof body.ticket !== "string" || !ticketPattern.test(body.ticket)) return fail("invalid");
        const route = data(await deps.rpc("transition_route", { p_ticket: body.ticket, p_help: action === "help" }));
        if (!route.step) return fail("expired");
        return reply(route);
      }

      if (action === "start") {
        const paired = body.purpose !== "reset" && body.test_device !== undefined;
        if (paired && (typeof body.test_device !== "string" || !ticketPattern.test(body.test_device))) return fail("invalid");
        const start = (params: Data) => paired
          ? deps.rpc("marketer_otp_test_start", { ...params, p_device: body.test_device })
          : deps.rpc("marketer_otp_start", params);
        if (body.purpose === "login") {
          const who = await caller();
          if (!who) return fail("auth");
          return challengeReply(data(await start(
            { p_purpose: "login", p_phone: null, p_user: who.user, p_session: who.session, p_client: await deps.clientKey(request) })));
        }
        if (body.purpose !== "register" && body.purpose !== "reset") return fail("invalid");
        const phone = validateSyrianMobile(typeof body.phone === "string" ? body.phone : "", { allowLegacyPrefix: body.purpose === "reset" });
        if (!phone.valid) return fail("invalid", { field: "phone", phone_error: phone.error }, phone.message ?? undefined);
        return challengeReply(data(await start(
          { p_purpose: body.purpose, p_phone: phone.local, p_user: null, p_session: null, p_client: await deps.clientKey(request) })));
      }

      if (action === "resend") {
        if (typeof body.challenge !== "string" || !uuid.test(body.challenge)) return fail("invalid");
        const who = await caller();
        return challengeReply(data(await deps.rpc("marketer_otp_resend",
          { p_challenge: body.challenge, p_user: who?.user ?? null, p_session: who?.session ?? null })), body.channel);
      }

      if (action === "verify") {
        if (typeof body.challenge !== "string" || !uuid.test(body.challenge)) return fail("invalid");
        if (typeof body.code !== "string" || !/^[0-9]{6}$/.test(body.code.trim()))
          return fail("mismatch", {}, "اكتبي الرمز المكوّن من 6 أرقام.");
        const who = await caller();
        const result = data(await deps.rpc("marketer_otp_verify",
          { p_challenge: body.challenge, p_code: body.code.trim(), p_user: who?.user ?? null, p_session: who?.session ?? null }));
        if (!result.ok) return fail(String(result.code), result.code === "mismatch" ? { left: result.left } : {});
        return reply({ verified: true, ...(typeof result.ticket === "string" ? { ticket: result.ticket } : {}) });
      }

      if (action === "reset") {
        if (typeof body.ticket !== "string" || !ticketPattern.test(body.ticket)) return fail("invalid");
        if (typeof body.password !== "string") return fail("invalid", {}, "اكتبي كلمة المرور الجديدة.");
        const problem = deps.passwordProblem(body.password);
        if (problem) return fail("invalid", {}, problem);
        const used = data(await deps.rpc("marketer_otp_ticket_use", { p_ticket: body.ticket, p_purpose: "reset", p_phone: null }));
        if (!used.ok) return fail(String(used.code));
        if (!await deps.setPassword(String(used.user_id), body.password).catch(() => false)) {
          await deps.rpc("marketer_otp_ticket_release", { p_ticket: body.ticket }).catch(() => {});
          return fail("unavailable", {}, "تعذّر حفظ كلمة المرور الجديدة. أعيدي المحاولة.");
        }
        await deps.rpc("marketer_otp_reset_done", { p_user: used.user_id });
        await deps.rpc("transition_password_set", { p_user: used.user_id }).catch(() => {});
        return reply({ reset: true });
      }

      // «تذكّري هذا الجهاز»: a session that passed the code gets a device token; the token verifies her later sessions.
      if (action === "remember") {
        const who = await caller();
        if (!who) return fail("auth");
        const result = data(await deps.rpc("marketer_otp_remember", { p_user: who.user, p_session: who.session }));
        if (!result.ok || typeof result.token !== "string") return fail(String(result.code ?? "auth"));
        return reply({ token: result.token, days: result.days });
      }

      if (action === "trust") {
        const who = await caller();
        if (!who) return fail("auth");
        if (typeof body.token !== "string" || !ticketPattern.test(body.token)) return fail("invalid");
        const result = data(await deps.rpc("marketer_otp_trust", { p_token: body.token, p_user: who.user, p_session: who.session }));
        if (!result.ok) return fail(String(result.code));
        return reply({ verified: true });
      }

      if (action === "claim") {
        if (typeof body.ticket !== "string" || !ticketPattern.test(body.ticket)) return fail("invalid");
        const who = await caller();
        if (!who) return fail("auth");
        const result = data(await deps.rpc(body.transition === true ? "transition_claim" : "marketer_otp_claim", { p_ticket: body.ticket, p_user: who.user, p_session: who.session }));
        if (!result.ok) return fail(String(result.code));
        return reply({ claimed: true });
      }

      return fail("invalid");
    } catch {
      return fail("unavailable", {}, "تعذّر إكمال التحقق الآن. أعيدي المحاولة.");
    }
  };
}
