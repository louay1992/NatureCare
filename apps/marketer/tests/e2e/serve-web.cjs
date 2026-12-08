// Serves a web export (dist/ from `npm run export:web`) as the production site serves the app: every file as itself and
// every other path as index.html (the app's own routes). For journeys that take an origin, such as apple-ads.cjs.
//
//   node tests/e2e/serve-web.cjs <dir> [port, default 4788]
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.resolve(process.argv[2] || "dist");
const port = Number(process.argv[3] || 4788);
const types = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json",
  ".css": "text/css", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
http.createServer((q, r) => {
  let file = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, "index.html");
  r.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(r);
}).listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://localhost:${port}`));
