import { createGraphClient, GraphResponseError, isMetaId, isToken, normalizeAdAccountId, type GraphSettings } from "./provider.ts";

// The official Facebook Login for Business flow of an ads funding agency. The agency signs in on Meta with NatureCare's
// partner configuration; the code is exchanged here on the server, and only what Meta proves about the grant and the
// agency's ad accounts is returned. Tokens never leave this module except to the database's secure store.

type Environment = { get(name: string): string | undefined };
type Data = Record<string, unknown>;

export type PartnerSettings = GraphSettings & { appId: string; configId: string; callbackUrl: string };

export type PartnerGrant = {
  token: string;
  token_type: "user" | "system_user";
  meta_user_id: string;
  scopes: string[];
  expires_at: number | null;
};

export type PartnerAccountFacts = {
  business_id: string;
  business_name: string;
  account_id: string;
  name: string;
  currency: string;
  timezone_name: string;
  account_status: number;
  disable_reason: number;
  access: "advertise" | "read_only" | "none";
  billing: "ready" | "missing" | "unknown";
};

export type PartnerAssets = { businesses: { id: string; name: string }[]; accounts: PartnerAccountFacts[] };
export type PartnerCheck = PartnerAccountFacts | { error: "grant_invalid" | "not_found" | "unavailable" };

// The minimal grant an agency gives: run ads on its ad accounts and read which business owns them.
export const partnerScopes = ["ads_management", "business_management"];

export class PartnerConnectError extends Error {
  readonly reason: "missing_permission" | "exchange_failed";

  constructor(reason: "missing_permission" | "exchange_failed") {
    super("META_PARTNER_CONNECT");
    this.reason = reason;
  }
}

function valueAsData(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

export function partnerMetaSettings(env: Environment): PartnerSettings | null {
  const appId = env.get("META_ADS_APP_ID");
  const appSecret = env.get("META_ADS_APP_SECRET");
  const configId = env.get("META_ADS_PARTNER_CONFIG_ID");
  const graphVersion = env.get("META_ADS_GRAPH_VERSION") || "v27.0";
  if (!isMetaId(appId) || !isToken(appSecret) || !isMetaId(configId) || !/^v\d{1,2}\.0$/.test(graphVersion)) return null;
  try {
    const project = new URL(env.get("SUPABASE_URL") || "");
    if (project.protocol !== "https:" || project.username || project.password) return null;
    return { appId, appSecret, configId, graphVersion, callbackUrl: new URL("/functions/v1/ads-meta-connect", project.origin).toString() };
  } catch {
    return null;
  }
}

const baseFields = "id,account_id,name,currency,timezone_name,account_status,disable_reason,user_tasks,business{id,name}";

function text(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const characters = Array.from(value.trim());
  return characters.length >= 1 && characters.length <= max * 2 ? characters.slice(0, max).join("") : null;
}

function accessOf(tasks: unknown): PartnerAccountFacts["access"] {
  if (!Array.isArray(tasks)) return "none";
  if (tasks.includes("MANAGE") || tasks.includes("ADVERTISE")) return "advertise";
  return tasks.includes("ANALYZE") || tasks.includes("DRAFT") ? "read_only" : "none";
}

function billingOf(row: Data, fundingRead: boolean, access: PartnerAccountFacts["access"], tasks: unknown): PartnerAccountFacts["billing"] {
  const funding = valueAsData(row.funding_source_details);
  if (funding.id !== undefined || funding.type !== undefined) return "ready";
  // Meta shows the payment method only to someone who manages the account; its absence then means none is set.
  return fundingRead && access === "advertise" && Array.isArray(tasks) && tasks.includes("MANAGE") ? "missing" : "unknown";
}

function factsOf(row: Data, fundingRead: boolean): PartnerAccountFacts | null {
  const accountId = normalizeAdAccountId(row.account_id ?? row.id);
  const business = valueAsData(row.business);
  const name = text(row.name, 120), businessName = text(business.name, 120), zone = text(row.timezone_name, 100);
  if (!accountId || (row.id !== undefined && row.id !== `act_${accountId}`) || !isMetaId(business.id) || !name || !businessName
    || !zone || typeof row.currency !== "string" || !/^[A-Z]{3}$/.test(row.currency)
    || typeof row.account_status !== "number" || !Number.isInteger(row.account_status)) return null;
  const access = accessOf(row.user_tasks);
  return {
    business_id: business.id, business_name: businessName, account_id: accountId, name, currency: row.currency,
    timezone_name: zone, account_status: row.account_status,
    disable_reason: typeof row.disable_reason === "number" && Number.isInteger(row.disable_reason) ? row.disable_reason : 0,
    access, billing: billingOf(row, fundingRead, access, row.user_tasks),
  };
}

function permissionError(error: unknown) {
  return error instanceof GraphResponseError && (error.code === 10 || typeof error.code === "number" && error.code >= 200 && error.code < 300);
}

export function createPartnerMetaProvider(settings: PartnerSettings, request: typeof fetch = fetch) {
  const { graph, list } = createGraphClient(settings, request);

  async function accounts(token: string, signal: AbortSignal, fundingRead: boolean) {
    const found = new Map<string, PartnerAccountFacts>();
    for await (const row of list("me/adaccounts", fundingRead ? `${baseFields},funding_source_details` : baseFields, token, signal)) {
      const facts = factsOf(row, fundingRead);
      if (facts && !found.has(facts.account_id)) found.set(facts.account_id, facts);
      if (found.size >= 200) break;
    }
    return Array.from(found.values());
  }

  async function readAccount(token: string, accountId: string, signal: AbortSignal) {
    try {
      return factsOf(await graph(`act_${accountId}`, { fields: `${baseFields},funding_source_details` }, signal, token), true);
    } catch (error) {
      if (!permissionError(error)) throw error;
      return factsOf(await graph(`act_${accountId}`, { fields: baseFields }, signal, token), false);
    }
  }

  return {
    authorizationUrl(state: string) {
      const url = new URL(`https://www.facebook.com/${settings.graphVersion}/dialog/oauth`);
      url.search = new URLSearchParams({
        client_id: settings.appId, config_id: settings.configId, redirect_uri: settings.callbackUrl,
        state, response_type: "code", override_default_response_type: "true",
      }).toString();
      return url.toString();
    },

    async connect(code: string): Promise<{ grant: PartnerGrant; assets: PartnerAssets }> {
      const signal = AbortSignal.timeout(20000);
      let token: unknown, debug: Data;
      try {
        token = (await graph("oauth/access_token", {
          client_id: settings.appId, client_secret: settings.appSecret, redirect_uri: settings.callbackUrl, code,
        }, signal)).access_token;
        if (!isToken(token)) throw Error("META_TOKEN");
        debug = valueAsData((await graph("debug_token", { input_token: token }, signal, `${settings.appId}|${settings.appSecret}`, false)).data);
      } catch {
        throw new PartnerConnectError("exchange_failed");
      }
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = debug.expires_at;
      if (debug.is_valid !== true || debug.app_id !== settings.appId || !isMetaId(debug.user_id)
        || (debug.type !== "USER" && debug.type !== "SYSTEM_USER")
        || typeof expiresAt !== "number" || (expiresAt !== 0 && expiresAt <= now)) throw new PartnerConnectError("exchange_failed");
      const scopes = Array.isArray(debug.scopes) ? debug.scopes.filter((scope): scope is string => typeof scope === "string") : [];
      if (!partnerScopes.every(scope => scopes.includes(scope))) throw new PartnerConnectError("missing_permission");
      let found: PartnerAccountFacts[];
      try {
        found = await accounts(token as string, signal, true);
      } catch (error) {
        if (!permissionError(error)) throw new PartnerConnectError("exchange_failed");
        found = await accounts(token as string, signal, false).catch(() => { throw new PartnerConnectError("exchange_failed"); });
      }
      const businesses = new Map<string, { id: string; name: string }>();
      for (const account of found) businesses.set(account.business_id, { id: account.business_id, name: account.business_name });
      return {
        grant: { token: token as string, token_type: debug.type === "SYSTEM_USER" ? "system_user" : "user",
          meta_user_id: debug.user_id as string, scopes, expires_at: expiresAt === 0 ? null : expiresAt },
        assets: { businesses: Array.from(businesses.values()), accounts: found },
      };
    },

    async checkAccount(token: string, accountId: string): Promise<PartnerCheck> {
      if (!isMetaId(accountId)) return { error: "not_found" };
      try {
        return await readAccount(token, accountId, AbortSignal.timeout(12000)) ?? { error: "not_found" };
      } catch (error) {
        if (error instanceof GraphResponseError && (error.code === 190 || error.code === 102)) return { error: "grant_invalid" };
        if (error instanceof GraphResponseError && error.code === 100 && (error.subcode === 33 || error.subcode === undefined)) {
          return { error: "not_found" };
        }
        return { error: "unavailable" };
      }
    },

    async verifyLaunch(token: string, accountId: string, campaignId: string): Promise<boolean> {
      if (!isMetaId(accountId) || !isMetaId(campaignId)) return false;
      const signal = AbortSignal.timeout(12000);
      try {
        const [account, campaign] = await Promise.all([
          graph(`act_${accountId}`, { fields: "id,account_id,account_status,user_tasks" }, signal, token),
          graph(campaignId, { fields: "id,account_id" }, signal, token),
        ]);
        return account.account_id === accountId && account.account_status === 1 && accessOf(account.user_tasks) === "advertise"
          && campaign.id === campaignId && campaign.account_id === accountId;
      } catch {
        return false;
      }
    },
  };
}
