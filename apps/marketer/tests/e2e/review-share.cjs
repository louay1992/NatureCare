// Sharing and media on the web build, served with the production Content-Security-Policy (PRODUCTION_CSP) and synthetic
// server answers only. The browser's share sheet is replaced by a recorder that behaves like iOS Safari: it refuses a
// share that does not come straight from a tap (NotAllowedError when navigator.userActivation is no longer active).
//  1. «مشاركة البطاقة» (product card): the PNG is prepared before the tap and handed to navigator.share inside the tap.
//     A refused share turns the button into «اضغطي للمشاركة»; where pictures cannot be shared, «حفظ الصورة» opens.
//     A product photo on a host without CORS shows the NatureCare mark in the card, and says so.
//  2. «عرض المزيد» appears for a short description that still wraps past three lines.
//  3. The shipping receipt: the photo is fetched when the sheet opens and shared from the tap with the message; the
//     message alone is copied where the browser has no share sheet.
//  4. «شاركي إنجازك» (a new tier): the card is captured after the tap; when the browser no longer counts that tap the
//     button turns into «شاركي الصورة الآن» and the next tap shares it.
//  5. The profile photo: the picked photo opens in «ضبط الصورة الشخصية» (drag, zoom), is saved as a 512 px JPEG under
//     the server's 2 MB limit, and shows on the account.
// SHARE_PART=ambience instead: the occasion greeting on the Plus card, prepared while she composes and shared in the tap.
// PRODUCTION_CSP=<the site's Netlify config> REVIEW_SHARE=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// iPhone: BROWSER_ENGINE=webkit IS_MOBILE=1 VIEWPORT_WIDTH=390 VIEWPORT_HEIGHT=844 USER_AGENT="<iPhone Safari>".
// Android: IS_MOBILE=1 VIEWPORT_WIDTH=412 VIEWPORT_HEIGHT=915 USER_AGENT="<Android Chrome>". Also 320 and 1280 wide.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openAllProducts } = require("./products-entry.cjs");

const corsPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");

function createShareFixture(orders, catalog) {
  const shipping = require("./review-shipping.cjs").createShippingFixture(orders);
  const ambienceReview = require("./review-ambience.cjs");
  const ambience = process.env.SHARE_PART === "ambience" ? ambienceReview.createAmbienceFixture() : null;
  if (ambience) ambience.answer = ambienceReview.answer("eid_fitr");
  const celebration = ambience ? null : require("./review-celebration.cjs").createCelebrationFixture();
  // A short description that still wraps past three lines (line breaks), and a product whose photo host sends no CORS.
  catalog.products[2].description = "سيروم خفيف\nيرطّب البشرة\nيوحّد اللون\nمناسب للبشرة الحساسة";
  catalog.products[1].media = [{ kind: "image", url: "https://nocors.test/photo.png" }];
  const state = { uploads: [], avatar: null, celebration, ambience };
  return {
    state,
    async route(r, u, j) {
      const name = u.pathname.split("/").pop();
      if (u.pathname.includes("/storage/v1/object/marketer-avatars/") && r.request().method() === "POST") {
        const body = r.request().postDataBuffer();
        state.uploads.push(body);
        state.avatar = body;
        j({ Key: "marketer-avatars/u1/avatar.jpg" });
        return true;
      }
      if (u.pathname.includes("/storage/v1/object/sign/marketer-avatars/") && r.request().method() === "POST") {
        j({ signedURL: "/object/sign/marketer-avatars/u1/avatar.jpg?token=t" });
        return true;
      }
      if (u.pathname.includes("/storage/v1/object/sign/marketer-avatars/")) {
        r.fulfill({ body: state.avatar ?? corsPng, contentType: "image/jpeg", headers: { "access-control-allow-origin": "*" } });
        return true;
      }
      if (name === "marketer_account" || name === "marketer_update_profile") {
        j({ id: "u1", name: "ليلى حسن", phone: "0912345678", avatar_path: state.avatar ? "u1/avatar.jpg" : null });
        return true;
      }
      if (ambience?.route(r, u, j)) return true;
      if (celebration?.route(r, u, j)) return true;
      return shipping.route(r, u, j);
    },
  };
}

/** A large photo file (as a phone camera makes them) with a face-like disc off centre, written to disk. */
async function makePhoto(page, file) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400; canvas.height = 1800;
    const g = canvas.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 2400, 1800);
    sky.addColorStop(0, "#d9c7a0"); sky.addColorStop(1, "#4f6b52");
    g.fillStyle = sky; g.fillRect(0, 0, 2400, 1800);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `hsla(${(i * 37) % 360},40%,50%,0.25)`; g.fillRect((i * 97) % 2400, (i * 53) % 1800, 14, 14); }
    g.fillStyle = "#f2d2b6"; g.beginPath(); g.arc(1500, 820, 420, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#3b2a20"; g.beginPath(); g.arc(1360, 760, 46, 0, Math.PI * 2); g.arc(1640, 760, 46, 0, Math.PI * 2); g.fill();
    return canvas.toDataURL("image/png");
  });
  fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
}

async function runShareReview({ page, ctx, shot, out, fixture }) {
  const { width: w, height: h } = page.viewportSize();
  const webkit = ctx.browser().browserType().name() === "webkit";
  const tag = `${webkit ? "iphone" : "chromium"}-${w}`;
  const snap = (n) => shot(`share-${tag}-${n}`);
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
  const evidence = path.join(out, `share-${tag}-files`);
  fs.mkdirSync(evidence, { recursive: true });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  // Product photos with CORS (as Supabase storage serves them); nocors.test sends none.
  const icon = path.join(__dirname, "../../assets/marketer-icon.png");
  await page.route("https://img.test/**", (r) => r.fulfill({ path: icon, contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
  // Another site's origin in the header (Playwright would add a matching one to a fulfilled CORS request otherwise).
  await page.route("https://nocors.test/**", (r) => r.fulfill({ path: icon, contentType: "image/png", headers: { "access-control-allow-origin": "https://elsewhere.example" } }));
  const csp = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text().slice(0, 300)); });

  // The recorder in place of the share sheet (installed in the running page).
  const recorder = () => page.evaluate(() => {
    window.__shares = [];
    window.__shareMode = "ok";
    Object.defineProperty(navigator, "canShare", { configurable: true, value: (d) => window.__shareMode === "nofiles" ? !(d && d.files && d.files.length) : true });
    Object.defineProperty(navigator, "share", { configurable: true, get: () => window.__shareMode === "none" ? undefined : (d) => {
      const active = navigator.userActivation ? navigator.userActivation.isActive : "unknown";
      const entry = { active, text: d.text, title: d.title, files: (d.files || []).map((f) => ({ name: f.name, type: f.type, size: f.size })) };
      window.__shares.push(entry);
      if (d.files && d.files[0]) { const reader = new FileReader(); reader.onload = () => { entry.data = reader.result; }; reader.readAsDataURL(d.files[0]); }
      if (active === false) return Promise.reject(new DOMException("The request is not allowed by the user agent", "NotAllowedError"));
      if (window.__shareMode === "blocked") return Promise.reject(new DOMException("The request is not allowed by the user agent", "NotAllowedError"));
      if (window.__shareMode === "cancel") return Promise.reject(new DOMException("Share canceled", "AbortError"));
      return new Promise((resolve) => setTimeout(resolve, 200));
    } });
  });
  const mode = (m) => page.evaluate((m) => { window.__shareMode = m; }, m);
  const shares = () => page.evaluate(() => window.__shares);
  const lastShare = async () => {
    await page.waitForFunction(() => window.__shares.length && (!window.__shares.at(-1).files.length || window.__shares.at(-1).data));
    return (await shares()).at(-1);
  };
  const keep = (entry, name) => fs.writeFileSync(path.join(evidence, name), Buffer.from(entry.data.split(",")[1], "base64"));

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor({ timeout: 20000 });
  await recorder();

  if (fixture.state.ambience) {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("NatureCare Plus").click();
    await page.getByTestId("plus-mark").waitFor();
    await page.getByTestId("ambience-title").click();
    await page.getByTestId("ambience-share").click();
    await page.getByRole("dialog", { name: "شاركي التهنئة" }).waitFor();
    const greet = page.getByTestId("ambience-share-send");
    const greetReady = () => page.waitForFunction(() => { const b = document.querySelector('[data-testid="ambience-share-send"]'); return b && b.getAttribute("aria-busy") !== "true" && b.getAttribute("aria-disabled") !== "true"; }, null, { timeout: 20000 });
    await page.waitForTimeout(150);
    await snap("a1-greeting-preparing");
    await greetReady();
    await snap("a2-greeting-ready");
    await greet.click();
    const first = await lastShare();
    assert.ok(first.active === true || first.active === "unknown", "the greeting is shared inside the tap");
    assert.equal(first.files[0].type, "image/png");
    keep(first, "greeting.png");
    // A new signature: the card is prepared again while she looks at it, then shared in one tap.
    await page.getByRole("radio", { name: "توقيع آخر" }).click();
    await page.getByRole("textbox", { name: "اسم التوقيع", exact: true }).fill("ليلى وعائلتها");
    await page.waitForTimeout(100);
    await greetReady();
    await greet.click();
    const second = await lastShare();
    assert.match(second.text, /ليلى وعائلتها/);
    keep(second, "greeting-signed.png");
    await snap("a3-greeting-shared");
    await mode("nofiles");
    await greet.click();
    await page.getByTestId("image-save-picture").waitFor();
    await page.waitForTimeout(400);
    await snap("a4-greeting-save");
    assert.deepEqual(csp, [], "nothing is refused by the production CSP");
    return;
  }

  // 1. The product card.
  const openProduct = async (name) => {
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await openAllProducts(page);
    await page.getByRole("button", { name, exact: true }).filter({ visible: true }).first().click();
  };
  await openProduct("كريم مرطّب");
  await button("مشاركة المنتج").click();
  const send = page.getByTestId("product-share-send");
  await send.waitFor();
  await snap("01-card-preparing");
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="product-share-send"]'); return b && b.getAttribute("aria-disabled") !== "true" && b.getAttribute("aria-busy") !== "true"; }, null, { timeout: 15000 });
  await snap("02-card-ready");
  await send.click();
  const card = await lastShare();
  assert.equal(card.active, webkit && card.active === "unknown" ? "unknown" : true, "navigator.share runs inside the tap");
  assert.deepEqual(card.files.map((f) => [f.name, f.type]), [["NatureCare-product.png", "image/png"]]);
  assert.ok(card.files[0].size > 2000, "a real picture, not an empty capture");
  keep(card, "product-card.png");
  const pngBytes = fs.readFileSync(path.join(evidence, "product-card.png"));
  assert.equal(pngBytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  // A cancelled share sheet says nothing.
  await mode("cancel");
  await send.click();
  await page.waitForTimeout(400);
  assert.equal(await page.getByText("تعذّر", { exact: false }).filter({ visible: true }).count(), 0, "a cancel is not an error");
  // The browser refuses: «اضغطي للمشاركة», then the next tap shares the same card.
  await mode("blocked");
  await send.click();
  await button("اضغطي للمشاركة").waitFor();
  await snap("03-card-tap-again");
  await mode("ok");
  const before = (await shares()).length;
  await button("اضغطي للمشاركة").click();
  await page.waitForFunction((n) => window.__shares.length > n, before);
  await button("مشاركة البطاقة").waitFor();
  // No file sharing (a desktop browser): the card opens to be saved.
  await mode("nofiles");
  await send.click();
  await page.getByTestId("image-save-picture").waitFor();
  await page.waitForTimeout(400);
  await snap("04-card-save-sheet");
  const hint = await page.getByTestId("image-save-hint").innerText();
  if (webkit) assert.match(hint, /اضغطي مطوّلاً/, "iPhone keeps the picture from a long press");
  else {
    assert.match(hint, /نزّلي الصورة/);
    const download = page.waitForEvent("download");
    await page.getByTestId("image-save-download").click();
    assert.equal((await download).suggestedFilename(), "NatureCare-product.png");
  }
  await page.getByTestId("image-save-done").click();
  await page.getByTestId("image-save-picture").waitFor({ state: "detached" });
  await mode("ok");
  await button("إغلاق").last().click();
  await page.getByTestId("product-share-send").waitFor({ state: "detached" });

  // 1b. A photo host without CORS: the mark in its place, said in words; the card is still shared.
  await button("رجوع").first().click().catch(() => {});
  await openProduct("شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر");
  await button("مشاركة المنتج").click();
  await page.getByTestId("product-share-stand-in").waitFor({ timeout: 15000 });
  await page.getByTestId("product-share-cors").waitFor();
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="product-share-send"]'); return b && b.getAttribute("aria-disabled") !== "true" && b.getAttribute("aria-busy") !== "true"; }, null, { timeout: 15000 });
  await snap("05-card-no-cors");
  await page.getByTestId("product-share-send").click();
  keep(await lastShare(), "product-card-no-cors.png");
  await button("إغلاق").last().click();
  await page.getByTestId("product-share-send").waitFor({ state: "detached" });

  // 2. «عرض المزيد» for a short description of four lines.
  await button("رجوع").first().click().catch(() => {});
  await openProduct("سيروم فيتامين سي");
  const more = button("عرض المزيد");
  await more.scrollIntoViewIfNeeded();
  await more.waitFor({ timeout: 8000 });
  await snap("06-description-clamped");
  await more.click();
  await button("عرض أقل").waitFor();
  await snap("07-description-open");
  await button("رجوع").first().click().catch(() => {});

  // 3. The shipping receipt photo and message.
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await page.getByText("سلمى الحلبي", { exact: true }).filter({ visible: true }).first().click();
  const shareCustomer = page.getByRole("button", { name: /شارك مع الزبون/ }).filter({ visible: true }).first();
  await shareCustomer.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('[role="button"]')].some((b) => /شارك مع الزبون/.test(b.getAttribute("aria-label") || b.textContent) && b.getAttribute("aria-disabled") !== "true"), null, { timeout: 15000 });
  await shareCustomer.click();
  const photo = page.getByTestId("shipping-share-photo");
  await photo.waitFor();
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="shipping-share-photo"]'); return b && b.getAttribute("aria-busy") !== "true"; }, null, { timeout: 15000 });
  await snap("08-receipt-ready");
  await photo.click();
  const receipt = await lastShare();
  assert.equal(receipt.files[0].name, "naturecare-shipping-notice-201.jpg");
  assert.match(receipt.text, /ZJ-5530012/);
  assert.ok(receipt.active === true || receipt.active === "unknown", "the receipt is shared inside the tap");
  await page.getByText("فُتحت قائمة المشاركة", { exact: false }).waitFor();
  await snap("09-receipt-shared");
  // No share sheet at all: the message is copied, and she is told.
  await mode("none");
  await page.getByTestId("shipping-share-text").click();
  await page.getByText(/نُسخ النص، الصقيه في المحادثة|لا يدعم هذا المتصفح المشاركة/).waitFor();
  await snap("10-message-copied");
  await mode("ok");
  await page.keyboard.press("Escape");
  await page.getByTestId("shipping-share-photo").waitFor({ state: "detached" });

  // 4. The tier celebration card. The first visit remembers the starting tier; a delivery then crosses 500 points.
  const openClub = async () => {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("NatureCare Plus").click();
    await page.getByLabel("رصيدكِ 210 نقطة متاحة", { exact: true }).waitFor({ timeout: 15000 });
  };
  await openClub();
  await page.waitForTimeout(2500);
  await button("رجوع").click();
  Object.assign(fixture.state.celebration, { points: 520, tierUp: { id: 41, tier_id: 2, at: new Date().toISOString() } });
  await openClub();
  const party = page.getByTestId("tier-celebration");
  await party.waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  // The browser no longer counts the tap by the time the card is captured (an iPhone with a slow capture): the
  // first share is refused, the button turns into «شاركي الصورة الآن», and the second tap shares the kept picture.
  await mode("blocked");
  const count = (await shares()).length;
  await page.getByTestId("celebration-share").click();
  const nowButton = party.getByRole("button", { name: "شاركي الصورة الآن", exact: true });
  await nowButton.waitFor({ timeout: 20000 });
  assert.equal((await shares()).length, count + 1, "the first attempt reached the share sheet");
  await snap("14-tier-tap-again");
  await mode("ok");
  await nowButton.click();
  await page.waitForFunction((n) => window.__shares.length > n, count + 1);
  const tierCard = await lastShare();
  assert.notEqual(tierCard.active, false, "the tier card is shared inside the second tap");
  assert.equal(tierCard.files[0].type, "image/png");
  keep(tierCard, "tier-card.png");
  await snap("15-tier-shared");
  await party.getByRole("button", { name: "متابعة", exact: true }).click();
  await party.waitFor({ state: "detached", timeout: 8000 });

  // 5. The profile photo.
  const photoFile = path.join(evidence, "camera-photo.png");
  await makePhoto(page, photoFile);
  console.log(`picked photo: ${fs.statSync(photoFile).size} bytes`);
  await page.getByRole("tab", { name: "حسابي", exact: true }).click();
  await button("الملف والأمان").click();
  const chooser = page.waitForEvent("filechooser");
  await button("اختيار صورة شخصية").click();
  await (await chooser).setFiles(photoFile);
  const frame = page.getByTestId("photo-crop-frame");
  await frame.waitFor();
  await page.waitForTimeout(500);
  await snap("11-photo-crop");
  const box = await frame.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 + 10, { steps: 8 });
  await page.mouse.up();
  await button("تكبير الصورة").click();
  await page.waitForTimeout(400);
  await snap("12-photo-crop-zoomed");
  await page.getByTestId("photo-crop-save").click();
  await page.getByTestId("photo-crop-frame").waitFor({ state: "detached", timeout: 15000 });
  const jpeg = fixture.state.uploads.at(-1);
  assert.ok(jpeg && jpeg[0] === 0xff && jpeg[1] === 0xd8, "a JPEG reaches the server");
  assert.ok(jpeg.length < 2 * 1024 * 1024, "under the server's 2 MB limit");
  fs.writeFileSync(path.join(evidence, "avatar.jpg"), jpeg);
  await page.getByText("حُفظت الصورة الشخصية.", { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await snap("13-photo-saved");

  assert.deepEqual(csp, [], "nothing is refused by the production CSP");
  console.log("shares:", JSON.stringify((await shares()).map(({ data, ...rest }) => rest)));
}

module.exports = { createShareFixture, runShareReview };
