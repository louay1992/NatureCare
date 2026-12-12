import test from "node:test";
import assert from "node:assert/strict";
import { art, createDraft, inventory, keyFor, packet, saveDraft, type Template, type Quote } from "../src/live/studio/model.ts";
import { scene, formats, layouts, backgrounds, phrases, fonts } from "../../../packages/naturecare-ui/src/studio/design-art.js";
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
const draft = createDraft(s, { p: 10000 }, "pr", "ar");
const q: Quote = {
  province: "دمشق",
  area: "المزة",
  expires: null,
  amount: 140000,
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
  assert.equal(a.price, "140,000 ل.س");
  assert.equal(a.previous, "210,000 ل.س");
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
  assert.throws(() => packet({ ...draft, area: "" }, s));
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
            if (node.kind === "text") assert.ok(node.x >= 0 && node.y >= 0 && node.x + node.w <= 1080 && node.y + node.h <= format.height);
        }
});
