// All IDs and budgets originate from a locked quote. Never accept Graph URLs or creative bytes from an HTTP caller.
export type Row = Record<string, unknown>;
export interface Target {
  job: {
    campaign: string;
    lease: string;
    phase: string;
    external_id: string;
    adset_id: string;
    ad_id: string;
    creative_id: string;
    ends_at: string;
  };
  account: string;
  page: string;
  currency: string;
  minor: number;
  days: number;
  region: string;
  objective: string;
  details: Row;
  destination: string;
  audience: string;
  placements: string[];
  start: string | null;
  post: string | null;
  type: string;
  path: string;
  body: string;
  headline: string;
  status: string;
  stop: boolean;
}
export type Graph = {
  get: (path: string, params: Record<string, string>) => Promise<Row>;
  post: (path: string, params: Row) => Promise<Row>;
  check: (target: Target) => Promise<void>;
  image: (path: string) => Promise<Blob>;
};
type RecordStep = (name: string, value: Row) => Promise<boolean>;
function requireValue(ok: unknown): asserts ok {
  if (!ok) throw Error("CAMPAIGN_NOT_VERIFIED");
}
export function numericId(value: unknown): string {
  requireValue(typeof value === "string" && /^[0-9]{5,30}$/.test(value));
  return value;
}
function rows(input: unknown): Row[] {
  requireValue(Array.isArray(input) && input.every((x) => x && typeof x === "object"));
  return input;
}
function obj(value: unknown): Row {
  requireValue(value && typeof value === "object" && !Array.isArray(value));
  return value as Row;
}

const goals: Record<string, string[]> = {
  messages: ["OUTCOME_ENGAGEMENT", "CONVERSATIONS", "MESSENGER"],
  traffic: ["OUTCOME_TRAFFIC", "LINK_CLICKS", "WEBSITE"],
  reach: ["OUTCOME_AWARENESS", "REACH", "UNDEFINED"],
  engagement: ["OUTCOME_ENGAGEMENT", "POST_ENGAGEMENT", "ON_POST"],
  leads: ["OUTCOME_LEADS", "LEAD_GENERATION", "ON_AD"],
  sales: ["OUTCOME_SALES", "OFFSITE_CONVERSIONS", "WEBSITE"],
};
const slots: Record<string, string> = {
  facebook_feed: "feed",
  facebook_stories: "story",
  facebook_reels: "facebook_reels",
};
// Pure preflight. No network, credentials, queue, database or instruction to activate.
export function plan(t: Target, now = Date.now()) {
  numericId(t.account);
  numericId(t.page);
  requireValue(
    t.status === "funded" &&
      !t.stop &&
      Number.isSafeInteger(t.minor) &&
      t.minor > 0 &&
      ["AED", "USD"].includes(t.currency) &&
      Number.isInteger(t.days) &&
      t.days >= 1 &&
      t.days <= 90,
  );
  requireValue(
    Object.hasOwn(goals, t.objective) &&
      !t.audience.trim() &&
      t.region.trim() &&
      t.placements.every((p) => Object.hasOwn(slots, p)),
  );
  const [objective, optimization_goal, destination_type] = goals[t.objective];
  const d = t.details;
  if (t.objective === "messages")
    requireValue(
      d.message_destination === "messenger" &&
        (!d.quick_replies || (Array.isArray(d.quick_replies) && !d.quick_replies.length)) &&
        !d.welcome_message,
    );
  if (t.objective === "traffic" || t.objective === "sales") requireValue(/^https:\/\//i.test(t.destination));
  if (t.objective === "leads") numericId(d.form_id);
  if (t.objective === "sales") {
    numericId(d.pixel_id);
    requireValue(d.pixel_event === "PURCHASE");
  }
  if (t.type === "post")
    requireValue(
      t.post?.startsWith(t.page + "_") && /^\d+_\d+$/.test(t.post) && ["engagement", "reach"].includes(t.objective),
    );
  else
    requireValue(t.type === "image" && /^ads-creatives\/[0-9a-f-]+\/[0-9a-z_-]+\.(jpg|jpeg|png|webp)$/i.test(t.path));
  const start = t.start ? Date.parse(t.start) : now + 300000;
  requireValue(Number.isFinite(start) && start > now);
  const name = "NC " + t.job.campaign;
  const end = new Date(start + t.days * 86400000).toISOString();
  const promoted_object =
    t.objective === "sales"
      ? { pixel_id: d.pixel_id, custom_event_type: d.pixel_event }
      : ["messages", "leads", "reach"].includes(t.objective)
        ? { page_id: t.page }
        : undefined;
  return {
    campaign: { name, objective, status: "PAUSED", special_ad_categories: [], is_adset_budget_sharing_enabled: false },
    adset: {
      name,
      status: "PAUSED",
      lifetime_budget: t.minor,
      start_time: new Date(start).toISOString(),
      end_time: end,
      billing_event: "IMPRESSIONS",
      optimization_goal,
      destination_type,
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      ...(promoted_object ? { promoted_object } : {}),
    },
    ad: { name, status: "PAUSED" },
    end,
  };
}
function story(t: Target, hash: string) {
  const messenger = t.objective === "messages",
    leads = t.objective === "leads";
  const link = messenger
    ? "https://m.me/" + t.page
    : ["traffic", "sales"].includes(t.objective)
      ? t.destination
      : "https://www.facebook.com/" + t.page;
  const call_to_action = messenger
    ? { type: "MESSAGE_PAGE", value: { app_destination: "MESSENGER" } }
    : leads
      ? { type: "SIGN_UP", value: { lead_gen_form_id: t.details.form_id } }
      : { type: t.objective === "sales" ? "SHOP_NOW" : "LEARN_MORE", value: { link } };
  return {
    page_id: t.page,
    link_data: {
      link,
      image_hash: hash,
      call_to_action,
      ...(t.body ? { message: t.body } : {}),
      ...(t.headline ? { name: t.headline } : {}),
    },
  };
}
async function targeting(t: Target, g: Graph) {
  const region = t.region.trim();
  const result = await g.get("search", {
    type: "adgeolocation",
    location_types: '["city","region"]',
    country_code: "SY",
    locale: "ar_AR",
    q: region,
  });
  const matches = rows(result.data).filter(
    (r) => r.country_code === "SY" && r.name === region && ["city", "region"].includes(String(r.type)),
  );
  requireValue(matches.length === 1 && /^\d+$/.test(String(matches[0].key)) && !(result.paging as Row)?.next);
  const geo_locations = { [matches[0].type === "city" ? "cities" : "regions"]: [{ key: String(matches[0].key) }] };
  return {
    geo_locations,
    publisher_platforms: ["facebook"],
    targeting_automation: { advantage_audience: 0 },
    ...(t.placements.length ? { facebook_positions: t.placements.map((p) => slots[p]) } : {}),
  };
}
type Ids = { campaign: string; adset: string; creative: string; ad: string; end: string };
async function inspect(t: Target, g: Graph, ids: Ids) {
  const [parent, set, ad, creative] = await Promise.all([
    g.get(ids.campaign, { fields: "id,account_id,status,effective_status" }),
    g.get(ids.adset, { fields: "id,account_id,campaign_id,status,lifetime_budget,end_time" }),
    g.get(ids.ad, { fields: "id,account_id,adset_id,creative{id},status,effective_status" }),
    g.get(ids.creative, { fields: "id,account_id,object_story_spec,effective_object_story_id" }),
  ]);
  requireValue(
    parent.id === ids.campaign &&
      set.id === ids.adset &&
      ad.id === ids.ad &&
      creative.id === ids.creative &&
      [parent, set, ad, creative].every((r) => r.account_id === t.account) &&
      set.campaign_id === parent.id &&
      ad.adset_id === set.id &&
      obj(ad.creative).id === creative.id &&
      Number(set.lifetime_budget) === t.minor &&
      Math.abs(Date.parse(String(set.end_time)) - Date.parse(ids.end)) < 1000 &&
      (t.type === "post"
        ? creative.effective_object_story_id === t.post
        : obj(creative.object_story_spec).page_id === t.page),
  );
  return { parent, set, ad };
}
async function status(g: Graph, id: string, state: "ACTIVE" | "PAUSED") {
  requireValue((await g.post(numericId(id), { status: state })).success === true);
}
async function build(t: Target, g: Graph, record: RecordStep) {
  const p = plan(t);
  await g.check(t);
  const target = await targeting(t, g);
  const account = "act_" + t.account + "/";
  const create = async (path: string, fields: Row) => numericId((await g.post(account + path, fields)).id);
  let creativeData: Row;
  if (t.type === "post") creativeData = { object_story_id: t.post };
  else {
    const image = await g.image(t.path);
    requireValue(
      image.size > 0 &&
        image.size <= 25 * 1024 * 1024 &&
        ["image/png", "image/jpeg", "image/webp"].includes(image.type),
    );
    const files = obj((await g.post(account + "adimages", { filename: image })).images);
    const hash = obj(Object.values(files)[0]).hash;
    requireValue(typeof hash === "string" && hash.length > 0);
    creativeData = { object_story_spec: story(t, hash) };
  }
  if (t.objective === "traffic" && t.details.utm) {
    requireValue(typeof t.details.utm === "string" && !/[\r\n#]/.test(t.details.utm));
    creativeData.url_tags = t.details.utm.replace(/^\?/, "");
  }
  const creative = await create("adcreatives", { name: p.ad.name, ...creativeData });
  const campaign = await create("campaigns", p.campaign);
  const adset = await create("adsets", { ...p.adset, campaign_id: campaign, targeting: target });
  const ad = await create("ads", { ...p.ad, adset_id: adset, creative: { creative_id: creative } });
  const ids = { campaign, adset, ad, creative, end: p.end };
  const { parent, set, ad: child } = await inspect(t, g, ids);
  requireValue([parent, set, child].every((r) => r.status === "PAUSED"));
  requireValue(await record("link", ids));
  // The only spend-enabling step is last. Never replay an ambiguous response.
  await status(g, ad, "ACTIVE");
  await status(g, adset, "ACTIVE");
  await g.check(t);
  requireValue(await record("allow", ids));
  await status(g, campaign, "ACTIVE");
  await record("launched", ids);
}
function count(n: unknown) {
  requireValue(typeof n === "string" && /^\d{1,10}$/.test(n) && Number(n) <= 2147483647);
  return Number(n);
}
export function metrics(result: Row, ids: Ids, t: Target) {
  const data = rows(result.data);
  requireValue(data.length <= 1 && !(result.paging as Row)?.next);
  if (!data.length) return { complete: false, impressions: 0, clicks: 0, messages: 0, provider_spent: "0" };
  const r = data[0];
  requireValue(
    r.account_id === t.account &&
      r.campaign_id === ids.campaign &&
      r.account_currency === t.currency &&
      typeof r.spend === "string" &&
      /^\d{1,10}(\.\d{1,2})?$/.test(r.spend),
  );
  const messages = rows(r.actions ?? []).filter(
    (a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d",
  );
  requireValue(messages.length <= 1);
  return {
    complete: true,
    provider_spent: r.spend,
    impressions: count(r.impressions),
    clicks: count(r.inline_link_clicks ?? "0"),
    messages: messages.length ? count(messages[0].value) : 0,
  };
}
async function monitor(t: Target, g: Graph, record: RecordStep) {
  const j = t.job;
  const ids = {
    campaign: numericId(j.external_id),
    adset: numericId(j.adset_id),
    ad: numericId(j.ad_id),
    creative: numericId(j.creative_id),
    end: j.ends_at,
  };
  let paused = false;
  const pause = async () => {
    if (!paused) await status(g, ids.campaign, "PAUSED");
    const check = await g.get(ids.campaign, { fields: "id,account_id,status,effective_status" });
    requireValue(
      check.id === ids.campaign &&
        check.account_id === t.account &&
        check.status === "PAUSED" &&
        check.effective_status === "PAUSED",
    );
    paused = true;
  };
  // Never make a requested stop depend on Insights being available.
  if (t.stop) await pause();
  const safety = async () => {
    try {
      return await inspect(t, g, ids);
    } catch (error) {
      await pause();
      throw error;
    }
  };
  const { parent, ad } = await safety();
  const terminal = ["DISAPPROVED", "WITH_ISSUES"].includes(String(ad.effective_status));
  if (terminal || parent.status === "PAUSED") await pause();
  const result = await g.get(ids.campaign + "/insights", {
    level: "campaign",
    date_preset: "maximum",
    fields: "campaign_id,account_id,account_currency,spend,impressions,inline_link_clicks,actions",
  });
  const report = metrics(result, ids, t);
  const exhausted = Math.round(Number(report.provider_spent) * 100) >= t.minor;
  if (exhausted) await pause();
  await record("report", {
    ...report,
    campaign: ids.campaign,
    currency: t.currency,
    paused,
    terminal: terminal || exhausted,
    delivering: !paused && parent.effective_status === "ACTIVE" && ad.effective_status === "ACTIVE",
  });
}
export async function run(t: Target, g: Graph, record: RecordStep, live: boolean) {
  if (t.job.phase === "monitor") return monitor(t, g, record);
  requireValue(live && t.job.phase === "building");
  return build(t, g, record);
}
