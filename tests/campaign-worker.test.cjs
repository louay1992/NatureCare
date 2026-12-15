const assert = require("node:assert/strict");
const test = require("node:test");
const { plan, run, metrics } = require("../supabase/functions/campaign-worker/engine.ts");
const ids = { campaign: "1000001", adset: "1000002", creative: "1000003", ad: "1000004" };
const t = {
  account: "123456",
  page: "222225",
  days: 3,
  minor: 300,
  currency: "AED",
  region: "دمشق",
  audience: "",
  placements: [],
  job: { phase: "building", campaign: "sample" },
  details: { message_destination: "messenger" },
  objective: "messages",
  status: "funded",
  type: "image",
  path: "ads-creatives/abc123/test.jpg",
  body: "",
  headline: "",
};
function fixture(target = t) {
  let end;
  const log = [];
  const item = (id, other) => ({ id, account_id: target.account, status: "PAUSED", ...other });
  const graph = {
    check: async () => {
      log.push("check");
    },
    image: async () => new Blob(["example"], { type: "image/jpeg" }),
    async get(path) {
      if (path === "search") return { data: [{ name: "دمشق", country_code: "SY", type: "city", key: "123" }] };
      if (path === ids.adset)
        return item(path, { campaign_id: ids.campaign, end_time: end, lifetime_budget: target.minor });
      if (path === ids.ad) return item(path, { adset_id: ids.adset, creative: { id: ids.creative } });
      if (path === ids.creative) return item(path, { object_story_spec: { page_id: target.page } });
      if (path === ids.campaign) return item(path, { effective_status: "PAUSED" });
      throw Error("unknown");
    },
    async post(path, body) {
      log.push([path, body]);
      if (path.endsWith("/adimages")) return { images: { image: { hash: "mockhash" } } };
      if (path.endsWith("/adsets")) end = body.end_time;
      for (const [k, name] of Object.entries({
        adcreatives: "creative",
        campaigns: "campaign",
        adsets: "adset",
        ads: "ad",
      })) {
        if (path.endsWith("/" + k)) return { id: ids[name] };
      }
      return { success: true };
    },
  };
  return {
    log,
    graph,
    record: async (step) => {
      log.push(step);
      return true;
    },
  };
}
test("dry plan cannot create objects and preview cannot activate", async () => {
  const f = fixture();
  const p = plan(t);
  assert.equal(p.adset.lifetime_budget, 300);
  assert.equal(p.adset.destination_type, "MESSENGER");
  assert.equal(Date.parse(p.end) - Date.parse(p.adset.start_time), 259200000);
  await assert.rejects(run(t, f.graph, f.record, false));
  assert.deepEqual(f.log, []);
  for (const bad of [
    { audience: "free text" },
    { minor: -1 },
    { type: "post", post: "123_54" },
    { status: "cancelled" },
    { stop: true },
    { path: "https://example.org/a.jpg" },
  ])
    assert.throws(() => plan({ ...t, ...bad }));
});
test("all remote objects start paused, durable link and approval precede parent launch", async () => {
  const f = fixture();
  await run(t, f.graph, f.record, true);
  const adds = f.log.filter((x) => Array.isArray(x) && x[0].startsWith("act_"));
  assert.equal(adds[1][1].object_story_spec.page_id, t.page);
  assert.equal(adds[1][1].object_story_spec.link_data.call_to_action.type, "MESSAGE_PAGE");
  assert.deepEqual(
    adds.slice(2).map((x) => x[1].status),
    ["PAUSED", "PAUSED", "PAUSED"],
  );
  assert.deepEqual(f.log.slice(-7), [
    "link",
    [ids.ad, { status: "ACTIVE" }],
    [ids.adset, { status: "ACTIVE" }],
    "check",
    "allow",
    [ids.campaign, { status: "ACTIVE" }],
    "launched",
  ]);
});
test("no activation on failed link, preflight, ambiguous geography or revoked authorization", async () => {
  for (const reason of ["check", "link", "allow", "ambiguous"]) {
    const f = fixture();
    if (reason === "check")
      f.graph.check = async () => {
        throw Error("missing scope");
      };
    if (reason === "ambiguous") f.graph.get = async () => ({ data: [] });
    await assert.rejects(run(t, f.graph, async (step) => step !== reason, true));
    assert.ok(!f.log.some((x) => x[0] === ids.campaign));
  }
});
test("insights reject missing money, duplicate and mismatched rows and count only conversations", () => {
  const row = {
    account_currency: "AED",
    account_id: t.account,
    campaign_id: ids.campaign,
    spend: "1.30",
    impressions: "44",
    inline_link_clicks: "9",
    actions: [
      { action_type: "onsite_conversion.messaging_conversation_started_7d", value: "3" },
      { action_type: "other", value: "4" },
    ],
  };
  assert.equal(metrics({ data: [row] }, ids, t).messages, 3);
  assert.equal(metrics({ data: [] }, ids, t).complete, false);
  for (const data of [
    [row, row],
    [{ ...row, spend: null }],
    [{ ...row, account_currency: "USD" }],
    [{ ...row, campaign_id: "777777" }],
  ])
    assert.throws(() => metrics({ data }, ids, t));
});
test("stop is attempted even if Insights cannot be read, with launch disabled", async () => {
  const f = fixture();
  await assert.rejects(
    run(
      {
        ...t,
        stop: true,
        job: {
          phase: "monitor",
          external_id: ids.campaign,
          adset_id: ids.adset,
          creative_id: ids.creative,
          ad_id: ids.ad,
        },
      },
      f.graph,
      f.record,
      false,
    ),
  );
  assert.deepEqual(f.log[0], [ids.campaign, { status: "PAUSED" }]);
});
