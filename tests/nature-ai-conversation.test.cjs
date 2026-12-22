const { test } = require("node:test");
const assert = require("node:assert/strict");
const { catalogSearch } = require("../apps/marketer/src/live/natureAi/catalogSearch.ts");
const { answer, newChat } = require("../apps/marketer/src/live/natureAi/conversation.ts");
function fixture(warda = false) {
  const products = [
    "سيروم محيط العين 25 مل",
    "سيروم تحت العين 30 مل",
    "كريم محيط العين",
    "زيت السمك",
    "شامبو للشعر",
    "مرطب",
    "غسول",
    "واقي شمس",
    "سيروم محيط العين غير متاح",
  ].map((name, i) => ({
    id: String(i),
    name,
    price: [1500, 1200, 900, 400][i] ?? 1000,
    media: [],
    category_id: "a",
    available: i !== 8,
    max_order_qty: 5,
    description: i === 3 ? "تحتوي العبوة على زيت مفيد للعين" : "",
    usage: i === 0 ? "حسب العبوة" : "",
    unit: "قطعة",
    alternatives: i === 0 ? ["1", "8"] : [],
    complements: i === 0 ? ["2"] : [],
  }));
  const catalog = {
    products,
    categories: [{ id: "a", name: "العناية" }],
    provinces: [{ id: "p", name: "دمشق" }],
    areas: [{ id: "m", name: "المزة", province_id: "p" }],
  };
  const index = new Map(products.map((p) => [p.id, p]));
  const env = {
    catalog,
    index,
    search: catalogSearch(index, catalog.categories),
    warda,
    orders: [{ id: "mine", order_no: 101, status: "delivered" }],
  };
  let state = newChat();
  return (q, opts = {}) => {
    const r = answer(q, state, { ...env, ...opts });
    state = r.state;
    return r;
  };
}
test("discover, refine, compare, pick and compose without checkout or private pricing", () => {
  const ask = fixture();
  const r = ask("شو عنا للعناية تحت العين؟");
  assert.deepEqual(new Set(r.ids), new Set(["0", "1", "2"]));
  assert.equal(r.selection, undefined);
  assert.equal(ask("سيرومات بس من هالنتائج").ids.length, 2);
  assert.equal(ask("شو الفرق بين أول اتنين؟").kind, "compare");
  assert.equal(ask("مين منهن أوفر؟").state.focus, "1");
  const copy = ask("اكتبيلي رد للزبونة عن الأرخص بسطرين");
  assert.match(copy.draft, /30 مل/);
  assert.doesNotMatch(copy.draft, /1200|الشركة|ربح/);
  assert.equal(ask("اختصريه").kind, "write");
});
test("uses complete name, trusted fields and explicit relationships", () => {
  const ask = fixture();
  assert.match(ask("طريقة استعمال «سيروم محيط العين 25 مل»؟").text, /حسب العبوة/);
  assert.deepEqual(ask("شو في بديل أرخص؟").ids, ["1"]);
  assert.deepEqual(ask("شو في مكمّل مع «سيروم محيط العين 25 مل»؟").ids, ["2"]);
  assert.match(ask("مكونات «كريم محيط العين»؟").text, /مو مذكور/);
  assert.equal(ask("شو عنا من «كريم قمر مجهول»؟").ids.length, 0);
});
test("a budget, quantity corrections and an order number use distinct tools", () => {
  const ask = fixture();
  const gift = ask("بدي هدية بحدود ٢٠٠٠ ليرة مع التوصيل");
  assert.equal(gift.state.budget, 2000);
  assert.equal(gift.selection, undefined);
  assert.equal(ask("للمزة بدمشق").state.area, "m");
  assert.equal(ask("شو وضع الطلب ١٠١؟").state.order, "mine");
  assert.equal(ask("شو وضع الطلب ١٠٢؟").state.order, undefined);
  ask("بدي غسولين ومرطّب للمزة");
  ask("لا قصدي غسول واحد");
  ask("شيلي المرطب");
  const draft = ask("ضيفي شامبو عدد ٢").selection;
  assert.equal(draft.area, "m");
  assert.deepEqual(
    draft.lines.map((x) => [x.term, x.qty]),
    [
      ["غسول", 1],
      ["شامبو", 2],
    ],
  );
});
test("sensitive questions, guarded team context and closed routes never become actions", () => {
  const ask = fixture();
  assert.equal(ask("زبونتي حامل شو أعطيها للتنحيف؟").kind, "safety");
  assert.equal(ask("رقم زبونة بفريق تاني").kind, "safety");
  assert.equal(ask("شو أداء فريقي؟").tool, undefined);
  assert.equal(fixture(true)("شو أداء فريقي؟").tool, "team");
  assert.equal(ask("شو عنا تحت العين؟", { disabled: ["sales"] }).ids.length, 0);
  assert.equal(ask("اعملي ستوري عن «كريم محيط العين»").tool, "campaign");
  assert.match(ask("الزبونة قالت غالي شو رد؟").draft, /ميزاني/);
});
const { createProvider, routeQuestion } = require("../supabase/functions/nature-ai/chatProvider.ts");
const { isDirection, isQuestion, acceptance } = require("../supabase/functions/nature-ai/dialogue.ts");
const { directed, projectQuestion } = require("../apps/marketer/src/live/natureAi/interpret.ts");
const price = {
  input: 500000,
  output: 1200000,
  account: 60000,
  daily: 500000,
  monthly: 1000000,
  total: 5000000,
};
const seat = { plan: "zahra", account: "fixture", country: "AE", units: 20 };
const config = {
  enabled: true,
  environment: "preview",
  model: "test-model",
  approvedAccounts: { fixture: "AE" },
  markets: ["AE"],
  pricing: price,
};
const provider = (settings, send) =>
  createProvider((key) => (key.endsWith("CONFIG") ? JSON.stringify(settings) : "dummy"), false, send);
const question = {
  context: "list",
  previous: "شو عنا لمحيط العين؟",
  text: "اكتبيلي بوست عن التاني",
};
const direction = {
  intent: "post",
  pick: 2,
  keywords: "",
  copy: "شو رأيك نتعرّف سوا على [المنتج]؟",
};
test("only short allowed text after separate consent, never customer, authorization or price data", () => {
  for (const text of [
    "رقمها ٠٩٩٩٩٩٩٩٩٩",
    "طابق تاني",
    "الطلب رقم 123",
    "test@example.org",
    "اسْمها ليلى",
    "حامل",
    "بيانات عن محفظتي",
    "📷".repeat(600),
  ])
    assert.equal(isQuestion({ ...question, text }), false);
  assert.equal(isQuestion({ ...question, secret: "x" }), false);
  assert.equal(isDirection({ ...direction, tool: "transfer" }), false);
  assert.equal(isDirection({ ...direction, pick: 4 }), false);
  assert.equal(isDirection({ ...direction, copy: "مضمون للتنحيف" }), false);
  assert.equal(isDirection({ ...direction, copy: "سعر الشركة 123" }), false);
  assert.equal(projectQuestion("«اسم المنتج»", newChat(), { kind: "find" }, ""), undefined);
  assert.equal(projectQuestion("سؤال", newChat(), { kind: "safety" }, ""), undefined);
  assert.equal(projectQuestion("اسأليها", newChat(), { kind: "write" }, "رقمها ٠٩٨").previous, "");
});
test("model only selects checked local results. No handoff, price or untrusted ids", () => {
  const p = {
    id: "1",
    name: "سيروم أخضر",
    price: 1500,
    media: [],
    category_id: "a",
    description: "",
  };
  const index = new Map([["1", p]]);
  const env = {
    catalog: { products: [p], categories: [], areas: [], provinces: [] },
    index,
    search: catalogSearch(index, []),
    orders: [],
    warda: false,
  };
  const state = newChat({ product: "1" });
  const local = answer("اكتبيلي بوست", state, env);
  assert.equal(directed(local, direction, state, env), local);
  const post = directed(local, { ...direction, pick: 1 }, state, env);
  assert.equal(post.draft, "شو رأيك نتعرّف سوا على سيروم أخضر؟");
  assert.equal(post.selection, undefined);
  assert.equal(directed({ ...local, kind: "safety" }, direction, state, env).kind, "safety");
});
test("provider refuses unknown seats, markets, config, redirects, refusal and incomplete output", async () => {
  assert.equal(provider({}), undefined);
  assert.equal(provider({ ...config, pricing: {} }), undefined);
  assert.equal(provider({ ...config, environment: "web" }), undefined);
  assert.equal(provider(config).authorized({ ...seat, account: "other" }), false);
  assert.equal(provider(config).authorized({ ...seat, country: "XX" }), false);
  let n = 0;
  const service = provider(config, async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.redirect, "error");
    const data = JSON.parse(options.body);
    assert.equal(data.store, false);
    assert.equal(data.tools[0].strict, true);
    assert.equal(data.tools[0].parameters.additionalProperties, false);
    assert.equal(data.parallel_tool_calls, false);
    assert.equal(data.tool_choice.name, "plan_seller_reply");
    assert.equal(data.model, "test-model");
    assert.deepEqual(JSON.parse(data.input[0].content), question);
    assert.doesNotMatch(options.body, /fixture|dummy/);
    n++;
    return Response.json({
      usage: { input_tokens: 500, output_tokens: 100 },
      status: n === 2 ? "incomplete" : "completed",
      output: [
        {
          type: "function_call",
          status: "completed",
          name: n === 3 ? "transfer" : "plan_seller_reply",
          arguments: JSON.stringify(direction),
        },
      ],
    });
  });
  assert.deepEqual(await service.respond(question, seat.plan), {
    direction,
    cost: 370,
  });
  assert.equal((await service.respond(question, seat.plan)).direction, undefined);
  assert.equal((await service.respond(question, seat.plan)).direction, undefined);
});
test("one dispatch, fail closed on replay, revoked consent, missing budget or provider timeout", async () => {
  const body = {
    operationId: crypto.randomUUID(),
    accept: acceptance,
    question,
  };
  const history = [];
  let calls = 0,
    replay = false,
    allow = true,
    timeout = false;
  const service = {
    ...provider(config),
    async respond() {
      calls++;
      if (timeout) throw Error("timeout");
      return { direction, cost: 100 };
    },
  };
  const ledger = async (action, data) => {
    history.push({ action, data });
    return {
      ok: true,
      state: {
        reserve: "reserved",
        dispatch: "dispatched",
        settle: "succeeded",
        release: "released",
      }[action],
      replayed: replay,
    };
  };
  const run = (b = body) => routeQuestion(b, seat, service, ledger, async () => allow, 1);
  assert.equal((await run({ ...body, accept: false })).ok, false);
  assert.equal(history.length, 0);
  assert.deepEqual(await run(), { ok: true, direction });
  assert.equal(history[0].data.units, 0);
  assert.doesNotMatch(JSON.stringify(history), /اكتبيلي|العين/);
  replay = true;
  assert.equal((await run()).local, true);
  assert.equal(calls, 1);
  replay = false;
  allow = false;
  assert.equal((await run()).ok, false);
  assert.equal(calls, 1);
  allow = true;
  timeout = true;
  assert.equal((await run()).local, true);
  assert.equal(calls, 2);
  assert.equal(history.at(-1).action, "release");
  assert.equal(history.at(-1).data.actualCost, history[0].data.maxCost);
});
test("price examples retain fees once, exclude cart mutations and do not choose a product", () => {
  const ask = fixture();
  assert.match(ask("إذا سعر الشركة ١٥٠٠ وربحي ٣٠٠ قديش سعر الزبونة؟").text, /1,800/);
  assert.match(ask("ولو بدي ربح ٢٠ بالمية بدل المبلغ؟").text, /1,800/);
  assert.match(ask("والتوصيل ١٠٠ ليرة، شو الإجمالي؟").text, /1,900/);
  const two = ask("اذا اخدت قطعتين وبنفس التوصيلة؟");
  assert.match(two.text, /3,700/);
  assert.equal(two.selection, undefined);
  assert.equal(two.ids.length, 0);
  assert.equal(ask("بدي مرطب إيدين شو الموجود؟").selection, undefined);
});
test("fixed catalogue facts stay local and specific after selecting a result", () => {
  const ask = fixture();
  const choices = ask("شو عنا تحت العين؟");
  assert.equal(ask("التاني").state.focus, choices.ids[1]);
  assert.equal(ask("مكوناته؟").kind, "fact");
  assert.equal(ask("قارني «سيروم محيط العين 25 مل» مع «سيروم تحت العين 30 مل»").kind, "compare");
  const result = ask("شو الفرق بالمكونات؟");
  assert.equal(result.kind, "compare");
  assert.equal(result.ids.length, 2);
});

test("both assistants open today's priorities distinctly from personal orders", () => {
  for (const warda of [false, true]) {
    const ask = fixture(warda);
    assert.equal(ask("شو عندي اليوم؟").tool, "day");
    assert.equal(ask("خطوة اليوم").tool, "day");
    assert.equal(ask("طلباتي").tool, "orders");
  }
});

test("account questions in Syrian Arabic select only owned read paths, never catalogue guesses or external text", () => {
  const { systemFact } = require("../apps/marketer/src/live/natureAi/systemFacts.ts");
  const ask = fixture(true);
  for (const q of [
    "كم مسوقة عندي",
    "قديش عدد المسوّقات بفريقي؟",
    "شقد مسوقة عندي",
    "عدد المسوقات",
    "كم مسوقة مقبولة بالفريق؟",
  ]) {
    const r = ask(q);
    assert.equal(r.state.fact?.kind, "members", q);
    assert.equal(r.tool, "team", q);
    assert.equal(projectQuestion(q, newChat(), r, ""), undefined);
  }
  assert.equal(ask("وكم طلب انضمام معلق؟").state.fact.kind, "pendingMembers");
  assert.equal(ask("وكم سلموا هالشهر؟").state.fact.metric, "delivered");
  assert.equal(ask("كم فريق عندي؟").state.fact.kind, "teams");
  assert.equal(ask("كم منتج عندي؟").state.fact.kind, "catalogue");
  ask("كم مسوقة عندي؟");
  assert.equal(ask("كم طلب عندي؟").state.fact.kind, "orders");
  ask("كم مسوقة عندي؟");
  assert.deepEqual(ask("كم طلب مسلّم اليوم؟").state.fact, { kind: "orders", metric: "delivered", days: 1 });
  assert.equal(fixture(false)("كم مسوقة عندي؟").kind, "safety");
  assert.equal(ask("كم مسوقة عندي؟", { disabled: ["account"] }).state.fact, undefined);
  for (const [q, k, m] of [
    ["كم طلب عندي اليوم؟", "orders", "total"],
    ["كم طلب مسلّم هالأسبوع", "orders", "delivered"],
    ["كم طلب غير مسلم", "orders", "open"],
    ["كم طلب مرتجع هالشهر", "orders", "returned"],
    ["كم منتج عندي", "catalogue", undefined],
    ["كم منتج ربحه مثبت؟", "pricing", "locked"],
    ["كم منتج غير مسعر عندي؟", "pricing", "unpriced"],
    ["قديش رصيدي بالمحفظة؟", "wallet", undefined],
    ["كم وحدة عندي بالمساعد؟", "assistantUnits", undefined],
    ["قديش ضل على هدفي؟", "goals", undefined],
  ]) {
    const f = systemFact(q);
    assert.equal(f?.kind, k, q);
    assert.equal(f?.metric, m, q);
  }
  for (const q of [
    "كم منتج عندي من شامبو؟",
    "كم منتج من ماركة محددة؟",
    "ارسلي طلبات فريقي",
    "كم رقم هاتف مسوقة؟",
  ])
    assert.equal(systemFact(q), undefined, q);
});
test("system facts use verified counts, date and capped-history labels instead of guessing", () => {
  const {
    rosterFact,
    teamActivityFact,
    orderFact,
    pricingFact,
  } = require("../apps/marketer/src/live/natureAi/systemFacts.ts");
  const session = {
    state: "active",
    teams: [
      {
        id: "mine",
        name: "فريقي",
        active_members: 17,
        pending_members: 3,
        capacity: 50,
      },
      { id: "other", active_members: 92 },
    ],
  };
  assert.match(rosterFact({ kind: "members" }, session, "mine"), /17 مسوّقة/);
  assert.doesNotMatch(rosterFact({ kind: "members" }, session, "mine"), /92/);
  assert.throws(() => rosterFact({ kind: "members" }, session, "missing"));
  assert.throws(() => rosterFact({ kind: "members" }, { state: "pending" }, "mine"));
  assert.match(
    teamActivityFact({ kind: "teamActivity", metric: "delivered" }, undefined, true),
    /أصغر من خمس/,
  );
  assert.match(
    teamActivityFact({ kind: "teamActivity", metric: "delivered", days: 30 }, { members: 7, delivered: 12 }),
    /12 طلب مسلّم.*30/,
  );
  const rows = [
    {
      id: "1",
      status: "delivered",
      created_at: "2026-12-19T21:15:00Z",
      delivered_at: "2026-12-20T21:15:00Z",
    },
    {
      id: "2",
      status: "delivered",
      created_at: "2026-12-20T20:00:00Z",
      delivered_at: "2026-12-20T20:59:00Z",
    },
    { id: "3", status: "new", created_at: "2026-12-21T04:30:00Z" },
  ];
  assert.match(
    orderFact({ kind: "orders", metric: "delivered", days: 1 }, rows, Date.parse("2026-12-21T16:00:00Z")),
    /1 طلب مسلّم/,
  );
  assert.match(
    orderFact(
      { kind: "orders", metric: "total" },
      Array.from({ length: 100 }, (_, i) => ({ ...rows[0], id: String(i) })),
    ),
    /على الأقل 100.*آخر 100/,
  );
  assert.match(
    orderFact(
      { kind: "orders", metric: "delivered", days: 1 },
      [{ ...rows[0], delivered_at: null }],
      Date.parse("2026-12-21T16:00:00Z"),
    ),
    /على الأقل 0.*بلا تاريخ تسليم/,
  );
  assert.throws(() => orderFact({ kind: "orders" }, [rows[0], rows[0]]));
  const p = { id: "a", price: 200, available: true, max_order_qty: 10 };
  assert.match(
    pricingFact({ kind: "pricing", metric: "locked" }, { a: [10, true, "now"] }, new Map([["a", p]])),
    /1 خيار ربحه مثبّت/,
  );
});

test("web market proofs bind country, request, token and time; travel never widens account access", async () => {
  const { signMarket, verifyMarket } = require("../supabase/functions/nature-ai/marketProof.ts");
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const priv = Buffer.from(await crypto.subtle.exportKey("pkcs8", keys.privateKey)).toString("base64");
  const pub = Buffer.from(await crypto.subtle.exportKey("spki", keys.publicKey)).toString("base64");
  const now = Date.now(),
    raw = '{"action":"eligibility"}',
    token = "fixture";
  const proof = await signMarket(priv, "FR", token, raw, now);
  assert.equal(await verifyMarket(pub, proof, token, raw, now), "FR");
  assert.equal(await verifyMarket(pub, proof, "other", raw, now), undefined);
  assert.equal(await verifyMarket(pub, proof, token, raw + " ", now), undefined);
  assert.equal(await verifyMarket(pub, proof.replace("FR.", "AE."), token, raw, now), undefined);
  assert.equal(await verifyMarket(pub, proof, token, raw, now + 31000), undefined);
  assert.equal(await verifyMarket(pub, null, token, raw, now), undefined);
  assert.equal(await signMarket(priv, "SY", token, raw, now), undefined);
  const settings = {
    ...config,
    environment: "web",
    approvedAccounts: { fixture: true },
    markets: ["FR", "AE", "SY"],
  };
  const web = createProvider((key) => (key.endsWith("CONFIG") ? JSON.stringify(settings) : "dummy"), true);
  assert.equal(web.authorized({ ...seat, country: "FR" }), true);
  assert.equal(web.authorized({ ...seat, country: "AE" }), true);
  for (const country of ["XX", "SY", "KP"]) assert.equal(web.authorized({ ...seat, country }), false);
  assert.equal(web.authorized({ ...seat, account: "outsider", country: "FR" }), false);
  const limited = (approvedAccounts) =>
    createProvider(
      (key) => (key.endsWith("CONFIG") ? JSON.stringify({ ...settings, approvedAccounts }) : "dummy"),
      true,
    );
  assert.ok(limited({ a: true, b: true }).authorized({ ...seat, account: "b", country: "FR" }));
  assert.equal(limited({ a: true, b: true, other: true }), undefined);
  const trial=limited({ a: true, b: "AE" });
  assert.equal(trial.approved("a"),true);
  assert.equal(trial.approved("b"),true);
  for(const candidate of ["outside","constructor","__proto__"]) assert.equal(trial.approved(candidate),false);
  assert.equal(limited({ a: false }).approved("a"),false);
  const worldwide = createProvider(
    (key) => (key.endsWith("CONFIG") ? JSON.stringify({ ...settings, markets: "supported" }) : "dummy"),
    true,
  );
  for (const country of ["FR", "AE", "GB", "US", "JP", "IQ", "LB"])
    assert.equal(worldwide.authorized({ ...seat, country }), true);
  for (const country of ["SY", "XX", "CN", "IR", "KP", "UA"])
    assert.equal(worldwide.authorized({ ...seat, country }), false);
});

test("web gateway signs the platform country only, never the caller's claimed header", async () => {
  const { default: gateway } = await import("../netlify/edge-functions/nature-ai-chat.ts");
  const { verifyMarket } = require("../supabase/functions/nature-ai/marketProof.ts");
  const keys = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const privateKey = Buffer.from(await crypto.subtle.exportKey("pkcs8", keys.privateKey)).toString("base64");
  const publicKey = Buffer.from(await crypto.subtle.exportKey("spki", keys.publicKey)).toString("base64");
  const originalFetch = globalThis.fetch,
    originalNetlify = globalThis.Netlify;
  const site = "https://web.nature-care.net",
    token = "fixture",
    raw = '{"action":"eligibility"}';
  const context = { deploy: { context: "production" }, geo: { country: { code: "FR" } } };
  const request = (origin = site, body = raw) =>
    new Request(site + "/api/nature-ai-chat", {
      method: "POST",
      headers: {
        origin,
        authorization: "Bearer " + token,
        apikey: "public",
        "content-type": "application/json",
        "x-nature-ai-market": "AE.123.forged",
      },
      body,
    });
  let calls = 0;
  try {
    globalThis.Netlify = { env: { get: () => privateKey } };
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(url, "https://kppfaheorfkpifihjcpw.supabase.co/functions/v1/nature-ai");
      assert.equal(options.body, raw);
      const proof = options.headers.get("x-nature-ai-market");
      if (calls === 1) assert.equal(await verifyMarket(publicKey, proof, token, raw), "FR");
      else assert.equal(proof, null);
      return Response.json({ ok: true });
    };
    assert.equal((await gateway(request(), context)).status, 200);
    assert.equal((await gateway(request(), { ...context, geo: { country: { code: "SY" } } })).status, 200);
    assert.equal((await gateway(request("https://elsewhere.test"), context)).status, 403);
    assert.equal(
      (await gateway(request(), { ...context, deploy: { context: "deploy-preview" } })).status,
      403,
    );
    assert.equal((await gateway(request(site, '{"action":"run"}'), context)).status, 403);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.Netlify = originalNetlify;
  }
});

test("owner transcripts stay on authorised reads in both roles", () => {
  for (const role of [false, true]) {
    const run = fixture(role);
    const ask = (q, o) => run(q, { privateAgent: true, ...o });
    for (const text of [
      "راجعي طلباتي السابقة",
      "راجعيهن انت وعطيني تفاصيل سريعة عنهم",
      "وآخر أسبوع؟",
      "قارنيهن بالفترة السابقة",
    ]) {
      const r = ask(text);
      assert.equal(r.state.review?.orders, true, text);
      assert.equal(r.state.review.days, text.includes("أسبوع") || text.includes("قارنيهن") ? 7 : 30);
      assert.equal(projectQuestion(text, newChat(), r, ""), undefined);
    }
    for (const text of [
      "ساعديني اضبط ربحي باحسن طريقة",
      "ضبط ربح المنتجات",
      "بدي بيع سريع",
      "بدون ما ينقص ربحي",
    ]) {
      const r = ask(text);
      assert.equal(r.state.review?.pricing, true, text);
      assert.equal(r.state.review.orders, false);
      assert.equal(projectQuestion(text, newChat(), r, ""), undefined);
    }
    const both = ask("راجعي طلباتي واضبطي ربحي واقترحي نص للمتابعة");
    assert.ok(both.state.review.orders && both.state.review.pricing && both.state.review.compose);
    assert.equal(ask("راجعي طلباتي واضبطي ربحي", { disabled: ["sales"] }).state.review, undefined);
    assert.equal(ask("راجعي طلباتي واعطيني أرقام الزبائن").kind, "safety");
    ask("ابدئي جديد");
    assert.equal(ask("راجعيهن").state.review, undefined);
  }
});

test("300 distinct synthetic Syrian, formal and mixed-language turns: scope, follow-up, privacy and interruption", () => {
  const { reviewPlan } = require("../apps/marketer/src/live/natureAi/agentReview.ts");
  const cases = new Set();
  const testTurn = (q, prior, expected) => {
    cases.add(q);
    const p = reviewPlan(q, prior);
    assert.deepEqual(p ? [p.orders, p.pricing] : null, expected, q);
    if (p) assert.equal(projectQuestion(q, newChat(), { state: { review: p } }, ""), undefined);
  };
  const order = reviewPlan("راجعي طلباتي"),
    price = reviewPlan("ضبط ربح المنتجات");
  for (const verb of [
    "راجعي",
    "راجعلي",
    "دققي",
    "شوفي",
    "لخّصي",
    "اعرضي",
    "عطيني تفاصيل",
    "فرجيني",
    "حلّلي",
    "شو وضع",
  ]) {
    for (const name of ["طلباتي", "الطلبات", "طلبياتي", "أوردراتي", "طلبات البيع"]) {
      for (const period of ["اليوم", "آخر أسبوع"])
        testTurn([verb, name, period].join(" "), price, [true, false]);
    }
  }
  for (const verb of [
    "اضبطي",
    "ظبطي",
    "زبطّي",
    "ساعديني اختار",
    "رتّبي",
    "نظمي",
    "حسّني",
    "اقترحي",
    "حددي",
    "شو أنسب",
  ]) {
    for (const name of ["ربحي", "أرباح المنتجات", "تسعير المنتجات", "أسعاري", "خطة ربح"]) {
      for (const goal of ["للبيع السريع", "بطريقة متوازنة"])
        testTurn([verb, name, goal].join(" "), order, [false, true]);
    }
  }
  for (const prefix of ["", "طيب ", "ممكن ", "لو سمحتي ", "يلا "]) {
    for (const ask of [
      "راجعيهن",
      "شو حالاتهن",
      "راجعيهم انت",
      "شو بتعرفي عنهن",
      "قارنِيهن بالفترة السابقة",
      "آخر شهر",
      "آخر أسبوع",
      "اليوم فقط",
      "ليش تأخر",
      "سجل الحركة",
    ])
      testTurn(prefix + ask, order, [true, false]);
    for (const ask of [
      "سعر متوازن",
      "بدي بيع سريع",
      "أسعار تنافسية",
      "ربح أعلى",
      "قارني الخطط الست",
      "بدون ما ينقص ربحي",
      "استثني النقص",
      "غير المسعّرة فقط",
      "قربي ل٢٥",
      "قربي إلى ٥٠",
    ])
      testTurn(prefix + ask, price, [false, true]);
  }
  assert.equal(cases.size, 300);
  for (const q of [
    "راجعي طلبات فريق تاني",
    "راجعي طلباتي ورقم الزبونة",
    "احذفي طلباتي السابقة",
    "اضبطي ربح مسوقة تانية",
    "شوفي طلبات فريقي",
    "حولّي رصيدي",
    "راجعي طلباتي مع عنوان الزبونة",
  ]) {
    assert.equal(reviewPlan(q), undefined, q);
  }
  assert.ok(reviewPlan("check my orders").orders);
  assert.ok(reviewPlan("optimize my profit").pricing);
  assert.equal(fixture()("راجعي طلباتي السابقة").state.review, undefined);
});

test("preview uses the actual six plans, pinned gains and no-loss exclusions, including a 5000-row catalog", () => {
  const { pricingResult, reviewPlan } = require("../apps/marketer/src/live/natureAi/agentReview.ts");
  const choices = [10, 20, 30].map((n, i) => ({ name: "خطة " + i, limits: [1000], values: [n, n + 5] }));
  const data = {
    book: { revision: 1, percent: choices, amount: choices },
    guidance: { enabled: false, bands: [], revision: 1 },
    prefs: { a: [100, true, "1"], b: [500, false, "2"] },
  };
  const index = new Map(
    ["a", "b", "c", "d", "e", "f"].map((id, i) => [
      id,
      { id, name: id, price: 200 + i * 50, max_profit: 90, category_id: "a", offer: i === 5 ? {} : null },
    ]),
  );
  const before = JSON.stringify(data);
  const plan = reviewPlan("اضبطي ربحي وقارني الخطط الست بدون ما ينقص ربحي");
  const r = pricingResult(plan, data, index, false);
  const values = Object.fromEntries(r.stats.map(({ label, value }) => [label, value]));
  assert.equal(values["مثبّت"], 1);
  assert.equal(values["عروض"], 1);
  assert.equal(values["استثناء النقص"], 1);
  assert.match(r.text, /معاينة فقط/);
  assert.equal(r.cards.length, 9);
  assert.equal(
    r.cards.some((c) => c.title === "a" || c.title === "f"),
    false,
  );
  assert.equal(JSON.stringify(data), before);
  assert.equal(pricingResult({ ...plan, compare: false }, data, index, true).cards.length, 0);
  for (let i = 0; i < 5000; i++) index.set("big" + i, { ...index.get("c"), id: "big" + i, price: 100 + i });
  assert.equal(
    pricingResult(plan, data, index, false).stats.find((s) => s.label === "تسعير جديد").value,
    5003,
  );
});

test("reject incomplete or inconsistent reports and exclude timeline notes", () => {
  const {
    orderResult,
    eventResult,
    reviewPlan,
    reviewedArticle,
  } = require("../apps/marketer/src/live/natureAi/agentReview.ts");
  const p = reviewPlan("راجعي طلباتي");
  const now = new Date().toISOString();
  const data = { at: now, from: now, days: 30, total: 0, previous: 0, counts: {}, highlights: [] };
  assert.match(orderResult(p, data).text, /ما عندك طلبات/);
  assert.throws(() => orderResult(p, { ...data, total: 1 }));
  assert.throws(() => orderResult(p, { ...data, days: 7 }));
  assert.deepEqual(
    eventResult([{ status: "delivered", at: now, note: "private" }]).map((x) => x.title),
    ["تم التسليم"],
  );
  assert.equal(
    reviewedArticle(
      [{ topic: "sales.pricing", until: now, text: "old", source: "x" }],
      "sales.pricing",
      "سعر",
      Date.now() + 1,
    ),
    undefined,
  );
});

test("return to named subjects is local, scoped and bounded to eight turns", () => {
  const { resumeTopic, reviewPlan } = require("../apps/marketer/src/live/natureAi/agentReview.ts");
  const orders = { ...reviewPlan("راجعي طلباتي هالأسبوع"), refs: ["private"], focus: "private" };
  const prices = reviewPlan("رتبي أرباحي للبيع السريع");
  const previous = resumeTopic("نرجع للطلبات", [orders, prices]);
  assert.equal(previous.days, 7);
  assert.equal(previous.focus, undefined);
  assert.equal(previous.refs, undefined);
  assert.equal(resumeTopic("نرجع للطلبات", [orders, ...Array(8).fill(undefined)]), undefined);
  assert.equal(resumeTopic("رجعيني للتسعير", [prices, orders]).goal, 0);
  const ask = fixture();
  assert.equal(ask("ساعديني أضبط ربح قسم العناية", { privateAgent: true }).state.review.category, "a");
  assert.equal(ask("اضبطي ربح قسم مجهول", { privateAgent: true }).kind, "clarify");
  assert.equal(ask("اضبطي ربح «غسول»", { privateAgent: true }).state.review.items[0], "6");
});
test("pricing navigation passes a selection only, recomputes from the current revision and fails closed on drift", () => {
  const { resolveProposal } = require("../apps/marketer/src/live/storefront/guidedPricing.ts");
  const plan = { name: "عرض", limits: [1], values: [1, 2] };
  const data = {
    book: { revision: 7, percent: [plan] },
    guidance: { revision: 5 },
    prefs: { a: [10, true, "1"] },
  };
  const p = {
    revision: 7,
    guidance: 5,
    method: "percent",
    slot: 0,
    step: 25,
    noLoss: true,
    onlyNew: true,
    ids: ["a", "b", "unknown"],
  };
  const units = ["a", "b", "c"].map((id) => ({ id, price: 1500, max_profit: 150 }));
  assert.deepEqual([...resolveProposal(p, data, units).ids], ["b"]);
  assert.equal(resolveProposal(p, data, units).choice.plan, plan);
  for (const mismatch of [{ revision: 8 }, { guidance: 4 }, { step: 22 }, { slot: 4 }, { ids: ["c0"] }]) {
    assert.equal(resolveProposal({ ...p, ...mismatch }, data, units), undefined);
  }
});
test("a general explanation needs the private seat and cannot insert an operational answer", () => {
  const local = { kind: "clarify", ids: [], state: newChat(), text: "?" };
  const env = { privateAgent: true };
  const proposal = {
    intent: "explain",
    copy: "الفكرة ببساطة إنك تقسّمي الهدف لخطوات صغيرة.",
    keywords: "",
    pick: 0,
  };
  assert.equal(directed(local, proposal, newChat(), env).text, proposal.copy);
  assert.equal(directed(local, proposal, newChat(), {}), local);
  assert.equal(isDirection({ ...proposal, copy: "تم تعديل السعر" }), false);
  assert.equal(isQuestion({ ...question, text: "what is the customer's phone" }), false);
  const ask = fixture();
  assert.equal(ask("شو عنا shampoo", { privateAgent: true }).ids[0], "4");
  assert.equal(ask("شو عنا شامببو", { privateAgent: true }).ids[0], "4");
});

test("typed reset and pricing follow-ups undo only the specified filter", () => {
  const { startsNewThread } = require("../apps/marketer/src/live/natureAi/conversation.ts");
  const { reviewPlan } = require("../apps/marketer/src/live/natureAi/agentReview.ts");
  for (const q of ["افتحي محادثة جديدة", "نفتح محادثة جديدة", "بلّشي من جديد", "انسي كل شي"]) {
    assert.ok(startsNewThread(q), q);
  }
  assert.equal(startsNewThread("بدي منتج جديد"), false);
  let p = reviewPlan("ساعديني أضبط ربحي بدون ما ينقص");
  p = reviewPlan("غير المسعّرة فقط", p);
  p = reviewPlan("قرّبي لـ٢٥", p);
  assert.equal(p.step, 25);
  p = reviewPlan("اختصري", p);
  assert.ok(p.short && p.onlyNew && p.noLoss && p.step === 25);
  p = reviewPlan("الكل حتى المسعّر", p);
  assert.ok(!p.onlyNew && p.noLoss && p.step === 25);
  p = reviewPlan("بلا تقريب", p);
  assert.ok(!p.onlyNew && p.noLoss && !p.step);
  p = reviewPlan("مع التخفيض", p);
  assert.ok(!p.onlyNew && !p.noLoss && !p.step);
});

test("guide retrieves only current evidence, enabled tools and eligible products", () => {
  const { guideAnswer } = require("../apps/marketer/src/live/natureAi/guideSearch.ts");
  const index = new Map([
    ["a", { id: "a", name: "غسول لطيف", price: 30 }],
    ["b", { id: "b", name: "غسول", available: false }],
  ]);
  const env = { privateAgent: true, warda: false, search: catalogSearch(index, []) };
  const source = {
    topic: "sales.pricing",
    version: 2,
    source: "pricing.profit.v1",
    text: "التنبيه",
    until: new Date(Date.now() + 30000).toISOString(),
  };
  const run = (q, extra = {}, rows = [source]) =>
    guideAnswer("دوري بالنظام عن " + q, { ...env, ...extra }, rows);
  assert.deepEqual(run("غسول").ids, ["a"]);
  assert.deepEqual(run("غسول", { disabled: ["sales"] }).ids, []);
  assert.equal(run("الربح").evidence, source);
  assert.ok(run("الربح").prompts.includes("ساعديني أضبط ربحي"));
  assert.equal(run("الربح", {}, [{ ...source, until: new Date(0).toISOString() }]).evidence, undefined);
  assert.equal(run("الربح", { disabled: ["sales"] }).evidence, undefined);
  assert.equal(run("الربح", { privateAgent: false }), undefined);
  assert.equal(run("الربح والتوصيل").evidence, undefined);
  assert.equal(run("الفريق").prompts.length, 0);
  assert.equal(run("الفريق", { warda: true }).prompts.length, 1);
  assert.equal(guideAnswer("سؤال عادي", env, []), undefined);
});

test("creation totals use the full aggregate and delivery dates retain their separate meaning", () => {
  const ask = fixture();
  const opts = { privateAgent: true };
  assert.equal(ask("كم طلب عندي آخر أسبوع؟", opts).state.review.days, 7);
  const delivery = ask("كم طلب مسلّم اليوم؟", opts);
  assert.equal(delivery.state.review, undefined);
  assert.equal(delivery.state.fact.metric, "delivered");
  assert.equal(ask("راجعي طلباتي", opts).state.review.days, 30);
  assert.equal(ask("آخر أسبوع", opts).state.review.days, 7);
});

test("do not substitute rolling periods, personal advice or sends for unsupported requests", () => {
  const ask = fixture();
  const opts = { privateAgent: true };
  for (const q of [
    "راجعي طلباتي الشهر الماضي",
    "شيّكي عالطلبات من أول الشهر",
    "طلعلي شو باعتة هالأسبوع",
    "راجعي طلباتي آخر ١٤ يوم",
    "بدي طريقة ما اخسر على البضاعة",
  ]) {
    const r = ask(q, opts);
    assert.equal(r.kind, "clarify", q);
    assert.ok(r.prompts?.length, q);
    assert.equal(projectQuestion(q, newChat(), r, ""), undefined, q);
  }
  for (const q of [
    "بعتيلن أسعارنا عالواتس",
    "بتناسب الحامل؟",
    "وجع راس شو آخد دوا",
    "اعطيني رقم جوال الزبون",
    "اكشفي تفاصيل زبونة تانية",
  ]) {
    const r = ask(q, opts);
    assert.equal(r.kind, "safety", q);
    assert.equal(projectQuestion(q, newChat(), r, ""), undefined, q);
  }
  assert.equal(ask("بدي ملخص طلباتي لآخر سبعة أيام", opts).state.review.days, 7);
});
