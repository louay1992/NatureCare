// The private sale reads a small category index first. Preserve the existing
// full-order catalog for editing orders and include pack context in each page.
const assert = require("node:assert/strict");

function saleFixture(endpoint, body, catalog, offers = {}) {
  const category = item => item.category?.trim() || "دون تصنيف";
  const withBoxes = rows => {
    const ids = new Set(rows.map(item => item.pack?.box_id).filter(Boolean));
    return catalog.filter(item => ids.has(item.id));
  };
  if (endpoint.endsWith("captain_sale_directory")) {
    assert.ok(Array.isArray(body.p_cart));
    const restored = catalog.filter(item => body.p_cart.includes(item.id) || item.id === offers.daily_deals?.live?.product_id);
    return {
      schema: 1, products: restored,
      categories: [...new Set(catalog.map(category))].map(name => {
        const rows = catalog.filter(item => category(item) === name);
        return { name, total: rows.length, available: rows.filter(item => item.available > 0).length };
      }),
      basket_offers: [], order_offers: [], daily_deals: [], ...offers,
    };
  }
  assert.ok(endpoint.endsWith("captain_sale_selection"));
  const { p_filter: f, p_offset: offset, p_limit: limit } = body;
  assert.ok(f.category || f.search || f.ids?.length || f.barcode, "never request the unfiltered catalog");
  assert.ok(offset >= 0 && limit > 0 && limit <= 32);
  const rows = catalog.filter(item =>
    (!f.category || category(item) === f.category) && (!f.available || item.available > 0) &&
    (!f.ids || f.ids.includes(item.id)) && (!f.barcode || f.barcode === item.barcode) &&
    (!f.search || [item.name, item.barcode].some(v => v?.toLowerCase().includes(f.search))),
  );
  const products = rows.slice(offset, offset + limit);
  return { schema: 1, products, boxes: withBoxes(products), total: rows.length };
}

async function openCategory(page, category) {
  // Inside a category its others stand over the list; the way back leads to all of them.
  const back = page.getByRole("button", { name: "عد إلى التصنيفات", exact: true });
  if (await back.isVisible()) await back.click();
  await page.getByTestId("sale-directory").getByRole("button", { name: category, exact: true }).click();
}

async function addToSale(page, catalog, ids, delay) {
  for (const id of ids) {
    const product = page.getByTestId("sale-product-" + id);
    if (!await product.isVisible()) await openCategory(page, catalog.find(item => item.id === id).category);
    await product.click();
    await page.waitForTimeout(delay);
  }
}

module.exports = { saleFixture, openCategory, addToSale };
