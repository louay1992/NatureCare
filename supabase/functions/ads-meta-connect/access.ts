import { createGraphClient, createCompanyMetaProvider, GraphResponseError, isMetaId, isToken, type metaCompanySettings } from "./provider.ts";

type Settings = NonNullable<ReturnType<typeof metaCompanySettings>> & {
  appId: string;
  sender?: { id: string; token: string };
};
type Data = Record<string, unknown>;
type Rpc = (name: string, args: Data) => Promise<unknown>;
type Outcome = "verified" | "pending" | "assignment" | "account" | "permissions" | "ineligible" | "retry" | "manual_review" | "unknown";

function obj(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function failure(error: unknown): Outcome {
  if (error instanceof GraphResponseError && [10, 190, 200, 294].includes(Number(error.code))) return "permissions";
  return "retry";
}

// Only the authenticated member can initiate a request. A refresh, including a scheduled one,
// may observe a prior write but never create or repeat one. No campaign, ownership or billing API.
export function pageAccess(settings: Settings, rpc: Rpc, request: typeof fetch = fetch) {
  const { appId, appSecret, company, sender } = settings;
  const { businessId: business, systemUserId: actor, accessToken: token } = company;
  const { graph, matches } = createGraphClient(settings, request);
  const companyApi = createCompanyMetaProvider(settings, request);

  async function grants(id: string, access: string, signal: AbortSignal) {
    const debug = obj((await graph("debug_token", { input_token: access }, signal, appId + "|" + appSecret, false)).data);
    const validTime = (time: unknown) => typeof time === "number" && (time === 0 || time > Date.now() / 1000);
    if (!isMetaId(appId) || !isMetaId(id) || !isToken(access) || debug.is_valid !== true || debug.app_id !== appId
      || debug.user_id !== id || !validTime(debug.expires_at) || (debug.data_access_expires_at != null && !validTime(debug.data_access_expires_at))
      || !Array.isArray(debug.scopes)) return new Set<string>();
    return new Set(debug.scopes);
  }

  async function inspect(job: Data, reserve: () => Promise<boolean>, memberToken?: string): Promise<Outcome> {
    const { metaId: page, account } = job;
    if (!isMetaId(page) || !isMetaId(account) || !isMetaId(business)) return "manual_review";
    const signal = AbortSignal.timeout(24000);
    const execution = await grants(actor, token, signal);
    if (!execution.has("business_management") || !(execution.has("ads_read") || execution.has("ads_management"))) return "permissions";
    const verified = await companyApi.verifyAccount(account);
    if (!("account" in verified)) return "account";
    const assigned = await matches(actor + "/assigned_pages", "id,tasks", token, signal,
      row => row.id === page && Array.isArray(row.tasks) && row.tasks.some(task => task === "ADVERTISE" || task === "PROFILE_PLUS_ADVERTISE"));
    if (assigned) {
      // The assignment alone does not establish that the account can promote this Page.
      if (!execution.has("pages_show_list") || !execution.has("pages_manage_ads")) return "permissions";
      return await matches("act_" + account + "/promote_pages", "id", token, signal, row => row.id === page)
        ? "verified" : "assignment";
    }
    const admin = sender ?? { id: actor, token };
    const scopes = sender ? await grants(admin.id, admin.token, signal) : execution;
    if (!scopes.has("business_management") || !scopes.has("pages_show_list") || !scopes.has("pages_manage_metadata")) return "permissions";
    if (!await matches(business + "/system_users", "id,role", admin.token, signal,
      row => row.id === admin.id && row.role === "ADMIN")) return "permissions";
    const has = (edge: string) => matches(business + "/" + edge, "id", admin.token, signal, row => row.id === page);
    if (await has("owned_pages") || await has("client_pages")) return "assignment";
    if (await has("pending_client_pages")) return "pending";
    if (job.seen === true) return "manual_review"; // Disappeared without access: never infer acceptance.
    if (job.sent === true) return "unknown";
    if (job.canSend !== true) return "manual_review";
    // The Page business field needs an administrator of the Page. The agency
    // has no access yet. Validate the fresh member grant and never persist it.
    if (!isToken(memberToken)) return "manual_review";
    const member = obj((await graph("debug_token", { input_token: memberToken }, signal, appId + "|" + appSecret, false)).data);
    const now = Date.now() / 1000;
    if (member.is_valid !== true || member.type !== "USER" || member.app_id !== appId || !isMetaId(member.user_id)
      || typeof member.expires_at !== "number" || (member.expires_at !== 0 && member.expires_at <= now)
      || (typeof member.data_access_expires_at === "number" && member.data_access_expires_at !== 0 && member.data_access_expires_at <= now)
      || !Array.isArray(member.scopes) || !member.scopes.includes("business_management")
      || !member.scopes.includes("pages_show_list")) return "ineligible";
    if (!await matches("me/accounts", "id,tasks", memberToken, signal, row => row.id === page && Array.isArray(row.tasks)
      && row.tasks.some(task => task === "MANAGE" || task === "PROFILE_PLUS_FULL_CONTROL"))) return "ineligible";
    const target = await graph(page, { fields: "id,business{id}" }, signal, memberToken);
    if (target.id !== page || !isMetaId(obj(target.business).id)) return "ineligible";
    if (obj(target.business).id === business) return "assignment";
    if (signal.aborted || !await reserve()) return "manual_review";
    try {
      const result = await graph(business + "/client_pages", {}, signal, admin.token, true,
        new URLSearchParams({ page_id: page, permitted_tasks: JSON.stringify(["ADVERTISE"]) }));
      if (result.access_status === "PENDING") return "pending";
      if (result.access_status === "CONFIRMED") return "assignment";
      return "unknown"; // Neither success:true nor a transport error is proof of pending access.
    } catch (error) {
      if (failure(error) === "permissions") return "permissions";
      if (error instanceof GraphResponseError && error.code === 100) return "ineligible";
      return "unknown";
    }
  }

  async function run(owner: string, pageId: string, consent: boolean, memberToken?: string, worker = false) {
    const step = async (p_step: string, p_lease?: string, p_outcome?: Outcome) =>
      obj(await rpc("ads_page_access_step", { p_business: business, p_owner: owner, p_page: pageId, p_step, p_lease, p_outcome }));
    const job = await step(consent ? "consent" : worker ? "refresh" : "resume");
    const lease = job.lease;
    if (typeof lease !== "string") return typeof job.state === "string" ? job.state : null;
    const outcome = await inspect(job, async () => (await step("reserve", lease)).reserved === true, consent ? memberToken : undefined).catch(failure);
    const saved = await step("finish", lease, outcome);
    return typeof saved.state === "string" ? saved.state : null;
  }

  async function poll() {
    const jobs = await rpc("ads_page_access_due", { p_business: business });
    if (!Array.isArray(jobs)) throw Error("ACCESS_QUEUE");
    const results = await Promise.allSettled(jobs.slice(0, 5).map(j => run(j.owner_id, j.page_id, false, undefined, true)));
    return results.filter(r => r.status === "fulfilled" && r.value).length;
  }
  return { run, poll };
}
