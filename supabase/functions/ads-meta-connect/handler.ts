import { isMetaId, metaPictureUrl, normalizeAdAccountId, type MetaAdAccount, type MetaAsset, type MetaIdentity } from "./provider.ts";
import { PartnerConnectError } from "./partner.ts";

type Data = Record<string, unknown>;
type Surface = "native" | "web";
type Outcome = "ready" | "failed" | "cancelled";
type PageStatus = "pending" | "awaiting_meta" | "verification" | "verified";

type Dependencies = {
  authenticate(bearer: string): Promise<string | null>;
  rpc(name: string, params: Data): Promise<unknown>;
  callerRpc?(bearer: string, name: string, params: Data): Promise<unknown>;
  pageAccess?(owner: string, pageId: string, consent: boolean, memberToken?: string): Promise<string | null>;
  primaryAccount?(): Promise<string | null>;
  allowedOrigin(origin: string): boolean;
  // The marketer web (web.nature-care.net): trusted for the marketer's own Page actions only, never the agency or
  // company account actions, which belong to the console.
  marketerOrigin?(origin: string): boolean;
  nativeRedirect: "naturecare-marketer://ads-meta-callback" | "naturecare-marketer-preview://ads-meta-callback";
  accountProvider?: null | {
    listAccounts(): Promise<MetaAdAccount[]>;
    verifyAccount(accountId: string): Promise<{ account: MetaAdAccount } | { message: string }>;
    verifyLaunch(asset: MetaIdentity, accountId: string, campaignId: string): Promise<boolean>;
  };
  provider: null | {
    authorizationUrl(state: string): string;
    discover(code: string): Promise<MetaAsset[]>;
    // The official Facebook app login (app switch): the public app ID and the permissions the app asks for, and the
    // server-side check of the user token the Facebook app returns.
    appLogin?: { appId: string; clientToken: string; permissions: string[] };
    discoverToken?(token: string): Promise<MetaAsset[]>;
    companyMayAdvertise(asset: MetaIdentity, accountId?: string): Promise<boolean>;
  };
  // An ads funding agency's own Facebook Login for Business configuration, separate from the member Page login.
  partnerProvider?: null | {
    authorizationUrl(state: string): string;
    connect(code: string): Promise<{ grant: unknown; assets: unknown }>;
    checkAccount(token: string, accountId: string): Promise<unknown>;
    verifyLaunch(token: string, accountId: string, campaignId: string): Promise<boolean>;
  };
  environment?: "preview" | "production";
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const assetKey = /^(facebook|instagram):[0-9]{5,30}$/;
const statePattern = /^[0-9a-f]{64}$/;
const partnerStatePattern = /^p[0-9a-f]{64}$/;
const partnerUnavailable = "ربط Meta لوسطاء التمويل غير مفعّل بعد على هذه البيئة. تواصل مع NatureCare.";
const partnerOnly = "هذه المساحة لممثلي وسطاء التمويل المعتمدين فقط.";
const partnerExpired = "انتهت صلاحية طلب الربط. عد إلى لوحة NatureCare وابدأ الربط من جديد.";
const pageStatuses = new Set(["pending", "awaiting_meta", "verification", "verified"]);
const attemptStatuses = new Set(["pending", "ready", "cancelled", "failed", "expired"]);
const startError = "تعذّر فتح ربط فيسبوك الآن. أعيدي المحاولة أو أضيفي الصفحة بالرابط.";
const requestError = "تعذّر إكمال ربط الصفحة. أعيدي المحاولة.";
const companyError = "إعدادات اتصال حساب تشغيل NatureCare مع Meta غير مكتملة.";
const accountCheckError = "تعذّر التحقق من حساب الإعلان في Meta. راجعي الصلاحيات وحاولي مجدداً.";
const draftError = "المسودة ما عادت متاحة. ارجعي لحملاتكِ وافتحيها من جديد.";
const tokenError = "ما قدرنا نتأكد من موافقة فيسبوك. أعيدي الربط من تطبيق فيسبوك.";
const pairError = "حساب إنستغرام هذا غير مرتبط بالصفحة المختارة في Meta.";
const pairPartError = (name: string) =>
  `حُفظت الصفحة، وتعذّر حفظ حساب إنستغرام${name ? ` «${name}»` : ""}. قد يكون مرتبطاً بحساب آخر أو سُحبت صلاحيته في Meta.`;
type Reply = (body: Data, status?: number) => Response;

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
    const { key, platform, name, pictureUrl, pageKey } = valueAsData(entry);
    if ((platform !== "facebook" && platform !== "instagram") || typeof key !== "string" || !assetKey.test(key)
      || !key.startsWith(`${platform}:`) || typeof name !== "string") return [];
    const length = Array.from(name).length;
    if (length < 2 || length > 120) return [];
    const linked = platform === "instagram" && typeof pageKey === "string" && /^facebook:[0-9]{5,30}$/.test(pageKey) ? { pageKey } : {};
    return [{ key, platform, name, pictureUrl: metaPictureUrl(pictureUrl), ...linked }];
  });
}

function isUserToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 2048 && /^[A-Za-z0-9._|-]+$/.test(value);
}

function isCancel(query: URLSearchParams) {
  return query.get("error") === "access_denied" || query.get("error_reason") === "user_denied";
}

function callbackText(message: string, status = 200) {
  return new Response(message, { status, headers: { ...securityHeaders, "content-type": "text/plain; charset=utf-8" } });
}

export function adsMetaConnectHandler(deps: Dependencies) {
  async function companyMayAdvertise(asset: MetaIdentity) {
    if (!deps.provider) return false;
    try {
      const account = await deps.primaryAccount?.();
      if (account != null && !isMetaId(account)) return false;
      const allowed = await deps.provider.companyMayAdvertise(asset, account ?? undefined);
      return allowed && account === await deps.primaryAccount?.();
    } catch {
      return false;
    }
  }

  async function accountAction(bearer: string, payload: Data, reply: Reply) {
    if (!deps.callerRpc) return reply({ message: "تعذّر التحقق من صلاحية الإدارة." }, 403);
    if (payload.action === "verify_launch") {
      if (!isUuid(payload.campaign_id)) return reply({ message: "طلب الحملة غير صالح." }, 400);
      const target = valueAsData(await deps.callerRpc(bearer, "ads_account_campaign_target", { p_campaign: payload.campaign_id }));
      if (!isUuid(target.quote_id)) return reply({ message: "تعذّر الوصول إلى عرض الحملة المعتمد." }, 403);
      if (target.account_id === null) return reply({ verified: true, legacy: true });
      const accountId = target.account_id;
      const externalId = payload.meta_campaign_id ?? target.meta_campaign_id;
      const asset = identity({ platform: target.platform, metaId: target.identity_id });
      if (!isMetaId(accountId) || !isMetaId(externalId) || !asset
        || (target.meta_campaign_id != null && target.meta_campaign_id !== externalId)) {
        return reply({ verified: false, message: "معرّف الحملة أو هوية الإعلان يختلف عن الطلب المعتمد." });
      }
      let verified: boolean;
      if (isUuid(target.partner_account)) {
        // An agency-funded campaign is verified with that agency's own grant on the account pinned in its quote.
        const token = await deps.rpc("ads_partner_account_secret", { p_account: target.partner_account });
        if (typeof token !== "string") {
          return reply({ verified: false, message: "انتهى تفويض Meta لحساب الوسيط المثبّت في العرض. يلزم إعادة الربط من مساحة الوسيط." });
        }
        if (!deps.partnerProvider) return reply({ verified: false, message: partnerUnavailable });
        verified = await deps.partnerProvider.verifyLaunch(token, accountId, externalId);
      } else {
        if (!deps.accountProvider) return reply({ verified: false, message: companyError });
        verified = await deps.accountProvider.verifyLaunch(asset, accountId, externalId);
      }
      if (!verified) {
        return reply({ verified: false, message: "تعذّر مطابقة الحملة وصلاحية الإعلان على الحساب المثبّت في العرض." });
      }
      const saved = await deps.rpc("ads_store_launch_verification", { p_quote: target.quote_id, p_meta_campaign_id: externalId });
      return saved === true ? reply({ verified: true })
        : reply({ verified: false, message: "تغيّرت حالة الحملة أثناء التحقق. حدّثي الصفحة وأعيدي المحاولة." });
    }

    const settings = valueAsData(await deps.callerRpc(bearer, "ads_admin_accounts", {}));
    if (!Array.isArray(settings.accounts)) return reply({ message: "إعدادات الحسابات الإعلانية لمالك النظام فقط." }, 403);
    if (payload.action === "list_accounts") {
      if (!deps.accountProvider) return reply({ message: companyError });
      try {
        return reply({ accounts: await deps.accountProvider.listAccounts() });
      } catch {
        return reply({ message: "تعذّر تحميل حسابات Meta. يمكنك إدخال معرّف الحساب للتحقق منه." });
      }
    }

    const accountId = normalizeAdAccountId(payload.account_id);
    if (!accountId) return reply({ verified: false, message: "أدخلي معرّف حساب إعلاني صالحاً." }, 400);
    if (!settings.accounts.some(entry => valueAsData(entry).account_id === accountId)) {
      return reply({ verified: false, message: "أضيفي الحساب أولاً للتحقق منه." }, 409);
    }
    const result = deps.accountProvider
      ? await deps.accountProvider.verifyAccount(accountId).catch(() => ({ message: accountCheckError }))
      : { message: companyError };
    const account = "account" in result ? result.account : null;
    const message = "message" in result ? result.message : null;
    const saved = await deps.rpc("ads_store_account_verification", {
      p_account_id: accountId,
      p_name: account?.name ?? null,
      p_currency: account?.currency ?? null,
      p_timezone_name: account?.timezone_name ?? null,
      p_error: message,
    });
    if (saved !== true) return reply({ verified: false, message: "تعذّر حفظ نتيجة التحقق. حدّثي القائمة وأعيدي المحاولة." });
    return reply(account ? { verified: true } : { verified: false, message });
  }

  async function partnerCallback(url: URL, state: string) {
    const claim = valueAsData(await deps.rpc("ads_partner_connect_claim", { p_state_hash: await hashState(state) }));
    const attempt = claim.attempt_id;
    if (!isUuid(attempt) || typeof claim.return_origin !== "string") return callbackText(partnerExpired, 400);
    let outcome: Outcome = "failed", reason: string | null = "exchange_failed", grant: unknown = {}, assets: unknown = {};
    const code = url.searchParams.get("code");
    if (isCancel(url.searchParams)) {
      outcome = "cancelled"; reason = "cancelled";
    } else if (deps.partnerProvider && !url.searchParams.has("error") && url.searchParams.getAll("code").length === 1
      && code && code.length <= 4096) {
      try {
        ({ grant, assets } = await deps.partnerProvider.connect(code));
        outcome = "ready"; reason = null;
      } catch (error) {
        // Never expose or log provider errors, OAuth codes, or tokens.
        if (error instanceof PartnerConnectError) reason = error.reason;
      }
    }
    try {
      await deps.rpc("ads_partner_connect_finish", { p_attempt: attempt, p_outcome: outcome, p_assets: assets, p_grant: grant, p_reason: reason });
    } catch {
      // A grant the database refuses is never kept: the attempt ends as failed and the agency starts again.
      await deps.rpc("ads_partner_connect_finish", { p_attempt: attempt, p_outcome: "failed", p_assets: {}, p_grant: {}, p_reason: "exchange_failed" });
    }
    if (!deps.allowedOrigin(claim.return_origin)) return callbackText("عد إلى لوحة NatureCare لمتابعة الربط.");
    return new Response(null, { status: 303, headers: { ...securityHeaders, location: `${claim.return_origin}/#ad-partner` } });
  }

  async function partnerAction(user: string, bearer: string, origin: string | null, payload: Data, reply: Reply) {
    if (payload.action === "partner_start") {
      if (!origin) return reply({ error: requestError }, 400);
      if (!deps.partnerProvider) return reply({ error: partnerUnavailable, unavailable: true }, 503);
      const state = "p" + bytesAsHex(crypto.getRandomValues(new Uint8Array(32)));
      let attempt: Data;
      try {
        attempt = valueAsData(await deps.rpc("ads_partner_connect_begin", { p_user: user, p_state_hash: await hashState(state),
          p_return_origin: origin, p_environment: deps.environment ?? "production" }));
      } catch {
        return reply({ error: partnerOnly }, 403);
      }
      if (!isUuid(attempt.attempt_id)) return reply({ error: startError }, 503);
      return reply({ attemptId: attempt.attempt_id, authorizationUrl: deps.partnerProvider.authorizationUrl(state) });
    }
    // partner_check: the owner, or the account's own agency, asks for a fresh operational check.
    if (!isUuid(payload.account)) return reply({ error: requestError }, 400);
    const target = deps.callerRpc ? valueAsData(await deps.callerRpc(bearer, "ads_partner_check_target", { p_account: payload.account })) : {};
    if (target.account_ref !== payload.account || !isMetaId(target.account_id)) return reply({ error: "الحساب غير متاح." }, 403);
    if (target.simulated === true) {
      return reply({ checked: await deps.rpc("ads_partner_simulated_check", { p_account: target.account_ref }) === true });
    }
    const token = await deps.rpc("ads_partner_account_secret", { p_account: target.account_ref });
    let facts: unknown = { error: "grant_invalid" };
    if (typeof token === "string") {
      if (!deps.partnerProvider) return reply({ error: partnerUnavailable, unavailable: true }, 503);
      facts = await deps.partnerProvider.checkAccount(token, target.account_id);
    }
    const stored = await deps.rpc("ads_partner_store_check", { p_account: target.account_ref, p_facts: facts });
    return reply({ checked: stored === true });
  }

  async function callback(url: URL) {
    const partnerState = url.searchParams.get("state");
    if (url.searchParams.getAll("state").length === 1 && partnerState && partnerStatePattern.test(partnerState)) {
      return await partnerCallback(url, partnerState);
    }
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

  async function callerAction(owner: string, payload: Data, reply: (body: Data, status?: number) => Response, browser = false) {
    const action = payload.action;
    if (action === "availability") {
      const available = !!deps.provider && await deps.rpc("ads_meta_eligible", { p_owner: owner }) === true;
      // The Facebook app login needs the Android app; a browser is offered the Page link path instead.
      const app = available && !browser && !!deps.provider?.appLogin && !!deps.provider.discoverToken;
      return reply({ available, app, ...(app && deps.pageAccess ? { automaticAccess: true } : {}) });
    }
    if (!deps.provider) return reply({ error: startError }, 503);
    if (action === "start" && payload.surface === "meta_app") {
      const login = deps.provider.appLogin;
      if (!login || !deps.provider.discoverToken) return reply({ error: startError }, 503);
      const draft = payload.draftId ?? null;
      if (draft !== null && !isUuid(draft)) return reply({ error: requestError }, 400);
      if (await deps.rpc("ads_meta_eligible", { p_owner: owner }) !== true) return reply({ error: startError }, 403);
      const state = bytesAsHex(crypto.getRandomValues(new Uint8Array(32)));
      let attempt: Data;
      try {
        attempt = valueAsData(await deps.rpc("ads_meta_app_begin", { p_owner: owner, p_state_hash: await hashState(state), p_draft: draft }));
      } catch {
        return reply({ error: draft ? draftError : startError }, draft ? 409 : 503);
      }
      if (!isUuid(attempt.attemptId)) return reply({ error: startError }, 503);
      return reply({ attemptId: attempt.attemptId, appId: login.appId, clientToken: login.clientToken, permissions: login.permissions,
        ...(deps.pageAccess && !browser ? { automaticAccess: true } : {}) });
    }
    if (action === "start") {
      const surface: unknown = payload.surface;
      if (surface !== "native" && surface !== "web") return reply({ error: requestError }, 400);
      if (await deps.rpc("ads_meta_eligible", { p_owner: owner }) !== true) return reply({ error: startError }, 403);
      const state = bytesAsHex(crypto.getRandomValues(new Uint8Array(32)));
      const attempt = valueAsData(await deps.rpc("ads_meta_begin", { p_owner: owner, p_state_hash: await hashState(state), p_surface: surface }));
      if (!isUuid(attempt.attemptId)) return reply({ error: startError }, 503);
      return reply({ attemptId: attempt.attemptId, authorizationUrl: deps.provider.authorizationUrl(state) });
    }

    if (action === "request_page_access" || action === "refresh_page_access") {
      const consent = action === "request_page_access";
      if (!deps.pageAccess) return reply({ error: startError }, 503);
      if (!isUuid(payload.pageId) || (consent && (payload.consent !== "agency_advertise_v1" || !isUserToken(payload.accessToken)))) {
        return reply({ error: requestError }, 400);
      }
      const state = await deps.pageAccess(owner, payload.pageId, consent, consent ? payload.accessToken as string : undefined);
      return state ? reply({ pageId: payload.pageId, state }) : reply({ error: requestError }, 409);
    }
    if (action === "recheck") {
      const page = payload.pageId;
      if (!isUuid(page)) return reply({ error: requestError }, 400);
      const args = { p_owner: owner, p_page: page };
      const target = valueAsData(await deps.rpc("ads_meta_recheck_target", args));
      const asset = identity(target);
      const current = pageResult({ pageId: page, status: target.status });
      if (!asset || !current) return reply({ error: "جدّدي ربط الصفحة قبل التحقق." }, 404);
      if (!await companyMayAdvertise(asset)) return reply(current);
      const verified = pageResult(await deps.rpc("ads_meta_apply_verification", args));
      return verified ? reply(verified) : reply({ error: requestError }, 409);
    }

    const attempt = payload.attemptId;
    if (!isUuid(attempt)) return reply({ error: requestError }, 400);
    const args = { p_owner: owner, p_attempt: attempt };
    if (action === "cancel") return reply({ cancelled: await deps.rpc("ads_meta_cancel", args) === true });
    const status = async () => {
      const result = valueAsData(await deps.rpc("ads_meta_status", args));
      const current = typeof result.status === "string" && attemptStatuses.has(result.status) ? result.status : "expired";
      return { status: current, assets: current === "ready" ? assetDisplay(result.assets) : [] };
    };
    if (action === "status") return reply(await status());
    if (action === "app_finish") {
      const result = payload.result;
      if (result !== "token" && result !== "cancelled") return reply({ error: requestError }, 400);
      if (result === "token" && !isUserToken(payload.accessToken)) return reply({ error: requestError }, 400);
      const discoverToken = deps.provider.discoverToken;
      if (!discoverToken) return reply({ error: startError }, 503);
      const claim = valueAsData(await deps.rpc("ads_meta_app_claim", args));
      if (claim.claimed !== true) {
        // A second delivery of the same result (a retry after a lost reply) reads what the first one stored.
        if (claim.status === "ready") return reply(await status());
        const current = typeof claim.status === "string" && attemptStatuses.has(claim.status) ? claim.status : "expired";
        return reply({ status: current, assets: [] });
      }
      if (result === "cancelled") {
        await deps.rpc("ads_meta_finish", { p_attempt: attempt, p_outcome: "cancelled", p_assets: [] });
        return reply({ status: "cancelled", assets: [] });
      }
      let assets: MetaAsset[];
      try {
        assets = await discoverToken(payload.accessToken as string);
      } catch {
        // Never expose or log Meta's errors or the token.
        await deps.rpc("ads_meta_finish", { p_attempt: attempt, p_outcome: "failed", p_assets: [] });
        return reply({ status: "failed", assets: [], error: tokenError });
      }
      if (await deps.rpc("ads_meta_finish", { p_attempt: attempt, p_outcome: "ready", p_assets: assets }) !== true) {
        return reply({ status: "expired", assets: [] });
      }
      return reply(await status());
    }
    if (action === "connect" && Array.isArray(payload.keys)) {
      const keys = payload.keys;
      if (keys.length < 1 || keys.length > 2 || keys.some(key => typeof key !== "string" || !assetKey.test(key))) {
        return reply({ error: "اختاري صفحة من القائمة." }, 400);
      }
      if (keys.length === 2 && !(keys[0].startsWith("facebook:") && keys[1].startsWith("instagram:"))) {
        return reply({ error: "اختاري صفحة فيسبوك وحساب إنستغرام المرتبط بها." }, 400);
      }
      const selected = keys.length === 1
        ? [await deps.rpc("ads_meta_candidate", { ...args, p_asset_key: keys[0] })]
        : await deps.rpc("ads_meta_candidates", { ...args, p_keys: keys });
      if (!Array.isArray(selected) || selected.length !== keys.length) {
        return reply({ error: "انتهت صلاحية الاختيار. أعيدي الربط." }, 409);
      }
      const candidates = selected.map(valueAsData);
      for (const [index, candidate] of candidates.entries()) {
        const key = keys[index];
        const asset = candidate.key === key ? identity(candidate) : null;
        if (!asset || key !== `${asset.platform}:${asset.metaId}`) return reply({ error: "انتهت صلاحية الاختيار. أعيدي الربط." }, 409);
      }
      if (keys.length === 2 && candidates[1].pageKey !== keys[0]) return reply({ error: pairError }, 409);
      const pages: Data[] = [];
      for (const candidate of candidates) {
        const asset = identity(candidate)!;
        let saved: ReturnType<typeof pageResult>;
        try {
          saved = pageResult(await deps.rpc("ads_meta_attach", {
            ...args, p_asset_key: candidate.key,
            // The explicit access step must check outstanding holds before it verifies the Page.
            p_company_verified: payload.deferVerification === true && asset.platform === "facebook"
              ? false : await companyMayAdvertise(asset),
          }));
        } catch (problem) {
          // The Page is saved in its own step. When its Instagram account then fails (already verified for another
          // member, or the grant was withdrawn meanwhile), the Page stays saved and the reply names the account.
          if (!pages.length) throw problem;
          return reply({ error: pairPartError(typeof candidate.name === "string" ? candidate.name.slice(0, 80) : ""), pages }, 409);
        }
        if (!saved) return reply({ error: requestError, pages }, 409);
        pages.push({ key: candidate.key, ...saved });
      }
      return reply({ pages });
    }
    if (action === "connect") {
      const key = payload.key;
      if (typeof key !== "string" || !assetKey.test(key)) return reply({ error: "اختاري صفحة من القائمة." }, 400);
      const selection = { ...args, p_asset_key: key };
      const candidate = valueAsData(await deps.rpc("ads_meta_candidate", selection));
      const asset = candidate.key === key ? identity(candidate) : null;
      if (!asset || key !== `${asset.platform}:${asset.metaId}`) return reply({ error: "انتهت صلاحية الاختيار. أعيدي الربط." }, 409);
      const companyVerified = await companyMayAdvertise(asset);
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
    const marketerWeb = !!origin && !deps.allowedOrigin(origin) && !!deps.marketerOrigin?.(origin);
    if (origin && !deps.allowedOrigin(origin) && !marketerWeb) return reply({ error: "غير مسموح." }, 403);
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
      const consoleAction = ["partner_start", "partner_check", "list_accounts", "verify_account", "verify_launch"];
      if (marketerWeb && consoleAction.includes(String(payload.action))) return reply({ error: "غير مسموح." }, 403);
      if (payload.action === "partner_start" || payload.action === "partner_check") {
        return await partnerAction(owner, bearer, origin, payload, reply);
      }
      if (payload.action === "list_accounts" || payload.action === "verify_account" || payload.action === "verify_launch") {
        try {
          return await accountAction(bearer, payload, reply);
        } catch {
          return reply({ verified: false, message: accountCheckError }, 503);
        }
      }
      return await callerAction(owner, payload, reply, marketerWeb);
    } catch {
      return reply({ error: requestError }, 503);
    }
  };
}
