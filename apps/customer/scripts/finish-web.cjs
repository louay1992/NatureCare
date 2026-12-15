// After `expo export`, the hosting files of the customer store (Netlify site naturecare-shop):
//   _redirects   every address opens the app (deep links, a reload of a product page), files keep their own path
//   _headers     no indexing while the store is closed, strict security headers, and no referrer from a prepared-cart
//                link (/c/<token>), so its token never reaches another site.
// It also refuses an output that would publish anything but the customer app (no console, no marketer app).
const fs = require("node:fs");
const path = require("node:path");

const out = path.resolve(process.argv[2] || "dist");
if (!fs.existsSync(path.join(out, "index.html"))) throw new Error(`${out}/index.html is missing: run expo export first`);

fs.writeFileSync(path.join(out, "_redirects"), "/*  /index.html  200\n");
fs.writeFileSync(path.join(out, "_headers"), [
  "/*",
  "  X-Robots-Tag: noindex, nofollow",
  "  X-Content-Type-Options: nosniff",
  "  X-Frame-Options: DENY",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "/c/*",
  "  Referrer-Policy: no-referrer",
  "  Cache-Control: no-store",
  "/_expo/static/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "",
].join("\n"));

// What the site may hold: the app's own files only.
const allowed = /^(index\.html|_redirects|_headers|favicon\.ico|metadata\.json|build\.json|_expo\/|assets\/)/;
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
