// After `expo export`, the hosting files of the customer store (Netlify site naturecare-shop):
//   _redirects   every address opens the app (deep links, a reload of a product page), files keep their own path
//   _headers     no indexing while the store is closed, strict security headers, and no referrer from a prepared-cart
//                link (/c/<token>), so its token never reaches another site.
//   /sw.js and /manifest.webmanifest (public/): the worker of her order notifications and the install manifest, never
//                kept stale by a cache (no-cache: the browser asks each time whether they changed).
// It also refuses an output that would publish anything but the customer app (no console, no marketer app).
const fs = require("node:fs");
const path = require("node:path");

const out = path.resolve(process.argv[2] || "dist");
if (!fs.existsSync(path.join(out, "index.html"))) throw new Error(`${out}/index.html is missing: run expo export first`);
// The worker and the manifest come from public/ with the export; without them the store cannot ask for notifications.
for (const file of ["sw.js", "manifest.webmanifest", "manifest-ios.webmanifest", "icons/icon-192.png", "icons/badge-96.png", "icons/apple-touch-icon.png"]) {
  if (!fs.existsSync(path.join(out, file))) throw new Error(`${out}/${file} is missing: public/ was not copied by the export`);
}
const page = fs.readFileSync(path.join(out, "index.html"), "utf8");
if (!page.includes('rel="manifest"') || !page.includes('rel="apple-touch-icon"')) throw new Error("index.html lost its manifest or apple-touch-icon link");

// A real file, not the public store fallback. Only this inert entry may be
// framed by the sales app. Other routes keep their DENY policy.
fs.mkdirSync(path.join(out, "showcase"), { recursive: true });
fs.writeFileSync(path.join(out, "showcase/index.html"), page);
// Include the exact Android association even when Expo skips dot directories.
fs.mkdirSync(path.join(out, ".well-known"), { recursive: true });
fs.copyFileSync(path.join(__dirname, "android-assetlinks.json"), path.join(out, ".well-known", "assetlinks.json"));
fs.writeFileSync(path.join(out, "_redirects"), "/*  /index.html  200\n");
fs.writeFileSync(path.join(out, "_headers"), [
  "/*",
  "  X-Robots-Tag: noindex, nofollow",
  "  X-Content-Type-Options: nosniff",
  "  X-Frame-Options: DENY",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "/showcase/*",
  "  Content-Security-Policy: frame-ancestors https://web.nature-care.net; form-action 'none'; object-src 'none'; base-uri 'none'; connect-src 'self'",
  "  Cache-Control: no-store",
  "  Referrer-Policy: no-referrer",
  "/c/*",
  "  Referrer-Policy: no-referrer",
  "  Cache-Control: no-store",
  "/_expo/static/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "/.well-known/assetlinks.json",
  "  Content-Type: application/json",
  "  Cache-Control: public, max-age=300",
  "/sw.js",
  "  Cache-Control: no-cache",
  "/manifest.webmanifest",
  "  Cache-Control: no-cache",
  "  Content-Type: application/manifest+json",
  "/manifest-ios.webmanifest",
  "  Cache-Control: no-cache",
  "  Content-Type: application/manifest+json",
  "",
].join("\n"));

// What the site may hold: the app's own files only.
const allowed = /^(showcase\/index\.html$|\.well-known\/assetlinks\.json$|v3\/[a-zA-Z0-9-]+\.(?:webp|woff2|css|svg)$|index\.html|_redirects|_headers|favicon\.ico|metadata\.json|build\.json|_expo\/|assets\/|sw\.js$|manifest(-ios)?\.webmanifest$|icons\/[a-z0-9-]+\.png$)/;
const stray = [];
(function walk(dir, rel = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const name = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(path.join(dir, entry.name), name);
    else if (!allowed.test(name)) stray.push(name);
  }
})(out);
if (stray.length) throw new Error(`unexpected files in the store's output: ${stray.slice(0, 10).join(", ")}`);
console.log(`finished ${out}`);
