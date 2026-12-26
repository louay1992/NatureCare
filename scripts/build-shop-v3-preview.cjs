// Only a GitHub deploy preview of the customer review branch. Never install a demo service in the shop export.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { loadDeployPreview } = require("./shared-preview-config.cjs");
if (!loadDeployPreview() || process.env.HEAD !== "codex/shop-glass-parity-2612") process.exit(0);
const root = path.resolve(__dirname, ".."), app = path.join(root, "apps/customer");
const dist = path.join(root, "dist"), out = path.join(dist, "shop-v3");
const env = { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_STORE_ENV: "preview",
  EXPO_PUBLIC_SUPABASE_URL: "https://demo.naturecare.invalid", EXPO_PUBLIC_SUPABASE_ANON_KEY: "demo", EXPO_PUBLIC_ORDERS_OPEN: "0" };
execFileSync("npm", ["exec", "--", "expo", "export", "--platform", "web", "--output-dir", "dist", "--max-workers", "2"], { cwd: app, env, stdio: "inherit" });
const build = path.join(app, "dist");
execFileSync(process.execPath, ["scripts/finish-web.cjs", build], { cwd: app, env, stdio: "inherit" });
const index = fs.readFileSync(path.join(build, "index.html"), "utf8");
const entry = index.match(/src="(\/_expo\/static\/js\/web\/[^"]+\.js)"/)?.[1];
if (!entry) throw Error("No Expo entry point");
const bundle = fs.readFileSync(path.join(build, entry), "utf8");
if (!bundle.includes("tab-flower")) throw Error("The review must include the glass bar");
if (!bundle.includes(env.EXPO_PUBLIC_SUPABASE_URL) || /https:\/\/[a-z\d]{20}\.supabase\.co/.test(bundle))
  throw Error("The shop review must use the isolated demo service.");
fs.mkdirSync(out, { recursive: true });
for (const dir of ["assets", "v3", "_expo"]) fs.cpSync(path.join(build, dir), path.join(dist, dir), {recursive: true});
for (const file of ["icons", "manifest.webmanifest", "manifest-ios.webmanifest"]) fs.cpSync(path.join(build, file), path.join(out, file), {recursive: true});
for (const file of ["server.js", "collection.js", "shelf"]) fs.cpSync(path.join(app, "demo", file), path.join(out, file), {recursive: true});
fs.writeFileSync(path.join(out, "index.html"), index
  .replaceAll('"/manifest', '"/shop-v3/manifest').replaceAll('"/icons/', '"/shop-v3/icons/')
  .replace('<meta charset="utf-8" />', `<meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="connect-src 'self'; worker-src 'none'; form-action 'none'; frame-src 'none'">
    <!-- The preview CSP disallows frames. Keep Netlify's empty toolbar off the mobile controls. -->
    <style>iframe[title="Netlify Drawer"],body>div:has(>iframe[title="Netlify Drawer"]){display:none!important}</style>
    <script src="/shop-v3/collection.js"></script><script src="/shop-v3/server.js"></script>`));
const rules = path.join(dist, "_redirects");
const urls = ["/s/*","/orders","/orders/*","/notices","/c/*","/shop-v3/*"];
fs.writeFileSync(rules, urls.map(url => url + "  /shop-v3/index.html  200").join("\n") + "\n" +
  (fs.existsSync(rules) ? fs.readFileSync(rules, "utf8") : ""));
console.log("Shop review prepared at /shop-v3/ with synthetic accounts, prices, orders and messages.");
