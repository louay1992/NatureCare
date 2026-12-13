import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
// Change only the verified seller's synthetic login alias after rechecking her current password.
import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { marketerRequestOrigin } from "../_shared/app-origins.ts";
import { corsHeaders } from "../_shared/admin-set-password.ts";
import { readBoundedFormText } from "../_shared/request-body.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const accountAlias = /^09[0-9]{8}@sales\.naturecare\.local$/;

serveWithDiagnostics("marketer-change-phone", async (request) => {
  const sent = request.headers.get("origin");
  const origin = sent ? marketerRequestOrigin(sent, runtimeSettings(Deno.env).appOrigin) : "*";
  const headers = corsHeaders(origin || "");
  const reply = (body: object, status = 200) => Response.json(body, { status, headers });
  if (!origin) return reply({ error: "غير مسموح" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return reply({ error: "طلب غير صالح" }, 405);
  const bearer = request.headers.get("authorization") || "";
  if (!bearer.startsWith("Bearer ")) return reply({ error: "سجّلي الدخول مجدداً." }, 401);

  try {
    const raw = await readBoundedFormText(request, 2048);
    if (raw === null) return reply({ error: "طلب غير صالح" }, 400);
    const body = JSON.parse(raw);
    if (typeof body?.phone !== "string" || !/^09[0-9]{8}$/.test(body.phone) ||
        typeof body.password !== "string" || body.password.length < 1 || body.password.length > 256) {
      return reply({ error: "أدخلي رقم الموبايل الجديد وكلمة المرور الحالية." }, 400);
    }
    const verifier = createClient(url, anonKey, options);
    const identified = await verifier.auth.getUser(bearer.slice(7));
    const authorized = identified.data.user;
    if (identified.error || !authorized?.email || !accountAlias.test(authorized.email)) {
      return reply({ error: "سجّلي الدخول مجدداً." }, 401);
    }
    // The password check creates a new session. Check the original session
    // against the same OTP / remembered-device gate as the app's business RPCs.
    const caller = createClient(url, anonKey, { ...options, global: { headers: { Authorization: bearer } } });
    const identity = await caller.rpc("current_business_auth_id");
    if (identity.error || identity.data !== authorized.id) {
      return reply({ error: "أكملي التحقق من تسجيل الدخول أولاً." }, 401);
    }
    const checked = await verifier.auth.signInWithPassword({ email: authorized.email, password: body.password });
    if (checked.error || checked.data.user?.id !== authorized.id) {
      return reply({ error: "كلمة المرور الحالية غير صحيحة أو تعذّر التحقق منها." }, 401);
    }
    try {
      const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
      const prepared = await admin.rpc("marketer_prepare_phone_change", { p_user: authorized.id, p_new: body.phone });
      if (prepared.error) return reply({ error: "تعذّر تغيير الرقم. تحققي من أنه غير مستخدم وحاولي مجدداً." }, 409);
      const email = body.phone + "@sales.naturecare.local";
      if (email !== authorized.email) {
        const updated = await admin.auth.admin.updateUserById(authorized.id, { email, email_confirm: true });
        if (updated.error || updated.data.user?.email !== email) return reply({ error: "تعذّر تغيير رقم الدخول. حاولي مجدداً." }, 409);
      }
      return reply({ changed: true });
    } finally {
      await verifier.auth.signOut({ scope: "local" }).catch(() => {});
    }
  } catch {
    return reply({ error: "تعذّر إكمال تغيير الرقم." }, 400);
  }
});
