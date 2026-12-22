const test = require("node:test");
const assert = require("node:assert/strict");
const { routeQuestion } = require("../supabase/functions/nature-ai/chatProvider.ts");
const { acceptance, isDirection } = require("../supabase/functions/nature-ai/dialogue.ts");

const post = { intent: "post", keywords: "", pick: 0, copy: "شو حابّة تعرفي عن [المنتج]؟" };
const ask = "اكتبيلي بوست للصباح";

async function simulate(direction, text = ask, plan = "zahra", consent = true) {
  const events = [];
  let calls = 0;
  const provider = {
    authorized: () => true,
    pricing: {
      input: 500000,
      output: 1000000,
      account: 90000,
      daily: 100000,
      monthly: 500000,
      total: 900000,
    },
    model: "fixture",
    async respond() {
      calls++;
      return { direction, cost: 31 };
    },
  };
  const out = await routeQuestion(
    {
      operationId: crypto.randomUUID(),
      accept: consent ? acceptance : "",
      question: { text, previous: "", context: "start" },
    },
    { plan, units: 7 },
    provider,
    async (name, data) => {
      events.push({ name, data });
      return {
        ok: true,
        state: { reserve: "reserved", dispatch: "dispatched", settle: "succeeded", release: "released" }[
          name
        ],
      };
    },
    async () => true,
    1,
  );
  if (!consent) {
    assert.equal(calls, 0);
    assert.deepEqual(events, []);
    return { out };
  }
  assert.equal(calls, 1);
  assert.equal(events[0].data.units, 0);
  assert.equal(events.length, 3);
  assert.deepEqual(
    events.slice(0, 2).map((e) => e.name),
    ["reserve", "dispatch"],
  );
  assert.doesNotMatch(JSON.stringify(events), /[\u0600-\u06ff]/u);
  const { name, data } = events[2];
  assert.deepEqual(Object.keys(data).sort(), ["actualCost", "resultCode"]);
  assert.equal(data.actualCost, 31);
  assert.match(data.resultCode, /^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$/);
  return { out, name, code: data.resultCode };
}

for (const plan of ["zahra", "warda"]) {
  test("chat quality uses only bounded reason codes and keeps the model cost once for " + plan, async () => {
    for (const [intent, copy, code] of [
      ["post", "   ", "chat_empty"],
      ["post", ask + "؟", "chat_echo"],
      ["post", "أكيد، فيني أكتبلك بوست عن [المنتج]، بتحبي؟", "chat_deferred_copy"],
      ["post", "راسلينا للتفاصيل", "chat_product_slot"],
      ["post", "بتحبي [المنتج] أو\n[المنتج]؟", "chat_product_slot"],
      ["post", "بتحبي [المنتج] يا [الاسم]؟", "chat_product_slot"],
      ["post", "هدا [المنتج] رائع", "chat_no_invitation"],
      ["post", "بدّك [المنتج] اللي بِيحْرِق الدّهون؟", "chat_unsupported"],
      ["reply", "حجزتلك القطعة من شوي", "chat_false_action"],
      ["coach", "تابعي مع الزبونة واذكري [الاسم الكامل]", "chat_product_slot"],
      ["explain", "اطلعت على حسابك وعرفت السبب", "chat_false_action"],
      ["clarify", "وضحيلنا أكتر", "chat_clarification"],
      ["clarify", "شو قصدك؟ وأي عبوة؟", "chat_clarification"],
    ]) {
      const d = { ...post, intent, copy };
      assert.ok(isDirection(d), copy);
      const result = await simulate(d, ask, plan);
      assert.deepEqual(result, { out: { ok: true, local: true }, name: "release", code }, copy);
    }
  });
}
test("a useful suggestion, a single question, an explanation and trusted local tool plans still pass", async () => {
  for (const [intent, copy] of [
    ["post", post.copy],
    ["reply", "أكيد، منقدر نختار سوا. شو الأنسب إلك؟"],
    ["clarify", "عن أي عبوة عم تحكي؟"],
    ["explain", "المنشور نص موجّه للجمهور."],
    ["coach", "بلّشي بسؤال عن الأولويات."],
    ["safety", ""],
    ["local", ""],
    ["discover", ""],
  ]) {
    const d = { ...post, intent, copy };
    const result = await simulate(d);
    assert.deepEqual(result, { out: { ok: true, direction: d }, name: "settle", code: "chat_ok" });
  }
});
test("provider guard and missing consent precede all answer-quality processing", async () => {
  for (const d of [undefined, { ...post, copy: "سعر الشركة ٣٠٠٠" }, { ...post, copy: "رقمها الخاص" }])
    assert.deepEqual(await simulate(d), {
      out: { ok: true, local: true },
      name: "release",
      code: "chat_fallback",
    });
  assert.equal((await simulate(post, ask, "zahra", false)).out.ok, false);
});
