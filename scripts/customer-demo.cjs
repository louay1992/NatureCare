#!/usr/bin/env node
// The customer store as one self-contained page with a demo server inside (apps/customer/demo/server.js), for a private
// phone preview: node scripts/customer-demo.cjs <output directory>. It exports the app as a preview build whose server is
// an address that does not exist, puts the fonts and the program in the page, and reaches no server at all.
const fs = require("node:fs"), path = require("node:path"), { execFileSync } = require("node:child_process");
const app = path.join(__dirname, "../apps/customer"), out = path.resolve(process.argv[2] || path.join(app, "dist-demo"));
const built = path.join(out, ".build");
fs.mkdirSync(out, { recursive: true });
execFileSync("npx", ["expo", "export", "--platform", "web", "--output-dir", built, "--clear"], { cwd: app, stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_STORE_ENV: "preview", EXPO_PUBLIC_SUPABASE_URL: "https://demo.naturecare.invalid", EXPO_PUBLIC_SUPABASE_ANON_KEY: "demo", EXPO_PUBLIC_ORDERS_OPEN: "0" } });
const js = path.join(built, "_expo/static/js/web"), entry = fs.readdirSync(js).find((f) => f.endsWith(".js"));
const code = fs.readFileSync(path.join(js, entry), "utf8")
  .replace(/"(\/assets\/[^"]+\.woff2)"/g, (_, file) => `"data:font/woff2;base64,${fs.readFileSync(path.join(built, file)).toString("base64")}"`);
if (/"\/assets\//.test(code)) throw new Error("an asset is still read from a file");
let page = fs.readFileSync(path.join(built, "index.html"), "utf8")
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\s*/g, "").replace(/\s*document\.querySelector\('link\[rel="manifest"\]'\)[^;]*;/, " ;")
  .replace(/<title>[^<]*<\/title>/, `<title>متجر الزبون · معاينة تجريبية</title>
    <meta name="claude:search" content="معاينة تفاعلية على الهاتف لمتجر الزبون في NatureCare: تصفّح وبحث وتصحيح إملائي، صفحة منتج، سلة ومنطقة ورسوم، دخول وطلب تجريبي، ومحادثة مع رد مكتوب مسبقاً. كل المنتجات والأسعار والأشخاص مصنوعة، والخادم داخل الصفحة.">`)
  .replace(/<script src="[^"]+" defer><\/script>/, '<script src="./app.js" defer></script>')
  .replace(/<\/title>/, (m) => `${m}\n    <meta name="claude:search" content="A phone preview of an Arabic beauty store: search with spelling correction, sections, product pages, a cart with a delivery area, checkout and a chat with the seller. Everything in it is made up, and the server runs inside the page.">`)
  .replace(/<meta charset[^>]*>/, (m) => `${m}\n    <script src="./app.js" defer></script>\n    <script src="./demo.js"></script>`);
// The program first in the head: its address is read before demo.js gives the page the app's own.
page = page.replace(/\s*<script src="\.\/app\.js" defer><\/script>\s*(?=<\/body>)/, "\n");
fs.writeFileSync(path.join(out, "index.html"), page);
fs.writeFileSync(path.join(out, "app.js"), code);
fs.copyFileSync(path.join(app, "demo/server.js"), path.join(out, "demo.js"));
fs.rmSync(built, { recursive: true, force: true });
console.log(JSON.stringify({ ready: true, out, files: fs.readdirSync(out).map((f) => [f, fs.statSync(path.join(out, f)).size]) }));
