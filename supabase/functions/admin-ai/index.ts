import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { PREVIEW_ORIGIN, runtimeSettings } from "../_shared/runtime-settings.ts";
import { createAdminAiHandler } from "./handler.js";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { createOpenAiConsultant, createOpenAiInterpreter } from "./openai.js";

const url = Deno.env.get("SUPABASE_URL")!;
const publishable = Deno.env.get("SUPABASE_ANON_KEY")!;
const configuredOrigin = Deno.env.get("NATURECARE_ADMIN_AI_ORIGIN") ||
  (runtimeSettings(Deno.env).preview ? PREVIEW_ORIGIN : "");
const origin = configuredOrigin ? new URL(configuredOrigin).origin : "null";
const secret = Deno.env.get("NATURECARE_ADMIN_AI_OPENAI_KEY")?.trim();
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const metering = secret && serviceKey ? createClient(url, serviceKey, { auth }) : null;

serveWithDiagnostics("admin-ai", createAdminAiHandler({
  origin,
  enabled: Boolean(configuredOrigin) && Deno.env.get("NATURECARE_ADMIN_AI_ENABLED") === "1",
  async session(token: string) {
    // All reads use the caller's validated session. Each business RPC also enforces its own role.
    const client = createClient(url, publishable, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth,
    });
    const verified = await client.auth.getUser(token);
    if (verified.error || !verified.data.user) return null;
    return async (name: string, args?: Record<string, unknown>) => {
      const { data, error } = await client.rpc(name, args).abortSignal(AbortSignal.timeout(7000));
      if (error) throw error;
      return data;
    };
  },
  interpret: secret ? createOpenAiInterpreter(secret) : undefined,
  consultant: secret ? createOpenAiConsultant(secret) : undefined,
  modelRpc: metering ? async (name: string, args?: Record<string, unknown>) => {
    // The service client can report provider usage. Business reads still use the caller's session.
    const { data, error } = await metering.rpc(name, args).abortSignal(AbortSignal.timeout(7000));
    if (error) throw error;
    return data;
  } : undefined,
}));
