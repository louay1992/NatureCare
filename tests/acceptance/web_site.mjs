// The marketer web export on this runner, opened at the production site's own origin (https://web.nature-care.net).
//
// The Edge Functions the marketer web calls answer only the origins the server trusts (supabase/functions/_shared/
// app-origins.ts): a page on http://127.0.0.1:<port> gets «غير مسموح» from marketer-otp and no code. The apps send no
// Origin header, so the Android and HTTP journeys never meet that rule. No server rule or setting changes here: the page
// is opened at the origin a marketer's browser has, which only this check's Chromium resolves to this runner.
// - the server listens on 127.0.0.1 with a certificate made for this run; Chromium accepts that key alone
//   (--ignore-certificate-errors-spki-list), so the connection is valid and its HTTP cache works as on the site;
// - every answer carries a marker made for this run: open() refuses a page that did not come from here, so a browser
//   that ignored the resolver rule can never run the check on the real site.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID, X509Certificate } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { createGzip } from "node:zlib";

export const WEB_ORIGIN = "https://web.nature-care.net";
const HOST = new URL(WEB_ORIGIN).hostname;
const MARKER = "x-nc-acceptance";

function certificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-web-site-"));
  try {
    const key = path.join(dir, "key.pem"), cert = path.join(dir, "cert.pem");
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2",
      "-subj", `/CN=${HOST}`, "-addext", `subjectAltName=DNS:${HOST}`, "-keyout", key, "-out", cert], { stdio: ["ignore", "ignore", "pipe"] });
    const made = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
    const spki = new X509Certificate(made.cert).publicKey.export({ type: "spki", format: "der" });
    return { ...made, pin: createHash("sha256").update(spki).digest("base64") };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// The export as the production site serves it (netlify.toml): hashed bundles and assets cached for a year, index.html
// revalidated, every other path the app's own route (index.html), and text compressed (Netlify answers gzip or br; the
// 6.2 MB bundle uncompressed takes 31 s on the 3G profile, which no visitor of the site sees).
const types = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json",
  ".css": "text/css", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".wasm": "application/wasm" };
const compressed = new Set([".js", ".html", ".css", ".json", ".svg", ".webmanifest", ".ttf"]);

/** Serves `dist`; `args` and `bypass` are what the Chromium that opens it needs, `open(page)` loads the page. */
export async function serveWebSite(dist) {
  const root = path.resolve(dist), run = randomUUID();
  const { key, cert, pin } = certificate();
  const server = https.createServer({ key, cert }, (q, r) => {
    const url = decodeURIComponent(q.url.split("?")[0]);
    let file = path.join(root, url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, "index.html");
    const immutable = /^\/(_expo|assets)\//.test(url) || /^\/boot\./.test(url);
    const gzip = compressed.has(path.extname(file)) && /\bgzip\b/.test(q.headers["accept-encoding"] ?? "");
    r.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", vary: "Accept-Encoding", [MARKER]: run,
      ...(gzip ? { "content-encoding": "gzip" } : {}),
      "cache-control": immutable && file !== path.join(root, "index.html") ? "public, max-age=31536000, immutable" : "no-cache" });
    if (gzip) fs.createReadStream(file).pipe(createGzip()).pipe(r); else fs.createReadStream(file).pipe(r);
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  return {
    origin: WEB_ORIGIN,
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1:${server.address().port}`, `--ignore-certificate-errors-spki-list=${pin}`],
    bypass: HOST,
    async open(page) {
      const response = await page.goto(WEB_ORIGIN, { waitUntil: "domcontentloaded" });
      if (response?.headers()[MARKER] !== run) throw Error(`${WEB_ORIGIN} was not answered by this runner`);
    },
    close: () => server.close(),
  };
}
