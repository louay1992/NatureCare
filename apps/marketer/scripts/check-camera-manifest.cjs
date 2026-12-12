// Checks the merged release manifest: the exchange evidence form can ask for the camera, and nothing adds the
// microphone. Usage: node scripts/check-camera-manifest.cjs <android dir>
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
const permission = (name) => new RegExp(`<uses-permission[^>]*android:name="android\\.permission\\.${name}"`).test(xml);
const problems = [];
if (!permission("CAMERA")) problems.push("android.permission.CAMERA is missing, so «تصوير» in the exchange form could never be granted");
if (permission("RECORD_AUDIO")) problems.push("android.permission.RECORD_AUDIO is requested");

if (problems.length) {
  console.error("Merged manifest " + merged[0] + ":\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("Camera manifest is clean: " + merged[0]);
