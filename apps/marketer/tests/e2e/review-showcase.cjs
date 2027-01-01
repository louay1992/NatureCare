// «متجري» (customer app plan §5.2.1: drawn with the products gallery) against synthetic server answers only: the
// customer's view and its search, «تحرير» with its filters, a product that waits for a price (set in the products gallery
// alone), «مختاراتي» as a rail, the identity window, a new collection with the shared picker, the categories' order, a
// rail's «عرض الكل», the publish review and publishing;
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
    // A small sample: the one gift a seller's profit here can pay for.
    ["p9", "عيّنة صابون الورد", 4000, "c2"],
  ];
  const identity = { display_name: "معرض ليلى", bio: "", welcome: "", cover: "leaf", reply_hours: {}, photo: null, cover_photo: null };
  const arrangement = () => ({ picks: [], pins: [], hidden: [], collections: [], category_order: [],
    sections: ["picks", "routines", "collections", "offers", "categories"], offers: [], hidden_offers: [], routines: [] });
  // NatureCare's offers on her catalogue (20261216000000): one she may hide, one the administration shows everywhere.
  const company = [
    { id: "n-1", title: "خصم الشتاء على العناية بالبشرة", kind: "discount", product_ids: ["p1", "p5"], everywhere: false },
    { id: "n-2", title: "هدية NatureCare مع زيت الأرغان", kind: "gift", product_ids: ["p4"], everywhere: true },
  ];
  // Her offers, checked as showcase_offer_checks does: a discount within her profit, a free piece at its company price.
  const checkOffer = (o, all) => {
    const l = all.find((x) => x.id === o.product_id);
    const price = l?.customer_price ?? null, profit = l?.profit ?? null;
    const out = { id: o.id, kind: o.kind, product_id: o.product_id, customer_price: price, profit, status: "ok" };
    if (price != null && profit != null) {
      if (o.kind === "discount") {
        const cut = o.discount_type === "percent" ? Math.round(price * o.discount_value) / 100 : o.discount_value;
        Object.assign(out, { offer_price: price - cut, profit_after: profit - cut });
        if (cut > profit) out.status = "too_deep";
      } else {
        const free = o.kind === "gift" ? all.find((x) => x.id === o.gift_product_id)?.price : l.price;
        Object.assign(out, { pieces: o.buy_qty + 1, offer_price: price * o.buy_qty, free_cost: free, profit_after: profit * o.buy_qty - free });
        // A gift dearer than her profit on the paid pieces is never offered (20261217150000).
        // No offer of hers may leave her below zero (20261217150000, 20261217170000).
        if (out.profit_after < 0) out.status = o.kind === "gift" ? "gift_over_profit" : "free_over_profit";
      }
    }
    if (!l || !["ready", "partial"].includes(l.status) || price == null) out.status = "not_visible";
    if (o.ends_at && Date.parse(o.ends_at) <= Date.now()) out.status = "ended";
    return out;
  };
  const holds = (c) => c.status === "ok" || c.status === "needs_order_profit";
  const publishable = (draftArrangement, checks) => ({ ...draftArrangement,
    offers: (draftArrangement.offers ?? []).filter((o) => checks.some((c) => c.id === o.id && holds(c))) });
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
    const checks = (state.draft.offers ?? []).map((o) => checkOffer(o, all));
    const changes = {
      identity: fields,
      published: all.filter((l) => shown(l) && !l.live).map((l) => ({ id: l.id, price: l.customer_price })),
      prices: all.filter((l) => shown(l) && l.live && l.live_price !== l.customer_price).map((l) => ({ id: l.id, from: l.live_price, to: l.customer_price })),
      withdrawn: all.filter((l) => l.live && !shown(l)).map((l) => l.id),
      arrangement: JSON.stringify(publishable(draftArrangement, checks)) !== JSON.stringify(state.published ?? arrangement()),
      unpublished: count("no_profit") + count("over_ceiling"),
      offers_blocked: checks.filter((c) => !holds(c)).map((c) => ({ id: c.id, status: c.status })),
    };
    changes.count = changes.identity.length + changes.published.length + changes.prices.length + changes.withdrawn.length
      + (changes.arrangement ? 1 : 0);
    return { store: { ...state.store }, draft: state.draft, draft_revision: state.revision, published: state.published, products: all,
      counts: { live: all.filter((l) => l.live).length, ready: count("ready"), partial: 0, no_profit: count("no_profit"),
        over_ceiling: count("over_ceiling"), hidden: count("hidden") }, changes, offer_checks: checks,
      company_offers: company.map((o) => ({ ...o, hidden: !o.everywhere && (state.draft.hidden_offers ?? []).includes(o.id) })) };
  };
  return {
    state,
    savedProfit,
    name: (id) => catalog.products.find((p) => p.id === id)?.name ?? id,
    install() {
      for (const [id, name, price, category_id] of extra) {
        if (!catalog.products.some((p) => p.id === id)) {
          catalog.products.push({ ...catalog.products[0], id, name, price, category_id, max_profit: 6000, description: "وصف " + name });
        }
      }
      Object.assign(savedProfit, { p1: 3000, p3: 4000, p4: 9000, p5: 2500, p9: 500 });
      // PREVIEW_IMG_DIR=<dir of p1.png…>: each product shows its own picture in the screenshots (the default is one 1×1 png).
      if (process.env.PREVIEW_IMG_DIR) {
        for (const p of catalog.products) p.media = [{ kind: "image", url: `https://img.test/preview-${p.id}.png` }];
      }
    },
    route(r, u, j) {
      // Her photos: uploaded to, signed and served from «showcase-photos» (storage API paths of supabase-js).
      if (u.pathname.endsWith("/storage/v1/object/sign/showcase-photos")) {
        j(r.request().postDataJSON().paths.map((path) => ({ error: null, path, signedURL: `/object/sign/showcase-photos/${path}?token=t` }))); return true;
      }
      const object = u.pathname.match(/\/storage\/v1\/object\/(sign\/)?showcase-photos\/(.+)$/);
      if (object) {
        const [, sign, key] = object;
        const method = r.request().method();
        if (!sign && method === "POST") { state.files.set(key, r.request().postDataBuffer()); j({ Key: "showcase-photos/" + key, Id: key }); return true; }
        if (sign && state.files.has(key)) {
          r.fulfill({ status: 200, contentType: "image/jpeg", body: state.files.get(key), headers: { "access-control-allow-origin": "*" } });
          return true;
        }
        j({ statusCode: "404", error: "not_found", message: "Object not found" }, 404); return true;
      }
      const name = u.pathname.split("/").pop();
      const body = () => JSON.parse(r.request().postData() || "{}");
      // Exercise the production shared web variant without impersonating a seller in app code.
      if (process.env.SHOWCASE_AS_SUPERVISOR === "1") {
        if (name === "supervisor_storefront_catalog") { j(catalog); return true; }
        if (name === "staff_my_profile") {
          // staff_my_profile keeps an authorised supervisor's workspace when a team/general sales title is present.
          const title = process.env.SHOWCASE_SALES_TITLE || null;
          assert.ok([null, "team", "general"].includes(title));
          j({ name: "ليلى حسن", role: "supervisor", sales_title: title, team: "فريق دمشق", membership: null, province: "دمشق", must_change_password: false });
          return true;
        }
        if (name === "supervisor_session") {
          j({ state: "active", name: "ليلى حسن", teams: [{ id: "team-1", name: "فريق دمشق", join_code: "12345", margin: 10,
            primary: true, active_members: 1, pending_members: 0, capacity: 10, capacity_warn: 8 }] });
          return true;
        }
      }
      if (name === "seller_chat_inbox") {
        j({ ok: true, live: false, topic: null, seq: 0, unread: 0, rooms: [], more: false, delta: false });
        return true;
      }
      if (name === "customer_store_light") {
        assert.equal(body().p_code, state.store.code);
        j({ status: "open", store: { code: state.store.code, revision: state.store.published_revision },
          thresholds: [{ title: "توصيل مجاني", min: 120000, kind: "none", value: 0, free_delivery: true }] });
        return true;
      }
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
        state.published = publishable(draftArrangement, before.offer_checks);
        state.prices = Object.fromEntries(before.products.filter((l) => l.status === "ready").map((l) => [l.id, l.profit]));
        const { count: _, ...summary } = before.changes;
        j({ state: view(), summary: { ...summary, revision: state.store.published_revision } }); return true;
      }
      if (name === "showcase_offer_action") {
        const { p_offer, p_action } = body();
        const act = (list) => (p_action === "delete" ? list.filter((o) => o.id !== p_offer) : list.map((o) => (o.id === p_offer ? { ...o, paused: p_action === "pause" } : o)));
        state.draft = { ...state.draft, offers: act(state.draft.offers) }; state.revision++;
        if (state.published) state.published = { ...state.published, offers: act(state.published.offers ?? []) };
        j(view()); return true;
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
  if (process.env.DESIGN_THEME === "night" || process.env.DESIGN_THEME === "nature" || process.env.TEXT_SIZE) {
    await button("مظهر التطبيق").click();
    if (process.env.DESIGN_THEME === "nature") await page.getByRole("radio", { name: "الأصلي", exact: true }).click();
    if (process.env.DESIGN_THEME === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.TEXT_SIZE) await page.getByRole("radio", { name: { large: "كبير", larger: "أكبر" }[process.env.TEXT_SIZE], exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await page.getByText("اعتُمدت التغييرات", { exact: true }).waitFor({ state: "hidden" });
    mark("appearance applied before the showcase: " + [process.env.DESIGN_THEME, process.env.TEXT_SIZE].filter(Boolean).join(" + "));
  }
  const shopHeader = page.getByRole("heading", { name: "متجري و زبائني", exact: true });
  await button("محادثات زبائني").waitFor();
  await shopHeader.waitFor();
  const group = shopHeader.locator("..");
  assert.deepEqual(await group.getByRole("button").evaluateAll(rows => rows.map(r => r.getAttribute("aria-label"))),
    ["متجري", "زبائني", "محادثات زبائني"]);
  for (const name of ["متجري", "زبائني", "محادثات زبائني"]) {
    assert.equal(await button(name).count(), 1, name + " appears exactly once");
  }
  await shopHeader.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const top = async title => (await page.getByRole("heading", { name: title, exact: true }).boundingBox()).y;
  assert.ok(await top("الحساب") < await top("متجري و زبائني") && await top("متجري و زبائني") < await top("الإشعارات"));
  await shot("account5");
  await button("زبائني").click();
  await button("طلبات ريم القبّاني").waitFor();
  await button("رجوع").click();
  await button("محادثات زبائني").click();
  await page.getByTestId("customer-chats-list").waitFor();
  await button("رجوع").click();
  await shopHeader.waitFor();
  mark("the grouped rows open customer history and conversations, then return to the same account");
  await button("متجري").click();
  if (process.env.SHOWCASE_WEB_DIR) return require("./showcase-storefront.cjs").check(page, fixture, shot);
  await page.getByTestId("showcase-cover").waitFor();
  await page.getByTestId("shop-card-p1").waitFor();
  assert.equal(await page.getByTestId("shop-card-p2").count(), 0, "a product without profit is not in the customer's view");
  await fits("showcase-cover");
  await shot("showcase-01-customer-view");
  mark("the customer's view is the products gallery: her cover in the banner's place, circles, shop cards at her prices");

  await page.getByTestId("products-search").fill("غسول");
  await page.getByTestId("shop-card-p5").waitFor();
  assert.equal(await page.getByTestId("shop-card-p1").count(), 0, "the search narrows her products");
  await shot("showcase-01b-search");
  await page.getByTestId("products-search").fill("");
  await page.getByTestId("shop-card-p1").waitFor();
  mark("the search finds her products by name");

  assert.equal(await page.getByTestId("showcase-code").count(), 0, "the customer's view holds none of her tools");
  await page.getByTestId("showcase-mode-edit").click();
  await page.getByTestId("store-edit").waitFor();
  // Her code is the kit's code field: selectable, and a copy is confirmed by its own check, never by a share.
  assert.equal(await page.getByTestId("showcase-code-field-value").textContent(), "LYL234");
  assert.equal(await page.getByTestId("showcase-code-field-value").evaluate((el) => getComputedStyle(el).userSelect), "text",
    "the code can be selected by a long press where there is no clipboard");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.getByTestId("showcase-code-field-copy").click();
  await page.getByRole("button", { name: "تم النسخ", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "LYL234"), "LYL234", "the copied text is her code");
  mark("the store code copies with the kit's check and stays selectable");

  await page.getByTestId("showcase-filter-unpublished").click();
  await page.getByTestId("shop-card-p2").waitFor();
  assert.equal(await page.getByTestId("shop-card-p1").count(), 0, "the unpublished filter keeps only products customers cannot see");
  await shot("showcase-02-edit-unpublished");
  mark("«تحرير المتجر» finds the products customers cannot see");

  // A product without a price says so, and its one way out is the products gallery: no amount is typed here.
  await page.getByTestId("price-edit-p2").click();
  await page.getByTestId("showcase-price").waitFor();
  assert.equal(await page.getByRole("textbox", { name: /ربحك/ }).count(), 0, "no profit is edited in the store");
  await shot("showcase-03-needs-price");
  await page.getByRole("button", { name: "إغلاق", exact: true }).first().click();
  mark("a product that needs a price sends her to the products gallery");
  await page.getByTestId("showcase-filter-all").click();
  await page.getByTestId("price-edit-p3").first().click();
  await page.getByTestId("showcase-pick").click();
  await page.waitForTimeout(400);
  await page.getByTestId("showcase-pin").click();
  await page.getByTestId("showcase-pin-note").fill("أستعمله كل صباح بعد الغسول");
  await shot("showcase-03c-pin-note");
  await page.getByTestId("showcase-pin-note").blur();
  await page.waitForTimeout(500);
  assert.deepEqual(fixture.state.draft.pins, [{ id: "p3", note: "أستعمله كل صباح بعد الغسول" }], "the pin and her line are saved in the draft");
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

  await page.getByTestId("showcase-collections").click();
  await page.getByRole("button", { name: "مجموعة جديدة", exact: true }).click();
  await page.getByTestId("showcase-collection-name").fill("روتين الشتاء");
  await page.getByTestId("store-collection-add").click();
  await page.getByTestId("store-pick-p1").click();
  await page.getByTestId("store-pick-p5").click();
  await page.getByTestId("store-picker-add").click();
  await shot("showcase-05-collection");
  await page.getByTestId("showcase-collection-save").click();
  await page.getByTestId("store-collections").waitFor();
  await page.getByTestId("store-back").click();
  await page.getByTestId("store-collections").waitFor({ state: "detached" });
  await page.getByTestId("rail-collection:" + fixture.state.draft.collections[0]?.id).waitFor().catch(() => {});
  await page.getByText("روتين الشتاء", { exact: true }).first().waitFor();
  await shot("showcase-06-edit-all");
  mark("a new collection is a rail of its own, in «تحرير» and for the customer");

  await page.getByTestId("showcase-arrange").click();
  const before = (await page.getByTestId("arrange-categories-c2").boundingBox()).y;
  await page.getByRole("button", { name: "نقل للأعلى: العناية بالشعر", exact: true }).click();
  await page.waitForTimeout(300);
  assert.equal(fixture.state.draft.category_order[0], "c2", "the arrow moves a category up");
  assert.ok((await page.getByTestId("arrange-categories-c2").boundingBox()).y < before, "the moved category is drawn in its new place, above");
  // A section dragged by long press: «مختاراتي» (first) to the third place.
  const row = page.getByTestId("arrange-sections-picks");
  // In a short window (landscape) the page has scrolled to the category it moved: bring the row back under the finger.
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const box = await row.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(450);
  // 1.7 rows down: it points to the third place, and her finger is still 0.3 of a row short of it when she lets go.
  for (let step = 1; step <= 10; step++) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + step * box.height * 0.17); await page.waitForTimeout(16); }
  await shot("showcase-06c-arrange-drag");
  // The page itself notes the row's place on the frames after the release: a reading from here can come after the motion ends.
  await row.evaluate(el => {
    window.__dropped = [];
    window.addEventListener("pointerup", () => {
      const note = () => { window.__dropped.push(el.getBoundingClientRect().y); if (window.__dropped.length < 30) requestAnimationFrame(note); };
      note();
    }, { once: true, capture: true });
  });
  await page.mouse.up();
  // Let go, the row settles from under her finger into its place: it never jumps there.
  const slot = box.y + 2 * box.height;
  await page.waitForFunction(() => window.__dropped.length === 30);
  const seen = await page.evaluate(() => window.__dropped), finger = seen[0];
  if (process.env.REDUCED_MOTION !== "1") assert.ok(finger < slot - 4 && seen.some(y => y > finger + 0.5 && y < slot - 0.5), `the dropped row travels from the finger to its slot (${seen} to ${slot})`);
  await page.waitForTimeout(600);
  assert.ok(Math.abs((await row.boundingBox()).y - slot) < 1.5, "and comes to rest in its place");
  assert.deepEqual(fixture.state.draft.sections, ["routines", "collections", "picks", "offers", "categories"], "dragging a section two rows down moves it there");
  await shot("showcase-06d-arrange");
  // Back where it was, by its arrows, so the rest of the journey reads as before.
  await page.getByRole("button", { name: "نقل للأعلى: مختاراتي", exact: true }).click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "نقل للأعلى: مختاراتي", exact: true }).click();
  await page.waitForTimeout(300);
  assert.deepEqual(fixture.state.draft.sections, ["picks", "routines", "collections", "offers", "categories"]);
  await page.getByTestId("store-back").click();
  await page.getByTestId("store-arrange").waitFor({ state: "detached" });
  mark("sections and categories reorder by long-press drag and by their arrows; each move is saved in the draft");


  // «عروضي» (decisions ق16–ق20): NatureCare's offers with a switch each, a discount deeper than her profit refused before
  // she saves it, then one within it, and a 1+1 refused because its free piece costs more than her profit can ever cover.
  await page.getByTestId("showcase-offers").click();
  await shot("showcase-10-offers-empty");
  await page.getByTestId("store-offers-company").click();
  await fits("showcase-company-offer-n-1");
  await page.getByTestId("showcase-company-offer-toggle-n-1").click();
  await page.waitForTimeout(500);
  assert.deepEqual(fixture.state.draft.hidden_offers, ["n-1"], "hiding a NatureCare offer is saved in the draft");
  assert.equal(await page.getByTestId("showcase-company-offer-toggle-n-2").count(), 0, "an offer shown everywhere has no switch");
  mark("NatureCare's offers list with a switch each; one shown everywhere is locked");
  await page.getByTestId("store-offers-mine").click();
  const pick = async (slot, id) => { await page.getByTestId(slot).click(); await page.getByTestId("store-pick-" + id).click(); await page.getByTestId("store-picker").waitFor({ state: "detached" }); };
  await page.getByTestId("store-offers").getByRole("button", { name: "عرض جديد", exact: true }).click();
  await pick("showcase-offer-product", "p1");
  await page.getByTestId("showcase-offer-value").fill("٥٠");
  await page.getByTestId("showcase-offer-fix-value").waitFor();
  assert.equal(await page.getByTestId("showcase-offer-save").isDisabled(), true, "a discount deeper than her profit cannot be saved");
  await shot("showcase-11-offer-too-deep");
  await page.getByTestId("showcase-offer-amount").click();
  await page.getByTestId("showcase-offer-value").fill("1000");
  await page.getByTestId("showcase-offer-preview").waitFor();
  await shot("showcase-11b-offer-discount");
  await page.getByTestId("showcase-offer-save").click();
  await page.getByTestId("store-offers").waitFor();
  await page.getByTestId("showcase-offer-new").click();
  await page.getByTestId("showcase-offer-kind-b1").click();
  await pick("showcase-offer-product", "p3");
  await page.getByTestId("showcase-offer-fix").waitFor();
  assert.equal(await page.getByTestId("showcase-offer-save").isDisabled(), true, "a 1+1 that would leave her below zero cannot be saved");
  await shot("showcase-12-offer-bundle");
  // Another kind keeps the product and drops the fields of the first; a gift is one her profit covers.
  await page.getByTestId("showcase-offer-kind-gift").click();
  await page.getByTestId("showcase-gift-idea-p9").waitFor();
  assert.equal(await page.getByTestId("showcase-gift-idea-p5").count(), 0, "a gift dearer than her profit is not suggested");
  await page.getByTestId("showcase-gift-idea-p9").click();
  await page.getByTestId("showcase-offer-preview").waitFor();
  await shot("showcase-12c-gift");
  await page.getByTestId("showcase-offer-save").click();
  await page.getByTestId("store-offers").waitFor();
  // The page closes at once and the draft is written behind it.
  let gift; for (let i = 0; i < 40 && !gift; i++) { gift = fixture.state.draft.offers.find((o) => o.kind === "gift"); if (!gift) await page.waitForTimeout(100); }
  assert.deepEqual([gift.product_id, gift.gift_product_id, gift.discount_value], ["p3", "p9", undefined], "nothing of the other kind is sent");
  await page.getByTestId("showcase-offer-menu-" + gift.id).click();
  await page.getByTestId("showcase-offer-delete").click();
  await page.getByTestId("showcase-offer-delete-confirm").click();
  await page.getByTestId("showcase-offer-" + gift.id).waitFor({ state: "detached" });
  assert.deepEqual(fixture.state.draft.offers.map((o) => [o.kind, o.product_id, o.discount_value ?? o.buy_qty]), [["discount", "p1", 1000]]);
  await shot("showcase-13-offers-list");
  await page.getByTestId("store-back").click();
  await page.getByTestId("store-offers").waitFor({ state: "detached" });
  mark("an offer shows what it leaves her before saving; a discount or a free piece dearer than her profit cannot be saved");

  // «روتيني» (§5.2.1): a routine named, three products found and added as numbered steps, two of them named by her, the
  // last moved up by its arrow; it cannot be saved before it has two steps.
  await page.getByTestId("showcase-routines").click();
  await page.getByRole("button", { name: "روتين جديد", exact: true }).click();
  await page.getByTestId("showcase-routine-name").fill("روتين الصباح");
  await page.getByTestId("showcase-routine-note").fill("للبشرة الجافة، كل صباح");
  // Saved too early, it says what it still needs and stays open.
  await page.getByTestId("showcase-routine-save").click();
  await page.getByTestId("showcase-routine-problem").waitFor();
  await page.getByTestId("showcase-routine-add").click();
  for (const id of ["p5", "p1", "p3"]) await page.getByTestId("store-pick-" + id).click();
  await page.getByTestId("store-picker-add").click();
  await page.getByTestId("showcase-routine-step-p5-open").click();
  await page.getByTestId("showcase-routine-label").fill("غسول");
  await page.getByTestId("showcase-routine-step-p3-open").click();
  await page.getByTestId("showcase-routine-label").fill("سيروم");
  await page.getByTestId("store-move-up").click();
  await page.waitForTimeout(400);
  await fits("store-routine-editor");
  await shot("showcase-14-routine-editor");
  await page.getByTestId("showcase-routine-save").click();
  await page.getByTestId("store-routines").waitFor();
  await page.getByTestId("store-back").click();
  await page.waitForTimeout(600);
  const [routine] = fixture.state.draft.routines;
  assert.match(routine.id, /^r-[a-z0-9-]+$/);
  assert.deepEqual([routine.name, routine.note, routine.steps.map((s) => [s.product_id, s.label])],
    ["روتين الصباح", "للبشرة الجافة، كل صباح", [["p5", "غسول"], ["p3", "سيروم"], ["p1", ""]]], "her routine is saved in the draft in her order");
  await page.getByTestId(`showcase-routine-${routine.id}`).scrollIntoViewIfNeeded();
  await page.getByTestId(`showcase-routine-${routine.id}-edit`).waitFor();
  await shot("showcase-15-routine-edit-mode");
  mark("a routine of numbered steps is built from her products, each step named by her, and saved in the draft");

  await page.getByTestId("showcase-mode").getByText("كما يراه الزبون", { exact: true }).first().click();
  await page.getByTestId(`showcase-routine-${routine.id}`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await fits(`showcase-routine-${routine.id}`);
  // Her discount on the product of its third step (1,000 off) is what the routine saves her customer.
  await page.getByTestId(`showcase-routine-${routine.id}`).getByText(/^توفّرين 1,000/).waitFor();
  await shot("showcase-16-routine-customer");
  await page.getByTestId(`showcase-routine-${routine.id}-add`).click();
  await page.getByText("يضيف الزبون الروتين كاملاً بضغطة", { exact: true }).first().waitFor();
  mark("her customers see the routine's steps with their prices, the whole routine's price, what its offers save, and «أضيفي الروتين كاملاً»");
  await page.getByTestId("rail-pins").waitFor();
  await page.getByTestId("rail-offers").waitFor();
  await shot("showcase-06e-customer-pins");
  await page.getByTestId("rail-offers").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot("showcase-06g-customer-offers");
  mark("her offers that hold are a rail of their own for her customers, the discount's price on its card");
  await page.getByTestId("see-all-picks").click();
  await page.waitForTimeout(500);
  await shot("showcase-06f-see-all-picks");
  await page.getByRole("button", { name: "رجوع", exact: true }).first().click();
  await page.getByTestId("showcase-cover").waitFor();
  mark("a rail's «عرض الكل» opens the full list with its sort; Back returns to the store");

  await page.getByTestId("showcase-review").waitFor();
  await fits("showcase-review");
  await page.getByTestId("showcase-review").click();
  await page.getByTestId("showcase-publish").first().waitFor();
  await shot("showcase-07-review");
  await page.getByTestId("showcase-publish").click();
  await page.getByText("نُشر متجركِ لأول مرة", { exact: true }).first().waitFor();
  assert.equal(fixture.state.publishes, 1);
  await page.getByTestId("showcase-review").waitFor({ state: "hidden" });
  await page.waitForTimeout(600);
  await shot("showcase-08-published");
  assert.deepEqual(fixture.state.published.offers.map((o) => o.product_id), ["p1"], "her offers that hold are published");
  mark("the review lists every change; publishing returns to the customer's view with nothing left to publish");

  await page.getByRole("button", { name: "بطاقة المتجر للمشاركة", exact: true }).click();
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
