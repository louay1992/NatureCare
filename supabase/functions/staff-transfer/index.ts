import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { readBoundedText } from "../_shared/request-body.ts";

// No identity fields, credentials or URLs are accepted from the request. Only the private import queue can grant a batch.
serveWithDiagnostics("staff-transfer", async req => {
  if (req.method !== "POST") return new Response(null, {status:405});
  const raw = await readBoundedText(req, 120);
  let token: unknown;
  try { token = JSON.parse(raw || "{}")?.ticket; } catch { return new Response(null,{status:400}); }
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return new Response(null,{status:403});
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    {auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error} = await admin.rpc("claim_staff_transfer",{p_token:token});
  if (error || !Array.isArray(data) || !data.length || data.length > 25) return new Response(null,{status:403});
  let created = 0;
  for (const row of data) {
    // No legacy password, temporary login, invite or text. First password requires the existing phone recovery flow.
    const result = await admin.auth.admin.createUser({email:row.phone+"@sales.naturecare.local",email_confirm:true,
      user_metadata:{name:row.name},app_metadata:{nc_transfer:row.request,sales_role:row.role}});
    if (!result.error && result.data.user) created++;
  }
  return Response.json({created, pending:data.length-created},{status:created===data.length?200:409});
});
