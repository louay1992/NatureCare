import test from "node:test";
import assert from "node:assert/strict";
import { pricingService, type BandRule, type PricingBook, type PricingPreview, type PricingRow, type PricingTemplate } from "../src/live/supervisor/pricing.ts";
import { categoryName, pinDetails, pinExample, priceScope, ruleText, savedEffects, templateChoice, templateDraft } from "../src/live/supervisor/pricingWorkspace.ts";

const item: PricingRow = {
  id: "p1", category: "عناية", category_id: "skin", name: "مرطّب", base: 1750, before: 1943,
  family: false, margin: 11, custom: false, locked: false,
};
const template: PricingTemplate = {
  id: "t1", category: "skin", name: "عناية Winter",
  rule: { kind: "strategy", strategy: "balanced", coreOnly: true, lowerOnly: true },
};
const book: PricingBook = {
  team_id: "team", team: "دمشق", min: 5, max: 15, margin: 11, revision: "initial",
  products: [item, { ...item, id: "p2", family: true, locked: true }, { ...item, id: "p3", category_id: "hair" }],
  locked_categories: ["hair"], templates: [template],
  catalog: { products: [], categories: [{ id: "skin", name: "عناية" }, { id: "hair", name: "عناية" }], provinces: [], areas: [] },
};

test("the pricing toolbar counts a pinned family once and keeps two identically named categories separate", () => {
  assert.deepEqual(priceScope(book, ""), { name: "كل المنتجات", pinned: false, count: 3, editable: 1, protectedCount: 2 });
  assert.deepEqual(priceScope(book, "skin"), { name: "عناية", pinned: false, count: 2, editable: 1, protectedCount: 1 });
  assert.deepEqual(priceScope(book, "hair"), { name: "عناية", pinned: true, count: 1, editable: 0, protectedCount: 1 });
  const both = { ...book, locked_categories: ["skin", "hair"] };
  assert.equal(priceScope(both, "skin").protectedCount, 2);
  assert.equal(categoryName({ ...book, catalog: { ...book.catalog, categories: [] } }, "skin"), item.category);
  assert.equal(priceScope(book, "deleted").count, 0);
  assert.notEqual(categoryName(book, "deleted"), categoryName(book, ""));
});

test("pin confirmations distinguish product and category locks and allow releasing a stale pin", () => {
  const locked = { ...book, locked_categories: ["skin"] };
  const release = pinDetails(locked, { kind: "category", id: "skin", locked: false });
  assert.equal(release.scope?.count, 2);
  assert.match(release.note, /منفردة/);
  const also = pinDetails(locked, { kind: "product", id: "p2", locked: false });
  assert.equal(also.product?.family, true);
  assert.match(also.note, /تصنيفه/);
  const outside = { ...book, products: [{ ...item, before: null }] };
  for (const [kind, id] of [["product", "p1"], ["category", "skin"]] as const) {
    assert.equal(pinDetails(outside, { kind, id, locked: true }).invalid, true);
    assert.equal(pinDetails(outside, { kind, id, locked: false }).invalid, false);
  }
  assert.equal(pinDetails(book, { kind: "product", id: "p1", locked: true }).invalid, false);
});

test("the default pin preserves a rate and an amount snapshot uses the current rounded unit profit", () => {
  const product = { kind: "product" as const, id: "p1", locked: true };
  const percentage = pinDetails(book, product);
  assert.equal(percentage.mode, "rate");
  const amount = pinDetails(book, { ...product, mode: "amount" });
  assert.equal(amount.mode, "amount");
  assert.equal(amount.amount, 193);
  assert.equal(amount.invalid, false);
  assert.equal(pinDetails(book, { kind: "category", id: "skin", locked: true, mode: "amount" }).invalid, false);
});

test("the product example compares a 50 SYP pin on a 600 SYP base when the base rises to 900", () => {
  const product = { ...item, base: 600, before: 650, margin: 50 / 600 * 100 };
  assert.deepEqual(pinExample(book, product, "amount"), { base: 900, current: 50, profit: 50, available: true, whole: true });
  assert.deepEqual(pinExample(book, product, "rate"), { base: 900, current: 50, profit: 75, available: true, whole: true });
  assert.deepEqual(pinExample({ ...book, min: 6 }, product, "amount"), { base: 900, current: 50, profit: 50, available: false, whole: true });
  assert.equal(pinExample(book, { ...product, before: null }, "rate"), null);
});

test("an amount pin requires a valid exact profit with a whole price on every row including independent product locks", () => {
  const category = { kind: "category" as const, id: "skin", locked: true };
  const pin = { ...category, mode: "amount" as const };
  const rounded = { ...item, id: "small", locked: true, base: 101, margin: 5, before: 106 };
  const small = { ...book, products: [item, rounded] };
  assert.equal(pinDetails(small, category).invalid, false);
  assert.equal(pinDetails(small, pin).invalid, true);
  assert.equal(pinDetails({ ...book, products: [{ ...item, base: 0, before: 0 }] }, pin).invalid, true);
  assert.equal(pinDetails({ ...book, products: [item, { ...rounded, before: null }] }, category).invalid, true);
  assert.equal(pinDetails({ ...book, products: [] }, category).invalid, true);
  assert.equal(pinDetails({ ...book, products: [] }, { ...category, locked: false }).invalid, false);
});

test("the profit can complement a fractional base but the marketer price must always be whole", () => {
  const product = { ...item, base: 600.25, before: 650 };
  const change = { kind: "product" as const, mode: "amount" as const, locked: true, id: "p1" };
  const pin = pinDetails({ ...book, products: [product] }, change);
  assert.equal(pin.invalid, false);
  assert.equal(pin.amount, 49.75);
  const old = { ...product, before: 650.25 };
  assert.equal(pinDetails({ ...book, products: [old] }, change).invalid, true);
  assert.deepEqual(pinExample(book, product, "amount"), { base: 900.38, current: 49.75, profit: 49.75, available: false, whole: false });
  const slow = { ...item, margin: 6.5, before: 1864 };
  assert.equal(pinDetails({ ...book, products: [slow] }, change).amount, 114);
});

test("releasing an invalid amount pin shows its original value and the underlying category's mode", () => {
  const pinned: PricingBook = {
    ...book, locked_categories: ["skin"], category_modes: { skin: "rate" },
    products: [{ ...item, before: null, locked: true, pin_mode: "amount", pinned_amount: 51.27 }],
  };
  const detail = pinDetails(pinned, { kind: "product", id: "p1", locked: false });
  assert.equal(detail.mode, "amount");
  assert.equal(detail.categoryMode, "rate");
  assert.equal(detail.amount, 51.27);
  assert.equal(detail.blocked, 1);
  assert.equal(detail.invalid, false);
  assert.match(detail.note, /سيعود المنتج/);
  assert.doesNotMatch(detail.warning, /هامش الفريق/);
  const last = pinDetails({ ...pinned, locked_categories: [] }, { kind: "product", id: "p1", locked: false });
  assert.match(last.warning, /هامش الفريق/);
  assert.equal(last.invalid, false);
  const category = pinDetails({ ...pinned, category_modes: { skin: "amount" } }, { kind: "category", id: "skin", locked: false });
  assert.equal(category.mode, "amount");
  assert.equal(category.invalid, false);
});

test("a template name is one to sixty Unicode characters and only replaces a name in its own category", () => {
  for (const name of ["", "  ", "س".repeat(61), "س\nة", "س\u007fة"]) assert.equal(templateDraft(book, "skin", name).valid, false);
  for (const name of ["س", "  ع ", "ع".repeat(60), "🌿".repeat(60)]) assert.equal(templateDraft(book, "skin", name).valid, true);
  assert.equal(templateDraft(book, "", "عناية").valid, false);
  assert.deepEqual(templateDraft(book, "skin", "  عناية WINTER  "), { name: "عناية WINTER", valid: true, existing: template });
  assert.equal(templateDraft(book, "hair", template.name).existing, undefined);
});

test("rule summaries identify the three strategies and keep both conditions when amounts are masked", () => {
  for (const [strategy, title] of [["balanced", "توازن"], ["boost", "تنشيط البيع"], ["fast", "البيع السريع"]] as const) {
    assert.equal(ruleText({ kind: "strategy", strategy, coreOnly: false, lowerOnly: false }), title);
  }
  assert.equal(ruleText({ kind: "percent", rate: 10.5 }), "نسبة موحّدة · 10.5%");
  assert.match(ruleText(template.rule), /توازن.*1,500.*2,000.*خفض الأسعار فقط/);
  assert.match(ruleText(template.rule, true), /توازن.*الفئة السعرية.*خفض الأسعار فقط/);
  assert.doesNotMatch(ruleText(template.rule, true), /[0-9]/);
});

test("choosing a template always uses the team's latest rule and its own category even when browsing all", () => {
  const stale: PricingTemplate = { ...template, rule: { kind: "percent", rate: 6 } };
  const plan = { ...template.rule, category: "skin" };
  assert.deepEqual(templateChoice(book, stale, ""), { plan });
  assert.deepEqual(templateChoice(book, template, "skin"), { plan });
  assert.ok(templateChoice(book, template, "hair").reason);
  assert.ok(templateChoice(book, { ...template, category: "hair" }, "").reason);
  assert.ok(templateChoice({ ...book, templates: [], team_id: "other" }, template, "").reason);
  const lost = { ...template, category: "" };
  assert.ok(templateChoice({ ...book, templates: [lost] }, lost, "").reason);
});

test("templates are unavailable when the category is empty, entirely pinned or outside the current limits", () => {
  assert.ok(templateChoice({ ...book, products: [] }, template, "").reason);
  assert.match(templateChoice({ ...book, locked_categories: ["skin"] }, template, "").reason ?? "", /التصنيف/);
  assert.match(templateChoice({ ...book, products: book.products.slice(1) }, template, "").reason ?? "", /جميع المنتجات/);
  const old: PricingTemplate = { ...template, rule: { kind: "percent", rate: 7 } };
  const revised = { ...book, templates: [old] };
  assert.deepEqual(templateChoice(revised, old, ""), { plan: { kind: "percent", rate: 7, category: "skin" } });
  assert.ok(templateChoice({ ...revised, min: 8 }, old, "").reason);
  assert.ok(templateChoice({ ...revised, max: 6 }, old, "").reason);
});

test("a narrower template cannot trigger a preview when no editable price meets both conditions", () => {
  const same = { ...book, products: [{ ...item, before: 1925 }] };
  const lower = { ...book, products: [{ ...item, before: 1900 }] };
  const outside = { ...book, products: [{ ...item, base: 2200, before: 2500 }] };
  for (const local of [same, lower, outside]) {
    assert.match(templateChoice(local, template, "").reason ?? "", /شروط القالب/);
  }
  assert.ok(templateChoice(book, template, "").plan);
});

const bands: BandRule = { kind: "bands", preset: "smart", rates: [10, 8, 7, 6.5, 6, 5], coreOnly: true, lowerOnly: true };
const general: PricingTemplate = { id: "t2", category: null, name: template.name, rule: bands };
const packages: PricingBook = {
  ...book, presets: { smart: [...bands.rates], high: [14, 12, 11, 10, 9, 8], balanced: [12, 10, 9, 8, 7, 6] },
  templates: [template, general],
};

test("a general template must explicitly name the entire team and cannot override a chosen category", () => {
  assert.equal(templateDraft(packages, null, template.name).existing?.id, general.id);
  assert.equal(templateDraft(packages, "skin", template.name).existing?.id, template.id);
  assert.deepEqual(templateChoice(packages, general, ""), { plan: { ...bands, category: null } });
  assert.ok(templateChoice(packages, general, "skin").reason);
  assert.equal(categoryName(packages, general.category), "كل المنتجات");
  assert.match(ruleText(bands), /التحكم الذكي.*ذكي.*1,500.*2,000.*خفض الأسعار فقط/);
  assert.doesNotMatch(ruleText(bands, true), /[0-9]/);
});

test("saved band rates stay frozen when an administrator changes a package, never adopting the updated settings", () => {
  const revised = { ...packages, presets: { ...packages.presets!, smart: [11, 8, 7, 6.5, 6, 5] } };
  const choice = templateChoice(revised, general, "");
  assert.deepEqual(choice.plan, { ...bands, preset: "custom", category: null });
  assert.equal(general.rule, bands);
  assert.equal(bands.preset, "smart");
  assert.match(templateChoice({ ...packages, min: 6 }, general, "").reason ?? "", /نسب الشرائح/);
  const scoped = { ...general, category: "skin" };
  assert.deepEqual(templateChoice({ ...packages, templates: [scoped] }, scoped, "").plan, { ...bands, category: "skin" });
});

test("a missing or invalid band prevents a preview, with no silent rate correction", () => {
  for (const rates of [[], [10, 8, 7, 6.5, 6], [10, 8, 7, 6.5, 6, 5, 5], [10, 8.001, 7, 6.5, 6, 5], [10, 8, 7, 6.5, 6, 4]]) {
    const broken = { ...general, rule: { ...bands, rates } };
    const choice = templateChoice({ ...packages, templates: [broken] }, broken, "");
    assert.match(choice.reason ?? "", /نسب الشرائح/);
    assert.equal(choice.plan, undefined);
  }
  const equal = { ...item, base: 1750, before: 1890 };
  assert.match(templateChoice({ ...packages, products: [equal] }, general, "").reason ?? "", /شروط القالب/);
});

test("the reviewed template carries both conditions and the correct revision through save, preview and apply", async () => {
  const preview: PricingPreview = {
    team_id: book.team_id, revision: "review", rows: [
      { id: "p1", margin: 10, before: item.before, after: 1925, protected: false },
      { id: "p2", margin: 11, before: item.before, after: item.before, protected: true },
    ],
  };
  const sent: unknown[] = [];
  const service = pricingService(async <T>(name: string, args?: Record<string, unknown>) => {
    sent.push([name, args]);
    return (name === "supervisor_price_plan" ? preview : { ...book, revision: "saved" }) as T;
  });
  const change = { kind: "save" as const, category: template.category, name: template.name, rule: template.rule };
  const current = await service.preference(book, change);
  const { plan } = templateChoice(current, template, "");
  assert.ok(plan);
  const reviewed = await service.preview(current, plan);
  await service.apply(reviewed, plan);
  const reviewedPlan = { kind: "strategy", strategy: "balanced", category: "skin", coreOnly: true, lowerOnly: true };
  assert.deepEqual(sent, [
    ["supervisor_pricing_preference", { p_team: "team", p_change: change, p_revision: "initial" }],
    ["supervisor_price_plan", { p_team: "team", p_plan: reviewedPlan, p_revision: "saved" }],
    ["supervisor_price_apply", { p_team: "team", p_plan: reviewedPlan, p_revision: "review" }],
  ]);
  assert.deepEqual(savedEffects(reviewed), { changed: 1, protectedCount: 1 });
});

test("the receipt counts only prices that changed, including newly valid ones, separately from protected rows", () => {
  const unchanged = { id: "p1", before: 110, after: 110, margin: 10, protected: false };
  const rows = [unchanged, { ...unchanged, id: "p2", protected: true }, { ...unchanged, id: "p3", before: null }];
  assert.deepEqual(savedEffects({ team_id: "team", revision: "review", rows }), { changed: 1, protectedCount: 1 });
});
