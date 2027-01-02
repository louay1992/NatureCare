import { checkedLine, checkProvinces, matchingProvinces, readProvinceInquiry } from "../src/live/storefront/provinceInquiry.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { availabilityBadge, etaDateWords, provinceScopeBadge, readAvailabilityLabel, soonLine } from "../../../packages/naturecare-ui/src/availability.ts";
import {
  blockingLines, completeCheck, reviewedAvailability, orderable, replacementCart, consentFor, consentMatches, daysWords, emptyFilterText, familyLabel, failedView, hiddenProducts, hoursWords, inProvince, inquiryWords,
  itemsWithConsent, lineView, mergeRefusal, readCatalogue, readCheck, readRefusal, replacementDiff, waitingLines, watchWords, withoutConsent, type CheckLine,
} from "../src/live/storefront/availability.ts";

const damascus = { id: "d", name: "دمشق" };

test("catalogue badges carry the owner's words", () => {
  assert.equal(availabilityBadge({ state: "available" })?.text, "متاح للطلب");
  const blockedOut = availabilityBadge({ mode: "manual", state: "out", blocked: true })!;
  assert.equal(blockedOut.text, "نفد المخزون");
  assert.equal(blockedOut.notify, true);
  assert.equal(availabilityBadge({ mode: "manual", state: "unavailable", blocked: true })?.text, "غير متاح للطلب حاليًا");
  assert.equal(availabilityBadge({ mode: "auto", state: "out", on_request: true })?.text, "يتوفر عند الطلب");
  assert.equal(availabilityBadge({ mode: "auto", state: "out" })?.notify, true);
  assert.equal(availabilityBadge(null), null);
});

test("soon line shows a date only with its source", () => {
  assert.equal(soonLine({ eta_date: "2026-12-20" }), "سيتوفر قريبًا");
  assert.equal(soonLine({ eta_date: "2026-12-20", eta_source: "المورد" }), "سيتوفر قريبًا · متوقع في 20 كانون الأول");
  assert.equal(etaDateWords("bad"), "");
  assert.equal(availabilityBadge({ mode: "manual", state: "soon", soon: true })?.text, "سيتوفر قريبًا");
  assert.equal(availabilityBadge({ mode: "manual", state: "available", soon: true })?.soon, "سيتوفر قريبًا");
});

test("a governorate several warehouses serve reads by area and opens the list", () => {
  const label = { state: "provinces" as const, provinces: [{ id: "d", name: "دمشق", areas: [{ id: "a1", name: "المزة" }, { id: "a2", name: "كفرسوسة" }] }] };
  const badge = availabilityBadge(label, { multi: ["d"] })!;
  assert.equal(badge.text, "متاح في محافظة دمشق في المناطق…");
  assert.deepEqual(badge.areas?.groups, [{ province: "محافظة دمشق", names: ["المزة", "كفرسوسة"] }]);
  assert.match(badge.spoken, /المزة وكفرسوسة/);
  // Not a multi-warehouse governorate: no areas.
  assert.equal(availabilityBadge(label, { multi: ["x"] })?.text, "متاح في محافظة دمشق");
  // Narrowed to her governorate.
  assert.equal(availabilityBadge(label, { province: { id: "h", name: "حلب" } })?.text, "غير متوفر حاليًا في محافظة حلب");
  const two = availabilityBadge({ state: "provinces", provinces: [{ id: "d", name: "دمشق" }, { id: "h", name: "حلب" }] });
  assert.equal(two?.text, "متاح في دمشق وحلب");
});

test("labels are read defensively", () => {
  assert.equal(readAvailabilityLabel({ state: "nope" }), null);
  assert.deepEqual(readAvailabilityLabel({ state: "out", visibility: "hide", mode: "manual", blocked: true }), { state: "out", visibility: "hide", mode: "manual", blocked: true });
  const cat = readCatalogue({ products: { p1: { state: "available" }, p2: { state: "x" }, p3: { state: "out", visibility: "hide" } }, multi_provinces: ["d", 3] })!;
  assert.deepEqual(Object.keys(cat.products), ["p1", "p3"]);
  assert.deepEqual(cat.multi_provinces, ["d"]);
  assert.deepEqual([...hiddenProducts(cat)], ["p3"]);
});

test("family label falls back to its best option", () => {
  const labels = { o1: { state: "out" as const }, o2: { state: "available" as const } };
  assert.equal(familyLabel(labels, "fam", ["o1", "o2"])?.state, "available");
  assert.equal(familyLabel(labels, "o1")?.state, "out");
});

test("cart line copy per state", () => {
  const ctx = { province: "حمص", product: "كريم الورد" };
  assert.equal(lineView({ product_id: "p", qty: 1, state: "immediate" }, ctx)?.title, "متاح للطلب في حمص");
  const direct = lineView({ product_id: "p", qty: 2, state: "on_request", route: "direct_main", direct_hours: 48 }, { ...ctx, province: "دمشق" })!;
  assert.equal(direct.title, "غير متوفر حاليًا عند كابتن المنطقة، يتوفر خلال 48 ساعة");
  assert.deepEqual(direct.actions, ["confirm_wait", "alternatives"]);
  const ship = lineView({ product_id: "p", qty: 2, state: "on_request", route: "shipping", lead_days: 3 }, ctx)!;
  assert.equal(ship.title, "كريم الورد غير متوفر حاليًا في حمص، لكنه متوفر في المستودع الرئيسي. فيكِ تأكدي الطلب وتنتظري التوريد");
  assert.equal(ship.body, "يتوفر خلال 3 أيام");
  const transit = lineView({ product_id: "p", qty: 2, state: "on_request", route: "shipping", in_transit: true, transit_hours: 48 }, ctx)!;
  assert.equal(transit.body, "الكمية في الطريق، تتوفر خلال 48 ساعة");
  const partial = lineView({ product_id: "p", qty: 5, state: "on_request", route: "shipping", local_free: 2, lead_days: 2 }, ctx)!;
  assert.equal(partial.partial, "2 متاحة الآن، والباقي بانتظار التوريد");
  const gone = lineView({ product_id: "p", qty: 1, state: "unavailable" }, ctx)!;
  assert.equal(gone.title, "كريم الورد غير متوفر حاليًا في حمص، ولا يُتوقع توفّره قريبًا");
  assert.deepEqual(gone.actions, ["alternatives", "remove", "notify"]);
  assert.equal(lineView({ product_id: "p", qty: 1, state: "needs_area" }, ctx)?.title, "اختاري المنطقة لإكمال التحقق");
  assert.equal(lineView({ product_id: "p", qty: 1, state: "blocked", decision: "out" }, ctx)?.title, "نفد المخزون");
  assert.equal(lineView({ product_id: "p", qty: 1, state: "no_coverage" }, ctx), null);
  assert.equal(failedView.title, "تعذّر التحقق من التوفّر");
  assert.deepEqual(failedView.actions, ["retry"]);
});

test("Arabic counts of days and hours", () => {
  assert.deepEqual([1, 2, 3, 11].map(daysWords), ["يوم واحد", "يومين", "3 أيام", "11 يومًا"]);
  assert.deepEqual([1, 2, 5, 48].map(hoursWords), ["ساعة واحدة", "ساعتين", "5 ساعات", "48 ساعة"]);
});

test("consent is per destination and quantity, and a change drops it", () => {
  const wait = consentFor("d", "a1", 2);
  assert.equal(consentMatches(wait, "d", "a1", 2), true);
  assert.equal(consentMatches(wait, "d", "a2", 2), false);
  assert.equal(consentMatches(wait, "h", "a1", 2), false);
  assert.equal(consentMatches(wait, "d", "a1", 3), false);
  assert.equal(consentMatches(consentFor("d", "", 1), "d", null, 1), true);
  const items = [{ product_id: "p", qty: 2, profit: 1, wait }, { product_id: "q", qty: 1, profit: 0, wait: consentFor("d", "a1", 5) }];
  const sent = itemsWithConsent(items, "d", "a1");
  assert.deepEqual(sent[0].wait, wait);
  assert.equal("wait" in sent[1], false);
  assert.equal(withoutConsent(items).some((i) => "wait" in i), false);
});

test("what stops the order and what waits", () => {
  const check = readCheck({ province_id: "d", items: [
    { product_id: "p", qty: 2, state: "on_request", route: "shipping" },
    { product_id: "q", qty: 1, state: "unavailable" },
    { product_id: "r", qty: 1, state: "immediate" },
  ] });
  const items = [{ product_id: "p", qty: 2 }, { product_id: "q", qty: 1 }, { product_id: "r", qty: 1 }];
  assert.deepEqual(blockingLines(items, check, "d", "a1"), { consent: ["p"], removal: ["q"], area: false });
  const consented = [{ product_id: "p", qty: 2, wait: consentFor("d", "a1", 2) }, ...items.slice(2)];
  assert.deepEqual(blockingLines(consented, check, "d", "a1").consent, []);
  assert.deepEqual(waitingLines(consented, check, "d", "a1").map((l) => l.product_id), ["p"]);
  assert.deepEqual(blockingLines(items, null, "d", "a1"), { consent: [], removal: [], area: false });
});

test("the server's refusal is read from the error and laid over the check", () => {
  const error = { hint: "availability", details: JSON.stringify([{ product_id: "p", qty: 2, state: "on_request", route: "shipping", reason: "consent_changed" }]) };
  const lines = readRefusal(error)!;
  assert.equal(lines[0].reason, "consent_changed");
  assert.equal(readRefusal({ hint: "other" }), null);
  const merged = mergeRefusal(readCheck({ province_id: "d", items: [{ product_id: "p", qty: 2, state: "immediate" }, { product_id: "r", qty: 1, state: "immediate" }] }), lines, "d")!;
  assert.equal(merged.items.find((l: CheckLine) => l.product_id === "p")?.state, "on_request");
  assert.equal(merged.items.length, 2);
});

test("replacement shows what changes for the customer and for her", () => {
  assert.deepEqual(replacementDiff({ price: 100, profit: 10, qty: 2 }, { price: 120, profit: 15, qty: 2 }), { unit: 20, total: 40, profit: 10, qty: 0 });
});

test("category filter and notify words", () => {
  const filter = { province_id: "d", province_name: "دمشق", products: { a: { scope: "all" as const }, b: { scope: "areas" as const, areas: [{ id: "x", name: "المزة" }] } } };
  assert.ok(inProvince(filter, "a"));
  assert.ok(inProvince(filter, "fam", ["z", "b"]));
  assert.equal(inProvince(filter, "c"), undefined);
  assert.equal(emptyFilterText("دمشق", "التنحيف"), "لا منتجات متاحة فورًا في دمشق ضمن التنحيف");
  assert.equal(provinceScopeBadge({ scope: "areas", areas: [{ id: "x", name: "المزة" }] }, damascus).text, "متاح في محافظة دمشق في بعض المناطق");
  assert.equal(watchWords({ state: "unavailable", watch_id: "w", inquiry_id: "i" }, "حمص").inquiry, true);
  assert.equal(watchWords({ state: "immediate" }, "حمص").title, "متاح الآن في حمص");
  assert.equal(inquiryWords({ id: "i", status: "answered", answer_kind: "available" })?.text, "متوفر، أرسلي طلبك");
  assert.equal(inquiryWords({ id: "i", status: "open" })?.tone, "info");
});

test("a missing or stale line never confirms a different destination, quantity or wait", () => {
  const line: CheckLine = { product_id: "p", qty: 3, state: "on_request", short: 1, transit_hours: 12 };
  const wait = consentFor("d", "a", 3, line);
  const items = [{ ...line, wait }, { ...line, product_id: "q" }, { ...line, product_id: "r" }];
  const check = { province_id: "d", area_id: "a", items };
  assert.ok(completeCheck(check, "d", "a", items));
  assert.ok(!completeCheck(check, "b", "a", items));
  assert.ok(!completeCheck(check, "d", "b", items));
  assert.ok(!completeCheck(check, "d", "a", items.slice(1)));
  assert.ok(!completeCheck(check, "d", "a", [{ ...items[0], qty: 4 }, ...items.slice(1)]));
  for (const change of [{ short: 2 }, { transit_hours: 13 }, { transit_hours: undefined, lead_days: 1 }]) {
    assert.equal(consentMatches(wait, "d", "a", 3, { ...line, ...change }), false);
  }
  assert.equal(orderable({ ...line, state: "no_coverage" }), false);
  assert.equal(orderable(undefined), false);
});

test("an alternative already in the cart keeps its own profit, respects its limit and needs fresh consent", () => {
  const old = { product_id: "p", qty: 2, profit: 10 };
  const existing = { product_id: "q", qty: 3, profit: 4, offer: false, wait: consentFor("d", "a", 3) };
  const other = { ...old, product_id: "r" };
  const cart = [old, existing, other];
  const next = { ...old, product_id: "q" };
  assert.equal(replacementCart(cart, old, next, 4), null);
  assert.deepEqual(replacementCart(cart, old, next, 5), [{ ...existing, qty: 5, wait: undefined }, other]);
  assert.equal(existing.qty, 3);
});

test("a disconnect after review only preserves an exact, immediately available order for server validation", () => {
  const cart = [{ product_id: "p", qty: 2 }];
  const check = { province_id: "d", area_id: "a", items: [{ ...cart[0], state: "immediate" as const }] };
  assert.equal(reviewedAvailability(check, "d", "a", cart), check);
  assert.equal(reviewedAvailability(null, "d", "a", cart), null);
  assert.equal(reviewedAvailability(check, "d", "b", cart), null);
  assert.equal(reviewedAvailability(check, "b", "a", cart), null);
  assert.equal(reviewedAvailability(check, "d", "a", [{ product_id: "p", qty: 3 }]), null);
  assert.equal(reviewedAvailability(check, "d", "a", [...cart, { product_id: "q", qty: 1 }]), null);
  for (const state of ["blocked", "hidden", "unavailable", "needs_area", "no_coverage", "on_request"] as const) {
    assert.equal(reviewedAvailability({ ...check, items: [{ ...cart[0], state }] }, "d", "a", cart), null);
  }
});


test("the product inquiry finds a region by its folded Arabic name, selecting only unambiguous areas", () => {
  const provinces = [damascus, { id: "h", name: "حمص" }];
  const areas = [
    { id: "m", province_id: "d", name: "المزّة" },
    { id: "a", province_id: "d", name: "الميدان" },
    { id: "b", province_id: "h", name: "باب السباع" }
  ];
  assert.equal(matchingProvinces(provinces, areas, "محافظة دمشق")[0].id, "d");
  assert.equal(matchingProvinces(provinces, areas, "المزه")[0].auto, "m");
  assert.equal(matchingProvinces(provinces, areas, "الم")[0].auto, undefined);
  assert.equal(matchingProvinces(provinces, areas, "").length, 2);
  assert.equal(matchingProvinces(provinces, areas, "درعا").length, 0);
});

test("inquiries preserve per-line delivery windows, tolerate partial failures and stop scheduling after dismissal", async () => {
  const line: CheckLine = {product_id: "sku", qty: 2, state: "on_request", lead_days: 1};
  const result = {province_id: "d", lead_days: 4, transit_hours: 3, items: [line]};
  assert.deepEqual(checkedLine(result, "sku"), {...line, transit_hours: 3});
  assert.equal(checkedLine(result, "another"), null);
  const completed = new Map<string, CheckLine | null>();
  let active = 0, peak = 0;
  const ids = ["1", "2", "3", "4", "5", "6", "7"];
  await checkProvinces(ids, async (id) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (id === "4") throw Error("offline");
    return line;
  }, () => true, (id, value) => completed.set(id, value));
  assert.equal(peak, 3);
  assert.equal(completed.size, ids.length);
  assert.equal(completed.get("4"), null);
  assert.equal(completed.get("6"), line);
  let live = true, started = 0;
  const pending = checkProvinces(ids, async () => { started++; return line; }, () => live, () => assert.fail("stale inquiry"));
  live = false;
  await pending;
  assert.equal(started, 3);
});

test("one product inquiry reads 14 provinces together, with the same validated results as single checks", async () => {
  const ids = Array.from({ length: 14 }, (_, i) => String(i + 1));
  const result = (province_id: string) => ({
    province_id, transit_hours: 5, items: [{ product_id: "sku", qty: 3, state: "immediate" as const }],
  });
  const expected: Record<string, CheckLine | null> = {};
  let oldReads = 0, batches = 0;
  await checkProvinces(ids, async id => { oldReads++; return checkedLine(readCheck(result(id)), "sku"); },
    () => true, (id, line) => { expected[id] = line; });
  let actual = {};
  await readProvinceInquiry([...ids, ids[0]], "sku", 3, async (group, product, qty) => {
    batches++;
    assert.deepEqual(group, ids);
    assert.equal(product, "sku");
    assert.equal(qty, 3);
    return { data: group.map(result).reverse() };
  }, async () => assert.fail("unexpected single read"), () => true, rows => { actual = rows; });
  assert.equal(oldReads, 14);
  assert.equal(batches, 1);
  assert.deepEqual(actual, expected);
});

test("incomplete, stale, duplicated, rejected and mismatched province replies cannot invent availability or fan out", async () => {
  const ids = ["ok", "missing", "dup", "other", "qty", "area"];
  const good = { province_id: "ok", items: [{ product_id: "sku", qty: 2, state: "immediate" }] };
  const duplicate = { ...good, province_id: "dup" };
  const data = [good, duplicate, duplicate, { ...good, province_id: "other", items: [{ ...good.items[0], product_id: "other" }] },
    { ...good, province_id: "qty", items: [{ ...good.items[0], qty: 1 }] }, { ...good, province_id: "area", area_id: "a" }];
  let singles = 0;
  const single = async () => { singles++; return null; };
  const load = (batch: () => Promise<{ data: unknown }>, report: (r: Record<string, CheckLine | null>) => void) =>
    readProvinceInquiry(ids, "sku", 2, batch, single, () => true, report);
  await load(async () => ({ data }), rows => {
    assert.equal(rows.ok?.state, "immediate");
    for (const id of ids.slice(1)) assert.equal(rows[id], null);
  });
  await load(async () => { throw Error("offline"); }, rows => assert.deepEqual(Object.values(rows), ids.map(() => null)));
  let live = true;
  const stale = readProvinceInquiry(ids, "sku", 2, async () => ({ data }), single, () => live, () => assert.fail("stale"));
  live = false;
  await stale;
  assert.equal(singles, 0);
});

test("the inquiry skips empty lists, chunks over 100, and uses the legacy pool only on a missing RPC", async () => {
  const sizes: number[] = [];
  const single = async () => { singles++; return null; };
  let singles = 0;
  const read = (ids: string[]) => readProvinceInquiry(ids, "sku", 2, async group => {
    sizes.push(group.length);
    return { data: [] };
  }, single, () => true, () => {});
  await read([]);
  await read(Array.from({ length: 101 }, (_, i) => String(i)));
  assert.deepEqual(sizes, [100, 1]);
  assert.equal(singles, 0);
  await readProvinceInquiry(["a", "b"], "sku", 2, async () => null, single, () => true, () => {});
  assert.equal(singles, 2);
});
