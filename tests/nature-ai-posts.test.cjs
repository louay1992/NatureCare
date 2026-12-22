const { test } = require("node:test");
const assert = require("node:assert/strict");
const { catalogSearch } = require("../apps/marketer/src/live/natureAi/catalogSearch.ts");
const { answer, newChat } = require("../apps/marketer/src/live/natureAi/conversation.ts");
const { directed } = require("../apps/marketer/src/live/natureAi/interpret.ts");
function fixture(warda = true) {
  const products = ["كيتو سمارت", "غسول الورد", "غسول الشاي", "عطر المساء"].map((name, i) => ({
    name,
    id: String(i),
    available: true,
    category_id: "a",
    price: 98611,
    description: "ادعاء غير موثق",
    media: [],
    max_order_qty: 3,
  }));
  const index = new Map(products.map((p) => [p.id, p]));
  const env = {
    index,
    catalog: { products, categories: [], provinces: [], areas: [] },
    search: catalogSearch(index, []),
    orders: [],
    warda,
    privateAgent: true,
  };
  let s = newChat();
  function ask(q, copy, intent = "post") {
    const r = answer(q, s, env);
    const out = copy === undefined ? r : directed(r, { intent, pick: 0, keywords: "", copy }, s, env);
    s = out.state;
    return out;
  }
  return { env, ask };
}
function verify(r, name = "كيتو سمارت", count = 1) {
  assert.equal(r.kind, "write");
  assert.equal(r.group, "sales");
  assert.equal(r.state.writing, "post");
  assert.equal(r.selection, undefined);
  const texts = [r.draft, ...(r.variants || [])];
  assert.equal(texts.length, count);
  assert.equal(new Set(texts).size, count);
  for (const d of texts) {
    assert.ok(d?.includes(name) && d.length > 30 && d.length <= 700, d);
    assert.doesNotMatch(
      d,
      /فيني اكتب|فيني أكتب|بوستات تسويقية|\[المنتج\]|98611|ادعاء|مضمون|كيلو|حرق|نتائج|بساعد|تخسيس|سعر الشركة/,
    );
  }
}
for (const warda of [false, true])
  test("direct post, acknowledgment and repeat " + warda, () => {
    const { ask } = fixture(warda);
    verify(ask("بدي بوست تسويقي لمنتج كيتو سمارت", "أكيد حبيبتي، فيني أكتبلك بوست عن [المنتج] إذا بتحبي."));
    verify(ask("تمام", "شو بتحبي أكتب بعد تمام؟", "clarify"));
    verify(ask("عطيني البوست", "بوستات تسويقية لمنتج [المنتج]"));
    verify(
      ask("عطيني بوستات تسويقية جاهزة للنسخ", "أكيد حبيبتي فيني أكتبلك بوست عن [المنتج]", "explain"),
      "كيتو سمارت",
      3,
    );
  });
test("plural, separate drafts, dialect and style", () => {
  const { ask } = fixture();
  verify(ask("بدي ٣ بوستات تسويقيه لكيتو سمارت"), "كيتو سمارت", 3);
  verify(ask("منشورين عن كيتو سمارت"), "كيتو سمارت", 2);
  const short = ask("اختصريه بلا ايموجي");
  verify(short);
  assert.doesNotMatch(short.draft, /\p{Extended_Pictographic}/u);
  verify(ask("بدي كابشن إنستغرام عن عطر المساء"), "عطر المساء");
  verify(ask("بوست ترويجي لغسول الورد"), "غسول الورد");
});
test("choose the item once, including quoted product taps", () => {
  let { ask } = fixture();
  assert.equal(ask("بدي بوستات تسويقية", "بوستات تسويقية").kind, "clarify");
  verify(ask("«كيتو سمارت»"), "كيتو سمارت", 3);
  let r = ask("اكتبيلي بوست عن غسول");
  assert.ok(!r.draft);
  assert.equal(r.ids.length, 2);
  verify(ask("التاني"), "غسول الشاي");
});
test("never substitute the previous product when a new one is missing or unavailable", () => {
  const { env, ask } = fixture();
  verify(ask("بوست عن كيتو سمارت"));
  assert.ok(!ask("بوست عن منتج موهوبكس", "احكيلي عن [المنتج]؟").draft);
  verify(ask("بوست عن كيتو سمارت"));
  env.index.get("0").available = false;
  assert.ok(!ask("عطيني البوست").draft);
  assert.ok(!ask("بوست عن كيتو سمارت").draft);
});
test("no product from model alone, paused sales, reset, medical claims and privacy", () => {
  let { ask, env } = fixture();
  assert.ok(!ask("بدي بوست", "فيني اكتبلك بوست").draft);
  verify(ask("كيتو سمارت"));
  ask("محادثة جديدة");
  assert.ok(!ask("عطيني البوست").draft);
  assert.equal(ask("بوست كيتو سمارت مضمون للتنحيف").kind, "safety");
  assert.equal(ask("بوست عن كيتو سمارت مع رقم الزبونة").kind, "safety");
  env.disabled = ["sales"];
  assert.ok(!ask("بوست كيتو سمارت").draft);
});
test("no model or misleading health claim for the screenshot item", () => {
  const { ask } = fixture();
  const { projectQuestion } = require("../apps/marketer/src/live/natureAi/interpret.ts");
  const q = "بدي بوست تسويقي لمنتج كيتو سمارت";
  const r = ask(q, "بكل حب اكتشفي [المنتج] لجسم رشيق. راسلينا اليوم؟");
  verify(r);
  assert.doesNotMatch(r.draft, /رشيق/);
  assert.equal(projectQuestion(q, newChat(), r, ""), undefined);
  assert.equal(ask("بوست عن كيتو سمارت لحرق دهون").kind, "safety");
});
test("reject copy consisting of instructions, a title or a promise, retain usable text", () => {
  for (const bad of [
    "بوستات تسويقية عن [المنتج]",
    "أكيد حبيبتي فيني أكتب لك بوست عن [المنتج]؟",
    "نصيحتي [المنتج] طبيعي وفعال جربيه؟",
    "اكتبيلي [المنتج] و [السعر] حابة تعرفي أكتر؟",
  ]) {
    const { ask } = fixture();
    const r = ask("بوست عن غسول الورد", bad);
    verify(r, "غسول الورد");
    assert.notEqual(r.draft, bad.replace("[المنتج]", "غسول الورد"));
  }
});
test("count, new variant and topic switch", () => {
  const { ask } = fixture();
  const r = ask("خمسة؟ بدي ٥ بوستات كيتو سمارت");
  verify(r, "كيتو سمارت", 5);
  const next = ask("نسخة تانية");
  verify(next);
  assert.notEqual(next.draft, r.draft);
  assert.notEqual(ask("تمام شو أداء فريقي؟").state.writing, "post");
});
