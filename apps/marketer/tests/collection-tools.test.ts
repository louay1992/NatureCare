import { test } from "node:test";
import assert from "node:assert/strict";
import type { CheckLine } from "../src/live/storefront/availability.ts";
import type { Catalog, Item, Product } from "../src/live/model.ts";
import { availability, choices, comparison, pairFor, type Labels } from "../src/live/collection/choices.ts";
import { confirmedAvailability, messageSearch, parseLine, prepareMessage, readMessage, type Draft } from "../src/live/collection/messageOrder.ts";
import { inStock, priceScale, rangePrices, readBound } from "../src/live/collection/priceScale.ts";

const now = Date.parse("2026-12-27T09:00:00Z");
const base: Product = {
  id: "oil", name: "زيت الأرغان المغربي النقي", price: 100, max_profit: 30, category_id: "hair",
  max_order_qty: 8, description: "", media: [], popular_rank: 1,
};
const sunscreen = { ...base, id: "sun", category_id: "body", name: "واقي الشمس SPF 50", price: 150, popular_rank: 2 };
const family: Product = { ...base, id: "family", name: "شامبو الصبغة ظرف واحد", popular_rank: 3,
  family: { id: "dye", option_name: "اللون", name: "شامبو الصبغة ظرف واحد" },
  options: [
    { ...base, id: "black", option_value: "أسود", price: 12 },
    { ...base, id: "brown", option_value: "بني", price: 14 },
    { ...base, id: "red", option_value: "أحمر", available: false },
    { ...base, id: "gold", option_value: "أشقر" },
  ],
};
const catalog: Catalog = { categories: [], products: [sunscreen, family, base], areas: [], provinces: [] };
const labels: Labels = { products: { gold: { state: "available", visibility: "hide" } }, multi_provinces: [] };
const index = choices(catalog, labels);
const match = messageSearch(index);
const draft: Draft = {
  index, labels, cart: [], profits: { oil: 15, sun: 0, brown: 3, black: 2, red: 1 }, edits: new Map(), hidden: false, now,
};
const free: NonNullable<Product["free_offer"]> = {
  id: "bundle", kind: "bundle", title: "2+1", description: "", buy_qty: 2, get_qty: 1, remaining: null,
  max_per_order: 2, ends_at: null, gift_name: base.name, gift_product_id: base.id,
};

test("comparison respects ranked, filtered and detail entry, a distinct option and hidden items", () => {
  assert.equal(index.has("family"), false);
  assert.equal(index.has("gold"), false);
  assert.equal(index.get("brown")?.name, "شامبو الصبغة ظرف واحد · بني");
  assert.deepEqual(pairFor(catalog, index, draft.profits, labels, now), ["oil", "sun"]);
  assert.deepEqual(pairFor(catalog, index, draft.profits, labels, now, undefined, [family, sunscreen]), ["black", "sun"]);
  assert.deepEqual(pairFor(catalog, index, draft.profits, labels, now, index.get("brown")), ["brown", "oil"]);
  assert.equal(match("#gold").length, 0);
});

test("customer quote counts only paid pieces for same-product gifts, respecting caps, expiry and limits", () => {
  const oil = { ...base, free_offer: free };
  assert.deepEqual(comparison(oil, 3, 10, now), {
    paid: 2, units: 3, benefit: "2 مدفوعة + 1 هدية", profit: 20, total: 220,
  });
  assert.equal(comparison(oil, 9, 0, now).paid, 7);
  assert.equal(comparison({ ...oil, max_order_qty: 1 }, 3, 20, now).total, undefined);
  assert.equal(comparison({ ...oil, free_offer: { ...free, ends_at: "2026-12-26T00:00:00Z" } }, 3, 0, now).total, 300);
  const gift = { ...free, kind: "gift" as const, gift_product_id: "sun", gift_name: sunscreen.name };
  assert.equal(comparison({ ...base, free_offer: gift }, 3, 10, now).total, 330);
  assert.equal(comparison(oil, 1, undefined, now).total, undefined);
  assert.equal(comparison(oil, 1, 0, now).total, 100);
});

test("the same half-price and team rounding rules power comparisons and the order preview", () => {
  const deal: Product = { ...base, deal_offer: { kind: "multibuy", id: "m", title: "2+1 نصف", description: "",
    buy_qty: 2, get_qty: 1, discount_value: 50, ends_at: null, max_per_order: null, remaining: null, team_price: 51 } };
  const three = comparison(deal, 3, 15, now);
  assert.equal(three.total, 296);
  const d = { ...draft, index: new Map(index).set("oil", deal) };
  const preview = prepareMessage(d, readMessage("٢ زيت الأرغان، #oil", match, []));
  assert.equal(preview.total, three.total);
  assert.deepEqual(preview.details.map(x => x.fee), [230, 66]);
});

test("Arabic quantities, dialect, trailing counts, SPF and actual shade names are distinct", () => {
  const rows = readMessage("بدي ٢ زيت الأَرْغَان و۱ واقي الشمس SPF 50؛ حبتين شامبو الصبغة بلون أسود\n#brown ×٣", match, []);
  assert.deepEqual(rows.map(x => [x.id, x.qty]), [["oil", 2], ["sun", 1], ["black", 2], ["brown", 3]]);
  assert.equal(parseLine("واقي الشمس SPF 50", match).qty, 1);
  assert.equal(parseLine("زيت الأرغان ٣ قطع", match).qty, 3);
  assert.equal(parseLine("شامبو الصبغة", match).id, undefined);
  assert.equal(parseLine("شامبو الصبغة أشقر", match).id, undefined);
  assert.equal(parseLine("الأرغان", match).id, undefined);
  assert.equal(parseLine("٠٩١٢٣٤٥٦٧٨", match).id, undefined);
});

test("manual choices stay with their own original lines when editing a repeated family name", () => {
  const text = "شامبو الصبغة\nشامبو الصبغة";
  const old = readMessage(text, match, []).map((r, i) => ({ ...r, id: i ? "brown" : "black", qty: i + 1 }));
  const rows = readMessage(text + "\n٣ زيت الأرغان", match, old);
  assert.deepEqual(rows.map(r => [r.id, r.qty]), [["black", 1], ["brown", 2], ["oil", 3]]);
  assert.equal(prepareMessage(draft, rows).total, 393);
  assert.equal(readMessage("شامبو الصبغة أحمر", match, old)[0].id, "red");
});

test("a missing selection, invalid quantity, blocked option or stale id holds the entire batch", () => {
  for (const invalid of ["٠ زيت الأرغان", "-٢ زيت الأرغان", "١٫٥ زيت الأرغان", "شامبو الصبغة", "#red", "#gold", "#stale"]) {
    const proposal = prepareMessage(draft, readMessage("#sun\n" + invalid, match, []));
    assert.equal(proposal.ready, false, invalid);
    assert.equal(proposal.lines, draft.cart);
    assert.deepEqual(proposal.changed, []);
    assert.equal(proposal.total, undefined);
  }
  assert.ok(availability(base, { ...labels, products: { oil: { state: "out", mode: "manual", on_request: true } } }).problem);
  assert.ok(availability(base, undefined, { state: "no_coverage", qty: 1, product_id: "oil" }).problem);
  assert.equal(availability(base, { ...labels, products: { oil: { state: "out", on_request: true } } }).problem, undefined);
  assert.equal(prepareMessage(draft, []).ready, false);
});

test("merging a duplicate keeps the existing price and removal of an offer, dropping outdated consent", () => {
  const cart: Item[] = [{ product_id: "oil", qty: 2, profit: 7, offer: false,
    wait: { province_id: "d", area_id: null, qty: 2 } }];
  const d = { ...draft, cart, index: new Map(index).set("oil", { ...base, free_offer: free }) };
  const proposal = prepareMessage(d, readMessage("٢ زيت الأرغان\n#oil", match, []));
  assert.deepEqual(proposal.lines, [{ product_id: "oil", qty: 5, profit: 7, offer: false }]);
  assert.equal(proposal.details[0].note, undefined);
  assert.equal(proposal.units, 3);
  assert.equal(proposal.total, 535);
  assert.equal(cart[0].wait?.qty, 2);
  assert.equal(prepareMessage(d, readMessage("٦ زيت الأرغان\n#oil", match, [])).ready, false);
});

test("an unsaved price needs explicit input even for no profit and remains local to this order", () => {
  const rows = readMessage("٢ زيت الأرغان", match, []);
  const d = { ...draft, profits: {} };
  assert.ok(prepareMessage(d, rows).details[0].ask);
  const edits = new Map([["oil", 0]]);
  assert.equal(prepareMessage({ ...d, edits }, rows).total, 200);
  assert.equal(prepareMessage({ ...d, edits, hidden: true }, rows).ready, false);
  edits.set("oil", 30.01);
  assert.equal(prepareMessage({ ...d, edits }, rows).ready, false);
  assert.deepEqual(d.profits, {});
});


test("the final availability decision rejects a stale, incomplete, refused or changed confirmation", () => {
  const sold = [{ product_id: "oil", qty: 3, profit: 10 }];
  const item = { product_id: "oil", qty: 3, state: "immediate" as const };
  const reviewed = { province_id: "pr", area_id: "ar", items: [item] };
  const check = (now: Parameters<typeof confirmedAvailability>[4]) => confirmedAvailability("pr", "ar", sold, reviewed, now);
  assert.equal(check(reviewed), true);
  assert.equal(check(null), false);
  assert.equal(check("offline"), false);
  assert.equal(check("legacy"), false);
  assert.equal(check({ ...reviewed, area_id: "other" }), false);
  assert.equal(check({ ...reviewed, province_id: "other" }), false);
  assert.equal(check({ ...reviewed, items: [] }), false);
  assert.equal(check({ ...reviewed, items: [{ ...item, qty: 4 }] }), false);
  assert.equal(check({ ...reviewed, items: [{ ...item, state: "on_request" }] }), false);
  const refused = { ...reviewed, items: [{ ...item, state: "blocked" as const }] };
  assert.equal(confirmedAvailability("pr", "ar", sold, refused, refused), false);
  const uncovered = { ...reviewed, items: [{ ...item, state: "no_coverage" as const }] };
  assert.equal(confirmedAvailability("pr", "ar", sold, uncovered, uncovered), false);
  assert.equal(confirmedAvailability("pr", "ar", sold, null, "legacy"), true);
  assert.equal(confirmedAvailability("", "", sold, null, null), true);
});

test("the price histogram and both slider ends use the same graduated scale", () => {
  const scale = priceScale([1500, 1700, 5000, 250000]);
  assert.equal(scale.position(2500), .4);
  assert.equal(scale.position(5000), .8);
  assert.equal(scale.value(1), 250000);
  assert.equal(priceScale([300000]).ceiling, 500000);
  for (const n of [0, 1500, 1700, 2500, 5000, 7500, 10000, 15000, 100000, 250000])
    assert.equal(scale.value(scale.position(n)), n);
  const bars = scale.bins([0, 249, 250, 5000, 250000]);
  assert.deepEqual([bars.length, bars[0], bars[1], bars[20], bars[24]], [25, 2, 1, 1, 1]);
});

test("grouped Arabic prices retain precision and unknown profits have no customer price", () => {
  assert.equal(readBound("١٬٥٠٠٫٥٠"), 1500.5);
  assert.equal(readBound("۲,۰۰۰"), 2000);
  assert.equal(readBound(""), undefined);
  for (const invalid of ["١٢٫٣٤٥", "1,23", "-1", "abc"]) assert.throws(() => readBound(invalid));
  assert.deepEqual(rangePrices([base, sunscreen], { oil: 0 }, "customer", now), [100]);
  assert.deepEqual(rangePrices([base, sunscreen], { oil: 15 }, "piece", now), [100, 150]);
});

test("immediate stock and province filters honour actual options, including hidden and sold-out variants", () => {
  const live: Labels = { ...labels, products: { ...labels.products, oil: { state: "out", on_request: true },
    sun: { state: "available" }, red: { state: "available" }, brown: { state: "available", blocked: true } } };
  assert.deepEqual(inStock(catalog.products, true, null, live), [sunscreen]);
  const region = (id: string) => ({ province_id: "pr", province_name: "دمشق", products: { [id]: { scope: "all" as const } } });
  assert.deepEqual(inStock(catalog.products, false, region("gold"), live), []);
  assert.deepEqual(inStock(catalog.products, false, region("red"), live), []);
  assert.deepEqual(inStock(catalog.products, false, region("black"), live), [family]);
  assert.equal(inStock(catalog.products, false, null, live), catalog.products);
});

test("a fresh supply estimate does not trap a message order, but changed wait terms still require review", () => {
  const sold = [{ product_id: "oil", qty: 3, profit: 10 }];
  const first: CheckLine = { product_id: "oil", qty: 3, state: "on_request", short: 1, eta: "2026-12-29T09:00:00Z" };
  const reviewed = (line: CheckLine) => ({ province_id: "pr", area_id: "ar", items: [line] });
  const compare = (terms: Partial<CheckLine>, change: Partial<CheckLine>) => {
    const item = { ...first, ...terms };
    return confirmedAvailability("pr", "ar", sold, reviewed(item),
      reviewed({ ...item, eta: "2026-12-29T09:00:02Z", ...change }));
  };
  const direct = { route: "direct_main", eta_basis: "direct", direct_hours: 24 } as const;
  const supply = { route: "shipping", eta_basis: "lead", lead_days: 2 } as const;
  const transit = { route: "shipping", in_transit: true, eta_basis: "transit", transit_hours: 4 } as const;
  for (const terms of [direct, supply, transit]) {
    assert.equal(compare(terms, {}), true);
    assert.equal(compare(terms, { short: 2 }), false);
  }
  assert.equal(compare(direct, { direct_hours: 48 }), false);
  assert.equal(compare(supply, { lead_days: 3 }), false);
  assert.equal(compare(transit, { transit_hours: 8 }), false);
  assert.equal(compare(supply, transit), false);
  assert.equal(compare({}, {}), false);
});
