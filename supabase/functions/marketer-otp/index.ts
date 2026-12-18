import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { corsHeaders, passwordProblem } from "../_shared/admin-set-password.ts";
import { marketerRequestOriginForAuth } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { hashedClientKey } from "../_shared/client-address.ts";
import { marketerOtpHandler } from "./handler.ts";
import { raselSender } from "./rasel.ts";
// One-time codes for the marketer app. Public for registration and reset (no session yet); login and claim steps
// are bound to the caller's live session, which PostgREST verifies (marketer_otp_session). The app never holds a
// service key.

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, serviceKey, options);
// Rasel carries the codes once the secret RASEL_API_KEY is set and otp_settings.provider is 'sms' or 'whatsapp'.
const raselKey = Deno.env.get("RASEL_API_KEY") || "";
const rasel = raselKey ? raselSender({ apiKey: raselKey, smsChannel: Deno.env.get("RASEL_SMS_CHANNEL") || undefined,
  whatsappChannel: Deno.env.get("RASEL_WHATSAPP_CHANNEL") || undefined }) : null;

serveWithDiagnostics("marketer-otp", marketerOtpHandler({
  async delivery() {
    const { data, error } = await admin.rpc("sales_otp_delivery");
    if (error || typeof data !== "string") throw Error("OTP_DELIVERY");
    return data;
  },
  async rpc(name, params) {
    const { data, error } = await admin.rpc(name, params);
    if (error) throw Error("MARKETER_OTP_STATE");
    return data;
  },
  async identify(bearer) {
    const caller = createClient(url, anon, { ...options, global: { headers: { Authorization: "Bearer " + bearer } } });
    const { data, error } = await caller.rpc("marketer_otp_session");
    if (error || !data || typeof data.user_id !== "string" || typeof data.session_id !== "string") return null;
    return { user: data.user_id, session: data.session_id };
  },
  async setPassword(user, password) {
    const { error } = await admin.auth.admin.updateUserById(user, { password });
    return !error;
  },
  // While otp_settings.provider is 'fixed' this is never called (the demo code 123456).
  send: rasel,
  allowedOrigin: origin => marketerRequestOriginForAuth(origin, Deno.env),
  clientKey: request => hashedClientKey(request, serviceKey.slice(-16)),
  passwordProblem,
  corsHeaders,
}));
