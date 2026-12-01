import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
// Administrator-assisted access recovery for sales accounts. Only a full administrator, from a NatureCare
// console origin, with a written reason. The server generates a random one-time password, sets it, and returns it
// once (no-store) for the administrator to hand over in person. The old password is never read or shown, no fixed
// default exists, and the temporary password is not stored anywhere: the database keeps only the audit trail and
// the hash fingerprint that proves when the person replaced it with her own.
import {createClient} from "npm:@supabase/supabase-js@2.89.0";
import {businessRequestOrigin} from "../_shared/app-origins.ts";
import {corsHeaders} from "../_shared/admin-set-password.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const options = {auth: {persistSession: false, autoRefreshToken: false}};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// No look-alike characters (0/O, 1/l/I), easy to read out over the phone.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function temporaryPassword(length = 12) {
  const out: string[] = [];
  const limit = 256 - (256 % ALPHABET.length);
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (b < limit && out.length < length) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  // Groups of four for reading aloud: abcd-efgh-jkmn
  return out.join("").replace(/(.{4})(?=.)/g, "$1-");
}

serveWithDiagnostics("staff-recover-access", async req => {
  const origin = businessRequestOrigin(req.headers.get("origin"), runtimeSettings(Deno.env).appOrigin);
  const headers = corsHeaders(origin || "");
  const reply = (body: object, status = 200) => Response.json(body, {status, headers});
  if (!origin || !req.headers.get("origin")) return reply({error: "غير مسموح"}, 403);
  if (req.method === "OPTIONS") return new Response(null, {headers});
  if (req.method !== "POST") return reply({error: "طلب غير صالح"}, 405);
  const bearer = req.headers.get("authorization") || "";
  if (!bearer.startsWith("Bearer ")) return reply({error: "سجّل الدخول مجدداً"}, 401);
  try {
    const raw = await req.text();
    if (raw.length > 4096) return reply({error: "طلب كبير"}, 413);
    const v = JSON.parse(raw);
    if (!v || typeof v.request !== "string" || !uuid.test(v.request) || typeof v.user_id !== "string" || !uuid.test(v.user_id)
      || typeof v.reason !== "string") return reply({error: "طلب غير صالح"}, 400);
    const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {...options, global: {headers: {Authorization: bearer}}});
    const begun = await user.rpc("staff_recovery_begin", {p_request: v.request, p_user: v.user_id, p_reason: v.reason});
    if (begun.error) return reply({error: begun.error.message}, 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
    const found = await admin.auth.admin.getUserById(v.user_id);
    if (found.error || found.data?.user?.email?.toLowerCase() !== String(begun.data.email).toLowerCase()) {
      await admin.rpc("staff_recovery_finish", {p_request: v.request, p_ok: false});
      return reply({error: "هوية الدخول لا تطابق الحساب. راجع الدعم الفني."}, 409);
    }
    const password = temporaryPassword();
    const updated = await admin.auth.admin.updateUserById(v.user_id, {password});
    const finished = await admin.rpc("staff_recovery_finish", {p_request: v.request, p_ok: !updated.error});
    if (updated.error) return reply({error: "تعذر تعيين كلمة المرور المؤقتة. أعد المحاولة."}, 503);
    if (finished.error) return reply({error: "عُيّنت كلمة مؤقتة ولم يُسجَّل ذلك. ابدأ استعادة جديدة."}, 503);
    return reply({password, name: begun.data.name});
  } catch {
    return reply({error: "طلب غير صالح"}, 400);
  }
});
