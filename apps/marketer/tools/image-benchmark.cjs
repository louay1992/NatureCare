// Reproducible local transport measurement. No project URLs, credentials or customer images.
// Existing path already keeps a disk cache. Give BOTH paths the same warm-cache advantage.
const { readFileSync } = require("node:fs");
const { createServer } = require("node:http");
const { once } = require("node:events");
const sharp = require("sharp");
const assert = require("node:assert/strict");
const root = "https://fixture.supabase.co";
const jpeg = process.argv.includes("--jpeg");
const originals = ["marketer-icon", "marketer-splash", "icons/eid", "icons/mothers", "icons/newyear", "icons/ramadan"];
async function main() {
  const media = new Map(),
    items = [];
  for (const [i, name] of originals.entries()) {
    const input = sharp(readFileSync("assets/" + name + ".png")).resize(1600);
    const source = await (jpeg ? input.flatten({ background: "white" }).jpeg({ quality: 90 }) : input.png()).toBuffer();
    const id = "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
    const original = root + "/storage/v1/object/public/catalogue-media/" + id + (jpeg ? ".jpg" : ".png");
    const thumb = original.replace(/\.\w+$/, ".webp");
    const medium = original.replace("/object/", "/render/image/") + "?width=1080&height=1080&resize=contain&quality=82";
    media.set(original, source);
    for (const [url, size] of [
      [thumb, 480],
      [medium, 1080],
    ]) {
      media.set(url, await sharp(source).resize(size).webp({ quality: 82 }).toBuffer());
    }
    items.push({ original, thumb, medium });
  }
  let bytes = 0,
    requests = 0;
  const server = createServer((req, res) => {
    if (req.url === "/")
      return res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>Local cache test</title>");
    const file = media.get(root + req.url);
    if (!file) return res.writeHead(404).end();
    requests++;
    bytes += file.length;
    res.writeHead(200, {
      "content-type": req.url.endsWith(".png") ? "image/png" : req.url.endsWith(".jpg") ? "image/jpeg" : "image/webp",
      "content-length": file.length,
      "cache-control": "public, max-age=3600",
    });
    res.end(file);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  async function download(url) {
    const r = await fetch(url.replace(root, "http://127.0.0.1:" + server.address().port));
    assert.equal(r.status, 200);
    const data = Buffer.from(await r.arrayBuffer());
    assert.deepEqual(data, media.get(url));
    return data;
  }
  try {
    const report = {};
    for (const mode of process.argv.includes("--before") ? ["before"] : ["before", "after"]) {
      const disk = new Map();
      let visit = async (url) => {
        if (!disk.has(url)) disk.set(url, await download(url));
      };
      if (mode === "after") {
        const { createCache, variants } = await import("../src/live/imageCache/engine.ts");
        const cache = createCache({
          async load() {
            return [];
          },
          async save() {},
          async free() {
            return 20e9;
          },
          async get(url) {
            return disk.get(url);
          },
          async remove(url) {
            disk.delete(url);
          },
          async clear() {
            disk.clear();
          },
          async fetch(url) {
            const data = await download(url);
            return {
              size: data.length,
              async store() {
                disk.set(url, url);
                return url;
              },
              async discard() {},
            };
          },
        });
        visit = async (url, kind) => {
          const key = variants(root, url, kind, { saver: false, wifiOnly: false }, true)[0];
          await cache.read(key);
        };
      }
      report[mode] = [];
      for (let pass = 0; pass < 3; pass++) {
        bytes = requests = 0;
        if (pass === 2) disk.delete(mode === "before" ? items[0].original : items[0].medium);
        for (const i of items) await visit(i.thumb, "thumb");
        for (const i of items) await visit(i.original, "detail");
        assert.equal(requests, [12, 0, 1][pass]);
        report[mode].push({ requests, bytes });
      }
    }
    if (report.after) report.savingPercent = +(100 * (1 - report.after[0].bytes / report.before[0].bytes)).toFixed(2);
    if (process.argv.includes("--browser")) {
      report.browser = await browserCheck(items, "http://127.0.0.1:" + server.address().port, () => {
        const totals = { requests, bytes };
        requests = bytes = 0;
        return totals;
      });
      assert.deepEqual(report.browser.before, report.before.slice(0, 2));
      assert.deepEqual(report.browser.after, report.after);
    }
    console.log(JSON.stringify(report));
  } finally {
    server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

// Run with --browser. Browser HTTP caching remains enabled for the old path.
// Route only the transport to loopback, use the actual web store, restart the
// page and decode every image. No production network or app credentials.
async function browserCheck(items, base, measure) {
  const ts = require("typescript");
  const compile = (name) =>
    ts.transpileModule(readFileSync("src/live/imageCache/" + name + ".ts", "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
  const engine = compile("engine"),
    store = compile("store.web");
  const browser = await require("playwright").chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--disable-dev-shm-usage"],
  });
  try {
    const report = {};
    for (const mode of ["before", "after"]) {
      const page = await browser.newPage();
      report[mode] = [];
      for (let pass = 0; pass < (mode === "before" ? 2 : 3); pass++) {
        await page.goto(base);
        await page.addScriptTag({
          content:
            "window.engine={};window.store={};(function(exports){" +
            engine +
            "})(engine);(function(exports,require){" +
            store +
            "})(store,()=>engine);",
        });
        measure();
        const stats = await page.evaluate(
          async ({ root, items, mode, pass }) => {
            const local = (url) => {
              if (!url.startsWith(root + "/")) throw Error("Non-fixture");
              return url.slice(root.length);
            };
            const http = window.fetch.bind(window);
            window.fetch = (url, opts) => {
              if (pass === 1) throw Error("Offline");
              return http(local(url), opts);
            };
            localStorage.setItem("cart-fixture", "intact");
            if (pass === 2) await (await caches.open("nc-catalogue-v1")).delete(items[0].medium);
            const cache = mode === "after" ? window.engine.createCache(window.store.createStore(root)) : null;
            for (const kind of ["thumb", "detail"]) {
              for (const item of items) {
                const source = kind === "thumb" ? item.thumb : item.original;
                const img = new Image();
                if (cache) {
                  const url = window.engine.variants(root, source, kind, window.engine.defaults, true)[0];
                  img.src = URL.createObjectURL(await cache.read(url));
                } else img.src = local(source);
                await img.decode();
                if (!img.naturalWidth) throw Error("Invalid image");
                if (cache) URL.revokeObjectURL(img.src);
              }
            }
            const result = cache?.stats();
            if (cache && pass === 2) {
              await cache.clear();
              if (localStorage.getItem("cart-fixture") !== "intact" || (await caches.has("nc-catalogue-v1")))
                throw Error("Clear scope");
            }
            return result;
          },
          { root, items, mode, pass },
        );
        if (mode === "after" && pass === 0)
          await page.waitForFunction(() => JSON.parse(localStorage.getItem("nc-catalogue-v1") || "[]").length === 12);
        if (mode === "after" && pass === 1) assert.equal(stats.hits, 12);
        report[mode].push(measure());
      }
      await page.close();
    }
    return report;
  } finally {
    await browser.close();
  }
}
