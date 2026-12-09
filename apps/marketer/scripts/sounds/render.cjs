#!/usr/bin/env node
/*
 * Renders every NatureCare UI sound the marketer app plays, in both personalities, from scripts/sounds/engine.js:
 *   assets/sounds/<style>/<id>[-<variant>].m4a   (AAC, 44.1 kHz stereo, tail trimmed)
 *   assets/sounds/manifest.json                   (ids, variant params, durations: read by the tests)
 *   src/sound/soundAssets.ts                       (the static require() map Metro needs)
 * and refreshes the engine copy inside preview/marketer-sounds.html (between its ENGINE markers).
 *
 * Run from apps/marketer: `node scripts/sounds/render.cjs`. Needs Playwright's Chromium (pre-installed in the cloud
 * sessions) and ffmpeg. The outputs are committed, so CI and EAS builds never run this.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

const app = path.resolve(__dirname, "../..");
const engineFile = path.join(__dirname, "engine.js");
const outDir = path.join(app, "assets/sounds");
const mapFile = path.join(app, "src/sound/soundAssets.ts");
const previewFile = path.resolve(app, "../../preview/marketer-sounds.html");
const STYLES = { zumurrud: "E", dhahab: "X" };
// The preview's composite demos (on + off, pull + done, four digits + success): the app plays their split parts.
const DEMO_ONLY = new Set(["toggle", "refresh", "otp"]);
const RATE = 44100;

const engine = fs.readFileSync(engineFile, "utf8");

function syncPreview() {
  if (!fs.existsSync(previewFile)) return false;
  const html = fs.readFileSync(previewFile, "utf8");
  const begin = "/* ENGINE:BEGIN */", end = "/* ENGINE:END */";
  const a = html.indexOf(begin), b = html.indexOf(end);
  if (a < 0 || b < a) throw new Error("preview/marketer-sounds.html has no ENGINE markers");
  const next = html.slice(0, a + begin.length) + "\n" + engine.trimEnd() + "\n" + html.slice(b);
  if (next !== html) fs.writeFileSync(previewFile, next);
  return next !== html;
}

async function main() {
  const { chromium } = require("playwright");
  // A project that pins another Playwright finds no browser of its own: fall back to the shared Chromium.
  const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" }));
  const page = await browser.newPage();
  await page.setContent("<!DOCTYPE html><html><body></body></html>");
  await page.addScriptTag({ content: engine });
  const plan = await page.evaluate((skip) => SOUNDS.filter((s) => !skip.includes(s.id)).map((s) => ({ id: s.id, dur: s.dur, params: VARIANTS[s.id] || [0] })), [...DEMO_ONLY]);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nc-sounds-"));
  fs.rmSync(outDir, { recursive: true, force: true });
  const manifest = { rate: RATE, styles: Object.keys(STYLES), sounds: {} };
  for (const [style, which] of Object.entries(STYLES)) {
    fs.mkdirSync(path.join(outDir, style), { recursive: true });
    for (const s of plan) {
      for (let v = 0; v < s.params.length; v++) {
        const param = s.params[v];
        const name = s.params.length > 1 ? `${s.id}-${v}` : s.id;
        const wav = await page.evaluate(async ({ id, which, param, rate }) => {
          const s = SOUNDS.find((x) => x.id === id), len = Math.ceil((s.dur + 1.3) * rate);
          const off = new OfflineAudioContext(2, len, rate), b = makeBus(off, .8);
          s[which](b, .004, param);
          const buf = await off.startRendering();
          const ch = [buf.getChannelData(0), buf.getChannelData(1)];
          // Trim the inaudible tail (below about -56 dB), keep 40 ms after it and fade the last 60 ms out.
          let last = 0; for (let i = len - 1; i >= 0; i--) if (Math.abs(ch[0][i]) > .0016 || Math.abs(ch[1][i]) > .0016) { last = i; break; }
          const n = Math.min(len, last + Math.round(.04 * rate)), fade = Math.round(.06 * rate);
          // The audible body: until the sound last reaches a tenth of its peak (20 dB down); the rest is the room's tail.
          let top = 0; for (let i = 0; i < len; i++) top = Math.max(top, Math.abs(ch[0][i]), Math.abs(ch[1][i]));
          let body = 0; for (let i = n - 1; i >= 0; i--) if (Math.abs(ch[0][i]) > top * .1 || Math.abs(ch[1][i]) > top * .1) { body = i / rate; break; }
          const data = new DataView(new ArrayBuffer(44 + n * 4));
          const w = (o, str) => { for (let i = 0; i < str.length; i++) data.setUint8(o + i, str.charCodeAt(i)); };
          w(0, "RIFF"); data.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt "); data.setUint32(16, 16, true);
          data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true);
          data.setUint16(32, 4, true); data.setUint16(34, 16, true); w(36, "data"); data.setUint32(40, n * 4, true);
          let peak = 0;
          for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < 2; c++, o += 2) {
            const g = i > n - fade ? (n - i) / fade : 1, x = Math.max(-1, Math.min(1, ch[c][i] * g)); peak = Math.max(peak, Math.abs(x));
            data.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
          }
          let bin = ""; const bytes = new Uint8Array(data.buffer);
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
          return { b64: btoa(bin), seconds: n / rate, body, peak };
        }, { id: s.id, which, param, rate: RATE });
        const wavPath = path.join(tmp, `${style}-${name}.wav`);
        fs.writeFileSync(wavPath, Buffer.from(wav.b64, "base64"));
        execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", wavPath, "-c:a", "aac", "-b:a", "96k",
          "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-movflags", "+faststart",
          path.join(outDir, style, `${name}.m4a`)]);
        const entry = (manifest.sounds[s.id] ||= { params: s.params, files: {} });
        (entry.files[style] ||= []).push({ file: `${style}/${name}.m4a`, seconds: Math.round(wav.seconds * 1000) / 1000, body: Math.round(wav.body * 1000) / 1000, peak: Math.round(wav.peak * 100) / 100 });
      }
    }
  }
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  const ids = Object.keys(manifest.sounds);
  const lines = [
    "// Generated by scripts/sounds/render.cjs from scripts/sounds/engine.js. Do not edit: change the engine and render again.",
    'import type { SoundId, SoundStyle } from "@naturecare/ui";',
    "",
    "/** One rendered file and the parameter it was rendered with (a variant index, or an intensity from 0 to 1). */",
    "export type SoundFile = { file: number; param: number };",
    "",
    "export const soundAssets: Record<SoundStyle, Record<SoundId, SoundFile[]>> = {",
  ];
  for (const style of Object.keys(STYLES)) {
    lines.push(`  ${style}: {`);
    for (const id of ids) {
      const { params, files } = manifest.sounds[id];
      const items = files[style].map((f, i) => `{ file: require("../../assets/sounds/${f.file}"), param: ${params[i]} }`);
      lines.push(`    ${id}: [${items.join(", ")}],`);
    }
    lines.push("  },");
  }
  lines.push("};", "");
  fs.mkdirSync(path.dirname(mapFile), { recursive: true });
  fs.writeFileSync(mapFile, lines.join("\n"));

  const files = ids.reduce((n, id) => n + manifest.sounds[id].files.zumurrud.length, 0) * 2;
  const bytes = Object.keys(STYLES).flatMap((st) => fs.readdirSync(path.join(outDir, st)).map((f) => fs.statSync(path.join(outDir, st, f)).size)).reduce((a, b) => a + b, 0);
  console.log(`rendered ${ids.length} sounds, ${files} files, ${(bytes / 1024).toFixed(0)} KiB${syncPreview() ? "; preview engine refreshed" : ""}`);
}

main().catch((error) => { console.error(error); process.exit(1); });
