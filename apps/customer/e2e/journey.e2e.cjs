// The owner's own acceptance journey (25 December 2026) on a small phone, from her seller's link and without an account:
// a mistyped search corrected, a product and back to the same place, a question from a card, two pieces, delete and undo,
// the area and its fee, then filters, sections and what she saved.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const { firstAddress } = require("./steps.cjs");

const PORT = 8787, BASE = `http://127.0.0.1:${PORT}`, OIL = "00000000-0000-4000-8000-000000000004";
let server, stores, browser, page;
before(async () => {
  server = spawn(process.execPath, [path.resolve(__dirname, "../../../scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  stores = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line).stores); });
    server.on("exit", (code) => reject(new Error(`server stopped (${code})`)));
    setTimeout(() => reject(new Error("the local store did not start")), 120000).unref();
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: "/opt/pw-browsers/chromium" });
  page = await (await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "ar-SY" })).newPage();
  page.setDefaultTimeout(15000);
});
after(async () => { await browser?.close(); server?.kill(); });
const id = (name) => page.getByTestId(name);
const starts = (name) => page.locator(`[data-testid^="${name}"]`);

test("her seller's link opens the store; a mistyped search is corrected, and the words she typed stay one tap away", async () => {
  await page.goto(`${BASE}/s/${stores.sara}`);
  await starts("card-").first().waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "nothing stands between the link and the store");
  await id("store-search").last().fill("زيت الارغنن");
  await page.getByText(/^اعرض «/).first().click();
  await id(`tile-${OIL}`).waitFor();
  assert.match(decodeURIComponent(page.url()), /was=زيت\+الارغنن/);
});

test("a product opens with its price; Back returns to the same results", async () => {
  const words = await id("store-search").last().inputValue();
  await id(`tile-${OIL}`).click();
  await id("product").waitFor();
  assert.match(await id("product").innerText(), /٥٨\s*ل\.س/);
  await page.goBack();
  await id(`tile-${OIL}`).waitFor();
  assert.equal(await id("store-search").last().inputValue(), words);
});

test("«اسأل» on the card writes a question about that product, sends nothing, and Back is her results", async () => {
  let sent = 0;
  page.on("request", (r) => { if (/customer_chat_send/.test(r.url())) sent++; });
  await id(`options-${OIL}`).click();
  await id(`ask-${OIL}`).click();
  await id("chat-field").waitFor();
  assert.match(await id("draft-product").innerText(), /الأرغان/);
  await id("chat-field").fill("هل يناسب الشعر الجاف؟");
  assert.equal(sent, 0);
  await page.goBack();
  await id(`tile-${OIL}`).waitFor();
});

test("two pieces, their total, delete and undo, then her area and its fee; the store never says a missing fee is zero", async () => {
  await id(`tile-${OIL}`).click();
  await id("product-qty-plus").click();
  // The bag waits for the petal: no count while it is still in the air.
  await page.evaluate(() => { const seen = (window.__early = []); new MutationObserver(() => { if (document.querySelector('[data-testid="petal"]')) seen.push(document.querySelector('[data-testid="product-cart"]')?.textContent ?? ""); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await id("product-add").click();
  await id("product-view-cart").click();
  const early = await page.evaluate(() => window.__early);
  assert.ok(early.length && early.every((x) => !/٢/.test(x)), `the bag counted before the petal landed: ${early}`);
  const value = page.locator('[data-testid^="cart-qty-"][data-testid$="-value"]').first();
  assert.equal((await value.innerText()).trim(), "٢");
  assert.match(await starts("cart-sum-").first().innerText(), /١١٦/);
  // The cart is a named region beside the tabs. The area picker above it is the dialog.
  const basket = page.getByRole("region", { name: "السلة", exact: true });
  assert.equal(await basket.getAttribute("data-testid"), "cart-sheet");
  assert.equal(await basket.getAttribute("aria-modal"), null);
  const inside = () => page.evaluate(() => document.activeElement?.closest('[role="dialog"],[role="region"][data-testid="cart-sheet"]')?.getAttribute("aria-label") ?? null);
  assert.equal(await inside(), "السلة");
  const held = async () => { const seen = new Set(); for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); seen.add(await inside()); } assert.deepEqual([...seen].sort(), ["السلة"]); };
  await held();
  await starts("cart-remove-").first().click();
  await id("cart-empty").waitFor();
  assert.match(await id("cart-undo").innerText(), /أزلنا/);
  assert.equal(await page.getByTestId("toast-action").count(), 0, "said once, in the cart, never over it");
  await held();
  await page.getByRole("button", { name: /تراجع/ }).first().click();
  assert.equal((await value.innerText()).trim(), "٢");
  const fee = await id("cart-delivery-fee").count() ? await id("cart-delivery-fee").innerText() : "";
  assert.doesNotMatch(fee, /(^|\D)٠\s*ل\.س/);
  await id("cart-area").click();
  await page.getByText("Damascus").last().waitFor();
  await page.getByRole("dialog").filter({ hasText: "Damascus" }).waitFor();
  assert.notEqual(await inside(), "السلة");
  await page.keyboard.press("Escape");
  await page.getByText("Damascus").last().waitFor({ state: "detached" });
  assert.equal(await inside(), "السلة", "Escape closes the area alone, and the focus is back in the cart");
  await id("cart-area").click();
  await page.getByText("Damascus").last().click();
  await page.getByText("Mazza").last().click();
  await id("cart-delivery-fee").waitFor();
  await page.reload();
  await value.waitFor();
  assert.equal((await value.innerText()).trim(), "٢", "the cart and the area are there after a reload");
  assert.match(await id("cart-area").innerText(), /Mazza/);
});

test("the sections, a filter and its way off, and a saved product", async () => {
  await page.goto(`${BASE}/s/${stores.sara}/sections`);
  await id("sections").waitFor();
  await starts("section-").first().waitFor();
  await page.goto(`${BASE}/s/${stores.sara}?sec=all`);
  await id(`save-${OIL}`).click();
  await id("open-filters").click();
  await page.getByRole("dialog").waitFor();
  await id("filter-avail").click();
  await id("filter-show").click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.match(page.url(), /avail/);
  await page.goBack();
  assert.doesNotMatch(page.url(), /avail/, "Back takes the filter off");
  await page.goto(`${BASE}/s/${stores.sara}/saved`);
  await id(`tile-${OIL}`).waitFor();
});

test("the area she gave in the cart is already in the confirmation", async () => {
  await page.goto(`${BASE}/s/${stores.sara}/checkout`);
  await id("sign-in-phone").or(id("checkout-open-sign-in")).first().waitFor();
  if (await id("checkout-open-sign-in").count()) await id("checkout-open-sign-in").click();
  await id("sign-in-phone").fill("0944300777");
  await id("sign-in-send").click();
  await id("sign-in-code").locator("input").first().fill((await id("sign-in-demo").innerText()).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).match(/\d{4,8}/)[0]);
  await id("sign-in-name").fill("زبونة الرحلة");
  await id("sign-in-name-done").click();
  await id("newAddress").waitFor();
  await id("address-area").locator("option:checked").filter({hasText:"Mazza"}).waitFor({state:"attached"});
  await firstAddress(page);
  await id("checkout-place").waitFor();
  await page.getByText("Mazza").first().waitFor();
  await id("checkout-confirm").filter({ hasText: "·" }).waitFor();
});
