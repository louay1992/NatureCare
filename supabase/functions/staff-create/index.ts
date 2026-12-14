import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import {createClient} from "npm:@supabase/supabase-js@2.89.0";
import {businessRequestOrigin} from "../_shared/app-origins.ts";
import {corsHeaders, passwordProblem} from "../_shared/admin-set-password.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const options = {auth: {persistSession: false, autoRefreshToken: false}};
serveWithDiagnostics("staff-create", async req => {
  const origin = businessRequestOrigin(req.headers.get("origin"), runtimeSettings(Deno.env).appOrigin);
  const headers = corsHeaders(origin || "");
  const reply = (body: object, status = 200) => Response.json(body, {status, headers});
  if (!origin) return reply({error: "غير مسموح"}, 403);
  if (req.method === "OPTIONS") return new Response(null, {headers});
  if (req.method !== "POST") return reply({error: "طلب غير صالح"}, 405);
  const bearer = req.headers.get("authorization") || "";
  if (!bearer.startsWith("Bearer ")) return reply({error: "سجّل الدخول مجدداً"}, 401);
  try {
    const raw = await req.text();
    if (raw.length > 100000) return reply({error: "طلب كبير"}, 413);
    const v = JSON.parse(raw);
    if (typeof v?.password !== "string") return reply({error: "أدخل كلمة المرور"}, 400);
    const problem = passwordProblem(v.password);
    if (problem) return reply({error: problem}, 400);
    const client = createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!, {...options,global:{headers:{Authorization:bearer}}});
    const fields = {
      p_request:v.request,p_role:v.role,p_name:v.name,p_phone:v.phone,p_province:v.province_id || null,
      p_warehouse:v.warehouse_id || null,p_areas:v.areas || [],p_team:v.team_id || null,
      p_team_name:v.team_name || null,p_team_code:v.team_code || null,p_previous_supervisor:v.previous || null,
      p_previous_areas:v.transfer==="on" ? v.previous_areas || {} : {},
      p_manager:v.manager_id || null,p_deputy:v.deputy_id || null,
      ...(v.role==="supervisor" && !v.team_id ? {p_referral_code:v.referral_code || null,p_referral_revision:v.referral_revision || null} : {}),
      p_margin:v.margin === undefined || v.margin === "" ? null : v.margin
    };
    const {data,error} = await client.rpc("staff_prepare",fields);
    if (error) return reply({error:error.message}, 400);
    if (data.created) return reply({created:true});
    const admin = createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,options);
    const result = await admin.auth.admin.createUser({email:data.email,password:v.password,email_confirm:true,
      user_metadata:{name:v.name.trim()},app_metadata:{nc_staff_request:v.request,sales_role:v.role}});
    if (result.error) return reply({error:"تعذر إنشاء الحساب. تحقق من عدم تكرار الرقم أو كود الفريق وحدّث بيانات الإسناد."},409);
    const confirmed = await client.rpc("staff_prepare",fields);
    if (!confirmed.data?.created) {
      // Only an answer of "not created" proves the activation never happened; a failed call proves nothing.
      // Remove that Auth user so the phone number is not blocked by an account that has no role.
      if (confirmed.data && confirmed.data.created === false && result.data?.user?.id) {
        await admin.auth.admin.deleteUser(result.data.user.id).catch(() => {});
      }
      return reply({error:"تعذر التحقق من تفعيل الحساب. حدّث قائمة المستخدمين."},503);
    }
    return reply({created:true});
  } catch {
    return reply({error:"تعذر إكمال الطلب. حدّث الحسابات ثم أعد المحاولة."}, 400);
  }
});
