// The web catalogue check's page (web_site.mjs) against the server's own rules, in the runner's Chromium: the real
// marketer-otp handler and origin policy with the isolated server's settings (no APP_ORIGIN), a stand-in database.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { chromium } from "playwright";
import { serveWebSite, WEB_ORIGIN } from "./web_site.mjs";
import { marketerOtpHandler } from "../../supabase/functions/marketer-otp/handler.ts";
import { corsHeaders } from "../../supabase/functions/_shared/admin-set-password.ts";
import { MARKETER_WEB_ORIGIN } from "../../supabase/functions/_shared/app-origins.ts";
import { marketerRequestOriginForAuth } from "../../supabase/functions/_shared/runtime-settings.ts";

const isolated = new Map([["SUPABASE_URL", "http://kong:8000"]]);
const otp = marketerOtpHandler({
  rpc: async () => ({ ok: true, challenge: "10000000-0000-4000-8000-000000000003", phone: "09•• ••• 222", channel: "sms", provider: "fixed",
    code: "123456", purpose: "register", expires_in: 300, resend_in: 30 }),
  identify: async () => null,
  setPassword: async () => false,
  send: null,
  allowedOrigin: (origin) => marketerRequestOriginForAuth(origin, isolated),
  clientKey: async () => "client-key-0123456789",
  passwordProblem: () => null,
  corsHeaders,
});
// The local gateway answers with its own CORS headers (the refusal reached the page as text), so this one does too.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const api = http.createServer(async (q, r) => {
  if (q.url === "/json") return r.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*" })
    .end(JSON.stringify({ text: "وصف تجريبي ".repeat(2000), key: q.headers.apikey ?? null }));
  if (q.url.startsWith("/catalogue-media/")) return r.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*" }).end(PIXEL);
  const chunks = [];
  for await (const chunk of q) chunks.push(chunk);
  const answer = await otp(new Request("http://127.0.0.1" + q.url, { method: q.method, headers: Object.fromEntries(Object.entries(q.headers).map(([k, v]) => [k, String(v)])),
    ...(q.method === "POST" ? { body: Buffer.concat(chunks) } : {}) }));
  r.writeHead(q.method === "OPTIONS" ? 200 : answer.status, { ...Object.fromEntries(answer.headers), "access-control-allow-origin": "*" });
  r.end(Buffer.from(await answer.arrayBuffer()));
});
await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
const API = `http://127.0.0.1:${api.address().port}/functions/v1/marketer-otp`;

const dist = fs.mkdtempSync(path.join(os.tmpdir(), "nc-web-dist-")), profile = fs.mkdtempSync(path.join(os.tmpdir(), "nc-web-profile-"));
fs.mkdirSync(path.join(dist, "_expo"));
fs.writeFileSync(path.join(dist, "_expo/app.js"), "window.loaded = true;");
fs.writeFileSync(path.join(dist, "index.html"), '<!doctype html><title>x</title><script src="/_expo/app.js"></script>');
const site = await serveWebSite(dist, { api: `http://127.0.0.1:${api.address().port}` });
// The proxy that refuses every other host, as in web_catalogue_5200.mjs.
const context = await chromium.launchPersistentContext(profile, { args: site.args, proxy: { server: "http://127.0.0.1:9", bypass: `localhost,127.0.0.1,${site.bypass}` } });
after(async () => {
  await context.close();
  site.close();
  api.close();
  for (const dir of [dist, profile]) fs.rmSync(dir, { recursive: true, force: true });
});
const start = (page) => page.evaluate(async (url) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", apikey: "x" }, body: JSON.stringify({ action: "start", purpose: "register", phone: "0933000222" }) });
  return { status: r.status, body: await r.json() };
}, API);

test("marketer-otp sends a code to the page, at the marketer web's own origin", async () => {
  const page = await context.newPage();
  await site.open(page);
  assert.equal(WEB_ORIGIN, MARKETER_WEB_ORIGIN);
  assert.equal(await page.evaluate(() => location.origin), MARKETER_WEB_ORIGIN);
  assert.equal(await page.evaluate(() => isSecureContext && Boolean(crypto.subtle && indexedDB)), true);
  const answer = await start(page);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.demo_code, "123456");
});

test("the page shows the product images this runner serves", async () => {
  const page = await context.newPage();
  await site.open(page);
  assert.equal(await page.evaluate((src) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth);
    image.onerror = () => resolve("refused");
    image.src = src;
  }), new URL("/catalogue-media/a.webp", API).href), 1);
});

test("the server still refuses a page on a local port", async () => {
  assert.equal(marketerRequestOriginForAuth("http://127.0.0.1:41234", isolated), null);
  const refused = await otp(new Request("http://127.0.0.1/", { method: "POST", headers: { origin: "http://127.0.0.1:41234" }, body: "{}" }));
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).error, "غير مسموح");
});

test("a reload reads the bundle from the browser's cache, as on the site", async () => {
  const page = await context.newPage();
  await site.open(page);
  await page.goto("about:blank");
  await site.open(page);
  const bundle = await page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.endsWith("/_expo/app.js")).map((e) => [window.loaded, e.transferSize, e.decodedBodySize > 0]));
  assert.deepEqual(bundle, [[true, 0, true]]);
});

test("the page gets the server's JSON answers compressed, at the server's own address", async () => {
  const page = await context.newPage();
  await site.open(page);
  const answer = await page.evaluate(async (url) => {
    const body = await (await fetch(url, { headers: { apikey: "k" } })).json();
    return { key: body.key, letters: body.text.length };
  }, new URL("/json", API).href);
  assert.deepEqual(answer, { key: "k", letters: 22000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  const wire = new Promise((resolve) => cdp.on("Network.loadingFinished", (e) => resolve(e.encodedDataLength)));
  await page.evaluate((url) => fetch(url).then((r) => r.text()).then(() => {}), new URL("/json", API).href);
  assert.ok(await wire < 4000, `about 40 KB of JSON crossed the network as ${await wire} bytes`);
});

test("a page that did not come from this runner is refused", async () => {
  const other = await serveWebSite(dist);
  const page = await context.newPage();
  await assert.rejects(other.open(page), /was not answered by this runner/);
  other.close();
});
