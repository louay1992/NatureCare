export type MetaPlatform = "facebook" | "instagram";

export type MetaIdentity = { platform: MetaPlatform; metaId: string };

export type MetaAsset = MetaIdentity & {
  key: string;
  name: string;
  url: string;
  pictureUrl?: string;
  /** For an Instagram professional account: the Facebook Page it is linked to in Meta. */
  pageKey?: string;
};

type Company = { businessId: string; adAccountId?: string; systemUserId: string; accessToken: string };
export type GraphSettings = { appSecret: string; graphVersion: string };

export type MetaAdAccount = {
  account_id: string;
  name: string;
  currency: string;
  timezone_name: string;
};

type Settings = GraphSettings & {
  appId: string;
  loginConfigId: string;
  callbackUrl: string;
  appLogin?: AppLogin;
  company?: Company;
};

// The official Facebook app login needs the public app ID and the app's client token (Meta embeds it in apps; it is not
// a secret). Without the token the Facebook SDK cannot start, so the app login is not offered.
export type AppLogin = { appId: string; clientToken: string; permissions: string[] };

// What the official Facebook app login asks for: the member's Pages, their linked Instagram professional accounts, and
// Pages a business portfolio owns. Configuration may narrow this set, never widen it.
const appPermissions = ["pages_show_list", "pages_read_engagement", "instagram_basic", "business_management"];

function appLoginPermissions(value: string | undefined) {
  if (!value) return appPermissions;
  const chosen = Array.from(new Set(value.split(",").map(entry => entry.trim()).filter(Boolean)));
  return chosen.includes("pages_show_list") && chosen.every(entry => appPermissions.includes(entry)) ? chosen : appPermissions;
}

type Environment = { get(name: string): string | undefined };
type Data = Record<string, unknown>;

const metaIdPattern = /^[0-9]{5,30}$/;
const clientTokenPattern = /^[0-9a-f]{32}$/;
const usernamePattern = /^[A-Za-z0-9_.]{1,30}$/;

export function isMetaId(value: unknown): value is string {
  return typeof value === "string" && metaIdPattern.test(value);
}

function valueAsData(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function mayAdvertise(tasks: unknown) {
  return pageAdvertisingTask(tasks) || Array.isArray(tasks) && (tasks.includes("MANAGE") || tasks.includes("PROFILE_PLUS_FULL_CONTROL"));
}

function pageAdvertisingTask(tasks: unknown) {
  return Array.isArray(tasks) && (tasks.includes("ADVERTISE") || tasks.includes("PROFILE_PLUS_ADVERTISE"));
}

export function isToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 2048 && !/\s/.test(value);
}

export function normalizeAdAccountId(value: unknown): string | null {
  const normalized = typeof value === "string" ? value.trim().replace(/^act_/i, "") : null;
  return isMetaId(normalized) ? normalized : null;
}

export function metaCompanySettings(env: Environment): (GraphSettings & { company: Company }) | null {
  const appSecret = env.get("META_ADS_APP_SECRET");
  const graphVersion = env.get("META_ADS_GRAPH_VERSION") || "v27.0";
  const businessId = env.get("META_ADS_COMPANY_BUSINESS_ID");
  const adAccountId = normalizeAdAccountId(env.get("META_ADS_COMPANY_AD_ACCOUNT_ID")) ?? undefined;
  const systemUserId = env.get("META_ADS_COMPANY_SYSTEM_USER_ID");
  const accessToken = env.get("META_ADS_COMPANY_ACCESS_TOKEN");
  if (!isToken(appSecret) || !/^v\d{1,2}\.0$/.test(graphVersion)
    || !isMetaId(businessId) || !isMetaId(systemUserId) || !isToken(accessToken)) return null;
  return { appSecret, graphVersion, company: { businessId, adAccountId, systemUserId, accessToken } };
}

export function metaSettings(env: Environment): Settings | null {
  if (env.get("META_ADS_CONNECT_ENABLED") !== "true") return null;
  const appId = env.get("META_ADS_APP_ID");
  const appSecret = env.get("META_ADS_APP_SECRET");
  const loginConfigId = env.get("META_ADS_LOGIN_CONFIG_ID");
  const graphVersion = env.get("META_ADS_GRAPH_VERSION") || "v27.0";
  const clientToken = env.get("META_ADS_APP_CLIENT_TOKEN") || "";
  if (!isMetaId(appId) || !isToken(appSecret) || !isMetaId(loginConfigId) || !/^v\d{1,2}\.0$/.test(graphVersion)) return null;
  let callbackUrl: string;
  try {
    const project = new URL(env.get("SUPABASE_URL") || "");
    if (project.protocol !== "https:" || project.username || project.password) return null;
    callbackUrl = new URL("/functions/v1/ads-meta-connect", project.origin).toString();
  } catch {
    return null;
  }
  return {
    appId, appSecret, loginConfigId, graphVersion, callbackUrl, company: metaCompanySettings(env)?.company,
    appLogin: clientTokenPattern.test(clientToken) ? { appId, clientToken, permissions: appLoginPermissions(env.get("META_ADS_APP_PERMISSIONS")) } : undefined,
  };
}

export function metaPictureUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 1024) return;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return;
    if (!/^(?:[a-z0-9-]+\.)*(?:fbcdn\.net|cdninstagram\.com)$/.test(url.hostname)) return;
    for (const key of url.searchParams.keys()) {
      if (/token|secret|proof|credential|authorization/i.test(key)) return;
    }
    const picture = url.toString();
    return picture.length <= 1024 ? picture : undefined;
  } catch {
    return;
  }
}

function facebookPageUrl(value: unknown, id: string): string {
  const fallback = `https://www.facebook.com/${id}`;
  if (typeof value !== "string") return fallback;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !/^(?:www\.|m\.|web\.)?facebook\.com$/.test(url.hostname) || url.username || url.password || url.port) return fallback;
    // Keep an official Page slug so existing URL-based requests can match. Tracking parameters and URL redirects are discarded.
    const slug = url.pathname.match(/^\/([A-Za-z0-9_.-]{2,120})\/?$/)?.[1];
    const lowerSlug = slug?.toLowerCase();
    return slug && lowerSlug && !lowerSlug.includes(".php") && !["share", "login", "redirect", "help"].includes(lowerSlug)
      ? `https://www.facebook.com/${slug}`
      : fallback;
  } catch {
    return fallback;
  }
}

function pageAssets(page: Data): MetaAsset[] {
  if (!isMetaId(page.id) || !mayAdvertise(page.tasks) || typeof page.name !== "string") return [];
  const characters = Array.from(page.name.trim()).slice(0, 120);
  if (characters.length < 2) return [];
  const name = characters.join("");
  const assets: MetaAsset[] = [{
    key: `facebook:${page.id}`, platform: "facebook", metaId: page.id, name,
    url: facebookPageUrl(page.link, page.id),
    pictureUrl: metaPictureUrl(valueAsData(valueAsData(page.picture).data).url),
  }];
  const instagram = valueAsData(page.instagram_business_account);
  if (isMetaId(instagram.id) && typeof instagram.username === "string" && usernamePattern.test(instagram.username)) {
    assets.push({
      key: `instagram:${instagram.id}`, platform: "instagram", metaId: instagram.id,
      name: `@${instagram.username}`, url: `https://www.instagram.com/${instagram.username}/`,
      pictureUrl: metaPictureUrl(instagram.profile_picture_url), pageKey: `facebook:${page.id}`,
    });
  }
  return assets;
}

export class GraphResponseError extends Error {
  readonly optionalInstagramError: boolean;
  readonly code: unknown;
  readonly subcode: unknown;

  constructor(optionalInstagramError: boolean, code?: unknown, subcode?: unknown) {
    super("META_RESPONSE");
    this.optionalInstagramError = optionalInstagramError;
    this.code = code;
    this.subcode = subcode;
  }
}

export function createGraphClient(settings: GraphSettings, request: typeof fetch) {
  const graphOrigin = `https://graph.facebook.com/${settings.graphVersion}/`;
  const encoder = new TextEncoder();
  const proofKey = crypto.subtle.importKey("raw", encoder.encode(settings.appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

  async function graph(path: string, values: Record<string, string>, signal: AbortSignal, token?: string, proof = true, form?: URLSearchParams): Promise<Data> {
    const url = new URL(path, graphOrigin);
    url.search = new URLSearchParams(values).toString();
    const headers: Record<string, string> = { accept: "application/json" };
    if (token) {
      headers.authorization = `Bearer ${token}`;
      if (proof) {
        const signed = await crypto.subtle.sign("HMAC", await proofKey, encoder.encode(token));
        url.searchParams.set("appsecret_proof", Array.from(new Uint8Array(signed), byte => byte.toString(16).padStart(2, "0")).join(""));
      }
    }
    const response = await request(url, { headers, signal, redirect: "error", ...(form ? { method: "POST", body: form } : {}) });
    const data = valueAsData(await response.json().catch(() => null));
    if (!response.ok || data.error) {
      const { code, message, error_subcode } = valueAsData(data.error);
      throw new GraphResponseError(code === 10 || typeof code === "number" && code >= 200 && code < 300
        || code === 100 && typeof message === "string" && /instagram_business_account|instagram_basic|profile_picture_url/i.test(message),
        code, error_subcode);
    }
    return data;
  }

  async function* list(path: string, fields: string, token: string, signal: AbortSignal, extra: Record<string, string> = {}) {
    let after: string | undefined;
    for (let page = 0; page < 12; page++) {
      const result = await graph(path, { ...extra, fields, limit: "50", ...(after ? { after } : {}) }, signal, token);
      if (!Array.isArray(result.data)) throw Error("META_RESPONSE");
      for (const entry of result.data) yield valueAsData(entry);
      const paging = valueAsData(result.paging);
      if (!paging.next) return;
      const next = valueAsData(paging.cursors).after;
      // We reconstruct calls ourselves. Provider pagination URLs may contain credentials.
      if (typeof next !== "string" || next.length > 2048 || next === after || !next) throw Error("META_PAGINATION");
      after = next;
    }
    throw Error("META_PAGINATION");
  }

  async function matches(path: string, fields: string, token: string, signal: AbortSignal, check: (row: Data) => boolean, extra?: Record<string, string>) {
    for await (const row of list(path, fields, token, signal, extra)) if (check(row)) return true;
    return false;
  }

  return { graph, list, matches };
}

const accountFields = "id,account_id,name,currency,timezone_name,account_status";

function belongsToAccount(row: Data, accountId: string) {
  const prefixed = `act_${accountId}`;
  return (row.id === prefixed || row.id === accountId || row.account_id === accountId)
    && (row.id === undefined || row.id === prefixed || row.id === accountId)
    && (row.account_id === undefined || row.account_id === accountId);
}

function accountDisplay(row: Data, accountId: string): MetaAdAccount | null {
  const { name, currency, timezone_name } = row;
  if (typeof name !== "string" || !name.trim() || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
    || typeof timezone_name !== "string" || !timezone_name.trim() || timezone_name.length > 100) return null;
  return { account_id: accountId, name: Array.from(name.trim()).slice(0, 120).join(""), currency, timezone_name };
}

function companyOperations(company: Company, { graph, list, matches }: ReturnType<typeof createGraphClient>) {
  const token = company.accessToken;

  async function checkAccount(accountId: string, signal: AbortSignal, fields: string): Promise<{ account: Data } | { message: string }> {
    const path = `act_${accountId}`;
    const [actor, account] = await Promise.all([
      graph("me", { fields: "id" }, signal, token),
      graph(path, { fields: `${fields},business{id}` }, signal, token),
    ]);
    if (actor.id !== company.systemUserId) return { message: "تعذّر تأكيد هوية حساب تشغيل NatureCare." };
    if (!belongsToAccount(account, accountId) || valueAsData(account.business).id !== company.businessId) {
      return { message: "حساب الإعلان غير تابع لحافظة الشركة المتصلة." };
    }
    if (account.account_status !== 1) return { message: "حساب الإعلان غير نشط في Meta." };
    const assigned = await matches(`${path}/assigned_users`, "id,tasks", token, signal,
      row => row.id === company.systemUserId && Array.isArray(row.tasks) && row.tasks.includes("ADVERTISE"),
      { business: company.businessId });
    return assigned ? { account } : { message: "حساب التشغيل بحاجة إلى صلاحية الإعلان على هذا الحساب." };
  }

  async function checkIdentity(asset: MetaIdentity, accountId: string, signal: AbortSignal) {
    // The executor must have current permission for the selected Facebook Page or the specific Instagram ad account.
    return asset.platform === "facebook"
      ? await matches(`${company.systemUserId}/assigned_pages`, "id,tasks", token, signal,
        row => row.id === asset.metaId && pageAdvertisingTask(row.tasks))
      : await matches(`${asset.metaId}/authorized_adaccounts`, "id,account_id", token, signal,
        row => belongsToAccount(row, accountId));
  }

  return {
    async listAccounts(): Promise<MetaAdAccount[]> {
      const signal = AbortSignal.timeout(12000);
      const actor = await graph("me", { fields: "id" }, signal, token);
      if (actor.id !== company.systemUserId) throw Error("META_COMPANY_ACTOR");
      const accounts = new Map<string, MetaAdAccount>();
      for await (const row of list(`${company.businessId}/owned_ad_accounts`, accountFields, token, signal)) {
        const id = normalizeAdAccountId(row.account_id ?? row.id);
        const display = id && belongsToAccount(row, id) ? accountDisplay(row, id) : null;
        if (display) accounts.set(display.account_id, display);
        if (accounts.size === 100) break;
      }
      return Array.from(accounts.values());
    },

    async verifyAccount(accountId: string): Promise<{ account: MetaAdAccount } | { message: string }> {
      if (!isMetaId(accountId)) return { message: "أدخلي معرّف حساب إعلاني صالحاً." };
      const result = await checkAccount(accountId, AbortSignal.timeout(12000), accountFields);
      if ("message" in result) return result;
      const account = accountDisplay(result.account, accountId);
      return account ? { account } : { message: "تعذّر قراءة اسم الحساب وعملته ومنطقته الزمنية من Meta." };
    },

    async companyMayAdvertise(asset: MetaIdentity, accountId = company.adAccountId): Promise<boolean> {
      if (!isMetaId(accountId) || !isMetaId(asset.metaId)) return false;
      const signal = AbortSignal.timeout(10000);
      try {
        const result = await checkAccount(accountId, signal, "id,account_id,account_status");
        return "account" in result && await checkIdentity(asset, accountId, signal);
      } catch {
        return false;
      }
    },

    async verifyLaunch(asset: MetaIdentity, accountId: string, campaignId: string): Promise<boolean> {
      if (!isMetaId(accountId) || !isMetaId(asset.metaId) || !isMetaId(campaignId)) return false;
      const signal = AbortSignal.timeout(12000);
      try {
        const [result, campaign] = await Promise.all([
          checkAccount(accountId, signal, "id,account_id,account_status"),
          graph(campaignId, { fields: "id,account_id" }, signal, token),
        ]);
        return "account" in result && campaign.id === campaignId && campaign.account_id === accountId
          && await checkIdentity(asset, accountId, signal);
      } catch {
        return false;
      }
    },
  };
}

export function createCompanyMetaProvider(settings: GraphSettings & { company: Company }, request: typeof fetch = fetch) {
  return companyOperations(settings.company, createGraphClient(settings, request));
}

export function createMetaProvider(settings: Settings, request: typeof fetch = fetch) {
  const graphClient = createGraphClient(settings, request);
  const { graph, list } = graphClient;
  const company = settings.company ? companyOperations(settings.company, graphClient) : null;

  async function collectAssets(fields: string, token: string, signal: AbortSignal): Promise<MetaAsset[]> {
    const assets = new Map<string, MetaAsset>();
    for await (const row of list("me/accounts", fields, token, signal)) {
      for (const asset of pageAssets(row)) {
        if (!assets.has(asset.key) && assets.size < 100) assets.set(asset.key, asset);
      }
      if (assets.size >= 100) break;
    }
    return Array.from(assets.values());
  }

  return {
    appLogin: settings.appLogin,

    authorizationUrl(state: string) {
      const url = new URL(`https://www.facebook.com/${settings.graphVersion}/dialog/oauth`);
      url.search = new URLSearchParams({
        client_id: settings.appId, config_id: settings.loginConfigId, redirect_uri: settings.callbackUrl,
        state, response_type: "code", override_default_response_type: "true",
      }).toString();
      return url.toString();
    },

    async discover(code: string): Promise<MetaAsset[]> {
      const signal = AbortSignal.timeout(18000);
      const exchange = await graph("oauth/access_token", {
        client_id: settings.appId, client_secret: settings.appSecret, redirect_uri: settings.callbackUrl, code,
      }, signal);
      const token = exchange.access_token;
      if (!isToken(token)) throw Error("META_TOKEN");
      return await discoverWith(token, signal);
    },

    // The user token the official Facebook app returned to the member's app. Only this server reads it, checks that Meta
    // issued it to NatureCare's app for a user with the Page grant, and never stores it.
    async discoverToken(token: string): Promise<MetaAsset[]> {
      if (!isToken(token)) throw Error("META_TOKEN");
      return await discoverWith(token, AbortSignal.timeout(18000));
    },

    async companyMayAdvertise(asset: MetaIdentity, accountId?: string): Promise<boolean> {
      return company ? await company.companyMayAdvertise(asset, accountId) : false;
    },
  };

  async function discoverWith(token: string, signal: AbortSignal): Promise<MetaAsset[]> {
    const debug = valueAsData((await graph("debug_token", { input_token: token }, signal, `${settings.appId}|${settings.appSecret}`, false)).data);
    const expiresAt = debug.expires_at;
    const accessExpiresAt = debug.data_access_expires_at;
    const now = Math.floor(Date.now() / 1000);
    const scopes = debug.scopes;
    if (debug.is_valid !== true || debug.app_id !== settings.appId || !isMetaId(debug.user_id)
      || debug.type !== "USER" || typeof expiresAt !== "number" || (expiresAt !== 0 && expiresAt <= now)
      || (typeof accessExpiresAt === "number" && accessExpiresAt !== 0 && accessExpiresAt <= now)
      || !Array.isArray(scopes) || !scopes.includes("pages_show_list")) throw Error("META_TOKEN");
    const fields = ["id", "name", "tasks", "picture{url}"];
    if (scopes.includes("pages_read_engagement")) fields.push("link");
    if (scopes.includes("instagram_basic")) {
      try {
        return await collectAssets(`${fields.join(",")},instagram_business_account{id,username,profile_picture_url}`, token, signal);
      } catch (error) {
        // A linked Instagram grant can fail for a subset of Pages. Retry without that one optional field only.
        if (!(error instanceof GraphResponseError && error.optionalInstagramError)) throw error;
      }
    }
    return await collectAssets(fields.join(","), token, signal);
  }
}
