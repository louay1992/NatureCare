// node tests/nature-ai-client-browser.cjs — local web vault and client under CPU throttling, no live endpoints.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const { chromium } = require("playwright");
const root = "apps/marketer/src/live/";
const files = new Map([
  ["/natureAi/client.ts", "natureAi/client.ts"],
  ["/supabase/functions/nature-ai/dialogue.ts", "../../../../supabase/functions/nature-ai/dialogue.ts"],
  ["/imageCache/engine.ts", "imageCache/engine.ts"],
  ["/vault", "vault.web.ts"],
  ["/vaultCore", "vaultCore.ts"],
  ["/cataloguePages", "cataloguePages.ts"],
  ["/catalogueSync/sha256.ts", "catalogueSync/sha256.ts"],
]);

async function check() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, serviceWorkers: "block" });
    const origin = "https://lab.invalid";
    const unexpected = [];
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const js = body => route.fulfill({ body, contentType: "text/javascript" });
      if (url.origin === origin) {
        if (path === "/") return route.fulfill({ body: "<!doctype html><title>AI lab</title>", contentType: "text/html" });
        if (path === "/diagnostics") return js("export const diagnostics = {capture(){}}");
        if (files.has(path)) return js(stripTypeScriptTypes(fs.readFileSync(root + files.get(path), "utf8")));
      }
      unexpected.push(path);
      return route.abort();
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await page.goto(origin);
    async function boot() {
      return page.evaluate(async () => {
        const { createNatureAiClient } = await import("/natureAi/client.ts");
        const { vault, vaultIsEphemeral } = await import("/vault");
        window.sent = 0;
        window.openLab = (accountId) => {
          const workspace = { accountId, role: "marketer", view: "personal", teamId: "team", storeId: "store" };
          return createNatureAiClient({
            workspace, current: () => workspace, online: () => navigator.onLine,
            origin: "https://lab.supabase.co", platform: "web", appVersion: "1.0.0",
            vault, ephemeral: vaultIsEphemeral,
            async invoke(body) {
              window.sent++;
              if (body.action !== "eligibility") throw Error("unexpected_operation");
              return { ok: true, eligible: true, consent: true };
            },
          });
        };
        window.ai = window.openLab("a");
      });
    }
    await boot();
    await context.setOffline(true);
    assert.equal(await page.evaluate(() => window.ai.saveDraft({ id: "one", revision: 1, text: "تجربة محلية" })), "on_device");
    await context.setOffline(false);
    assert.equal(await page.evaluate(() => window.sent), 0);
    await page.reload();
    await boot();
    const report = await page.evaluate(async () => {
      const { ai } = window;
      const started = performance.now();
      const draft = await ai.restoreDraft();
      const restoreMs = Math.round(performance.now() - started);
      const other = await window.openLab("b").restoreDraft();
      ai.setActive(false);
      ai.setActive(true);
      const restored = await ai.restoreDraft();
      const beforeOpen = window.sent;
      await ai.eligibility();
      const url = "https://lab.supabase.co/storage/v1/object/public/catalogue-media/" + crypto.randomUUID() + ".webp";
      let reads = 0;
      const items = Array.from({ length: 5000 }, (_, i) => ({
        id: String(i), name: "اختبار", get media() { reads++; return [{ kind: "image", url }]; },
      }));
      const start = performance.now();
      const page = ai.products(items);
      return {
        restoreMs, projectionMs: Math.round(performance.now() - start), beforeOpen, reads, sent: window.sent,
        isolated: other === null, recovered: draft?.text === "تجربة محلية" && restored?.revision === 1,
        thumbnails: page.rows.filter(item => item.thumbnail?.includes("width=480")).length,
      };
    });
    assert.deepEqual(unexpected, []);
    assert.equal(report.isolated && report.recovered, true);
    assert.equal(report.beforeOpen, 0);
    assert.equal(report.sent, 1);
    assert.equal(report.reads, 8);
    assert.equal(report.thumbnails, 8);
    console.log("NatureCare AI • 6× CPU slowdown, WebCrypto/IndexedDB restart and 5000 products", report);
  } finally {
    await browser.close();
  }
}
check().catch(e => { console.error(e); process.exitCode = 1; });
