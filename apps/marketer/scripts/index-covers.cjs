// Offline only. Run with Node 24 and a private manifest of public, active, published
// catalogue covers: [{url, file, published:true, active:true, archived:false}]. Use
// local paths for file. Do not commit the manifest, original media or product data.
const sharp = require("sharp");
const fs = require("node:fs");
const path = require("node:path");
const { imagePrint, coverKey } = require("../src/live/natureAi/photoMatch.ts");
const { allowed } = require("../src/live/imageCache/engine.ts");
async function build() {
  const covers = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const prints = {};
  for (const cover of covers) {
    const { url, file, active, archived, published } = cover;
    if (active !== true || published !== true || archived !== false) continue;
    if (!allowed(new URL(url).origin, url) || !url.includes("/storage/v1/object/"))
      throw Error("Unsupported asset");
    const rgba = await sharp(file)
      .rotate()
      .flatten({ background: "white" })
      .resize(24, 24, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer();
    const print = imagePrint(rgba);
    if (!print) continue;
    const key = await coverKey(url);
    if (prints[key] && prints[key] !== print) throw Error("Inconsistent cover");
    prints[key] = print;
  }
  if (!Object.keys(prints).length) throw Error("No current covers");
  const output = path.join(__dirname, "../public/cover-prints-v1.json");
  fs.writeFileSync(output, JSON.stringify(prints, Object.keys(prints).sort(), 2) + "\n");
  console.log(Object.keys(prints).length, "cover prints");
}
build().catch(() => {
  console.error("Unable to build cover index. Check local files and manifest.");
  process.exitCode = 1;
});
