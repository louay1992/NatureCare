// The look of the components, measured on the guide (/guide) at 360 and 390: size, colour, shape and type of each part
// against e2e/look.json. It fails when a component changes without anyone meaning it; a change that is meant is recorded
// with LOOK=update, and the file's diff shows the reviewer exactly what became different. Measures, not pixels: fonts are
// drawn differently from machine to machine, a button's height is not.
// The second half is the owner's cart check: at 320, 344 and 360, a long name and a larger text, every control whole and hit.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const { add } = require("./steps.cjs");

const PORT = 8787, BASE = `http://127.0.0.1:${PORT}`, FILE = path.join(__dirname, "look.json"), OIL = "00000000-0000-4000-8000-000000000004";
let server, stores, browser;
before(async () => {
  server = spawn(process.execPath, [path.resolve(__dirname, "../../../scripts/customer-store-local.cjs"), "--port", String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  stores = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const line = out.split("\n").find((l) => l.startsWith("{")); if (line) resolve(JSON.parse(line).stores); });
    server.on("exit", (code) => reject(new Error(`server stopped (${code})`)));
    setTimeout(() => reject(new Error("the local store did not start")), 120000).unref();
  });
  browser = await chromium.launch(process.env.CI ? {} : { executablePath: "/opt/pw-browsers/chromium" });
});
after(async () => { await browser?.close(); server?.kill(); });
const phone = async (width, height) => (await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: "ar-SY", reducedMotion: "reduce" })).newPage();

test("the components look as recorded, at 360 and 390", async () => {
  const now = {};
  for (const width of [360, 390]) {
    const page = await phone(width, 800);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${BASE}/guide`);
    await page.getByTestId("guide").waitFor();
    await page.waitForTimeout(900);
    now[width] = await page.evaluate(() => {
      const out = {};
      for (const part of document.querySelectorAll('[data-testid^="guide-"]')) {
        const seen = [];
        for (const e of part.querySelectorAll('[role="button"],[role="link"],[role="heading"],input,[data-testid]')) {
          const r = e.getBoundingClientRect(), c = getComputedStyle(e), text = [...e.querySelectorAll("div,span")].concat(e).find((x) => [...x.childNodes].some((n) => n.nodeType === 3)), t = text && getComputedStyle(text);
          seen.push([e.dataset.testid || (e.getAttribute("aria-label") || e.textContent).slice(0, 24), Math.round(r.width), Math.round(r.height), c.backgroundColor, c.borderRadius, t ? `${t.fontSize} ${t.color} ${t.fontFamily.split(",")[0]}` : ""].join(" | "));
        }
        out[part.dataset.testid] = seen;
      }
      return out;
    });
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: no sideways scroll`);
    await page.context().close();
  }
  if (process.env.LOOK === "update") { fs.writeFileSync(FILE, `${JSON.stringify(now, null, 1)}\n`); return; }
  const was = JSON.parse(fs.readFileSync(FILE, "utf8"));
  // A pixel either way in a size is rounding; everything else is a change.
  const near = (a, b) => { const x = a.split(" | "), y = b.split(" | "); return x.length === y.length && x.every((v, i) => v === y[i] || ((i === 1 || i === 2) && Math.abs(v - y[i]) <= 1)); };
  const changed = [];
  for (const width of Object.keys(was)) for (const part of new Set([...Object.keys(was[width]), ...Object.keys(now[width] ?? {})])) {
    const a = was[width][part] ?? [], b = now[width]?.[part] ?? [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) if (!a[i] || !b[i] || !near(a[i], b[i])) changed.push(`${width} ${part}: ${a[i] ?? "(none)"} -> ${b[i] ?? "(none)"}`);
  }
  assert.deepEqual(changed, [], "a component looks different; if that is meant, run with LOOK=update and commit look.json");
});

test("in the cart every control is whole and answers a tap, on the smallest phones and with larger text", async () => {
  for (const [width, height, zoom] of [[320, 640, 1], [344, 882, 1], [360, 740, 1], [360, 740, 1.3], [320, 640, 1.3]]) {
    const at = `${width}${zoom > 1 ? " large" : ""}`, page = await phone(width, height);
    const long = "زيت الأرغان النقي المعصور على البارد للشعر الجاف والمتقصف والبشرة الحساسة NATURAL ARGAN 200ml";
    await page.route("**/rest/v1/rpc/customer_store_{light,sync}", async (route) => {
      const response = await route.fetch(), body = await response.json();
      for (const p of body.products ?? []) if (p.id === OIL) p.name = long;
      await route.fulfill({ response, json: body });
    });
    await page.goto(`${BASE}/s/${stores.sara}/p/${OIL}`);
    await add(page);
    await page.goto(`${BASE}/s/${stores.sara}?cart`);
    await page.locator('[data-testid^="cart-line-"]').first().waitFor();
    if (zoom > 1) await page.evaluate((z) => { document.body.style.zoom = String(z); }, zoom);
    await page.waitForTimeout(700);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `cart-${at.replace(" ", "-")}.png`) });
    const of = (start, end = "") => page.locator(`[data-testid^="${start}"]${end && `[data-testid$="${end}"]`}`).first();
    const count = async () => (await of("cart-qty-", "-value").innerText()).trim();
    const whole = async (name, control) => {
      const said = await control.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const over = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9]].map(([x, y]) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)).filter((f) => !f || (f !== e && !e.contains(f)))
          .map((f) => f?.closest("[data-testid]")?.dataset.testid ?? "nothing");
        return { in: r.left >= 0 && r.right <= innerWidth + 0.5, big: r.width >= 43.5 && r.height >= 43.5, over };
      });
      assert.deepEqual(said, { in: true, big: true, over: [] }, `${at}: ${name}`);
    };
    const plus = of("cart-qty-", "-plus"), minus = of("cart-qty-", "-minus"), remove = of("cart-remove-");
    await whole("plus", plus);
    await plus.click();
    assert.equal(await count(), "٢", `${at}: one more`);
    await whole("minus", minus);
    await whole("remove", remove);
    await minus.click();
    assert.equal(await count(), "١", `${at}: one fewer`);
    await plus.click();
    await remove.click();
    await page.locator('[data-testid^="cart-line-"]').waitFor({ state: "detached" });
    const undo = page.getByRole("button", { name: /تراجع/ }).first();
    await whole("undo", undo);
    await undo.click();
    assert.equal(await count(), "٢", `${at}: undo gives both back`);
    await page.context().close();
  }
});

test("signing in from «طلباتي»: the field and its button are whole, over the bottom bar and above the keyboard", async () => {
  // The last height is a phone's with its keyboard up (Android gives the page what the keyboard leaves).
  for (const [width, height] of [[320, 640], [360, 740], [390, 844], [390, 430]]) {
    const at = `${width}x${height}`, page = await phone(width, height);
    await page.goto(`${BASE}/orders`);
    await page.getByRole("button", { name: "الدخول برقم الموبايل" }).click();
    const field = page.getByTestId("sign-in-phone"), send = page.getByTestId("sign-in-send");
    await field.waitFor();
    await field.fill("0944123456");
    await page.waitForTimeout(500);
    for (const [name, control] of [["field", field], ["button", send]]) {
      const said = await control.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const over = [[0.5, 0.5], [0.05, 0.5], [0.95, 0.5], [0.5, 0.08], [0.5, 0.92]].map(([x, y]) => document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)).filter((f) => !f || (f !== e && !e.contains(f)))
          .map((f) => f?.closest("[data-testid]")?.dataset.testid ?? "nothing");
        return { in: r.top >= 0 && r.bottom <= innerHeight, over };
      });
      assert.deepEqual(said, { in: true, over: [] }, `${at}: ${name}`);
    }
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `sign-in-${at}.png`) });
    await page.context().close();
  }
});
