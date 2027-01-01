import { deliveryValue, advertisedOrder, promiseProblem, matchDelivery } from "../src/live/studio/price.ts";
import type { Quote as OrderQuote } from "../src/live/model.ts";
import test from "node:test";
import { formatDay } from "../src/design/format.ts";
import assert from "node:assert/strict";
import {
  art,
  createDraft,
  inventory,
  keyFor,
  offerSentence,
  packet,
  saveDraft,
  type Template,
  type Quote,
} from "../src/live/studio/model.ts";
import { dealTerms } from "../../../packages/naturecare-ui/src/deals.ts";
import {
  scene,
  formats,
  layouts,
  backgrounds,
  phrases,
  fonts,
  collections,
  direction,
  sets,
} from "../../../packages/naturecare-ui/src/studio/design-art.js";
import type { Catalog, Product } from "../src/live/model.ts";
const template: Template = {
  id: "one",
  revision: 2,
  spec: {
    title: "عناية",
    layout: 0,
    theme: 0,
    font: 0,
    gallery: true,
    product: null,
    category: null,
    photo: null,
    background: null,
    end: null,
    badge: "",
    phrases: [],
  },
};
const product: Product = {
  id: "p",
  name: "كريم",
  price: 60000,
  max_profit: 15000,
  max_order_qty: 10,
  category_id: "care",
  description: "",
  media: [{ kind: "image", url: "https://studio.test/t.png" }],
  free_offer: {
    id: "o",
    kind: "bundle",
    buy_qty: 2,
    get_qty: 1,
    gift_product_id: "p",
    gift_name: "كريم",
    title: "عبوة هدية",
    description: "",
    ends_at: null,
    max_per_order: null,
    remaining: null,
  },
};
const catalog: Catalog = { categories: [], areas: [], provinces: [], products: [product] };
const s = inventory(catalog, [template])[0];
const draft = createDraft(s, { p: 10000 });
const q: Quote = {
  goods: 140000,
  minimum_delivery: 5000,
  included_delivery: 5000,
  free_delivery: false,
  expires: null,
  amount: 145000,
  discount: 0,
  items: ["paid", "free"].map((role) => ({
    product_id: "p",
    name: "كريم",
    image: product.media[0].url,
    qty: role === "free" ? 1 : 2,
    unit_price: role === "free" ? 0 : 70000,
    offer: { id: "o", role, regular_unit_price: role === "free" ? 0 : 70000 },
  })),
};
test("2+1 sends only two paid units, adds the gift once and hides internal amounts", () => {
  assert.deepEqual(packet(draft, s).p_items, [{ product_id: "p", qty: 2, profit: 10000 }]);
  const { a, caption, complete } = art(catalog, s, draft, template, q, "");
  assert.equal(complete, true);
  assert.equal(a.images.length, 3);
  assert.equal(a.price, "145,000 ل.س");
  assert.match(a.note, /شامل التوصيل/);
  assert.match(caption, /145,000 ل.س شامل التوصيل/);
  assert.doesNotMatch(JSON.stringify({ a, caption }), /المزة|دمشق|قبل التوصيل|لا يشمل|بدون أجور/);
  assert.equal(a.previous, "215,000 ل.س");
  assert.match(a.saving, /70,000/);
  assert.doesNotMatch(caption, /10,000|60,000|profit|price/);
  const hidden = art(catalog, s, { ...draft, prices: false }, template, q, "");
  assert.equal(hidden.a.price + hidden.a.previous + hidden.a.saving, "");
  assert.doesNotMatch(hidden.caption, /ل\.س|000/);
  assert.equal(art(catalog, s, draft, template, null, "").complete, false);
  assert.equal(art(catalog, s, draft, template, { ...q, items: q.items.map((x) => ({ ...x, image: null })) }, "").complete, false);
});
test("scope, stale campaign, quantity caps, and an ephemeral signature", () => {
  for (const override of [{ product: "other" }, { category: "different" }, { offer: "stopped" }])
    assert.equal(inventory(catalog, [{ ...template, spec: { ...template.spec, ...override } }]).length, 0);
  assert.equal(packet(draft, s).p_delivery, null);
  assert.equal(packet({ ...draft, delivery: "١٠٬٠٠٠" }, s).p_delivery, 10000);
  assert.doesNotMatch(JSON.stringify(packet(draft, s)), /province|area/);
  assert.throws(() => packet({ ...draft, offer: null }, s));
  assert.throws(() => packet({ ...draft, amounts: ["15001"] }, s));
  const sig = "ليلى ‎+963933123456";
  assert.ok(art(catalog, s, draft, template, q, sig).caption.includes(sig));
  const library = saveDraft({ drafts: [], favorites: [] }, draft);
  assert.doesNotMatch(JSON.stringify([packet(draft, s), library]), /ليلى|963933123456/);
  assert.notEqual(keyFor("first"), keyFor("second"));
  assert.equal(saveDraft(library, draft).drafts.length, 1);
});
test("approved combinations on all three canvases keep text boxes inside the artwork", () => {
  assert.deepEqual(
    formats.map((x) => x.height),
    [1080, 1350, 1920],
  );
  assert.deepEqual([layouts.length, backgrounds.length, fonts.length, new Set(phrases).size], [10, 30, 5, 100]);
  const { a } = art(catalog, s, draft, template, q, "");
  for (const format of formats)
    for (const layout of layouts.keys())
      for (const theme of backgrounds.keys())
        for (const font of fonts.keys()) {
          const layers = scene({ ...a, layout, theme, font }, format.height);
          for (const node of layers)
            if (node.kind === "text")
              assert.ok(node.x >= 0 && node.y >= 0 && node.x + node.w <= 1080 && node.y + node.h <= format.height);
        }
});

test("delivery is paid once, supports Arabic values and a waived rate, and never leaks location or profit", () => {
  for (const bad of ["", "-2", "٤٫٣٢١", "1e3", "٣،٠", "١.٥.٢", "NaN", "10000000000"]) assert.throws(() => deliveryValue(bad));
  assert.equal(deliveryValue("۲۵۰۰٫۵"), 2500.5);
  assert.equal(deliveryValue("0"), 0);
  const free = art(
    catalog,
    s,
    draft,
    template,
    { ...q, amount: q.goods, minimum_delivery: 0, included_delivery: 0, free_delivery: true },
    "توقيع",
  );
  assert.equal(free.a.price, "140,000 ل.س");
  assert.match(free.a.note, /شامل التوصيل/);
  assert.doesNotMatch(free.caption, /قبل أجور|بدون|المزة|دمشق/);
});
test("linked checkout rejects changed totals, expiry, missing gifts or a different offer even with the same total", () => {
  const items = packet(draft, s).p_items;
  const ad = advertisedOrder("إعلان", items, q);
  const receipt = { ...q, total: q.amount, delivery_fee: 5000, items_total: q.goods } as unknown as OrderQuote;
  assert.equal(promiseProblem(ad, receipt), "");
  assert.ok(promiseProblem({ ...ad, expires: "2020-03-01" }, receipt));
  assert.ok(promiseProblem(ad, { ...receipt, items: receipt.items.slice(0, 1) }));
  assert.ok(promiseProblem(ad, { ...receipt, items: receipt.items.map((x) => ({ ...x, offer: null })) }));
  assert.ok(promiseProblem(ad, { ...receipt, total: receipt.total + 1 }));
  assert.equal(
    matchDelivery(ad, { ...receipt, total: receipt.total + 1 }, items, () => 15000),
    null,
  );
  const high = { ...receipt, total: 150000, delivery_fee: 10000 };
  const adjustment = matchDelivery(ad, high, items, () => 15000);
  assert.equal(adjustment?.after, 7500);
  assert.equal(items[0].profit, 10000);
  assert.equal(adjustment?.items[0].profit, 7500);
  assert.equal(
    matchDelivery(ad, { ...high, delivery_fee: 30000, total: 170000 }, items, () => 15000),
    null,
  );
  assert.equal(
    matchDelivery(ad, { ...high, delivery_mode: "door" }, items, () => 15000),
    null,
  );
  assert.equal(
    matchDelivery(ad, { ...high, fulfillment: "shipping" }, items, () => 15000),
    null,
  );
  assert.equal(
    matchDelivery(ad, { ...high, delivery_fee: 0, total: 140000 }, items, () => 11000),
    null,
  );
  assert.equal(matchDelivery(ad, { ...high, delivery_fee: 0, total: 140000 }, items, () => 15000)?.after, 12500);
});

test("an ad's badge says the offer itself: the gift by name, the multibuy's terms, the discount's size", () => {
  const base = { ...product, free_offer: null };
  const badge = (patch: Partial<Product>) =>
    inventory({ ...catalog, products: [{ ...base, ...patch } as Product] }, [template])[0]?.badge;
  assert.equal(badge({ free_offer: { ...product.free_offer!, kind: "gift", gift_name: "ماء الورد" } }), "معه هدية: ماء الورد");
  // A badge stays a short tag: a long gift name leaves it to the ad's own words.
  assert.equal(
    badge({ free_offer: { ...product.free_offer!, kind: "gift", gift_name: "كريم الترطيب العميق بزبدة الشيا" } }),
    "معه هدية",
  );
  assert.equal(
    badge({
      deal_offer: {
        id: "d",
        kind: "multibuy",
        title: "الثالثة بنصف السعر",
        description: "",
        buy_qty: 2,
        get_qty: 1,
        discount_value: 50,
        ends_at: null,
        max_per_order: null,
        remaining: null,
      },
    } as never),
    "⁦2+1⁩ بنصف السعر",
  );
  assert.equal(
    badge({
      offer: {
        id: "n",
        kind: "discount",
        title: "خصم",
        description: "",
        discount_type: "percent",
        discount_value: 20,
        ends_at: null,
        max_per_order: null,
        remaining: null,
      },
      regular_price: 75000,
    } as never),
    "خصم 20%",
  );
});

test("a shared product card explains its offer in a sentence her customer understands", () => {
  const base = { ...product, free_offer: null } as Product;
  assert.equal(offerSentence(product), "اشترِ قطعتين وخذ الثالثة مجاناً");
  assert.equal(
    offerSentence({
      ...base,
      deal_offer: { id: "d", kind: "multibuy", title: "نصف", buy_qty: 2, get_qty: 1, discount_value: 50 },
    } as never),
    dealTerms({
      id: "d",
      title: "نصف",
      description: "",
      buy_qty: 2,
      get_qty: 1,
      discount_value: 50,
      ends_at: null,
      max_per_order: null,
      remaining: null,
    }),
  );
  assert.equal(
    offerSentence({
      ...base,
      offer: {
        id: "n",
        kind: "discount",
        title: "خصم",
        description: "",
        discount_type: "percent",
        discount_value: 20,
        ends_at: null,
        max_per_order: null,
        remaining: null,
      },
    } as never),
    "خصم 20% على هذا المنتج",
  );
  assert.equal(offerSentence(base), "");
  // An offer with an end says it, so a customer who reads the card later knows it may be over.
  // The hour is given: a test that read the real one would fail on the day its offer ends.
  const ends = "2026-12-31T20:00:00Z", end = Date.parse(ends), dated = { ...product, free_offer: { ...product.free_offer!, ends_at: ends } };
  assert.equal(offerSentence(dated, end - 1), `اشترِ قطعتين وخذ الثالثة مجاناً · حتى ${formatDay(ends)}`);
  assert.equal(offerSentence(dated, end), "", "an offer that has ended is not shared");
  assert.equal(offerSentence(dated, end + 864e5), "");
});

test("the category library handles every format, local logo and curated background without clipping", () => {
  assert.equal(new Set(collections.map(([name]) => name)).size, 13);
  const logo = "blob:local-only";
  for (const [category, plate, headline] of collections) {
    const plan = direction(category);
    assert.equal(plan.plate, plate);
    assert.equal(plan.titles[0], headline);
    for (const kind of ["product", "offer", "bundle", "gift"] as const)
      for (const { height } of formats)
        for (const [i] of sets.entries()) {
          const { a } = art(catalog, s, draft, template, q, "نور", logo);
          const images = a.images.slice(0, kind === "gift" || kind === "bundle" ? 2 : 1);
          const layers = scene(
            {
              ...a,
              images,
              headline,
              detail: "اسم طويل للتأكد من الالتفاف إلى سطرين دون تداخل مع العبوة",
              direction: { ...direction(category, kind), plate: i },
            },
            height,
          );
          assert.equal(layers.filter((x) => x.kind === "image" && x.src === logo).length, 1);
          for (const x of layers)
            if (x.kind === "text" || (x.kind === "image" && x.src !== "plate")) {
              assert.ok(
                x.x >= 0 && x.y >= 0 && x.x + x.w <= 1080 && x.y + x.h <= height,
                JSON.stringify({ category, kind, height, i, x }),
              );
            }
        }
  }
  assert.equal(direction("تصنيف جديد").plate, 0);
  assert.equal(direction("المكملات الغذائية").plate, direction("المكمّلات الغذائية").plate);
});

test("cutouts, fallback frames and the free gift follow approved quote lines, never the cached gallery", () => {
  const t: Template = { ...template, spec: { ...template.spec, collection: "library" } };
  const p: Product = {
    ...product,
    media: [{ ...product.media[0], gallery: "https://example.org/preview.webp" }],
    free_offer: { ...product.free_offer!, kind: "gift", buy_qty: 1, gift_product_id: "other", gift_name: "ماء الورد" },
  };
  const c = { ...catalog, products: [p], categories: [{ id: "care", name: "العناية بالجسم" }] };
  const item = inventory(c, [t])[0];
  assert.equal(item.kind, "هدايا");
  assert.equal(item.pictures[0], p.media[0].gallery);
  const current = createDraft(item, {});
  const signed = art(
    c,
    item,
    current,
    t,
    {
      ...q,
      items: [
        { ...q.items[1], product_id: "other", name: "ماء الورد", image: "https://example.org/gift.webp", cutout: false },
        { ...q.items[0], image: "https://example.org/ready.webp", cutout: true, qty: 1 },
      ],
    },
    "نور",
    "blob:logo",
  );
  assert.equal(signed.a.direction?.plate, 6);
  assert.deepEqual(signed.a.images, ["https://example.org/ready.webp", "https://example.org/gift.webp"]);
  assert.deepEqual(signed.a.framed, [false, true]);
  assert.match(signed.caption, /ماء الورد/);
  assert.doesNotMatch(signed.caption, /blob:/);
  assert.doesNotMatch(JSON.stringify([packet(current, item), saveDraft({ drafts: [], favorites: [] }, current)]), /نور|blob:|logo/);
  assert.equal(packet(current, item).p_items.length, 1);
  assert.equal(packet(current, item).p_items[0].qty, 1);
  assert.equal(art(c, item, { ...current, plate: 2 }, { ...t, spec: { ...t.spec, gallery: false } }, null, "").a.direction?.plate, 6);
});
test("a combo gets its own layout, matches each product and never creates a deal", () => {
  const t: Template = { ...template, spec: { ...template.spec, collection: "library" } };
  const products = [
    { ...product, free_offer: null },
    { ...product, id: "other", category_id: "other", free_offer: null },
  ];
  const c = {
    ...catalog,
    products,
    combos: [
      {
        id: "pair",
        title: "مجموعة",
        price: 80000,
        regular_price: 120000,
        parts: products.map((p) => ({ name: p.name, qty: 1, price: 40000, regular_price: 60000, product_id: p.id })),
      },
    ],
  };
  const found = inventory(c, [t]).find((x) => x.kind === "باقات")!;
  assert.equal(found.campaign, "bundle");
  assert.equal(art(c, found, createDraft(found, {}), t, null, "").a.direction?.plate, 5);
  assert.equal(
    inventory(c, [{ ...t, spec: { ...t.spec, category: "care" } }]).some((x) => x.kind === "باقات"),
    false,
  );
});
