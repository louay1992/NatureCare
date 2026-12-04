import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { businessRequestOrigin } from "../_shared/app-origins.ts";
import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { adsMetaConnectHandler } from "./handler.ts";
import { createMetaProvider, metaSettings } from "./provider.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
const runtime = runtimeSettings(Deno.env);
const settings = metaSettings(Deno.env);

serveWithDiagnostics("ads-meta-connect", adsMetaConnectHandler({
  async authenticate(bearer) {
    const caller = createClient(url, anon, { ...options, global: { headers: { Authorization: bearer } } });
    // PostgREST verifies the signed JWT. This existing RPC also requires the matching live business session.
    const { data, error } = await caller.rpc("current_business_auth_id");
    return !error && typeof data === "string" ? data : null;
  },
  async rpc(name, params) {
    const { data, error } = await service.rpc(name, params);
    if (error) throw Error("ADS_META_STATE");
    return data;
  },
  allowedOrigin: origin => businessRequestOrigin(origin, runtime.appOrigin) === origin,
  nativeRedirect: runtime.preview ? "naturecare-marketer-preview://ads-meta-callback" : "naturecare-marketer://ads-meta-callback",
  provider: settings ? createMetaProvider(settings) : null,
}));
