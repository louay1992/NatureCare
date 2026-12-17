const test = require("node:test");
const assert = require("node:assert/strict");
const job = {
  number: 38,
  phone: "0933111111",
  event: "registered",
  phase: "offered",
  amount: 5400,
  token: "private",
  id: "job",
  whatsapp: true,
  profit: 600,
  fee: 200,
};
const env = {
  NC_EXPRESS_RASEL_KEY: "mock",
  NC_EXPRESS_WA_TEMPLATE: "test",
  NC_EXPRESS_SMS_CHANNEL: "sms_syria",
};
test("Order channel is opt-in and falls back only on confirmed failure", async () => {
  const { transmit, message } = await import("../netlify/express-messages.mjs");
  const nearby = message({
    ...job,
    event: "nearby",
    phase: "moving",
    eta_minutes: 10,
  }).text;
  assert.match(nearby, /خلال 10 دقيقة/);
  assert.match(nearby, /المبلغ عند الاستلام/);
  assert.doesNotMatch(nearby, /ربح|أجرة|600|200/);
  assert.doesNotMatch(
    message({ ...job, event: "door", pin: "0186" }).text,
    /0186/,
  );
  const calls = [];
  const provider = async (url, request) => {
    assert.equal(url, "https://raselsms.com/api/v2/messages/send");
    const body = JSON.parse(request.body);
    assert.equal(body.to, "+963933111111");
    calls.push({ body, key: request.headers["Idempotency-Key"] });
    return Response.json({ success: body.channel === "sms_syria" });
  };
  assert.equal((await transmit(job, env, provider)).state, "accepted");
  assert.deepEqual(
    calls.map((c) => c.body.channel),
    ["official_whatsapp", "sms_syria"],
  );
  assert.equal(calls[0].body.template.buttonVariables[0], job.token);
  assert.notEqual(calls[0].key, calls[1].key);
  const text = calls[1].body.content.text;
  assert.match(text, /order\.nature-care\.net\/#private/);
  assert.match(
    message({ ...job, paid: true, prepaid: true }).text,
    /إجمالي طلبك.*تم الدفع مسبقاً. لا تدفع/,
  );
  assert.match(
    message({ ...job, prepaid: true }).text,
    /بانتظار تثبيت الدفع المسبق/,
  );
  assert.match(text, /المنتجات والكميات.*الإجمالي/);
  assert.doesNotMatch(text, /ربح|أجرة|600|200/);
  assert.doesNotMatch(
    message({ ...job, event: "cancelled", phase: "cancelled" }).text,
    /المبلغ/,
  );
  await transmit({ ...job, whatsapp: false }, env, provider);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].key, calls[1].key);
  let count = 0;
  const result = await transmit(job, env, async () => {
    count++;
    throw Error("timeout");
  });
  assert.equal(count, 1);
  assert.equal(result.state, "uncertain");
});
test("Worker gates and queue acknowledgement use separate credentials", async () => {
  const { dispatch } = await import("../netlify/express-messages.mjs");
  const actions = [];
  const mock = async (url, request) => {
    if (url.includes("raselsms.com")) {
      assert.equal(request.headers.Authorization, undefined);
      return Response.json({ success: true });
    }
    const { p_action, p_data } = JSON.parse(request.body);
    actions.push(p_action);
    if (p_action === "finish")
      assert.deepEqual(p_data, {
        id: "job",
        state: "accepted",
        channel: "official_whatsapp",
      });
    return Response.json(
      p_action === "next" && !actions.includes("finish") ? job : null,
    );
  };
  await dispatch(env, mock);
  assert.equal(actions.length, 0);
  const config = {
    ...env,
    NC_EXPRESS_WORKER: "1",
    NC_EXPRESS_SUPABASE_URL: "https://test.supabase.co",
    NC_EXPRESS_SERVICE_KEY: "demo",
  };
  await dispatch(config, mock);
  assert.deepEqual(actions, ["tick"]);
  await dispatch({ ...config, NC_EXPRESS_SEND: "1" }, mock);
  assert.deepEqual(actions, ["tick", "tick", "next", "finish", "next"]);
});
