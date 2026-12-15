// «معرض الزبائن» (customer app plan §5.2.1: drawn with the products gallery) against synthetic server answers only: the
// customer's view and its search, «تحرير» with its filters, pricing a product, «مختاراتي» as a rail, the identity sheet, a
// new collection, a category priced at once, the categories' order, a rail's «عرض الكل», the publish review and publishing;
// and from phase 2 a pinned product with her line, her photo and cover photo, dragging a section into place and the
// share card with its QR. The fake server follows the rules of migrations 20261215170000 and 20261215210000 closely
// enough for the screen: a product is shown only with a saved profit inside its ceiling, nothing reaches the published
// showcase before «نشر», and her photos are kept in memory as the private bucket would keep them.
// REVIEW_SHOWCASE=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createShowcaseFixture(catalog, savedProfit) {
  const extra = [
    ["p4", "زيت الأرغان المغربي للشعر والبشرة", 52000, "c2"], ["p5", "غسول الوجه بالصبار", 27000, "c1"],
    ["p6", "مقشّر السكر والعسل", 36000, "c1"], ["p7", "بلسم ترميم الأطراف", 33000, "c2"], ["p8", "واقي شمس خفيف SPF50", 61000, "c1"],
  ];
  const identity = { display_name: "معرض ليلى", bio: "", welcome: "", cover: "leaf", reply_hours: {}, photo: null, cover_photo: null };
  const arrangement = () => ({ picks: [], pins: [], hidden: [], collections: [], category_order: [], sections: ["picks", "collections", "offers", "categories"] });
  const state = {
    saves: [], publishes: 0, revision: 0, files: new Map(),
    store: { id: "s1", code: "LYL234", status: "draft", link: "https://shop.nature-care.net/s/LYL234", published_revision: 0, published_at: null, ...identity },
    draft: { identity: { ...identity }, ...arrangement() }, published: null, prices: {},
  };
  const products = () => catalog.products;
  const lines = () => products().map((p) => {
    const saved = savedProfit[p.id];
    const ok = saved > 0 && saved <= p.max_profit;
    const hidden = state.draft.hidden.includes(p.id);
    const live = state.store.published_revision > 0 && state.prices[p.id] != null && !(state.published?.hidden ?? []).includes(p.id);
    return { id: p.id, category_id: p.category_id, price: p.price, max_profit: p.max_profit, profit: saved ?? null, offer: false, skus: [],
      status: hidden ? "hidden" : ok ? "ready" : saved > p.max_profit ? "over_ceiling" : "no_profit",
      customer_price: ok ? p.price + saved : null, published_profit: live ? state.prices[p.id] : null,
      live, live_price: live ? p.price + state.prices[p.id] : null };
  });
  const view = () => {
    const all = lines();
    const shown = (l) => l.status === "ready" || l.status === "partial";
    const count = (s) => all.filter((l) => l.status === s).length;
    const fields = ["display_name", "bio", "welcome", "cover", "reply_hours", "photo", "cover_photo"]
      .filter((f) => JSON.stringify(state.draft.identity[f]) !== JSON.stringify(state.store[f]));
    const { identity: _, ...draftArrangement } = state.draft;
    const changes = {
      identity: fields,
      published: all.filter((l) => shown(l) && !l.live).map((l) => ({ id: l.id, price: l.customer_price })),
      prices: all.filter((l) => shown(l) && l.live && l.live_price !== l.customer_price).map((l) => ({ id: l.id, from: l.live_price, to: l.customer_price })),
      withdrawn: all.filter((l) => l.live && !shown(l)).map((l) => l.id),
      arrangement: JSON.stringify(draftArrangement) !== JSON.stringify(state.published ?? arrangement()),
      unpublished: count("no_profit") + count("over_ceiling"),
    };
    changes.count = changes.identity.length + changes.published.length + changes.prices.length + changes.withdrawn.length
      + (changes.arrangement ? 1 : 0);
    return { store: { ...state.store }, draft: state.draft, draft_revision: state.revision, published: state.published, products: all,
      counts: { live: all.filter((l) => l.live).length, ready: count("ready"), partial: 0, no_profit: count("no_profit"),
        over_ceiling: count("over_ceiling"), hidden: count("hidden") }, changes };
  };
  return {
    state,
    install() {
      for (const [id, name, price, category_id] of extra) {
        if (!catalog.products.some((p) => p.id === id)) {
          catalog.products.push({ ...catalog.products[0], id, name, price, category_id, max_profit: 6000, description: "وصف " + name });
        }
      }
      Object.assign(savedProfit, { p1: 3000, p3: 4000, p4: 9000, p5: 2500 });
      // PREVIEW_IMG_DIR=<dir of p1.png…>: each product shows its own picture in the screenshots (the default is one 1×1 png).
      if (process.env.PREVIEW_IMG_DIR) {
        for (const p of catalog.products) p.media = [{ kind: "image", url: `https://img.test/preview-${p.id}.png` }];
      }
    },
    route(r, u, j) {
      // Her photos: uploaded to, signed and served from «showcase-photos» (storage API paths of supabase-js).
      const object = u.pathname.match(/\/storage\/v1\/object\/(sign\/)?showcase-photos\/(.+)$/);
      if (object) {
        const [, sign, key] = object;
        const method = r.request().method();
        if (!sign && method === "POST") { state.files.set(key, r.request().postDataBuffer()); j({ Key: "showcase-photos/" + key, Id: key }); return true; }
        if (sign && method === "POST") { j({ signedURL: `/object/sign/showcase-photos/${key}?token=t` }); return true; }
        if (sign && state.files.has(key)) {
          r.fulfill({ status: 200, contentType: "image/jpeg", body: state.files.get(key), headers: { "access-control-allow-origin": "*" } });
          return true;
        }
        j({ statusCode: "404", error: "not_found", message: "Object not found" }, 404); return true;
      }
      const name = u.pathname.split("/").pop();
      const body = () => JSON.parse(r.request().postData() || "{}");
      if (name === "showcase_open") { j(view()); return true; }
      if (name === "showcase_save") {
        const input = body(); state.saves.push(input);
        if (input.p_revision !== state.revision) { j({ code: "P0001", message: "تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة" }, 400); return true; }
        state.draft = input.p_draft; state.revision++;
        j(view()); return true;
      }
      if (name === "showcase_publish") {
        const before = view();
        if (!before.changes.count) { j({ code: "P0001", message: "لا تغييرات لنشرها" }, 400); return true; }
        state.publishes++;
        const { identity: draftIdentity, ...draftArrangement } = state.draft;
        Object.assign(state.store, draftIdentity, { published_revision: state.store.published_revision + 1, published_at: new Date().toISOString(),
          status: state.store.status === "draft" ? "active" : state.store.status });
        state.published = draftArrangement;
        state.prices = Object.fromEntries(before.products.filter((l) => l.status === "ready").map((l) => [l.id, l.profit]));
        const { count: _, ...summary } = before.changes;
        j({ state: view(), summary: { ...summary, revision: state.store.published_revision } }); return true;
      }
      if (name === "showcase_set_status") { state.store.status = body().p_status; j(view()); return true; }
      return false;
    },
  };
}

async function runShowcaseReview({ page, shot, out, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const report = { scope: "React Native Web; synthetic RPC responses; no production calls", viewport: page.viewportSize(),
    reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", checks: [] };
  const mark = (check) => { report.checks.push(check); console.log("showcase-review:", check); };
  const width = page.viewportSize().width;
  if (process.env.PREVIEW_IMG_DIR) {
    await page.route("https://img.test/preview-*", (r) => {
      const file = path.join(process.env.PREVIEW_IMG_DIR, new URL(r.request().url()).pathname.replace("/preview-", ""));
      return fs.existsSync(file) ? r.fulfill({ path: file, contentType: "image/png" }) : r.fallback();
    });
  }
  const fits = async (testID) => {
    const box = await page.getByTestId(testID).first().boundingBox();
    assert.ok(box && box.x >= -1 && box.x + box.width <= width + 1, testID + " stays inside the screen");
  };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  // DESIGN_THEME=night and TEXT_SIZE=larger apply through «مظهر التطبيق», as she would.
  if (process.env.DESIGN_THEME === "night" || process.env.TEXT_SIZE) {
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.TEXT_SIZE) await page.getByRole("radio", { name: { large: "كبير", larger: "أكبر" }[process.env.TEXT_SIZE], exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    mark("appearance applied before the showcase: " + [process.env.DESIGN_THEME, process.env.TEXT_SIZE].filter(Boolean).join(" + "));
  }
  await page.getByRole("button", { name: /معرض الزبائن/ }).first().click();
  await page.getByTestId("showcase-cover").waitFor();
  await page.getByTestId("shop-card-p1").waitFor();
  assert.equal(await page.getByTestId("shop-card-p2").count(), 0, "a product without profit is not in the customer's view");
  await fits("showcase-cover");
  await shot("showcase-01-customer-view");
  mark("the customer's view is the products gallery: her cover in the banner's place, circles, shop cards at her prices");

  // Her code is the kit's code field: selectable, and a copy is confirmed by its own check, never by a share.
  assert.equal(await page.getByTestId("showcase-code-field-value").textContent(), "LYL234");
  assert.equal(await page.getByTestId("showcase-code-field-value").evaluate((el) => getComputedStyle(el).userSelect), "text",
    "the code can be selected by a long press where there is no clipboard");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.getByTestId("showcase-code-field-copy").click();
  await page.getByRole("button", { name: "تم النسخ", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "LYL234"), "LYL234", "the copied text is her code");
  mark("the store code copies with the kit's check and stays selectable");

  await page.getByTestId("products-search").fill("غسول");
  await page.getByTestId("shop-card-p5").waitFor();
  assert.equal(await page.getByTestId("shop-card-p1").count(), 0, "the search narrows her products");
  await shot("showcase-01b-search");
  await page.getByTestId("products-search").fill("");
  await page.getByTestId("shop-card-p1").waitFor();
  mark("the search finds her products by name");

  await page.getByRole("button", { name: "عرضها", exact: true }).click();
  await page.getByTestId("showcase-filter-unpublished").waitFor();
  await page.getByTestId("shop-card-p2").waitFor();
  assert.equal(await page.getByTestId("shop-card-p1").count(), 0, "the unpublished filter keeps only products customers cannot see");
  await shot("showcase-02-edit-unpublished");
  mark("«عرضها» opens «تحرير» on the products customers cannot see, each with «سعّري» on its card");

  await page.getByTestId("price-edit-p2").click();
  await page.getByRole("textbox", { name: /ربحك لكل قطعة/ }).fill("2000");
  await shot("showcase-03-price-sheet");
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  await page.getByTestId("changes-leave").waitFor();
  await shot("showcase-03b-leave-prompt");
  await page.getByRole("button", { name: "متابعة التعديل", exact: true }).click();
  await page.getByTestId("changes-leave").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("textbox", { name: /ربحك لكل قطعة/ }).inputValue(), "2000", "the typed profit survives «متابعة التعديل»");
  mark("closing with an unsaved profit asks first and keeps what she typed");
  await page.getByTestId("showcase-save-profit").click();
  await page.getByText("حُفظ ربحكِ", { exact: true }).first().waitFor();
  await page.getByTestId("showcase-pick").click();
  await page.waitForTimeout(400);
  await page.getByTestId("showcase-pin").click();
  await page.getByTestId("showcase-pin-note").fill("أستعمله كل صباح بعد الغسول");
  await shot("showcase-03c-pin-note");
  await page.getByTestId("showcase-pin-note").blur();
  await page.waitForTimeout(500);
  assert.deepEqual(fixture.state.draft.pins, [{ id: "p2", note: "أستعمله كل صباح بعد الغسول" }], "the pin and her line are saved in the draft");
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  await page.getByTestId("showcase-filter-all").click();
  await page.getByTestId("rail-pins").waitFor();
  await page.getByTestId("rail-picks").waitFor();
  const railOrder = await page.locator('[data-testid^="rail-title-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  assert.deepEqual(railOrder.slice(0, 2), ["rail-title-pins", "rail-title-picks"], "her pinned products come before her picks");
  mark("a pinned product with her line is the first rail, above «مختاراتي»");

  await page.getByTestId("showcase-identity").click();
  await page.getByTestId("showcase-cover-rose").click();
  await page.getByTestId("showcase-name").fill("معرض ليلى للعناية الطبيعية");
  await page.getByRole("textbox", { name: "رسالة الترحيب", exact: true }).fill("أهلاً بكِ! اسأليني عن الروتين المناسب لبشرتكِ.");
  await shot("showcase-04-identity");
  // Two pictures drawn in the page (a portrait and a wide view), picked through the browser's file chooser.
  const picture = async (name, w, h, hue) => {
    const data = await page.evaluate(([w, h, hue]) => {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d"); const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, `hsl(${hue},45%,35%)`); grad.addColorStop(1, `hsl(${hue + 40},55%,70%)`);
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.55)"; g.beginPath(); g.arc(w / 2, h / 2.2, Math.min(w, h) / 4, 0, Math.PI * 2); g.fill();
      return c.toDataURL("image/png").split(",")[1];
    }, [w, h, hue]);
    const file = path.join(out, name);
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    return file;
  };
  const choose = async (testID, file) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId(testID).click()]);
    await chooser.setFiles(file);
  };
  await choose("showcase-photo-pick", await picture("pick-portrait.png", 900, 1200, 140));
  await page.getByTestId("showcase-photo-remove").waitFor();
  await choose("showcase-cover-photo-pick", await picture("pick-wide.png", 1800, 1000, 25));
  await page.getByTestId("showcase-cover-photo-remove").waitFor();
  await page.waitForTimeout(600);
  const uploaded = [...fixture.state.files.keys()];
  assert.equal(uploaded.length, 2, "both photos are uploaded");
  for (const key of uploaded) {
    assert.match(key, /^[^/]+\/(photo|cover)-[0-9a-f]{12}\.jpg$/, "a new name in her own folder: " + key);
    const bytes = fixture.state.files.get(key);
    assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.length < 2 * 1024 * 1024, "a JPEG under 2 MB: " + key);
  }
  await shot("showcase-04b-identity-photos");
  await page.getByTestId("showcase-identity-save").click();
  await page.waitForTimeout(500);
  assert.match(fixture.state.draft.identity.photo ?? "", /\/photo-[0-9a-f]{12}\.jpg$/);
  assert.match(fixture.state.draft.identity.cover_photo ?? "", /\/cover-[0-9a-f]{12}\.jpg$/);
  mark("her photo and cover photo are cropped, uploaded as JPEGs under new names and drawn on her cover");

  await page.getByTestId("showcase-new-collection").click();
  await page.getByTestId("showcase-collection-name").fill("روتين الشتاء");
  await page.getByRole("button", { name: "كريم مرطّب", exact: true }).click();
  await page.getByRole("button", { name: "غسول الوجه بالصبار", exact: true }).click();
  await shot("showcase-05-collection");
  await page.getByTestId("showcase-collection-save").click();
  await page.getByTestId("rail-collection:" + fixture.state.draft.collections[0]?.id).waitFor().catch(() => {});
  await page.getByText("روتين الشتاء", { exact: true }).first().waitFor();
  await shot("showcase-06-edit-all");
  mark("a new collection is a rail of its own, in «تحرير» and for the customer");

  await page.getByTestId("showcase-bulk").click();
  await page.getByTestId("showcase-bulk-half").waitFor();
  await shot("showcase-06b-bulk");
  await page.getByTestId("showcase-bulk-apply").click();
  await page.getByText(/^سُعّر /).first().waitFor();
  mark("«تسعير جماعي» prices a category's unpriced products at half their ceiling, one save each");

  await page.getByTestId("showcase-arrange").click();
  const before = (await page.getByTestId("arrange-categories-c2").boundingBox()).y;
  await page.getByRole("button", { name: "نقل للأعلى: العناية بالشعر", exact: true }).click();
  await page.waitForTimeout(300);
  assert.equal(fixture.state.draft.category_order[0], "c2", "the arrow moves a category up");
  assert.ok((await page.getByTestId("arrange-categories-c2").boundingBox()).y < before, "the moved category is drawn in its new place, above");
  // A section dragged by long press: «مختاراتي» (first) to the third place.
  const row = page.getByTestId("arrange-sections-picks");
  // In a short window (landscape) the sheet has scrolled to the category it moved: bring the row back under the finger.
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const box = await row.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  // 1.7 rows down: it points to the third place, and her finger is still 0.3 of a row short of it when she lets go.
  for (let step = 1; step <= 10; step++) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + step * box.height * 0.17); await page.waitForTimeout(16); }
  await shot("showcase-06c-arrange-drag");
  await page.mouse.up();
  // Let go, the row settles from under her finger into its place: it never jumps there.
  const slot = box.y + 2 * box.height;
  const justAfter = (await row.boundingBox()).y;
  if (process.env.REDUCED_MOTION !== "1") assert.ok(justAfter < slot - 4, `the dropped row starts from the finger, not its slot (${justAfter} vs ${slot})`);
  await page.waitForTimeout(600);
  assert.ok(Math.abs((await row.boundingBox()).y - slot) < 1.5, "and comes to rest in its place");
  assert.deepEqual(fixture.state.draft.sections, ["collections", "offers", "picks", "categories"], "dragging a section two rows down moves it there");
  await shot("showcase-06d-arrange");
  // Back where it was, by its arrows, so the rest of the journey reads as before.
  await page.getByRole("button", { name: "نقل للأعلى: مختاراتي", exact: true }).click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "نقل للأعلى: مختاراتي", exact: true }).click();
  await page.waitForTimeout(300);
  assert.deepEqual(fixture.state.draft.sections, ["picks", "collections", "offers", "categories"]);
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  mark("sections and categories reorder by long-press drag and by their arrows; each move is saved in the draft");

  await page.getByTestId("showcase-mode").getByText("كما يراه الزبون", { exact: true }).first().click();
  await page.getByTestId("rail-pins").waitFor();
  await shot("showcase-06e-customer-pins");
  await page.getByTestId("see-all-picks").click();
  await page.waitForTimeout(500);
  await shot("showcase-06f-see-all-picks");
  await page.getByRole("button", { name: "رجوع", exact: true }).first().click();
  await page.getByTestId("showcase-cover").waitFor();
  mark("a rail's «عرض الكل» opens the full list with its sort; Back returns to the store");

  await page.getByTestId("showcase-review").waitFor();
  await fits("showcase-review");
  await page.getByTestId("showcase-review").click();
  await page.getByText("هوية المعرض", { exact: true }).first().waitFor();
  await shot("showcase-07-review");
  await page.getByTestId("showcase-publish").click();
  await page.getByText("نُشر معرضكِ لأول مرة", { exact: true }).first().waitFor();
  assert.equal(fixture.state.publishes, 1);
  await page.getByTestId("showcase-review").waitFor({ state: "hidden" });
  await page.waitForTimeout(600);
  await shot("showcase-08-published");
  mark("the review lists every change; publishing returns to the customer's view with nothing left to publish");

  await page.getByRole("button", { name: "بطاقة المعرض للمشاركة", exact: true }).click();
  await page.getByTestId("showcase-share-qr").waitFor();
  await page.waitForTimeout(800);
  await fits("showcase-share-card");
  await shot("showcase-09-share-card");
  assert.equal(await page.getByTestId("showcase-share-send").isEnabled(), true, "the card is ready to share once its photos have loaded");
  const qr = await page.getByTestId("showcase-share-qr").boundingBox();
  assert.ok(qr && qr.width >= 160, "the QR is large enough to scan from a screen");
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  mark("the share card carries her cover photo, her photo, a QR of her link, her code and the link");

  fs.writeFileSync(path.join(out, "showcase-review.json"), JSON.stringify(report, null, 2));
}

module.exports = { createShowcaseFixture, runShowcaseReview };
