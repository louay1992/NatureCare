// REVIEW_PHOTO_QUALITY=1 DEVICE_SCALE=4 [PHOTO_LIMITED=1] [PHOTO_CPU=4]
// Exercise the exported shared web app. Only synthetic images, no live catalogue requests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const sharp = require("sharp");
const { openAllProducts } = require("./products-entry.cjs");

exports.fixture = function fixture(catalog, origin) {
  const limited = process.env.PHOTO_LIMITED === "1";
  const title = "عبوة اختبار الدقة";
  const log = [];
  const side = (n) => 1400 + n * 100;
  const make = (n) => {
    const url = origin + "/storage/v1/object/public/catalogue-media/00000000-0000-4000-8000-00000000000" + n + ".png";
    const thumb = url.replace("/object/", "/render/image/") + "?width=480&height=480&resize=contain&quality=82";
    return { kind: "image", url, thumb, width: side(n), height: side(n) };
  };
  const files = new Map();
  let offline = true;
  const first = catalog.products[1];
  first.name = title;
  first.media = [1, 2, 3, 4].map(make);
  const second = catalog.products[2];
  second.name = "منتج ثان للتجربة";
  second.media = [make(5)];
  const originals = () => log.filter((x) => x.px === 0).map((x) => x.n);
  let release, stale;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const delayed = new Promise((resolve) => {
    stale = resolve;
  });
  return {
    async install(page) {
      await page.addInitScript((limited) => {
        localStorage.setItem(
          "nc.catalogue.image-preferences.v1",
          JSON.stringify({ enabled: true, saver: limited, wifiOnly: limited }),
        );
        Object.defineProperty(navigator, "connection", { configurable: true, value: Object.assign(new EventTarget(), { type: "cellular" }) });
      }, limited);
      await page.route(origin + "/storage/v1/**", async (route) => {
        const u = new URL(route.request().url());
        const n = Number(u.pathname.slice(-5, -4));
        const px = Number(u.searchParams.get("width"));
        log.push({ n, px });
        if (!px && n === 1) await blocked;
        if (!px && n === 2) await delayed;
        if (!px && n === 4 && offline) return route.abort();
        const size = px || side(n);
        const body = await sharp({
          create: {
            width: size,
            height: size,
            channels: 4,
            background: ["", "#146744", "#fcce99", "#930941", "#963ef9", "#387ae7"][n],
          },
        })
          .png()
          .toBuffer();
        if (!px) files.set(n, body);
        await route
          .fulfill({ body, contentType: "image/png", headers: { "access-control-allow-origin": "*" } })
          .catch(() => {});
      });
    },
    async review(page) {
      const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
      const viewer = page.getByTestId("media-viewer");
      const image = (id, width) =>
        page.waitForFunction(
          ([id, width]) =>
            [...document.querySelectorAll('[data-testid="' + id + '"] img')].some(
              (i) => i.naturalWidth === width && i.complete,
            ),
          [id, width],
          { timeout: 8000 },
        );
      const current = async () => viewer.locator("img").evaluateAll((imgs) => imgs.map((i) => i.naturalWidth));
      const cpu = Number(process.env.PHOTO_CPU || 1);
      if (cpu > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpu });
      await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
      await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
      await button("تسجيل الدخول").click();
      await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
      await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
      if (await page.getByTestId("portal-intro").count()) await button("لاحقاً").click();
      await openAllProducts(page);
      await page.locator('input[aria-label="بحث"]').filter({ visible: true }).first().fill("اختبار الدقة");
      await button(title).waitFor();
      const dense = await page.evaluate(() => devicePixelRatio >= 4);
      const improved = () => log.some((x) => x.n === 1 && [720, 1080].includes(x.px));
      if (!limited && dense) {
        for (let step = 0; step < 60 && !improved(); step++) await page.waitForTimeout(100);
      } else await page.waitForTimeout(900);
      assert.deepEqual(originals(), [], "no original on the grid");
      assert(log.some((x) => x.px === 480));
      if (limited) assert(!log.some((x) => x.px > 480), "saver respected");
      else if (dense) assert(improved(), "dense screen upgrade after settling");
      const started = page.waitForRequest(make(1).url);
      await button(title).click();
      await image("product-deck", 480);
      await started;
      await button("فتح المعاينة بملء الشاشة").click();
      await image("media-viewer", 480);
      // Closing and reopening remain usable even with the transfer deliberately stalled.
      await button("إغلاق المعاينة").click();
      await viewer.waitFor({ state: "detached" });
      await button("فتح المعاينة بملء الشاشة").click();
      await image("media-viewer", 480);
      await button("تكبير الصورة").click();
      assert.deepEqual(originals(), [1], "only selected original, one transfer while zooming");
      const download = page.waitForEvent("download");
      await page.getByTestId("viewer-download").click();
      release();
      await image("media-viewer", side(1));
      const saved = await download;
      assert.deepEqual(fs.readFileSync(await saved.path()), files.get(1), "the saved bytes are the exact original");
      assert.deepEqual(originals(), [1]);
      await button("الوسيط التالي").click();
      await page.getByTestId("viewer-counter").filter({ hasText: "2 من 4" }).waitFor();
      await image("media-viewer", 480);
      await button("الوسيط التالي").click();
      await image("media-viewer", side(3));
      stale();
      await page.waitForTimeout(400);
      assert.deepEqual(await current(), [side(3)], "late photo cannot replace current photo");
      await button("إغلاق المعاينة").click();
      await viewer.waitFor({ state: "detached" });
      await page.getByTestId("deck-counter").filter({ hasText: "3 من 4" }).waitFor();
      await image("product-deck", side(3));
      await button("فتح المعاينة بملء الشاشة").click();
      await image("media-viewer", side(3));
      await button("إغلاق المعاينة").click();
      await viewer.waitFor({ state: "detached" });
      assert.deepEqual(originals(), [1, 2, 3], "no adjacent or repeated original request");
      // Stay useful if the original cannot load, then recover without resetting the camera.
      await button("فتح المعاينة بملء الشاشة").click();
      await button("الوسيط التالي").click();
      await image("media-viewer", 480);
      await button("إعادة تحميل الأصل").waitFor();
      offline = false;
      await button("إعادة تحميل الأصل").click();
      await image("media-viewer", side(4));
      await button("إغلاق المعاينة").click();
      await viewer.waitFor({ state: "detached" });
      await button("رجوع").click();
      const search = page.locator('input[aria-label="بحث"]').filter({ visible: true }).first();
      await search.waitFor();
      assert.equal(await search.inputValue(), "اختبار الدقة");
      await search.fill(second.name);
      await button(second.name).click();
      await image("product-deck", side(5));
      assert.equal(originals().filter((n) => n === 5).length, 1);
      await button("رجوع").click();
      await search.fill("اختبار الدقة");
      await button(title).click();
      // The listing and detail share the same frame. Opening another product
      // must not erase the first product's position or its cached original.
      await page.getByTestId("deck-counter").filter({ hasText: "4 من 4" }).waitFor();
      for (const index of [3, 2, 1]) {
        await button("الصورة السابقة").click();
        await page.getByTestId("deck-counter").filter({ hasText: index + " من 4" }).waitFor();
      }
      await image("product-deck", side(1));
      assert.equal(originals().filter((n) => n === 1).length, 1, "back to the first product from cache");
      console.log("Gallery passed", { limited, cpu, log, bytes: files.get(1).length });
    },
  };
};
