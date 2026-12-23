import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { timedFetch } from "../_shared/outside.ts";
import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { createCompanyMetaProvider, createGraphClient, metaCompanySettings } from "../ads-meta-connect/provider.ts";
import { run, type Graph, type Row, type Target } from "./engine.ts";

const env = Deno.env;
const db = createClient(env.get("SUPABASE_URL")!, env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: timedFetch(20000) },
});
const runtime = runtimeSettings(env);
async function rpc(name: string, args: Row) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw Error("CAMPAIGN_DATABASE");
  return data;
}
function provider(settings: NonNullable<ReturnType<typeof metaCompanySettings>>): Graph {
  const { company, graphVersion, appSecret } = settings;
  const token = company.accessToken;
  const companyApi = createCompanyMetaProvider(settings);
  const api = createGraphClient(settings, fetch);
  const get = (path: string, params: Record<string, string>) =>
    api.graph(path, params, AbortSignal.timeout(10000), token);
  return {
    get,
    async check(t) {
      const [identity, account, billing, permissions] = await Promise.all([
        companyApi.companyMayAdvertise({ platform: "facebook", metaId: t.page }, t.account),
        companyApi.verifyAccount(t.account),
        get("act_" + t.account, { fields: "id,account_status,currency,funding_source" }),
        get("me/permissions", { fields: "permission,status", limit: "100" }),
      ]);
      if (
        !identity ||
        !("account" in account) ||
        account.account.currency !== t.currency ||
        billing.account_status !== 1 ||
        !billing.funding_source ||
        billing.currency !== t.currency ||
        !Array.isArray(permissions.data) ||
        !permissions.data.some((r) => r.permission === "ads_management" && r.status === "granted")
      )
        throw Error("META_NOT_READY");
    },
    async image(path) {
      const { data, error } = await db.storage.from("ads-creatives").download(path.slice("ads-creatives/".length));
      if (error || !data) throw Error("CREATIVE_MISSING");
      return data;
    },
    async post(path, params) {
      if (!/^(act_\d+\/(adimages|campaigns|adsets|adcreatives|ads)|\d+)$/.test(path)) throw Error("META_PATH");
      const form = new FormData();
      const encoder = new TextEncoder();
      const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(appSecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(token));
      form.set(
        "appsecret_proof",
        Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join(""),
      );
      for (const [k, v] of Object.entries(params)) {
        if (v instanceof Blob) form.set(k, v, "creative." + (v.type === "image/jpeg" ? "jpg" : v.type.split("/")[1]));
        else form.set(k, typeof v === "string" ? v : JSON.stringify(v));
      }
      const response = await fetch("https://graph.facebook.com/" + graphVersion + "/" + path, {
        method: "POST",
        body: form,
        headers: { authorization: "Bearer " + token },
        redirect: "error",
        signal: AbortSignal.timeout(14000),
      });
      const result = await response.json();
      if (!response.ok || !result || result.error) throw Error("META_WRITE");
      return result;
    },
  };
}

serveWithDiagnostics("campaign-worker", async (req) => {
  const key = env.get("CAMPAIGN_WORKER_KEY");
  if (req.method !== "POST" || !key || key.length < 32 || req.headers.get("x-campaign-worker") !== key)
    return new Response(null, { status: 403 });
  const settings = metaCompanySettings(env);
  // Use a separate write credential. Never upgrade the Facebook login or the read-only page verifier.
  const token = env.get("CAMPAIGN_META_TOKEN");
  if (runtime.preview || !settings || !token || token.length < 16 || !settings.company.adAccountId)
    return new Response(null, { status: 409 });
  const live = env.get("CAMPAIGN_LAUNCH_ENABLED") === "true";
  const graph = provider({ ...settings, company: { ...settings.company, accessToken: token } });
  for (let i = 0; i < 5; i++) {
    const t: Target | null = await rpc("campaign_claim", { p_launch: live });
    if (!t) break;
    const record = (p_step: string, p_data: Row) =>
      rpc("campaign_record", { p_campaign: t.job.campaign, p_lease: t.job.lease, p_step, p_data });
    try {
      if (t.job.phase === "building" && t.account !== settings.company.adAccountId) throw Error("PINNED_ACCOUNT");
      await run(t, graph, record, live);
    } catch {
      await record("error", {});
    }
    if (t.job.phase === "building") break;
  }
  return new Response(null, { status: 204 });
});
