// The captain's Expo Web review is independent of the legacy /captain application.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { loadDeployPreview } = require("./shared-preview-config.cjs");

const cfg = loadDeployPreview();
if (!cfg) throw Error("Captain web review requires a Netlify deploy preview");
const app = path.resolve(__dirname, "../apps/captain");
const target = path.resolve(__dirname, "../dist/captain-app");
const staging = path.join(app, "dist/tsa-preview");
const env = {
  ...process.env, NATURECARE_SHARED_PREVIEW: "1", CAPTAIN_WEB_DEPLOY_PREVIEW: "1",
  CAPTAIN_QUICK_PREVIEW: "0", EXPO_PUBLIC_PEER_REVIEW: "0", EXPO_PUBLIC_ACCEPTANCE_LOCAL: "0",
  EXPO_PUBLIC_KIT_GALLERY: "0", EXPO_PUBLIC_TSA_REVIEW: "1", EXPO_PUBLIC_SOURCE_COMMIT: process.env.COMMIT_REF || "",
};
execFileSync(process.execPath, [
  path.join(app, "node_modules/expo/bin/cli"), "export", "--platform", "web",
  "--output-dir", staging, "--max-workers", "2",
], { cwd: app, env, stdio: "inherit" });

const entry = path.join(staging, "index.html");
const html = fs.readFileSync(entry, "utf8");
const prefix = "/captain-app/";
const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m => m[1]);
if (!assets.length || assets.some(file => !file.startsWith(prefix) || !fs.existsSync(path.join(staging, file.slice(prefix.length)))))
  throw Error("Invalid captain web review asset base");
const bundle = assets.filter(f => f.endsWith(".js")).map(f => fs.readFileSync(path.join(staging, f.slice(prefix.length)), "utf8")).join("");
if (!bundle.includes("TEST-ONLY-NOT-A-WALLET") || bundle.includes("kppfaheorfkpifihjcpw") ||
    bundle.includes("captain_payment_request_submit") || bundle.includes("sb-captain-native-auth"))
  throw Error("The captain review must contain only local simulation code");
fs.writeFileSync(entry, html.replace("<head>", `<head>
    <meta http-equiv="Content-Security-Policy" content="connect-src 'self'; form-action 'none'; frame-src 'none'; base-uri 'none'">
    <meta name="robots" content="noindex,nofollow">`).replace(/<html(?: lang="[^"]*")?>/, '<html lang="ar">')
  .replace(/<title>[^<]*<\/title>/, "<title>كابتن NatureCare · معاينة</title>"));
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(staging, target, { recursive: true });
// Only this preview exports client-side routes, including direct refresh on /captain-app/payment-requests.
const routes = path.join(target, "../_redirects");
const route = "/captain-app/*  /captain-app/index.html  200";
if (!fs.existsSync(routes) || !fs.readFileSync(routes, "utf8").includes(route))
  fs.appendFileSync(routes, "\n" + route + "\n");
console.log("Isolated captain web review prepared at /captain-app/");
