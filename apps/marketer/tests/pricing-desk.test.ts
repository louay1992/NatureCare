// «ساعدني» and «قوالبي» (owner's brief, 25 December 2026): what the one screen counts, accepts and says.
import test from "node:test";
import assert from "node:assert/strict";
import type { Catalog, Product } from "../src/live/model.ts";
import { selectStop,customBase,editRate,chosenPins,copyName, customersDesk, expected, idleReason, keptText, openingDraft, outside, ratesOf, readRate, sellerCards, sellerUnits, teamCards, teamDesk,
  teamRule, tierOf, tierRows, tierText, checkSellerDesk, checkTeamDesk, type SellerDesk, type TeamBook } from "../src/live/pricing/desk.ts";

const LIMITS = [1000, 2000, 3000, 4000, 5000];
const plan = (name: string, ...values: number[]) => ({ name, limits: LIMITS, values });
const item = (id: string, price: number, extra: Partial<Product> = {}) =>
  ({ id, name: "منتج " + id, price, max_profit: price * 0.2, category_id: "skin", media: [], ...extra }) as unknown as Product;
const catalog = (products: Product[]) => ({ categories: [{ id: "skin", name: "العناية بالبشرة" }, { id: "hair", name: "الشعر" }, { id: "empty", name: "فارغ" }], products }) as unknown as Catalog;
const desk = (over: Partial<SellerDesk> = {}): SellerDesk => ({
  book: { revision: 1, percent: [plan("بيع أسرع", 8, 7, 6, 5, 4, 3), plan("توازن", 12, 11, 10, 9, 8, 7), plan("ربح أعلى", 18, 16, 14, 12, 10, 9)] },
  guidance: { revision: 1, enabled: true, bands: [[null, 10, 15]], skip: [], categories: [], open: [] },
  prefs: {}, undo: null, templates: [], applied: {}, ...over,
});
const open = (d: SellerDesk, c: Catalog, scope = "") => customersDesk(d, c, sellerUnits(c, d.guidance), scope);

test("she types Arabic or Latin digits with a decimal part, and nothing else counts as a rate", () => {
  assert.deepEqual(["٧٫٥", "7.5", "۱۲,25", "12.", ".5", " 8 ", "0"].map(readRate), [7.5, 7.5, 12.25, 12, 0.5, 8, 0]);
  assert.deepEqual(["", "abc", "7.555", "-3", "7..5", "٪٥"].map(readRate), [null, null, null, null, null, null]);
});

test("a price on a limit belongs to the tier it closes, and the ranges read without a gap", () => {
  assert.deepEqual([1000, 1000.01, 5000, 5001].map(p => tierOf(LIMITS, p)), [0, 1, 4, 5]);
  assert.deepEqual([0, 1, 5].map(i => tierText(LIMITS, i)), ["حتى 1,000", "1,000 – 2,000", "فوق 5,000"]);
});

// The brief's scenario: 50 products, 8 pinned, 2 under the company's offer with a profit she saved on their regular price.
test("forty of fifty products change, and the other ten say why they stay", () => {
  const c = catalog(Array.from({ length: 50 }, (_, i) => item("p" + i, 1500, i >= 48 ? { offer: { id: "o" } } as never : {})));
  const d = desk({ prefs: { ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ["p" + i, [100, true, "1", 1500]])),
    p48: [90, false, "1", 1900], p49: [90, false, "1", null] } });
  const s = open(d, c), out = s.outcome(plan("", 12, 11, 10, 9, 8, 7));
  assert.deepEqual([out.products, out.count, out.kept], [40, 40, { pinned: 8, offers: 2, same: 0, unavailable: 0 }]);
  assert.equal(keptText(out), "8 مثبّتة و2 محفوظة قبل عرض الشركة تبقى كما هي");
  assert.deepEqual(s.counts(LIMITS), [0, 50, 0, 0, 0, 0], "the tiers count every product of the scope");
  // 11% of 1500 is 165, above the 10% guide and under the 15% alarm.
  assert.deepEqual(expected(out), { count: 40, products: 40, before: 0, after: 40 * 165, high: 0 });
});

// Owner's decision, 25 December 2026: with no saved profit it is priced during the offer, on the offer's price and ceiling.
test("a product under the company's offer is priced during it, unless her profit belongs to its regular price", () => {
  const c = catalog([item("new", 800, { offer: { id: "o" }, max_profit: 60 } as never), item("during", 800, { offer: { id: "o" } } as never),
    item("regular", 800, { offer: { id: "o" } } as never), item("pinned", 800, { offer: { id: "o" } } as never), item("free", 800)]);
  const s = open(desk({ prefs: { during: [40, false, "1", 800], regular: [150, false, "1", 1000], pinned: [40, true, "1", 800], free: [150, false, "1", 1000] } }), c);
  const out = s.outcome(plan("", 10, 10, 10, 10, 10, 10));
  assert.deepEqual([out.count, out.before, out.after, out.capped, out.kept], [3, 40 + 150, 60 + 80 + 80, 1, { pinned: 1, offers: 1, same: 0, unavailable: 0 }]);
  // A profit that stays as it is does not raise the tier's limit.
  const held = open(desk({ prefs: { a: [90, false, "1", 1000] } }), catalog([item("a", 800, { offer: { id: "o" }, max_profit: 400 } as never), item("b", 800)]));
  assert.equal(held.bounds(LIMITS)[0].max, 20);
  const only = open(desk({ prefs: { a: [90, false, "1", 1000] } }), catalog([item("a", 800, { offer: { id: "o" } } as never)]));
  assert.equal(idleReason(only, only.outcome(only.plans[0])), "أسعاركِ هنا محفوظة قبل عرض الشركة، وتبقى للسعر العادي.");
});

test("options are priced one by one and counted as one product; an unavailable option stays out", () => {
  const family = { id: "f", name: "سيروم", option_name: "الحجم", option_count: 3 };
  const option = (id: string, price: number, available = true) => ({ ...item(id, price), option_value: id, available });
  const c = catalog([item("f", 900, { family, options: [option("a", 900), option("b", 2500), option("x", 900, false)] } as never)]);
  const s = open(desk(), c), out = s.outcome(plan("", 10, 10, 10, 10, 10, 10));
  assert.deepEqual([out.count, out.products, out.after], [2, 1, 90 + 250]);
  assert.deepEqual(s.counts(LIMITS), [1, 0, 1, 0, 0, 0]);
});

test("a rate above every ceiling of its tier is refused at its field; a lower piece takes its own ceiling", () => {
  const c = catalog([item("a", 1500, { max_profit: 150 }), item("b", 1800, { max_profit: 450 }), item("c", 800, { max_profit: 0 })]);
  const s = open(desk(), c);
  assert.deepEqual(s.bounds(LIMITS).slice(0, 2), [{ min: 0, max: 0 }, { min: 0, max: 25 }]);
  assert.equal(s.outcome({ limits: LIMITS, values: [0, 20, 1, 1, 1, 1] }).capped, 1);
  const rows = tierRows(s, s.plans[0], { 0: "٠", 1: "26" });
  assert.deepEqual(rows.slice(0, 2).map(r => [r.raw, r.problem, r.edited]), [["٠", "", true], ["26", "المسموح حتى 25%", true]]);
  assert.equal(ratesOf(s.plans[0], rows), null);
  assert.deepEqual(outside(s, s.plans[0]), [0]);
  // Zero is a price of its own where the policy allows it.
  assert.equal(s.outcome({ limits: LIMITS, values: [0, 1, 1, 1, 1, 1] }).count, 3);
});

test("typing keeps the text as it is; going back to the plan's own number is no edit", () => {
  const s = open(desk(), catalog([item("a", 1500)]));
  assert.deepEqual(tierRows(s, s.plans[1], { 0: "١٢٫٠", 1: "" }).slice(0, 2).map(r => [r.raw, r.edited, r.problem]),
    [["١٢٫٠", false, ""], ["", true, "اكتبي نسبة"]]);
});

test("the screen opens on the last plan applied in this scope with its changed rates, else on the middle one", () => {
  const c = catalog([item("a", 1500), item("h", 900, { category_id: "hair" })]);
  const d = desk({ applied: { hair: { slot: null, base: 0, limits: LIMITS, values: [8, 7.5, 6, 5, 4, 3], template: null, at: "2026-12-25T10:00:00Z" } } });
  assert.deepEqual(openingDraft(open(d, c, "hair")), { plan: "0", edits: { 0: { 1: "7.5" } } });
  assert.deepEqual(openingDraft(open(d, c)), { plan: "1", edits: {} });
  assert.deepEqual(open(d, c).scopes.map(s => [s.name, s.products]), [["كل المنتجات", 2], ["العناية بالبشرة", 1], ["الشعر", 1]]);
});

test("when nothing would change she reads the reason", () => {
  const c = catalog([item("a", 1500), item("b", 1600)]);
  const say = (d: SellerDesk, rates = plan("", 10, 10, 10, 10, 10, 10)) => { const s = open(d, c); return idleReason(s, s.outcome(rates)); };
  assert.equal(say(desk({ prefs: { a: [1, true, ""], b: [1, true, ""] } })), "كل منتجات هذا النطاق مثبّتة.");
  assert.equal(say(desk({ prefs: { a: [150, false, ""], b: [160, false, ""] } })), "الأسعار الحالية مطابقة لهذه النسب.");
  assert.equal(say(desk({ prefs: { a: [150, false, ""], b: [1, true, ""] } })), "لا شيء يتغيّر: 1 بالسعر نفسه، 1 مثبّتة.");
});

test("«مطبّق حالياً» is only a template whose prices are in force in this scope", () => {
  const c = catalog([item("a", 1500)]), t = { id: "t", ...plan("المفضّل", 10, 10, 10, 10, 10, 10), version: 2, last_used_at: "2026-12-25T10:00:00Z" };
  const applied = { "": { slot: null, base: 1, limits: LIMITS, values: t.values, template: { id: "t", version: 2, name: t.name }, at: t.last_used_at } };
  const card = (d: SellerDesk) => sellerCards(d, open(d, c))[0];
  assert.equal(card(desk({ templates: [t], applied, prefs: { a: [150, false, ""] } })).current, true);
  assert.equal(card(desk({ templates: [t], applied, prefs: { a: [90, false, ""] } })).current, false, "a price moved since");
  assert.equal(card(desk({ templates: [{ ...t, values: [9, 9, 9, 9, 9, 9], version: 3 }], applied, prefs: { a: [150, false, ""] } })).current, false, "the template moved since");
  assert.equal(card(desk({ templates: [{ ...t, name: "اسم جديد" }], applied, prefs: { a: [150, false, ""] } })).current, true, "a new name is the same template");
});

const row = (id: string, base: number, before: number | null, extra = {}) => ({ id, name: id, category_id: "skin", category: "العناية بالبشرة", family: false, base, margin: 10, before, custom: true, locked: false, ...extra });
const team = (over: Partial<TeamBook> = {}) => ({
  team_id: "t1", team: "فريق الياسمين", min: 5, max: 20, margin: 10, revision: "r1", locked_categories: [], templates: [], library: [], applied: {},
  presets: { high: [16, 15, 14, 12, 10, 8], balanced: [12, 11, 10, 9, 8, 7], smart: [10, 9, 8, 7, 6, 5] },
  products: [row("a", 1000, 1100), row("b", 1500, 1650), row("c", 1500, 1650, { locked: true })], catalog: catalog([item("a", 1000), item("b", 1500), item("c", 1500)]), ...over,
}) as unknown as TeamBook;

test("a team's plans are the administration's bands, on the administration's price, inside the team's limits", () => {
  const s = teamDesk(team(), "");
  assert.deepEqual(s.plans.map(p => p.name), ["عالي", "متوازن", "ذكي"]);
  // 1000 at 12% is 1120; 1500 at 11% is 1665; the pinned product stays.
  assert.deepEqual([s.outcome(s.plans[1]).count, s.outcome(s.plans[1]).after, s.outcome(s.plans[1]).kept.pinned], [2, 1120 + 1665, 1]);
  assert.equal(tierRows(s, s.plans[1], { 0: "4" })[0].problem, "المسموح من 5% إلى 20%");
  assert.deepEqual([teamRule(s, s.plans[1].values).preset, teamRule(s, [12, 11, 10, 9, 8, 7.5]).preset], ["balanced", "custom"]);
});

test("an old team package that is no six-rate plan is kept and named, never offered as a price", () => {
  const book = team({ library: [
    { id: "1", category: null, name: "موحّدة", rule: { kind: "percent", rate: 9 }, version: 1, last_used_at: null },
    { id: "2", category: null, name: "تنشيط", rule: { kind: "strategy", strategy: "boost" }, version: 1, last_used_at: null },
    { id: "3", category: null, name: "شرائحي", rule: { kind: "bands", preset: "custom", rates: [9, 9, 9, 9, 9, 9] }, version: 1, last_used_at: null }] } as never);
  assert.deepEqual(teamCards(book).map(t => [t.legacy ?? null, t.values.length]), [["نسبة موحّدة 9%", 6], ["خطة سابقة", 0], [null, 6]]);
});

test("missing plans are said, never invented", () => {
  assert.throws(() => checkSellerDesk(desk({ book: { revision: 1, percent: [] } })), /خطط النسب غير مكتملة/);
  assert.throws(() => checkTeamDesk(team({ presets: undefined })), /خطط الشرائح غير مكتملة/);
});

test("a copy has a free name that fits", () => {
  assert.equal(copyName("ربيع", ["نسخة من ربيع"], 40), "نسخة من ربيع 2");
  assert.equal(Array.from(copyName("ا".repeat(60), [], 40)).length, 40);
});

test("the first keystroke detaches the draft, a preset stays pristine and the fourth stop restores the draft",()=>{
 const d=open(desk(),catalog([item("a",1200)])),p=d.plans[1],initial=openingDraft(d);
 const own=editRate(initial,"1",1,"٧٫٥"),original=selectStop(own,"1"),again=selectStop(original,"custom");
 assert.equal(own.plan,"custom");
 assert.equal(customBase(again),"1");
 assert.equal(tierRows(d,p,again.edits["1"])[1].value,7.5);
 assert.equal(tierRows(d,p)[1].value,11);
 assert.equal(again.plan,"custom");
 assert.equal(customBase(editRate(selectStop(again,"2"),"2",0,"")),"2");
 assert.deepEqual(initial.edits,{});
});
test("pin review only quotes her scope and respects offers, limits, custom amounts and equal-price releases",()=>{
 const c=catalog([item("a",1000),item("b",1200),item("c",1200,{category_id:"hair"}),item("d",950,{offer:{} as Product["offer"]})]);
 const d=open(desk({prefs:{a:[120,true,"1",1000,"custom"],b:[0,true,"2"],c:[9,true,"3"],d:[4,true,"4",1000]}}),c,"skin");
 const p=d.plans[1],rows=d.pins!(p),selected=chosenPins(rows,new Set(["a","c","d"]));
 assert.deepEqual(rows.map(x=>x.id),["a","b","d"]);
 assert.deepEqual(selected,{a:["1",1120,1120]});
 assert.equal(d.outcome(p).count,0);
 assert.equal(d.outcome(p,selected).count,1);
 assert.equal(d.outcome(p,selected).kept.pinned,2,"both the unselected and offer-protected pins remain");
 assert.equal(d.outcome(p).count,0);
});
test("a team category lock cannot be bypassed by selecting a product",()=>{
 const d=teamDesk(team({locked_categories:["skin"]}),""),p=d.plans[1];
 assert.deepEqual(chosenPins(d.pins!(p),new Set(["a","b","c"])),{});
 assert.equal(d.outcome(p,{c:[1650,1665]}).count,0);
});
