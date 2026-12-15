// «معرض الزبائن», «روتيني»: her routines as numbered steps, what the whole costs her customer and what its offers save.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Catalog, Product } from "../src/live/model.ts";
import { routineRail, showcaseGallery } from "../src/live/showcase/showcaseGalleryModel.ts";
import {
  moveStep, removeRoutine, routineId, routineProblem, routinesOf, routineTotals, saveRoutine, showcaseSections, stepsCount,
  type ShowcaseDraft, type ShowcaseLine, type ShowcaseRoutine,
} from "../../../packages/naturecare-ui/src/showcase.ts";

const item = (id: string, price = 100, over: Partial<Product> = {}): Product => ({
  id, name: id, category_id: "skin", price, max_profit: 30, max_order_qty: null, description: "", media: [], ...over,
});
const catalog: Catalog = { areas: [], provinces: [], categories: [{ id: "skin", name: "البشرة" }],
  products: [item("wash"), item("toner", 100, { regular_price: 120 }), item("cream"), item("soap")], collections: [] };
const line = (id: string, over: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "skin", status: "ready", live: true, price: 100, max_profit: 30, profit: 10, customer_price: 110,
  published_profit: 10, live_price: 110, offer: false, skus: [], ...over,
});
const lines = [line("wash"), line("toner", { offer: true }), line("cream"), line("soap", { status: "hidden" })];
const morning: ShowcaseRoutine = { id: "morning", name: "روتين الصباح", note: "لبشرة جافة",
  steps: [{ product_id: "wash", label: "غسول" }, { product_id: "toner", label: "تونر" }, { product_id: "cream", label: "" }] };
const draft: ShowcaseDraft = {
  identity: { display_name: "معرض ميرا", bio: "", welcome: "", cover: "leaf", reply_hours: {}, photo: null, cover_photo: null },
  picks: ["wash"], hidden: [], collections: [], category_order: [], sections: ["picks", "routines", "collections", "offers", "categories"],
  routines: [morning],
};

test("routines: three at most, replaced by id, removed, and the same rules as the server's", () => {
  assert.deepEqual(routinesOf({ ...draft, routines: undefined }), []);
  let next = saveRoutine(draft, { ...morning, name: "الصباح" }).draft;
  assert.deepEqual(routinesOf(next).map((r) => r.name), ["الصباح"]);
  next = saveRoutine(saveRoutine(next, { ...morning, id: "night" }).draft, { ...morning, id: "week" }).draft;
  const full = saveRoutine(next, { ...morning, id: "more" });
  assert.equal(full.draft, next);
  assert.match(full.refused ?? "", /ثلاثة روتينات/);
  assert.deepEqual(routinesOf(removeRoutine(next, "night")).map((r) => r.id), ["morning", "week"]);
  assert.equal(routineProblem(morning), null);
  assert.match(routineProblem({ ...morning, name: " ر " }) ?? "", /اسم الروتين/);
  assert.match(routineProblem({ ...morning, steps: morning.steps.slice(0, 1) }) ?? "", /خطوتين/);
  assert.match(routineProblem({ ...morning, steps: [morning.steps[0], morning.steps[0]] }) ?? "", /مرة واحدة/);
  assert.match(routineProblem({ ...morning, steps: [{ product_id: "wash", label: "خ".repeat(25) }, morning.steps[1]] }) ?? "", /24/);
  assert.match(routineId(["r-x"], 0, 0), /^r-[a-z0-9-]+$/);
  assert.deepEqual(moveStep(morning.steps, 2, 1), morning.steps);
  assert.deepEqual(moveStep(morning.steps, 0, 1).map((s) => s.product_id), ["toner", "wash", "cream"]);
  assert.deepEqual([1, 2, 3, 11].map(stepsCount), ["خطوة واحدة", "خطوتان", "3 خطوات", "11 خطوة"]);
});

test("a routine's total and what the offers on its steps save", () => {
  assert.deepEqual(routineTotals([{ price: 100 }, { price: 90, was: 110 }, { price: 50, was: null }]), { total: 240, was: 260, saving: 20 });
});

test("the gallery: a routine in her order, its steps priced; customers see the steps they can see", () => {
  const view = showcaseGallery(catalog, lines, { ...draft, routines: [{ ...morning, steps: [...morning.steps, { product_id: "soap", label: "صابون" }] }] },
    "customer", "all", false);
  assert.deepEqual(view.rails.map((r) => [r.key, r.id]), [["own", "picks"], ["routine", routineRail("morning")]]);
  const seen = view.routines.get(routineRail("morning"))!;
  assert.deepEqual(seen.steps.map((s) => [s.product.id, s.label, s.price, s.was]),
    [["wash", "غسول", 110, null], ["toner", "تونر", 110, 130], ["cream", "", 110, null]]);
  assert.deepEqual(seen.totals, { total: 330, was: 350, saving: 20 });
  // «تحرير» keeps the hidden step, marked; it is not counted in the total.
  const edit = showcaseGallery(catalog, lines, { ...draft, routines: [{ ...morning, steps: [...morning.steps, { product_id: "soap", label: "" }] }] },
    "edit", "all", false).routines.get(routineRail("morning"))!;
  assert.deepEqual(edit.steps.map((s) => [s.product.id, s.visible]), [["wash", true], ["toner", true], ["cream", true], ["soap", false]]);
  assert.equal(edit.totals.total, 330);
  // Fewer than two steps her customers can see: the routine is not shown to them.
  const thin = { ...draft, routines: [{ ...morning, steps: [{ product_id: "wash", label: "" }, { product_id: "soap", label: "" }] }] };
  assert.equal(showcaseGallery(catalog, lines, thin, "customer", "all", false).routines.size, 0);
  assert.equal(showcaseSections(thin, lines, [], false).some((s) => s.kind === "routines"), false);
  assert.deepEqual(showcaseSections(thin, lines, [], true).filter((s) => s.kind === "routines").map((s) => [s.key, s.ids]),
    [["routine:morning", ["wash", "soap"]]]);
});

test("her own discount on a step is its price, the customer price before it", () => {
  const own = { id: "wash-off", kind: "discount" as const, product_id: "wash", discount_type: "amount" as const, discount_value: 5, ends_at: null };
  const view = showcaseGallery(catalog, lines, { ...draft, offers: [own] }, "customer", "all", false,
    { checks: [{ id: "wash-off", kind: "discount", product_id: "wash", customer_price: 110, profit: 10, status: "ok" }], company: [], name: String });
  const wash = view.routines.get(routineRail("morning"))!.steps[0];
  assert.deepEqual([wash.price, wash.was], [105, 110]);
});
