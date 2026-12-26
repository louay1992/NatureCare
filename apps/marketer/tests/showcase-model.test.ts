// «معرض الزبائن»: the rules every screen draws the showcase with (packages/naturecare-ui/src/showcase.ts), on the shape the
// server sends (tests/customer-showcase.test.cjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collectionId, lineBadge, NEEDS_PRICE, matchesFilter, moveSection, orderedCategories, productsCount, showcaseSections, showcaseShareText, storeStatus,
  summaryLines, toggleHidden, togglePick, withDraftStatus, SHOWCASE_COVERS, type ShowcaseDraft, type ShowcaseLine,
} from "../../../packages/naturecare-ui/src/showcase.ts";

const line = (id: string, over: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "c1", status: "ready", live: true, price: 110, max_profit: 22, profit: 10, customer_price: 120,
  published_profit: 10, live_price: 120, offer: false, skus: [], ...over,
});
const draft = (over: Partial<ShowcaseDraft> = {}): ShowcaseDraft => ({
  identity: { display_name: "معرض ميرا", bio: "", welcome: "", cover: "leaf", reply_hours: {} },
  picks: [], hidden: [], collections: [], category_order: [], sections: ["picks", "collections", "offers", "categories"], ...over,
});
const categories = [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "الزيوت" }];

test("the customer's view keeps her order and only what a customer will see", () => {
  const lines = [line("rose"), line("oil", { category_id: "c2", offer: true }), line("soap", { status: "no_profit", customer_price: null }),
    line("musk", { status: "hidden" })];
  const d = draft({ picks: ["soap", "rose"], collections: [{ id: "c-1", name: "روتين", product_ids: ["musk", "oil"] }],
    category_order: ["c2"], sections: ["collections", "picks", "categories", "offers"] });
  const seen = showcaseSections(d, lines, categories, false);
  assert.deepEqual(seen.map((s) => [s.key, s.title, s.ids]), [
    ["collection:c-1", "روتين", ["oil"]],
    ["picks", "مختاراتي", ["rose"]],
    ["category:c2", "الزيوت", ["oil"]],
    ["category:c1", "العناية بالبشرة", ["rose"]],
    ["offers", "العروض", ["oil"]],
  ]);
  const edit = showcaseSections(d, lines, categories, true);
  assert.deepEqual(edit.find((s) => s.key === "category:c1")?.ids, ["rose", "soap", "musk"]);
  assert.deepEqual(edit.find((s) => s.key === "picks")?.ids, ["soap", "rose"]);
});

test("an empty section disappears for the customer but stays in «تحرير» to be filled", () => {
  const seen = showcaseSections(draft(), [line("rose")], categories, false);
  assert.deepEqual(seen.map((s) => s.key), ["category:c1"]);
  assert.deepEqual(showcaseSections(draft(), [line("rose")], categories, true).map((s) => s.key), ["picks", "category:c1"]);
});

test("every badge names what the customer sees and what to do", () => {
  assert.deepEqual([lineBadge(line("a")).label, lineBadge(line("a")).meaning], ["منشور", "done"]);
  assert.equal(lineBadge(line("a", { live: false })).label, "جاهز للنشر");
  // A new price reaches a published product by itself: nothing for her to publish.
  assert.equal(lineBadge(line("a", { customer_price: 125 })).label, "منشور");
  assert.deepEqual([lineBadge(line("a", { status: "no_profit" })).label, lineBadge(line("a", { status: "no_profit" })).hint],
    ["بحاجة لتسعير", "سعّريه من معرض المنتجات ليراه زبائنكِ."]);
  assert.equal(lineBadge(line("a", { status: "over_ceiling" })).label, NEEDS_PRICE);
  assert.equal(lineBadge(line("a", { status: "hidden" })).label, "مخفي");
});

test("picks stop at twelve with a reason, hiding toggles, sections move within their ends", () => {
  let d = draft();
  for (let i = 0; i < 12; i++) d = togglePick(d, "p" + i).draft;
  const refused = togglePick(d, "p12");
  assert.equal(refused.draft, d);
  assert.match(refused.refused ?? "", /12 منتجاً/);
  assert.deepEqual(togglePick(d, "p3").draft.picks.includes("p3"), false);
  assert.deepEqual(toggleHidden(toggleHidden(draft(), "x"), "x").hidden, []);
  assert.deepEqual(moveSection(["picks", "collections", "offers", "categories"], "offers", -1), ["picks", "offers", "collections", "categories"]);
  assert.deepEqual(moveSection(["picks", "collections"], "picks", -1), ["picks", "collections"]);
});

test("hiding flips a line at once and showing it again restores its priced status", () => {
  const lines = [line("rose"), line("oil", { status: "hidden", customer_price: null, profit: null })];
  const shown = withDraftStatus(lines, draft({ hidden: ["rose"] }));
  assert.deepEqual(shown.map((l) => l.status), ["hidden", "no_profit"]);
  const priced = withDraftStatus([line("rose", { status: "hidden" })], draft());
  assert.equal(priced[0].status, "ready");
});

test("collection ids match the server's pattern and never repeat", () => {
  const id = collectionId([], Date.UTC(2026, 11, 14), 0.5);
  assert.match(id, /^[a-z0-9-]{1,40}$/);
  assert.notEqual(collectionId([id], Date.UTC(2026, 11, 14), 0.5), id);
  assert.deepEqual(orderedCategories(categories, ["c2"]).map((c) => c.id), ["c2", "c1"]);
});

test("the publish review reads in Arabic with counted products and prices from → to", () => {
  const lines = summaryLines({ identity: ["display_name", "cover"], published: [{ id: "rose", price: 120 }, { id: "oil", price: 55 }],
    prices: [{ id: "musk", from: 120, to: 125 }], withdrawn: ["soap"], arrangement: true, unpublished: 3 },
  (id) => ({ rose: "ماء الورد", oil: "زيت", musk: "مسك", soap: "صابون" })[id] ?? id, (n) => `${n} ل.س`);
  assert.deepEqual(lines.map((l) => l.title), ["هوية المعرض", "يظهر لزبائنكِ منتجان", "مسك", "يختفي عن زبائنكِ منتج واحد",
    "ترتيب المتجر", "3 منتجات بحاجة لتسعير ولن تظهر"]);
  assert.equal(lines[0].detail, "اسم المتجر، الغلاف");
  assert.equal(lines[2].detail, "120 ل.س ← 125 ل.س");
  assert.equal(productsCount(11), "11 منتجاً");
});

test("the store's word, the shared line and readable covers", () => {
  assert.equal(storeStatus({ status: "draft", published_revision: 0 }).label, "مسودة لم تُنشر");
  assert.equal(storeStatus({ status: "paused", published_revision: 2 }).meaning, "attention");
  const text = showcaseShareText({ display_name: "معرض ميرا", link: "https://shop.nature-care.net/s/ABC234", code: "ABC234" });
  assert.match(text, /https:\/\/shop\.nature-care\.net\/s\/ABC234/);
  assert.doesNotMatch(text, /09\d{8}/);
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const [key, cover] of Object.entries(SHOWCASE_COVERS)) {
    assert.ok(contrast(cover.ink, cover.from) >= 4.5 && contrast(cover.ink, cover.to) >= 4.5, key + " ink reads on both ends");
  }
});

test("the edit filters split her products by what a customer sees and what waits for her", () => {
  const all = [line("live"), line("new", { live: false, live_price: null }), line("repriced", { customer_price: 125, profit: 15 }),
    line("bare", { status: "no_profit", profit: null, customer_price: null }), line("over", { status: "over_ceiling" }),
    line("some", { status: "partial" }), line("off", { status: "hidden" })];
  const pick = (f: Parameters<typeof matchesFilter>[1]) => all.filter((l) => matchesFilter(l, f)).map((l) => l.id);
  assert.deepEqual(pick("live"), ["live", "repriced", "some"]);
  assert.deepEqual(pick("pending"), ["new"]);
  assert.deepEqual(pick("unpublished"), ["bare", "over", "some"]);
  assert.deepEqual(pick("hidden"), ["off"]);
  assert.equal(pick("all").length, all.length);
});
