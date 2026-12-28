// Product options (docs/product-options.ar.md, phase 3; server 20261207030000), against synthetic server answers only.
// On top of the products entry's fixture (review-products-home.cjs) three products become families, as commerce_catalog
// sends them: the card is the first product's document named after the family, with `family` and `options` (each a whole
// product with its own id, pictures and stock, `option_value`, `option_swatch` and `available`). One price for all.
//   h16 «أحمر الشفاه المرطّب»: six colours (circles), «توتي» out of stock.
//   h12 «تونر ماء الورد»: three sizes (chips), «500 مل» out of stock.
//   h9  «مقشر القهوة للجسم»: two textures, both out of stock (the page says so and sells nothing).
// The walk: the entry's cards («6 خيارات» and the colours) → the catalogue list → the colour page (the ring glides, the
// picture crossfades, the dimmed colour says why and cannot be chosen) → the cart line «العنوان · القيمة» → the size page
// (chips) → the quick sheet from a card → the family out of stock → the cart.
//   REVIEW_OPTIONS=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: VIEWPORT_WIDTH/HEIGHT, DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const img = (name) => `https://img.test/options/${name}.svg`;
/** A plain drawn pack in the option's colour, with Latin print (the picture never depends on the machine's fonts). */
function pack(kind, print, body, cap) {
  const shapes = {
    tube: `<rect x="250" y="90" width="100" height="150" rx="14" fill="${body}"/><rect x="225" y="230" width="150" height="430" rx="18" fill="${cap}"/>`,
    bottle: `<rect x="274" y="70" width="52" height="70" rx="10" fill="${cap}"/><path d="M205 200 q0 -60 95 -60 q95 0 95 60 v470 q0 40 -40 40 h-110 q-40 0 -40 -40z" fill="${body}"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800"><rect width="600" height="800" fill="#ffffff"/>${shapes[kind]}`
    + `<rect x="220" y="380" width="160" height="130" rx="12" fill="#fffaf0" opacity="0.92"/><text x="300" y="445" font-size="28" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#1d3b29">${print}</text>`
    + `<text x="300" y="482" font-size="18" font-family="sans-serif" text-anchor="middle" fill="#6b5b2e">NatureCare</text></svg>`;
}

const colours = [
  { id: "h16", value: "وردي", swatch: "#E58FA6", art: "lip-rose" },
  { id: "lip-coral", value: "مرجاني", swatch: "#E86F5A", art: "lip-coral" },
  { id: "lip-berry", value: "توتي", swatch: "#8C2F55", art: "lip-berry", out: true },
  { id: "lip-nude", value: "نيود", swatch: "#C9A086", art: "lip-nude" },
  { id: "lip-cherry", value: "كرزي", swatch: "#B3263A", art: "lip-cherry" },
  { id: "lip-violet", value: "بنفسجي", swatch: "#7A4B8F", art: "lip-violet" },
];
const sizes = [
  { id: "h12", value: "100 مل", art: "rose-100" },
  { id: "rose-250", value: "250 مل", art: "rose-250" },
  { id: "rose-500", value: "500 مل", art: "rose-500", out: true },
];
const art = {
  ...Object.fromEntries(colours.map((c) => [c.art, pack("tube", "LIP", "#2f2a26", c.swatch)])),
  "rose-100": pack("bottle", "ROSE 100", "#f3b8c4", "#2f6b45"), "rose-250": pack("bottle", "ROSE 250", "#eda0b0", "#2f6b45"),
  "rose-500": pack("bottle", "ROSE 500", "#e48a9e", "#2f6b45"),
};

function createOptionsFixture(catalog) {
  const home = require("./review-products-home.cjs").createProductsHomeFixture(catalog);
  const products = home.full.products;
  /** The card: the root's document named after the family; each option a whole product with the composed name. */
  const familyOf = (rootId, familyId, title, optionName, list, picture) => {
    const index = products.findIndex((p) => p.id === rootId);
    const root = products[index];
    const options = list.map((o) => ({
      ...root, id: o.id, name: `${title} · ${o.value}`, popular_rank: null, fresh: false,
      media: picture && o.art ? [{ kind: "image", url: img(o.art), width: 600, height: 800 }] : [],
      option_value: o.value, option_swatch: o.swatch ?? null, available: !o.out,
    }));
    products[index] = { ...root, name: title, media: options[0].media, family: { id: familyId, name: title, option_name: optionName }, options };
  };
  familyOf("h16", "fam-lip", "أحمر الشفاه المرطّب", "اللون", colours, true);
  familyOf("h12", "fam-rose", "تونر ماء الورد", "الحجم", sizes, true);
  familyOf("h9", "fam-scrub", "مقشر القهوة للجسم", "الملمس", [{ id: "h9", value: "ناعم", out: true }, { id: "scrub-coarse", value: "خشن", out: true }], false);
  // The colours lead «وصل حديثاً» and the grid; the sizes lead «الأكثر طلباً» (they trade places with h1).
  const lip = products.findIndex((p) => p.id === "h16");
  products.unshift({ ...products.splice(lip, 1)[0], fresh: true });
  const h1 = products.find((p) => p.id === "h1"), rose = products.find((p) => p.id === "h12");
  [h1.popular_rank, rose.popular_rank] = [rose.popular_rank, h1.popular_rank];
  return {
    ...home,
    async images(page) {
      await home.images(page);
      await page.route("https://img.test/options/**", (route) => {
        const name = route.request().url().split("/").pop().replace(/\.svg$/, "");
        return art[name] ? route.fulfill({ body: art[name], contentType: "image/svg+xml" }) : route.fulfill({ status: 404, body: "" });
      });
    },
  };
}

async function runOptionsReview({ page, shot, out }) {
  const reduced = process.env.REDUCED_MOTION === "1";
  const night = process.env.DESIGN_THEME === "night";
  const larger = process.env.DESIGN_TEXT_SIZE === "larger";
  const viewport = page.viewportSize() ?? { width: 390, height: 800 };
  const tag = [`${viewport.width}x${viewport.height}`, night ? "night" : "", larger ? "larger" : "", reduced ? "still" : ""].filter(Boolean).join("-");
  const name = (n) => `options-${tag}-${n}`;
  const report = { scope: "React Native Web export, synthetic server answers", viewport, theme: night ? "night" : "nature", textSize: larger ? "larger" : "default",
    reducedMotion: reduced, checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("options:", check); };
  const button = (label) => page.getByRole("button", { name: label, exact: true });
  const heading = (label) => page.getByRole("heading", { name: label, exact: true });
  const testId = (id) => page.getByTestId(id);
  const visible = (locator) => locator.filter({ visible: true }).first();
  const text = (value) => visible(page.getByText(value, { exact: true }));
  const radio = (label) => visible(page.getByRole("radio", { name: label, exact: true }));

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await heading("أهلاً ليلى").waitFor();
  if (night || larger) {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (night) await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (larger) await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await heading("مظهر التطبيق").waitFor({ state: "hidden" });
  }
  const settle = async () => {
    const intro = testId("portal-intro");
    if (await intro.count()) { await intro.getByRole("button", { name: "لاحقاً", exact: true }).click(); await intro.waitFor({ state: "detached" }); }
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
  };

  // 1. The entry: a family's card says «6 خيارات» with its first colours; a size family says «3 خيارات» alone.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("rail-new")).waitFor();
  await settle();
  const lipCard = visible(page.locator('[data-testid="rail-new"] [data-testid="shop-card-h16"]'));
  await lipCard.scrollIntoViewIfNeeded();
  await lipCard.getByText("6 خيارات", { exact: true }).waitFor();
  assert.equal(await lipCard.getByTestId("family-h16").getAttribute("aria-label"), "6 خيارات");
  await lipCard.getByText(/^\u2066?\+2\u2069?$/).waitFor();
  await page.waitForTimeout(300);
  await shot(name("01-entry-cards"));
  const roseCard = visible(page.locator('[data-testid="rail-popular"] [data-testid="shop-card-h12"]'));
  await roseCard.scrollIntoViewIfNeeded();
  await roseCard.getByText("3 خيارات", { exact: true }).waitFor();
  assert.equal(await roseCard.getByText(/^\+\d/).count(), 0, "a size family has no colours to show");
  await page.waitForTimeout(300);
  await shot(name("02-entry-sizes"));
  mark("a family's card names how many options it has and shows its first four colours with «+2»; a size family shows the count alone");

  // 2. «عرض الكل»: the catalogue's list rows keep the family line under the name and stay one line taller at most.
  await visible(testId("see-all-new")).click();
  await visible(testId("catalogue-sort")).waitFor();
  await visible(button("عرض القائمة")).click();
  await page.waitForTimeout(400);
  await visible(testId("family-h16")).scrollIntoViewIfNeeded();
  await shot(name("03-catalogue-list"));
  await visible(button("عرض الشبكة")).click();
  await page.waitForTimeout(300);
  await visible(testId("family-h16")).scrollIntoViewIfNeeded();
  await shot(name("03b-catalogue-grid"));
  // The search finds a family by an option's value.
  await visible(page.getByRole("textbox", { name: "بحث", exact: true })).fill("مرجاني");
  await page.waitForTimeout(500);
  await visible(testId("family-h16")).waitFor();
  assert.equal(await page.locator('[data-testid="family-h12"]').filter({ visible: true }).count(), 0, "only the family with «مرجاني»");
  mark("the catalogue's grid and list rows carry the family line, and its search finds a family by an option's value («مرجاني»)");
  await visible(page.getByRole("textbox", { name: "بحث", exact: true })).fill("");
  await button("رجوع").first().click();

  // 3. The colour page: circles, the first in stock chosen, the dimmed colour with its reason; choosing glides the ring
  //    and crossfades the picture; the dimmed colour cannot be chosen.
  await visible(testId("rail-new")).waitFor();
  await visible(page.locator('[data-testid="rail-new"] [data-testid="shop-card-h16"]').getByRole("button").first()).click();
  await visible(testId("product-options")).waitFor();
  await heading("أحمر الشفاه المرطّب").first().waitFor();
  assert.equal(await visible(testId("product-options-chosen")).textContent(), "وردي");
  await text("نفد حالياً: توتي").waitFor();
  const berry = radio("توتي، نفد من المخزون");
  assert.equal(await berry.getAttribute("aria-disabled"), "true", "the colour out of stock cannot be chosen");
  await visible(testId("product-options")).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(name("04-colour-page"));
  await radio("مرجاني").click();
  if (!reduced) { await page.waitForTimeout(90); await shot(name("05-colour-gliding")); }
  await page.waitForTimeout(400);
  assert.equal(await visible(testId("product-options-chosen")).textContent(), "مرجاني");
  assert.equal(await radio("مرجاني").getAttribute("aria-checked"), "true");
  await page.locator('img[src*="lip-coral"]').first().waitFor({ state: "attached" });
  await shot(name("06-colour-chosen"));
  await berry.click({ force: true }).catch(() => {});
  await page.waitForTimeout(200);
  assert.equal(await visible(testId("product-options-chosen")).textContent(), "مرجاني", "pressing the dimmed colour changes nothing");
  mark("the colour page opens on the first colour in stock; choosing another glides the ring and crossfades its picture; the colour out of stock stays in its place, dimmed and struck, says «نفد حالياً: توتي» and cannot be chosen");

  // 4. Into the cart as the option: the line reads «العنوان · القيمة».
  await visible(page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" })).fill("2000");
  await visible(button("أضيفي إلى السلة")).click();
  await visible(button("أُضيف إلى السلة")).waitFor();
  await button("رجوع").first().click();

  // 5. The size page: chips, the size out of stock struck; choosing slides the pill.
  await visible(testId("rail-popular")).waitFor();
  await visible(page.locator('[data-testid="rail-popular"] [data-testid="shop-card-h12"]').getByRole("button").first()).click();
  await visible(testId("product-options")).waitFor();
  assert.equal(await visible(testId("product-options-chosen")).textContent(), "100 مل");
  await text("نفد حالياً: 500 مل").waitFor();
  await radio("250 مل").click();
  await page.waitForTimeout(400);
  await visible(testId("product-options")).scrollIntoViewIfNeeded();
  await shot(name("07-size-page"));
  await visible(page.getByRole("textbox", { name: "ربحك لكل قطعة (ل.س)" })).fill("1500");
  await visible(button("أضيفي إلى السلة")).click();
  await visible(button("أُضيف إلى السلة")).waitFor();
  mark("a size family shows chips; the chosen chip carries the tinted pill, the size out of stock is struck and dimmed");
  await button("رجوع").first().click();

  // 6. The quick sheet from the card opens on the option already in the cart and lets her switch.
  await visible(testId("rail-popular")).waitFor();
  await visible(page.locator('[data-testid="rail-popular"] [data-testid="shop-card-h12"]').getByTestId("shop-add")).click();
  // The size in the cart: the sheet edits that line.
  await heading("تعديل المنتج في السلة").waitFor();
  assert.equal(await visible(testId("product-options-chosen")).textContent(), "250 مل", "the sheet opens on the size in the cart");
  await radio("100 مل").click();
  // Another size is a new line: the sheet says so.
  await heading("الكمية والربح").waitFor();
  await page.waitForTimeout(400);
  await shot(name("08-quick-sheet"));
  await visible(button("إغلاق")).click();
  await heading("الكمية والربح").waitFor({ state: "hidden" });
  mark("the quick sheet from a family's card opens on the option already in the cart and offers the others");

  // 7. A family with every option out of stock: the page says so and sells nothing.
  await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
  await visible(testId("rail-new")).waitFor();
  const scrub = visible(page.locator('[data-testid="rail-new"] [data-testid="shop-card-h9"]'));
  await scrub.scrollIntoViewIfNeeded();
  await scrub.getByText("خياران · نفد حالياً", { exact: true }).waitFor();
  await scrub.getByRole("button").first().click();
  await visible(testId("product-options")).waitFor();
  await text("لا يمكن طلب هذا المنتج الآن. عودي إليه لاحقاً.").waitFor();
  await text("نفدت كل الخيارات حالياً").waitFor();
  assert.equal(await visible(button("نفد حالياً")).getAttribute("aria-disabled"), "true");
  await page.waitForTimeout(300);
  await shot(name("09-family-out"));
  mark("a family whose options are all out of stock opens on the first, says so above the button and sells nothing");
  await button("رجوع").first().click();

  // 8. The cart: each line is the option, named «العنوان · القيمة».
  await visible(page.getByRole("button", { name: /^السلة، \d+ قطعة$/ })).click();
  await text("أحمر الشفاه المرطّب · مرجاني").waitFor();
  await text("تونر ماء الورد · 250 مل").waitFor();
  await page.waitForTimeout(300);
  await shot(name("10-cart"));
  mark("the cart's lines are the chosen options, each named «العنوان · القيمة»");

  fs.writeFileSync(path.join(out, name("report") + ".json"), JSON.stringify(report, null, 2));
}

module.exports = { createOptionsFixture, runOptionsReview };
