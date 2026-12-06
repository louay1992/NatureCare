#!/usr/bin/env node
// Renders seasonal scenes (packages/naturecare-ui/src/ambience) as a contact sheet, on the two real shapes of the
// membership card (apps/marketer/src/live/plus/PlusHeader.tsx), with the areas the card keeps for itself outlined:
// - phone (136 pt): the name and the rank pill on the first row (y 14–46), the two chips on the second (y 58–88, from x 35
//   at 320 pt with short balances), the occasion's title on its own row at the end (x ≥ 60, y 96–126);
// - wide (98 pt, tablets and foldables): the title fits on the chips row (y 58–88), so the grid reaches the card's top and
//   the rank pill (x 16–98, up to x 164 for a long tier) sits right above the art.
// Each scene shows eight moments of its entrance on the phone card, then its settled frame on the wide card. The settled
// envelope of core.js is drawn (y ≥ 56, or ≥ 46 in the strip x < 14; x ≤ 54 beside the title, x ≤ 58 below y 92) and
// the art is measured from its drawn pixels: a settled pixel outside the envelope is reported and its row outlined in
// red; a moving one behind the rank pill of either card is reported as a note. For authoring and review only; the apps
// never load it.
//   node scripts/ambience-contact-sheet.mjs <out.png> [scene ...] [--evening] [--night] [--theme=nature] [--radius=28]
//        [--year=2027] [--years=3] [--dir=<scenes>]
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
const dir = path.resolve(value('dir') || path.join(root, 'packages/naturecare-ui/src/ambience'));
const core = await import(pathToFileURL(path.join(dir, 'core.js')).href);
// The hero band of each theme (apps/marketer/src/design/palettes.ts: heroFrom → heroTo, top to bottom).
const BANDS = {
  nature: ['#08341d', '#0f4a2b'], moss: ['#384024', '#4C5732'], rose: ['#24445C', '#2C5372'], cerulean: ['#00495F', '#00698C'],
  aubergine: ['#3A1F2B', '#4F2B3B'], violet: ['#432D84', '#6346BD'], night: ['#0A2614', '#174428'],
};
const theme = night ? 'night' : value('theme') || 'nature';
const band = BANDS[theme] || BANDS.nature;
const radius = Number(value('radius') || 28);
const all = ['ramadan', 'eid_fitr', 'eid_adha', 'liberation_day', 'mawlid', 'christmas', 'easter', 'hijri_new_year', 'new_year', 'mothers_day', 'founding', 'spring', 'membership'];
const wanted = args.filter((a) => !a.startsWith('--') && !a.endsWith('.png'));
const scenes = [];
for (const id of wanted.length ? wanted : all) {
  try { scenes.push([id, (await import(pathToFileURL(path.join(dir, `${id}.js`)).href))[id]]); }
  catch (error) { console.error(`${id}: ${error.message}`); }
}
const STEPS = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
const SAMPLES = 61;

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
    // The app draws the figure in a box of t.size × 1.25 from t.y, its digits centred in it.
    if (text) inner += `<text x="${t.x + t.w / 2}" y="${t.y + t.size * 1.025}" font-size="${t.size}" fill="${t.color}" text-anchor="middle" font-family="sans-serif" font-weight="700">${text}</text>`;
  }
  inner += (item.parts || []).map((child) => part(p, child)).join('');
  return `<g opacity="${f.opacity * glow}" transform="translate(${f.tx} ${f.ty}) translate(${ox} ${oy}) rotate(${f.rotate}) scale(${f.sx} ${f.sy}) translate(${-ox} ${-oy})">${inner}</g>`;
}
const art = (scene, p) => scene.parts.map((x) => part(p, x)).join('');

// ---- the two cards, in card points; the grid's top sits at card y (height − 100) ----
const CARD_W = 184;
const CARDS = {
  phone: { h: 136, rank: [16, 14, 98, 46], rankWide: 164, chips: [35, 58, 88], title: [60, 96, 126] },
  wide: { h: 98, rank: [16, 14, 98, 46], rankWide: 164, chips: [116, 58, 88], title: [60, 58, 88] },
};
const U = 2;
const zone = (l, t, w, h, label, cls = '') =>
  `<div class="zone ${cls}" style="left:${l * U}px;top:${t * U}px;width:${w * U}px;height:${h * U}px">${label}</div>`;
function card(kind, svg, label, id) {
  const c = CARDS[kind], top = c.h - 100;
  const [rl, rt, rr, rb] = c.rank;
  return `<div class="cell" data-cell="${id}"><div class="label">${label}</div>
<div class="card" style="width:${CARD_W * U}px;height:${c.h * U}px;border-radius:${radius * U}px;background:linear-gradient(${band[0]},${band[1]})">
  ${zone(rl, rt, rr - rl, rb - rt, 'rank')}${zone(rr, rt, c.rankWide - rr, rb - rt, 'long tier', 'soft')}
  ${zone(c.chips[0], c.chips[1], CARD_W - 16 - c.chips[0], c.chips[2] - c.chips[1], 'chips')}
  ${zone(c.title[0], c.title[1], CARD_W - 16 - c.title[0], c.title[2] - c.title[1], 'title', 'title')}
  <div class="env" style="left:0;top:${(top + 56) * U}px;width:${54 * U}px;height:${36 * U}px"></div>
  <div class="env" style="left:0;top:${(top + 92) * U}px;width:${58 * U}px;height:${8 * U}px"></div>
  <div class="env" style="left:0;top:${(top + 46) * U}px;width:${14 * U}px;height:${10 * U}px"></div>
  <svg style="position:absolute;left:0;top:${top * U}px" width="${128 * U}" height="${100 * U}" viewBox="0 0 128 100">${svg}</svg>
</div></div>`;
}
const rows = scenes.map(([id, scene]) =>
  `<div class="row"><div class="name">${id}</div>` +
  STEPS.map((p) => card('phone', art(scene, p), `p=${p}`, `${id}-phone-${p}`)).join('') +
  card('wide', art(scene, 1), 'settled · wide card', `${id}-wide-1`) + '</div>').join('');
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:12px;background:#f3f1ea;font:12px sans-serif}
.row{display:flex;gap:10px;align-items:flex-end;margin-bottom:14px}.name{width:90px;font-weight:700;align-self:center}
.card{position:relative;overflow:hidden}
.zone{position:absolute;border:1px dashed rgba(255,255,255,.4);color:rgba(255,255,255,.45);font-size:10px;padding:2px;box-sizing:border-box}
.zone.soft{border-color:rgba(255,255,255,.18);color:rgba(255,255,255,.25)} .zone.title{border-color:rgba(246,220,162,.65)}
.env{position:absolute;border:1px dotted rgba(140,220,255,.45);box-sizing:border-box;pointer-events:none}
.cell.bad .card{outline:3px solid #e0303a} .label{margin:2px 0}
</style><title>${theme}${evening ? ' evening' : ''}</title>${rows}`;

// ---- measuring the drawn pixels (alpha ≥ 0.05) at 8 px per unit ----
const jobs = scenes.map(([id, scene]) => ({
  id,
  settled: art(scene, 1),
  moving: Array.from({ length: SAMPLES }, (_, i) => art(scene, i / (SAMPLES - 1))),
}));
async function measure(page) {
  return page.evaluate(async (list) => {
    const S = 8;
    const canvas = document.createElement('canvas');
    canvas.width = 140 * S; canvas.height = 130 * S;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const load = (svg) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img); img.onerror = reject;
      // A margin of 6 units round the grid catches art that leaves it; above it, 24 more for parts that drop in.
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${140 * S}" height="${130 * S}" viewBox="-6 -24 140 130">${svg}</svg>`);
    });
    /** Per column: the topmost drawn pixel, in grid units (Infinity where nothing is drawn). */
    const columns = async (svg, alpha) => {
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(await load(svg), 0, 0);
      const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
      const top = new Float64Array(canvas.width).fill(Infinity);
      let right = -Infinity, left = Infinity, bottom = -Infinity, beside = -Infinity;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
        if (data[(y * canvas.width + x) * 4 + 3] < alpha * 255) continue;
        const gx = x / S - 6, gy = y / S - 24;
        if (gy < top[x]) top[x] = gy;
        if (gx + 1 / S > right) right = gx + 1 / S;
        if (gy < 92 && gx + 1 / S > beside) beside = gx + 1 / S;
        if (gx < left) left = gx;
        if (gy > bottom) bottom = gy;
      }
      return { top, right, left, bottom, beside };
    };
    const topIn = (top, from, to) => {
      let m = Infinity;
      for (let x = 0; x < top.length; x++) { const gx = x / S - 6; if (gx >= from && gx < to) m = Math.min(m, top[x]); }
      return m;
    };
    const result = [];
    for (const job of list) {
      const s = await columns(job.settled, 0.05);
      const r = { id: job.id, left: s.left, right: s.right, beside: s.beside, bottom: s.bottom, topStrip: topIn(s.top, -6, 14), topMain: topIn(s.top, 14, 140) };
      // While it moves: the highest pixel under the rank pill (x 16–164), and when.
      let worst = Infinity, at = null;
      for (let i = 0; i < job.moving.length; i++) {
        const m = await columns(job.moving[i], 0.15);
        const t = topIn(m.top, 16, 164);
        if (t < worst) { worst = t; at = i / (job.moving.length - 1); }
      }
      r.movingTop = worst; r.movingAt = at;
      result.push(r);
    }
    return result;
  }, jobs);
}

const { chromium } = require('playwright');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 90 + 9 * (CARD_W * U + 10) + 30, height: 800 }, deviceScaleFactor: 1 });
await page.setContent(html);
const found = await measure(page);
const n = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const bad = [];
for (const r of found) {
  const problems = [];
  if (r.topMain < 56) problems.push(`settled art at y ${n(r.topMain)} where x ≥ 14 (envelope y ≥ 56)`);
  if (r.topStrip < 46) problems.push(`settled art at y ${n(r.topStrip)} in the strip x < 14 (envelope y ≥ 46)`);
  if (r.beside > 54) problems.push(`settled art reaches x ${n(r.beside)} beside the title (envelope x ≤ 54 above y 92)`);
  if (r.right > 58) problems.push(`settled art reaches x ${n(r.right)} (envelope x ≤ 58)`);
  // The rank pill's bottom, in grid units: card y 46 is grid 48 on the wide card and grid 10 on the phone card.
  const notes = [];
  if (r.movingTop < 10 + 2) notes.push(`moving art at y ${n(r.movingTop)} behind the rank pill of the phone card too (p ${r.movingAt?.toFixed(3)})`);
  else if (r.movingTop < 48 + 2) notes.push(`moving art at y ${n(r.movingTop)} behind the rank pill of the wide card (p ${r.movingAt?.toFixed(3)})`);
  console.log(`${r.id.padEnd(15)} settled x ${n(r.left)}–${n(r.right)} (${n(r.beside)} beside the title), top ${n(r.topMain)} (strip ${n(r.topStrip)}), bottom ${n(r.bottom)}; ` +
    `highest while moving under the rank pill: ${n(r.movingTop)}${problems.length ? '\n    ✗ ' + problems.join('\n    ✗ ') : ' ✓'}` +
    (notes.length ? '\n    ! ' + notes.join('\n    ! ') : ''));
  if (problems.length) bad.push(r.id);
}
await page.evaluate((ids) => ids.forEach((id) => document.querySelectorAll(`[data-cell^="${id}-"]`).forEach((el) => el.classList.add('bad'))), bad);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(`wrote ${out} (${scenes.length} scenes, ${theme}${evening ? ', evening' : ''}${bad.length ? `; outside the envelope: ${bad.join(', ')}` : ''})`);
