import { isMetaId, metaPictureUrl, type MetaAsset, type MetaIdentity } from "./provider.ts";

type Data = Record<string, unknown>;
type Surface = "native" | "web";
type Outcome = "ready" | "failed" | "cancelled";
type PageStatus = "pending" | "awaiting_meta" | "verification" | "verified";

type Dependencies = {
  authenticate(bearer: string): Promise<string | null>;
  rpc(name: string, params: Data): Promise<unknown>;
  allowedOrigin(origin: string): boolean;
  nativeRedirect: "naturecare-marketer://ads-meta-callback" | "naturecare-marketer-preview://ads-meta-callback";
  provider: null | {
    authorizationUrl(state: string): string;
    discover(code: string): Promise<MetaAsset[]>;
    companyMayAdvertise(asset: MetaIdentity): Promise<boolean>;
  };
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const assetKey = /^(facebook|instagram):[0-9]{5,30}$/;
const statePattern = /^[0-9a-f]{64}$/;
const pageStatuses = new Set(["pending", "awaiting_meta", "verification", "verified"]);
const attemptStatuses = new Set(["pending", "ready", "cancelled", "failed", "expired"]);
const startError = "تعذّر فتح ربط فيسبوك الآن. أعيدي المحاولة أو أضيفي الصفحة بالرابط.";
const requestError = "تعذّر إكمال ربط الصفحة. أعيدي المحاولة.";

const securityHeaders = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

function valueAsData(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function bytesAsHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function hashState(state: string) {
  return bytesAsHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state))));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function identity(row: Data): MetaIdentity | null {
  const { platform, metaId } = row;
  return (platform === "facebook" || platform === "instagram") && isMetaId(metaId) ? { platform, metaId } : null;
}

function pageResult(value: unknown): { pageId: string; status: PageStatus } | null {
  const { pageId, status } = valueAsData(value);
  return isUuid(pageId) && typeof status === "string" && pageStatuses.has(status) ? { pageId, status: status as PageStatus } : null;
}

function assetDisplay(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).flatMap(entry => {
    const { key, platform, name, pictureUrl } = valueAsData(entry);
    if ((platform !== "facebook" && platform !== "instagram") || typeof key !== "string" || !assetKey.test(key)
      || !key.startsWith(`${platform}:`) || typeof name !== "string") return [];
    const length = Array.from(name).length;
    return length < 2 || length > 120 ? [] : [{ key, platform, name, pictureUrl: metaPictureUrl(pictureUrl) }];
  });
}

function isCancel(query: URLSearchParams) {
  return query.get("error") === "access_denied" || query.get("error_reason") === "user_denied";
}

function callbackText(message: string, status = 200) {
  return new Response(message, { status, headers: { ...securityHeaders, "content-type": "text/plain; charset=utf-8" } });
}

export function adsMetaConnectHandler(deps: Dependencies) {
  async function callback(url: URL) {
    if (!deps.provider) return callbackText(startError, 503);
    const state = url.searchParams.get("state");
    if (url.searchParams.getAll("state").length !== 1 || !state || !statePattern.test(state)) {
      return callbackText("انتهت صلاحية طلب الربط. عودي إلى التطبيق وحاولي مجدداً.", 400);
    }
    const claim = valueAsData(await deps.rpc("ads_meta_claim", { p_state_hash: await hashState(state) }));
    const { attemptId, surface } = claim;
    if (!isUuid(attemptId) || (surface !== "native" && surface !== "web")) {
      return callbackText("انتهت صلاحية طلب الربط. عودي إلى التطبيق وحاولي مجدداً.", 400);
    }

    let outcome: Outcome = "failed";
    let assets: MetaAsset[] = [];
    const code = url.searchParams.get("code");
    if (isCancel(url.searchParams)) {
      outcome = "cancelled";
    } else if (!url.searchParams.has("error") && url.searchParams.getAll("code").length === 1 && code && code.length <= 4096) {
      try {
        assets = await deps.provider.discover(code);
        outcome = "ready";
      } catch {
        // Never expose or log provider errors, OAuth codes, or tokens in the callback.
      }
    }
    await deps.rpc("ads_meta_finish", { p_attempt: attemptId, p_outcome: outcome, p_assets: assets });
    if (surface === "native") {
      const location = new URL(deps.nativeRedirect);
      location.searchParams.set("attemptId", attemptId);
      return new Response(null, { status: 303, headers: { ...securityHeaders, location: location.toString() } });
    }
    return callbackText(outcome === "ready" ? "تمت الموافقة. عودي إلى NatureCare لاختيار صفحتكِ." : "عودي إلى NatureCare لمتابعة الربط.");
  }

  async function callerAction(owner: string, payload: Data, reply: (body: Data, status?: number) => Response) {
    const action = payload.action;
    if (action === "availability") {
      return reply({ available: !!deps.provider && await deps.rpc("ads_meta_eligible", { p_owner: owner }) === true });
    }
    if (!deps.provider) return reply({ error: startError }, 503);
    if (action === "start") {
      const surface: unknown = payload.surface;
      if (surface !== "native" && surface !== "web") return reply({ error: requestError }, 400);
      if (await deps.rpc("ads_meta_eligible", { p_owner: owner }) !== true) return reply({ error: startError }, 403);
      const state = bytesAsHex(crypto.getRandomValues(new Uint8Array(32)));
      const attempt = valueAsData(await deps.rpc("ads_meta_begin", { p_owner: owner, p_state_hash: await hashState(state), p_surface: surface }));
      if (!isUuid(attempt.attemptId)) return reply({ error: startError }, 503);
      return reply({ attemptId: attempt.attemptId, authorizationUrl: deps.provider.authorizationUrl(state) });
    }

    if (action === "recheck") {
      const page = payload.pageId;
      if (!isUuid(page)) return reply({ error: requestError }, 400);
      const args = { p_owner: owner, p_page: page };
      const target = valueAsData(await deps.rpc("ads_meta_recheck_target", args));
      const asset = identity(target);
      const current = pageResult({ pageId: page, status: target.status });
      if (!asset || !current) return reply({ error: "جدّدي ربط الصفحة قبل التحقق." }, 404);
      if (!await deps.provider.companyMayAdvertise(asset)) return reply(current);
      const verified = pageResult(await deps.rpc("ads_meta_apply_verification", args));
      return verified ? reply(verified) : reply({ error: requestError }, 409);
    }

    const attempt = payload.attemptId;
    if (!isUuid(attempt)) return reply({ error: requestError }, 400);
    const args = { p_owner: owner, p_attempt: attempt };
    if (action === "cancel") return reply({ cancelled: await deps.rpc("ads_meta_cancel", args) === true });
    if (action === "status") {
      const result = valueAsData(await deps.rpc("ads_meta_status", args));
      const status = typeof result.status === "string" && attemptStatuses.has(result.status) ? result.status : "expired";
      return reply({ status, assets: status === "ready" ? assetDisplay(result.assets) : [] });
    }
    if (action === "connect") {
      const key = payload.key;
      if (typeof key !== "string" || !assetKey.test(key)) return reply({ error: "اختاري صفحة من القائمة." }, 400);
      const selection = { ...args, p_asset_key: key };
      const candidate = valueAsData(await deps.rpc("ads_meta_candidate", selection));
      const asset = candidate.key === key ? identity(candidate) : null;
      if (!asset || key !== `${asset.platform}:${asset.metaId}`) return reply({ error: "انتهت صلاحية الاختيار. أعيدي الربط." }, 409);
      const companyVerified = await deps.provider.companyMayAdvertise(asset);
      const saved = pageResult(await deps.rpc("ads_meta_attach", { ...selection, p_company_verified: companyVerified }));
      return saved ? reply(saved) : reply({ error: requestError }, 409);
    }
    return reply({ error: requestError }, 400);
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === "GET") {
      try { return await callback(new URL(request.url)); }
      catch { return callbackText(requestError, 503); }
    }

    const origin = request.headers.get("origin");
    const headers: Record<string, string> = { ...securityHeaders, vary: "Origin" };
    const reply = (body: Data, status = 200) => Response.json(body, { status, headers });
    if (origin && !deps.allowedOrigin(origin)) return reply({ error: "غير مسموح." }, 403);
    if (origin) {
      headers["access-control-allow-origin"] = origin;
      headers["access-control-allow-methods"] = "POST, OPTIONS";
      headers["access-control-allow-headers"] = "authorization, apikey, x-client-info, content-type";
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply({ error: requestError }, 405);
    const bearer = request.headers.get("authorization") || "";
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer) || bearer.length > 8192) {
      return reply({ error: "سجّلي الدخول مجدداً." }, 401);
    }
    try {
      const owner = await deps.authenticate(bearer);
      if (!isUuid(owner)) return reply({ error: "سجّلي الدخول مجدداً." }, 401);
      if (Number(request.headers.get("content-length")) > 4096) return reply({ error: requestError }, 413);
      const body = await request.text();
      if (body.length > 4096) return reply({ error: requestError }, 413);
      let payload: Data;
      try { payload = valueAsData(JSON.parse(body)); }
      catch { return reply({ error: requestError }, 400); }
      return await callerAction(owner, payload, reply);
    } catch {
      return reply({ error: requestError }, 503);
    }
  };
}
