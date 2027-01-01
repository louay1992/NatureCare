// Compare layout bounds in the offline storefront and refuse network requests.
// node e2e/customer-layout.cjs /path/to/NatureCare-Store-5.1.3.ar.html
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function run() {
  const url = pathToFileURL(process.argv[2]).href;
  const browser = await chromium.launch(process.env.PW_BROWSER ? { executablePath: process.env.PW_BROWSER } : {});
  try {
    const page = await browser.newPage({ isMobile:true, hasTouch:true, locale:"ar-SY", reducedMotion:"reduce" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route(/^https?:/, route => { errors.push("Network request in offline review"); return route.abort(); });
    await page.goto(url);
    await page.getByTestId("category-rail").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const rail = page.getByTestId("category-rail");
    const slots = await rail.locator(".nc-art").evaluateAll(arts => arts.map(el => Number(el.dataset.art)));
    assert.deepEqual(slots, [0,1,2,3,4,5,9,10,7,8,6,11,12,13,14]);
    const widths = [320,360,390,412,430,768,844];
    for (const width of widths) {
      await page.setViewportSize({ width, height:width === 844 ? 390 : 844 });
      for (const size of [16,20,32]) {
        const stats = await page.evaluate(async px => {
          document.documentElement.style.fontSize = px + "px";
          await document.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const box = el => el.getBoundingClientRect();
          const cards = Array.from(document.querySelectorAll("article.glass-card"));
          const overlaps = cards.filter(card => {
            const bounds = [".productName", ".meta", ".productfoot"].map(q => card.querySelector(q))
              .filter(el => el && box(el).height > 0).map(box);
            return bounds.some((r, i) => i && r.top < bounds[i-1].bottom - .5);
          });
          const pics = Array.from(document.querySelectorAll(".nc-art"));
          const cropped = pics.some(el => Math.abs(box(el).height - box(el).width) > .5);
          return { overlaps:overlaps.length, cropped, count:cards.length, shelf:!!document.querySelector(".studioRail .glass-card") };
        }, size);
        assert.ok(stats.count > 0 && stats.shelf, "Expected the Centella shelf");
        assert.equal(stats.overlaps, 0, "Name overlaps the maker or price at " + width + "/" + size);
        assert.equal(stats.cropped, false, "Non-square category at " + width + "/" + size);
      }
    }
    await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
    await page.getByTestId("tab-sections").click();
    const grid = page.locator(".nc-depts .nc-art");
    await grid.first().waitFor();
    assert.deepEqual(await grid.evaluateAll(nodes => nodes.map(el => Number(el.dataset.art)).sort((a,b) => a-b)),
      slots.slice(2).sort((a,b) => a-b));

    // The local review bar must not intercept the close button in the photo viewer.
    await page.setViewportSize({ width:412, height:938 });
    await page.getByTestId("tab-home").tap();
    await page.locator(".glass-card .productName").first().tap();
    const photo = page.locator(".gallery .frame button.wide").first();
    const close = page.getByTestId("zoom-close");
    const bar = page.locator("#demoNav");
    await bar.waitFor();
    for (const action of ["tap", "back"]) {
      await photo.tap();
      await close.waitFor();
      assert.equal(await bar.isVisible(), false, "Review bar covers the viewer");
      if (action === "tap") await close.tap();
      else await page.goBack();
      await close.waitFor({ state:"detached" });
      await bar.waitFor();
      await photo.waitFor();
    }
    assert.deepEqual(errors, []);
    console.log("OK: 21 layouts, home rail, horizontal shelves, all 13 category tiles, zoom close and Back");
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
