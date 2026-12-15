import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { businessRequestOrigin, isMarketerWebOrigin, marketerRequestOrigin } from "../_shared/app-origins.ts";
import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { pageAccess } from "./access.ts";
import { adsMetaConnectHandler } from "./handler.ts";
import { createPartnerMetaProvider, partnerMetaSettings } from "./partner.ts";
import { createCompanyMetaProvider, createMetaProvider, metaCompanySettings, metaSettings } from "./provider.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
const runtime = runtimeSettings(Deno.env);
const settings = metaSettings(Deno.env);
const companySettings = metaCompanySettings(Deno.env);
const partnerSettings = partnerMetaSettings(Deno.env);

function callerClient(bearer: string) {
  return createClient(url, anon, { ...options, global: { headers: { Authorization: bearer } } });
}

async function rpc(name: string, params: Record<string, unknown>) {
  const { data, error } = await service.rpc(name, params);
  if (error) throw Error("ADS_META_STATE");
  return data;
}

const senderId = Deno.env.get("META_ADS_REQUEST_SYSTEM_USER_ID");
const senderToken = Deno.env.get("META_ADS_REQUEST_ACCESS_TOKEN");
const access = settings && companySettings && Deno.env.get("META_ADS_AUTO_REQUEST") === "true"
  && Boolean(senderId) === Boolean(senderToken)
  ? pageAccess({ ...companySettings, appId: settings.appId,
      sender: senderId && senderToken ? { id: senderId, token: senderToken } : undefined }, rpc)
  : null;

const handle = adsMetaConnectHandler({
  pageAccess: access?.run,
  async authenticate(bearer) {
    // PostgREST verifies the signed JWT. This existing RPC also requires the matching live business session.
    const { data, error } = await callerClient(bearer).rpc("current_business_auth_id");
    return !error && typeof data === "string" ? data : null;
  },
  async callerRpc(bearer, name, params) {
    const { data, error } = await callerClient(bearer).rpc(name, params);
    return error ? null : data;
  },
  rpc,
  async primaryAccount() {
    const { data, error } = await service.rpc("ads_primary_account");
    if (error || (data !== null && typeof data !== "string")) throw Error("ADS_META_ACCOUNT");
    return data;
  },
  allowedOrigin: origin => businessRequestOrigin(origin, runtime.appOrigin) === origin,
  marketerOrigin: origin => isMarketerWebOrigin(origin) && marketerRequestOrigin(origin, runtime.appOrigin) === origin,
  nativeRedirect: runtime.preview ? "naturecare-marketer-preview://ads-meta-callback" : "naturecare-marketer://ads-meta-callback",
  accountProvider: companySettings ? createCompanyMetaProvider(companySettings) : null,
  provider: settings ? createMetaProvider(settings) : null,
  partnerProvider: partnerSettings ? createPartnerMetaProvider(partnerSettings) : null,
  environment: runtime.preview ? "preview" : "production",
});

serveWithDiagnostics("ads-meta-connect", async request => {
  if (request.method !== "POST" || !request.headers.has("x-access-worker")) return handle(request);
  const key = Deno.env.get("META_ADS_ACCESS_WORKER_KEY");
  if (!access || !key || key.length < 32 || request.headers.get("x-access-worker") !== key) {
    return new Response(null, { status: 403 });
  }
  return Response.json({ checked: await access.poll() });
});
