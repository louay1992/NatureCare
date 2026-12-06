#!/usr/bin/env node
// Renders seasonal scenes (packages/naturecare-ui/src/ambience) as a contact sheet: each scene at several moments of its
// entrance on the membership card's dark band, with the areas the card keeps for itself outlined (the rank badge at the
// top-left, the occasion's title beside the art, the chips). For authoring and review only; the apps never load it.
//   node scripts/ambience-contact-sheet.mjs <out.png> [scene ...] [--evening] [--night] [--year=2027] [--years=3]
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const out = args.find((a) => a.endsWith('.png')) || 'ambience-sheet.png';
const flag = (name) => args.find((a) => a.startsWith(`--${name}`));
const value = (name) => flag(name)?.split('=')[1];
const evening = !!flag('evening'), night = !!flag('night');
const ctx = { year: Number(value('year') || 2027), years: Number(value('years') || 3) };
const dir = path.join(root, 'packages/naturecare-ui/src/ambience');
const core = await import(pathToFileURL(path.join(dir, 'core.js')).href);
const all = ['ramadan', 'eid_fitr', 'eid_adha', 'liberation_day', 'mawlid', 'christmas', 'easter', 'hijri_new_year', 'new_year', 'mothers_day', 'founding', 'spring', 'membership'];
const wanted = args.filter((a) => !a.startsWith('--') && !a.endsWith('.png'));
const scenes = [];
for (const id of wanted.length ? wanted : all) {
  try { scenes.push([id, (await import(pathToFileURL(path.join(dir, `${id}.js`)).href))[id]]); }
  catch (error) { console.error(`${id}: ${error.message}`); }
}
const STEPS = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1];

function part(p, item) {
  if (item.when && (item.when === 'evening') !== evening) return '';
  const f = core.frame(item, p);
  const [ox, oy] = item.origin || [0, 0];
  const glow = item.glow && night ? core.NIGHT_GLOW : 1;
  let inner = item.svg || '';
  if (item.draw) {
    const d = item.draw, v = core.evaluate(d.track, p);
    inner += `<path d="${d.d}" stroke="${d.stroke}" stroke-width="${d.width}" stroke-linecap="${d.cap || 'round'}" fill="none" stroke-dasharray="${d.length} ${d.length}" stroke-dashoffset="${d.length * (1 - v)}" opacity="${d.opacity ?? 1}"/>`;
  }
  if (item.text) {
    const t = item.text, text = core.figure(t.value, ctx);
    if (text) inner += `<text x="${t.x + t.w / 2}" y="${t.y + t.size}" font-size="${t.size}" fill="${t.color}" text-anchor="middle" font-family="sans-serif" font-weight="700">${text}</text>`;
  }
  inner += (item.parts || []).map((child) => part(p, child)).join('');
  return `<g opacity="${f.opacity * glow}" transform="translate(${f.tx} ${f.ty}) translate(${ox} ${oy}) rotate(${f.rotate}) scale(${f.sx} ${f.sy}) translate(${-ox} ${-oy})">${inner}</g>`;
}

const U = 2.5, W = 343 * U, H = 104 * U;
const card = (id, scene, p) => `
<div class="cell"><div class="label">${id} · p=${p}</div>
<div class="card" style="width:${W}px;height:${H}px;background:linear-gradient(${night ? '#0A2614,#174428' : '#08341d,#0f4a2b'})">
  <div class="zone" style="left:${16 * U}px;top:${10 * U}px;width:${92 * U}px;height:${34 * U}px">rank badge</div>
  <div class="zone" style="right:${16 * U}px;top:${10 * U}px;width:${150 * U}px;height:${30 * U}px">name</div>
  <div class="zone" style="right:${16 * U}px;bottom:${10 * U}px;width:${190 * U}px;height:${30 * U}px">chips</div>
  <div class="zone title" style="left:${60 * U}px;bottom:${10 * U}px;width:${84 * U}px;height:${30 * U}px">title</div>
  <svg style="position:absolute;left:0;bottom:0" width="${128 * U}" height="${100 * U}" viewBox="0 0 128 100">${scene.parts.map((x) => part(p, x)).join('')}</svg>
</div></div>`;
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:12px;background:#f3f1ea;font:12px sans-serif;display:grid;grid-template-columns:repeat(4,${W}px);gap:12px}
.card{position:relative;overflow:hidden;border-radius:${18 * U}px}
.zone{position:absolute;border:1px dashed rgba(255,255,255,.35);color:rgba(255,255,255,.4);font-size:10px;padding:2px;box-sizing:border-box}
.zone.title{border-color:rgba(246,220,162,.6)} .label{margin:2px 0}
</style>${scenes.flatMap(([id, scene]) => STEPS.map((p) => card(id, scene, p))).join('')}`;

const { chromium } = require('playwright');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: Math.ceil(4 * W + 60), height: 800 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(`wrote ${out} (${scenes.length} scenes × ${STEPS.length} moments)`);
