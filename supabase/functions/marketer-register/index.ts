import { validateSyrianMobile } from "../_shared/syrian-mobile.ts";
import { marketerRequestOriginForAuth } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { hashedClientKey } from "../_shared/client-address.ts";
import { readBoundedFormText } from "../_shared/request-body.ts";
// Self-registration of a marketer from the mobile app. Public endpoint (no session yet); the app never holds a
// service key. The database judges the request (team code, team state, phone, existing account, rate limits) and
// issues a short ticket; this function then creates the Auth identity <phone>@sales.naturecare.local with the
// ticket, and a database trigger turns it into a marketer profile with a *pending* membership.
// A supervisor registers here too (kind «supervisor»): the code is a sales manager's assignment code, and she names
// her first team and its joining code; the database opens an application that waits for the administration.
// The phone must be verified first: the body carries the one-time ticket marketer-otp issued for purpose register
// and this phone. It is checked before anything else is judged and spent once the account is confirmed created.
import {createClient} from "npm:@supabase/supabase-js@2.89.0";
import {corsHeaders, passwordProblem} from "../_shared/admin-set-password.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const options = {auth: {persistSession: false, autoRefreshToken: false}};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serveWithDiagnostics("marketer-register", async req => {
  // A native app sends no Origin; a browser must come from a NatureCare origin or the marketer web.
  const sent = req.headers.get("origin");
  const origin = sent ? marketerRequestOriginForAuth(sent, Deno.env) : "*";
  const headers = corsHeaders(origin || "");
  const reply = (body: object, status = 200) => Response.json(body, {status, headers});
  if (!origin) return reply({error: "غير مسموح"}, 403);
  if (req.method === "OPTIONS") return new Response(null, {headers});
  if (req.method !== "POST") return reply({error: "طلب غير صالح"}, 405);
  try {
    const raw = await readBoundedFormText(req, 4096);
    if (raw === null) return reply({error: "طلب كبير"}, 413);
    const v = JSON.parse(raw);
    // The supervisor's assignment code, checked before the form is sent: its holder, her role and whose line it is
    // (rate-limited by the database per client, like the registration itself).
    if (v && typeof v === "object" && v.kind === "supervisor" && v.check === "code") {
      if (typeof v.code !== "string" || v.code.length > 40) return reply({error: "اكتبي كود مديرة المبيعات."}, 400);
      const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const {data, error} = await createClient(url, key, options).rpc("supervisor_code_check",
        {p_code: v.code, p_client: await hashedClientKey(req, key.slice(-16))});
      if (error || !data) return reply({error: "تعذر التحقق من الكود الآن. أعيدي المحاولة."}, 503);
      return reply(data, data.ok ? 200 : data.error?.includes("محاولات") ? 429 : 400);
    }
    if (!v || typeof v !== "object" || typeof v.request !== "string" || !uuid.test(v.request)
      || typeof v.code !== "string" || typeof v.name !== "string" || typeof v.phone !== "string"
      || typeof v.province_id !== "string" || !uuid.test(v.province_id) || typeof v.password !== "string"
      || (v.with_google !== undefined && typeof v.with_google !== "boolean")
      || (v.kind !== undefined && v.kind !== "marketer" && v.kind !== "supervisor"))
      return reply({error: "أكملي كل الحقول."}, 400);
    const supervisor = v.kind === "supervisor";
    if (supervisor && (typeof v.team_name !== "string" || typeof v.team_code !== "string"))
      return reply({error: "أكملي كل الحقول."}, 400);
    const phone = validateSyrianMobile(v.phone);
    if (!phone.valid) return reply({error: phone.message, field: "phone", code: phone.error}, 400);
    if (typeof v.otp_ticket !== "string" || !/^[0-9a-f]{64}$/.test(v.otp_ticket))
      return reply({error: "تحققي من رقم الموبايل بالرمز أولاً.", code: "otp"}, 400);
    const problem = passwordProblem(v.password);
    if (problem) return reply({error: problem}, 400);
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, options);
    const fields = {p_request: v.request, p_code: v.code, p_name: v.name, p_phone: phone.local, p_province: v.province_id,
      ...(supervisor ? {p_team_name: v.team_name, p_team_code: v.team_code} : {}),
      p_client: await hashedClientKey(req, serviceKey.slice(-16))};
    const status = () => admin.rpc(supervisor ? "supervisor_register_status" : "marketer_register_status", {p_request: v.request});
    // A retry after a lost reply: the account may already exist for this very request.
    const before = await status();
    if (before.data?.created) return reply({created: true});
    const otp = {p_ticket: v.otp_ticket, p_purpose: "register", p_phone: phone.local};
    const ticket = await admin.rpc("marketer_otp_ticket_check", otp);
    if (ticket.error) return reply({error: "تعذر إكمال التسجيل الآن. أعيدي المحاولة."}, 503);
    if (!ticket.data?.ok)
      return reply({error: "انتهت صلاحية التحقق من رقم الموبايل. أعيدي التحقق بالرمز.", code: "otp"}, 400);
    const {data, error} = await admin.rpc(supervisor ? "supervisor_register_prepare" : "marketer_register_prepare", fields);
    if (error) return reply({error: "تعذر إكمال التسجيل الآن. أعيدي المحاولة."}, 503);
    if (!data?.ok) return reply({error: data?.error || "تعذر التسجيل.", ...(data?.suggestion ? {suggestion: data.suggestion} : {})},
      data?.error?.includes("محاولات") ? 429 : 400);
    // A supervisor's account carries no sales role until the administration approves her application.
    const appMetadata = {...(supervisor ? {nc_supervisor_registration: v.request} : {nc_self_registration: v.request, sales_role: "marketer"}),
      ...(v.with_google === true ? {nc_google_registration: true} : {})};
    const result = await admin.auth.admin.createUser({email: data.email, password: v.password, email_confirm: true,
      user_metadata: {name: v.name.trim()}, app_metadata: appMetadata});
    if (result.error) {
      const again = await status();
      if (again.data?.created) return reply({created: true});
      return reply({error: "تعذر إنشاء الحساب. قد يكون الرقم مسجّلاً؛ جرّبي تسجيل الدخول."}, 409);
    }
    const confirmed = await status();
    if (!confirmed.data?.created) {
      // Only an explicit "not created" proves the trigger did not run; then the bare Auth user is removed so the
      // phone number is not blocked by an account without a profile.
      if (confirmed.data && confirmed.data.created === false && result.data?.user?.id)
        await admin.auth.admin.deleteUser(result.data.user.id).catch(() => {});
      return reply({error: "تعذر التحقق من إنشاء الحساب. جرّبي تسجيل الدخول بعد قليل."}, 503);
    }
    // The account exists: spend the ticket (the app then claims it for her first session). A failure here does not
    // undo the account; the ticket simply expires.
    await admin.rpc("marketer_otp_ticket_use", otp).then(() => {}, () => {});
    return reply({created: true});
  } catch {
    return reply({error: "طلب غير صالح."}, 400);
  }
});
