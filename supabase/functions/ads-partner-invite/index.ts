import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { normalizeOrigin } from "../_shared/admin-set-password.ts";
import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { timedFetch } from "../_shared/outside.ts";
import { createPartnerInviteHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
// The Auth server sends the e-mail through an outside mail service, and sets no time limit of its own.
const slow = timedFetch(20000);
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: slow } };
serveWithDiagnostics("ads-partner-invite", createPartnerInviteHandler({
  allowedOrigin: normalizeOrigin(runtimeSettings(Deno.env).appOrigin),
  service: createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options),
  publicAuth: createClient(url, anon, options).auth,
}));
