// Runs one browser journey of the marketer web across engines and sizes: the phones the owner's users have (iPhone Safari
// through WebKit, Android Chrome through Chromium with mobile emulation), the narrowest screen and a desktop window.
//
// node tests/e2e/apple-matrix.cjs <web export> <evidence directory> [NAME=value ...]
//   The NAME=value pairs are passed to every run (REVIEW_UI=1 REVIEW_UI_KIT=1, REDUCED_MOTION=1, DESIGN_TEXT_SIZE=larger).
//   MATRIX="webkit:390x844,chromium:412x915" picks the cells (default: the list below).
//   MATRIX_SCRIPT=tests/e2e/web-journey.cjs is the journey run in each cell (default).
//   MATRIX_PLAYWRIGHT=<dir of a playwright package> and MATRIX_WEBKIT_PATH=<PLAYWRIGHT_BROWSERS_PATH for WebKit> let a
//   machine whose browsers match another playwright than the app's own run the cells (the cloud session's case).
// Each cell sets BROWSER_ENGINE (and ENGINE), VIEWPORT_WIDTH, VIEWPORT_HEIGHT, IS_MOBILE and a matching USER_AGENT, the
// convention web-journey.cjs and review-share.cjs read, and writes its evidence to <evidence>/<engine>-<width>x<height>/.
// A summary of every cell is written to <evidence>/matrix-result.json; the process fails if any cell failed.
//
// Required as a preload (node -r tests/e2e/apple-matrix.cjs), it only points require("playwright") at MATRIX_PLAYWRIGHT.
const path = require("path");

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";
const DEFAULT_CELLS = "webkit:390x844,webkit:375x667,chromium:412x915,chromium:360x800,chromium:320x568,chromium:1280x800";

function pointPlaywright() {
  const target = process.env.MATRIX_PLAYWRIGHT;
  if (!target) return;
  const Module = require("module");
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    if (request === "playwright") return resolve.call(this, path.resolve(target), ...rest);
    return resolve.call(this, request, ...rest);
  };
}

function cells(spec = process.env.MATRIX || DEFAULT_CELLS) {
  return spec.split(",").map((item) => item.trim()).filter(Boolean).map((item) => {
    const [, engine, width, height] = /^(webkit|chromium):(\d+)x(\d+)$/.exec(item) || [];
    if (!engine) throw new Error("A matrix cell reads engine:WIDTHxHEIGHT, not " + item);
    const w = Number(width);
    const mobile = w < 900;
    return { engine, width: w, height: Number(height), mobile, userAgent: mobile ? (engine === "webkit" ? IPHONE_UA : ANDROID_UA) : undefined };
  });
}

async function main() {
  const { spawnSync } = require("child_process");
  const fs = require("fs");
  const [exported, evidence, ...pairs] = process.argv.slice(2);
  if (!exported || !evidence) throw new Error("usage: node tests/e2e/apple-matrix.cjs <web export> <evidence directory> [NAME=value ...]");
  const shared = Object.fromEntries(pairs.map((pair) => { const at = pair.indexOf("="); return [pair.slice(0, at), pair.slice(at + 1)]; }));
  const script = path.resolve(process.env.MATRIX_SCRIPT || require.resolve("./web-journey.cjs"));
  const results = [];
  for (const cell of cells()) {
    const name = `${cell.engine}-${cell.width}x${cell.height}${shared.REDUCED_MOTION === "1" ? "-reduced" : ""}`;
    const out = path.resolve(evidence, name);
    fs.mkdirSync(out, { recursive: true });
    const env = { ...process.env, ...shared, BROWSER_ENGINE: cell.engine, ENGINE: cell.engine, VIEWPORT_WIDTH: String(cell.width),
      VIEWPORT_HEIGHT: String(cell.height), IS_MOBILE: cell.mobile ? "1" : "0", ...(cell.userAgent ? { USER_AGENT: cell.userAgent } : {}),
      ...(cell.engine === "webkit" && process.env.MATRIX_WEBKIT_PATH ? { PLAYWRIGHT_BROWSERS_PATH: process.env.MATRIX_WEBKIT_PATH } : {}) };
    if (!cell.userAgent) delete env.USER_AGENT;
    const started = Date.now();
    const run = spawnSync(process.execPath, [...(process.env.MATRIX_PLAYWRIGHT ? ["-r", require.resolve("./apple-matrix.cjs")] : []), script, path.resolve(exported), out],
      { env, encoding: "utf8", timeout: Number(process.env.MATRIX_TIMEOUT || 600000) });
    const log = (run.stdout || "") + (run.stderr || "");
    fs.writeFileSync(path.join(out, "run.log"), log);
    const ok = run.status === 0;
    results.push({ cell: name, ok, seconds: Math.round((Date.now() - started) / 1000), ...(ok ? {} : { tail: log.trim().split("\n").slice(-12) }) });
    console.log(`${ok ? "pass" : "FAIL"} ${name} (${results.at(-1).seconds}s)`);
  }
  fs.writeFileSync(path.join(evidence, "matrix-result.json"), JSON.stringify({ script: path.basename(script), shared, results }, null, 2) + "\n");
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}

if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });
else pointPlaywright();

module.exports = { cells, DEFAULT_CELLS };
