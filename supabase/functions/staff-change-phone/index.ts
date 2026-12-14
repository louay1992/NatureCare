import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { businessRequestOrigin } from "../_shared/app-origins.ts";
import { corsHeaders } from "../_shared/admin-set-password.ts";
import { readBoundedFormText } from "../_shared/request-body.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const options = {auth: {persistSession: false, autoRefreshToken: false}};

serveWithDiagnostics("staff-change-phone", async req => {
  const sent = req.headers.get("origin");
  const origin = sent && businessRequestOrigin(sent, runtimeSettings(Deno.env).appOrigin);
  const headers = corsHeaders(origin || "");
  const reply = (body: object, status = 200) => Response.json(body, {status, headers});
  if (!origin) return reply({error:"غير مسموح"},403);
  if (req.method === "OPTIONS") return new Response(null,{headers});
  if (req.method !== "POST") return reply({error:"طلب غير صالح"},405);
  const bearer = req.headers.get("authorization") || "";
  if (!bearer.startsWith("Bearer ")) return reply({error:"سجّل الدخول مجدداً"},401);
  const v = await readBoundedFormText(req,2048).then(raw => raw && JSON.parse(raw)).catch(() => null);
  if (!v || typeof v.user_id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v.user_id) ||
      typeof v.old !== "string" || !/^09[0-9]{8}$/.test(v.old) || typeof v.phone !== "string" ||
      !/^09[0-9]{8}$/.test(v.phone)) return reply({error:"تحقق من رقم الموبايل."},400);
  const client = createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!, {...options,global:{headers:{Authorization:bearer}}});
  const {data,error} = await client.rpc("admin_prepare_staff_phone",{p_user:v.user_id,p_old:v.old,p_new:v.phone});
  if (error || data?.user_id !== v.user_id || data?.email !== v.phone+"@sales.naturecare.local") {
    return reply({error:error?.code==="P0001" ? error.message : "تعذّر التحقق من الحساب والصلاحيات."},409);
  }
  // Auth changes the login and email identity. The database consumes the matching reservation in that transaction.
  const admin = createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,options);
  const result = await admin.auth.admin.updateUserById(data.user_id,{email:data.email,email_confirm:true});
  if (result.error || result.data?.user?.email !== data.email || result.data?.user?.id !== data.user_id) {
    return reply({error:"تعذّر تأكيد التغيير. حدّث تفاصيل الحساب وتحقق من الرقم قبل المحاولة مجدداً."},409);
  }
  return reply({changed:true});
});
