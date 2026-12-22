// Compare private PNG pairs on the review machine, without uploading screenshots.
// node tests/visual-review.cjs pairs.json [--report]
// Relative paths in [{name, reference, actual}] resolve next to the manifest.
// CI: strict by default, including size changes. --report is for unmatched demo data only.
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

async function compare(file, reportOnly) {
  const dir = path.dirname(path.resolve(file));
  const entries = JSON.parse(await readFile(file, "utf8"));
  assert.ok(Array.isArray(entries) && entries.length > 0, "missing screenshot pairs");
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: JSON.parse(process.env.PLAYWRIGHT_CHROMIUM_ARGS_JSON || "[]"),
  });
  const result = [];
  try {
    const page = await browser.newPage({ offline: true });
    const load = async name => {
      const buffer = await readFile(path.resolve(dir, name));
      assert.ok(buffer.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")), "expected PNG");
      return "data:image/png;base64," + buffer.toString("base64");
    };
    for (const {name, reference, actual} of entries) {
      assert.ok(typeof name === "string" && name.trim(), "each pair needs a name");
      const comparison = await page.evaluate(async urls => {
        const [ref, app] = await Promise.all(urls.map(async url => {
          const image = new Image();
          image.src = url;
          await image.decode();
          return image;
        }));
        const dimensions = [ref, app].map(i => [i.naturalWidth, i.naturalHeight]);
        if (ref.width !== app.width || ref.height !== app.height)
          return {dimensions, changed: null, same: false};
        const canvas = document.createElement("canvas");
        canvas.width = ref.width;
        canvas.height = ref.height;
        const ctx = canvas.getContext("2d", {willReadFrequently:true});
        const pixels = img => {
          ctx.clearRect(0,0,img.width,img.height);
          ctx.drawImage(img,0,0);
          return new Uint32Array(ctx.getImageData(0,0,img.width,img.height).data.buffer);
        };
        const a = pixels(ref), b = pixels(app);
        let changed = 0;
        for (let i=0;i<a.length;i++) if (a[i] !== b[i]) changed++;
        return {dimensions, changed, pixels:a.length, same:changed===0};
      }, await Promise.all([load(reference),load(actual)]));
      result.push({name, ...comparison});
    }
  } finally { await browser.close(); }
  const exact = result.filter(row => row.same).length;
  console.log(JSON.stringify({pairs:result.length, exact, differentSize:result.filter(r=>r.changed===null).length, result}, null, 2));
  if (exact !== result.length && !reportOnly) process.exitCode = 1;
}
const [, , file, mode] = process.argv;
compare(file, mode === "--report").catch(e => { console.error(e.message); process.exitCode=2; });
