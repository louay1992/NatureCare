// Checks the merged release manifest: the Facebook SDK is present only to open Meta's consent inside the Facebook app.
// Usage: node scripts/check-meta-manifest.cjs <android dir>
const fs = require("node:fs");
const path = require("node:path");

function find(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? find(full) : entry.name === "AndroidManifest.xml" ? [full] : [];
  });
}

const android = process.argv[2] || "android";
const merged = find(path.join(android, "app/build/intermediates")).filter((file) => /merged_manifest/.test(file) && /release/i.test(file));
if (!merged.length) throw new Error("No merged release manifest under " + android + "; run :app:processReleaseMainManifest first.");
const xml = fs.readFileSync(merged[0], "utf8");
const problems = [];
const has = (pattern) => pattern.test(xml);

if (!has(/<package\s+android:name="com\.facebook\.katana"\s*\/>/)) problems.push("the Facebook app is not declared in <queries>");
if (!has(/android:name="com\.facebook\.FacebookActivity"/)) problems.push("FacebookActivity, which hands the consent to the Facebook app, is missing");
for (const name of ["com.facebook.internal.FacebookInitProvider", "com.facebook.CustomTabMainActivity", "com.facebook.CustomTabActivity"]) {
  if (xml.includes(`android:name="${name}"`)) problems.push(name + " is still merged (browser or automatic start path)");
}
for (const name of ["com.google.android.gms.permission.AD_ID", "android.permission.ACCESS_ADSERVICES_AD_ID", "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
  "android.permission.ACCESS_ADSERVICES_CUSTOM_AUDIENCE", "android.permission.ACCESS_ADSERVICES_TOPICS"]) {
  if (new RegExp(`<uses-permission[^>]*android:name="${name.replace(/\./g, "\\.")}"`).test(xml)) problems.push(name + " is requested");
}
for (const flag of ["com.facebook.sdk.AutoInitEnabled", "com.facebook.sdk.AutoLogAppEventsEnabled", "com.facebook.sdk.AdvertiserIDCollectionEnabled"]) {
  if (!new RegExp(`android:name="${flag.replace(/\./g, "\\.")}"\\s+android:value="false"`).test(xml)) problems.push(flag + " is not false");
}
const restore = xml.match(/<provider\b[^>]*android:name="net\.naturecare\.marketer\.metalogin\.MetaLoginRestoreProvider"[^>]*>/);
if (!restore) problems.push("MetaLoginRestoreProvider, which lets a recreated app receive the Facebook app's answer, is missing");
else if (!/android:exported="false"/.test(restore[0])) problems.push("MetaLoginRestoreProvider must not be exported");
if (has(/android:name="com\.facebook\.sdk\.(ApplicationId|ClientToken)"/)) problems.push("the Meta app id or client token is baked into the manifest; the server sends them per attempt");

if (problems.length) {
  console.error("Merged manifest " + merged[0] + ":\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("Meta login manifest is clean: " + merged[0]);
