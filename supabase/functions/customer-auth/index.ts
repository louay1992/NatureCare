import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { corsHeaders } from "../_shared/admin-set-password.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { hashedClientKey } from "../_shared/client-address.ts";
import { raselSender } from "../marketer-otp/rasel.ts";
import { customerAuthHandler } from "./handler.ts";
// Customer sign-in (docs/customer-app-plan.ar.md, section 4.2). Public: the customer has no session yet. Every step is
// judged by the database; this function holds the service key, so the app never does.

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
// The same provider as the marketer codes (RASEL_API_KEY and otp_settings.provider).
const raselKey = Deno.env.get("RASEL_API_KEY") || "";
const rasel = raselKey ? raselSender({ apiKey: raselKey, smsChannel: Deno.env.get("RASEL_SMS_CHANNEL") || undefined,
  whatsappChannel: Deno.env.get("RASEL_WHATSAPP_CHANNEL") || undefined }) : null;
// The shop on the web, plus any preview origins listed in CUSTOMER_APP_ORIGINS (comma-separated). Native apps send no
// origin.
const origins = new Set(["https://shop.nature-care.net",
  ...(Deno.env.get("CUSTOMER_APP_ORIGINS") || "").split(",").map(value => value.trim()).filter(Boolean)]);

serveWithDiagnostics("customer-auth", customerAuthHandler({
  async rpc(name, params) {
    const { data, error } = await admin.rpc(name, params);
    if (error) throw Error("CUSTOMER_AUTH_STATE");
    return data;
  },
  async createUser(email, signup) {
    const { error } = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: { nc_customer_signup: signup } });
    return !error;
  },
  async signInToken(email) {
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const token = data?.properties?.hashed_token;
    return error || typeof token !== "string" ? null : token;
  },
  send: rasel,
  allowedOrigin: origin => origins.has(origin) ? origin : null,
  clientKey: request => hashedClientKey(request, serviceKey.slice(-16)),
  corsHeaders,
}));
