import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { PREVIEW_ORIGIN, runtimeSettings } from "../_shared/runtime-settings.ts";
import { createNatureAiHandler } from "./handler.ts";
import { createProvider } from "./chatProvider.ts";
import { modelProbe } from "./provider.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { type Identity, object, type Seat } from "./laboratory.ts";

const env = Deno.env;
const url = env.get("SUPABASE_URL")!;
const serviceKey = env.get("SUPABASE_SERVICE_ROLE_KEY");
const webRelease = url.replace(/\/$/, "") === "https://kppfaheorfkpifihjcpw.supabase.co";
const preview = runtimeSettings(env).preview && env.get("NATURE_AI_LAB_ENABLED") === "1";
const enabled = (webRelease || preview) && !!serviceKey;
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const service = enabled ? createClient(url, serviceKey!, { auth }) : null;

// Only preauthorized synthetic seats. Missing or malformed configuration never enables paid usage.
function roster(): Seat[] {
  try {
    const seats: unknown = JSON.parse(env.get("NATURE_AI_LAB_SEATS") || "[]");
    return Array.isArray(seats) && seats.length <= 99 && seats.every(object) ? seats as Seat[] : [];
  } catch {
    return [];
  }
}
const allowed = (name: string) => (env.get(name) ?? "").split(",").map((x) => x.trim()).filter(Boolean);

serveWithDiagnostics("nature-ai", createNatureAiHandler({
  enabled,
  webRelease,
  marketPublicKey: env.get("NATURE_AI_CHAT_GATEWAY_PUBLIC_KEY"),
  conversation: createProvider((key) => env.get(key),webRelease),
  origin: webRelease ? "https://dashboard.nature-care.net" : PREVIEW_ORIGIN,
  sellerOrigin: webRelease ? "https://web.nature-care.net" : "https://naturecare-quick-preview.louay-darweesh.chatgpt.site",
  seats: preview ? roster() : [],
  countries: preview ? allowed("NATURE_AI_LAB_APPROVED_MARKETS") : [],
  probe: modelProbe(
    preview ? env.get("NATURE_AI_LAB_OPENAI_KEY") : undefined,
    allowed("NATURE_AI_LAB_MODELS"),
  ),
  async identify(token, scope) {
    const caller = createClient(url, env.get("SUPABASE_ANON_KEY")!, {
      auth,
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const { data: verified, error } = await caller.auth.getUser(token);
    if (error || !verified.user) return null;
    // Resolve only the signed-in seller's unique, pre-authorized seat. The DB still checks
    // current membership, active personal store and account status on every read.
    if (preview && scope.role && !Object.hasOwn(scope, "storeId")) {
      const match = roster().filter((s) =>
        s.account === verified.user.id && s.role === scope.role &&
        s.platform === scope.platform && s.appVersion === scope.appVersion &&
        (!scope.teamId || s.team === scope.teamId)
      );
      if (match.length !== 1) return null;
      scope = { ...scope, teamId: match[0].team, storeId: match[0].store };
    }
    const result = await caller.rpc("nature_ai_identity", { p_user: verified.user.id, p_scope: scope })
      .abortSignal(AbortSignal.timeout(5000));
    if (result.error || !result.data || result.data.account !== verified.user.id) return null;
    return result.data as Identity;
  },
  async rpc(name, args) {
    if (
      !service ||
      ![
        "nature_ai_order_review",
        "nature_ai_expand",
        "nature_ai_followup",
        "nature_ai_control",
        "nature_ai_ledger",
        "nature_ai_handoff",
        "nature_ai_sale_open",
      ].includes(name)
    ) throw new Error("lab_closed");
    const { data, error } = await service.rpc(name, args).abortSignal(AbortSignal.timeout(5000));
    if (error) throw new Error("lab_unavailable");
    return data;
  },
}));
