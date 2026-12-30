/* Does every kind of control answer the finger? In every state of the coverage index: a real pointer goes down on one control of every kind not met before, a photo 160 ms later is compared with the one before it.
   SH=i/n [W H TS TH MIN MAX=s F OUT=dir] node tools/pressed.cjs   → kinds with no visible answer inside 160 ms */
const { chromium } = require("playwright"); const path = require("path"), fs = require("fs"), { execFileSync } = require("child_process");
const F = process.env.F || path.join(__dirname, "../preview.html"), [sh, of] = (process.env.SH || "0/1").split("/").map(Number), W = +(process.env.W || 390), H = +(process.env.H || 844), TS = +(process.env.TS || 1), TH = process.env.TH || "", MAX = +(process.env.MAX || 280), OUT = process.env.OUT || path.join(__dirname, "../out/pressed" + sh);
(async () => { fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), c = await b.newContext({ viewport: { width: W, height: H }, locale: "ar" }), p = await c.newPage(); await p.goto("file://" + F + "#intro=0&tools=0"); await p.waitForFunction(() => window.K?.nav?.stack?.length);
  const mine = await p.evaluate(([sh, of, ts, th]) => { K.lab.auto = false; K.lab.on = false; K.S.prefs.ts = ts; if (th) K.S.prefs.theme = th; const seen = new Set(), st = []; COV.forEach((x, n) => { if (!x[16] || seen.has(x[16])) return; seen.add(x[16]); st.push(n); }); window.SIG = (e) => { const k = (x) => [...x.classList].filter((c) => !/^(on|prs|lft|now|w|d|n|g|hot|flat|inmo)$/.test(c)).join("."); return `${e.tagName.toLowerCase()}.${k(e)} < ${e.parentElement ? k(e.parentElement) : ""}${e.closest(".lead,.leafy>.bar") ? " @ورقة" : ""}${e.closest(".sht") ? " @نافذة" : ""}`; }; return st.filter((_, k) => k % of === sh); }, [sh, of, TS, TH]);
  const seen = new Set(), rows = [], t0 = Date.now(); let i = 0, st = 0;
  for (const n of mine) { if (Date.now() - t0 > MAX * 1000) break; st++; await p.evaluate((n) => { (K.S.prefs = JSON.parse(window.P0 ||= JSON.stringify(K.S.prefs)), K.covOpen(n, K.lab)); K.up(); }, n); await p.waitForTimeout(420);
    const sg = await p.evaluate(() => { const m = {}; for (const e of K.top().el.querySelectorAll("[data-a],[data-hold],.btn")) if (e.offsetParent && !e.closest("[inert]") && e.getAttribute("aria-disabled") !== "true" && !e.disabled) m[SIG(e)] = 1; return Object.keys(m); });
    for (const s of sg) { if (seen.has(s)) continue; seen.add(s);
      const box = await p.evaluate((s) => { const e = [...K.top().el.querySelectorAll("[data-a],[data-hold],.btn")].find((e) => e.offsetParent && !e.closest("[inert]") && e.getAttribute("aria-disabled") !== "true" && !e.disabled && SIG(e) === s); if (!e) return null; e.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); return { r: [r.x, r.y, r.width, r.height], a: e.dataset.a || e.dataset.hold || "", t: e.innerText.trim().slice(0, 24).replace(/\n/g, " ") }; }, s); if (!box) continue;
      await p.waitForTimeout(140); const [x, y, w, h] = box.r, X = Math.max(0, x - 12), Y = Math.max(0, y - 10), clip = { x: X, y: Y, width: Math.max(4, Math.min(W - X, w + 24)), height: Math.max(4, Math.min(H - Y, h + 20)) }; if (Y >= H || X >= W || clip.width < 5 || clip.height < 5) { rows.push({ n, s, ...box, f: null }); continue; }
      const px = Math.min(W - 2, Math.max(2, x + w * 0.4)), py = Math.min(H - 2, Math.max(2, y + h / 2)), hit = await p.evaluate(([px, py, s]) => { const e = document.elementFromPoint(px, py)?.closest("[data-a],[data-hold],.btn"); return !!e && SIG(e) === s; }, [px, py, s]);
      const f = i++; await p.screenshot({ path: `${OUT}/${f}a.png`, clip }); await p.mouse.move(px, py); await p.mouse.down(); await p.waitForTimeout(160); await p.screenshot({ path: `${OUT}/${f}b.png`, clip }); await p.mouse.move(px, Math.min(H - 1, py + 70)); await p.waitForTimeout(20); await p.mouse.up(); await p.waitForTimeout(60); rows.push({ n, s, ...box, f, hit });
      if (await p.evaluate(() => K.nav.sheets.length + ":" + K.nav.stack.length + K.top().k) !== "") await p.evaluate((n) => { (K.S.prefs = JSON.parse(window.P0 ||= JSON.stringify(K.S.prefs)), K.covOpen(n, K.lab)); K.up(); }, n), await p.waitForTimeout(160); } }
  await b.close(); fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(rows)); console.log(`${st}/${mine.length} حالة، ${rows.length} نوعاً من الأزرار، ${Math.round((Date.now() - t0) / 1000)} ث`);
  process.stdout.write(execFileSync("python3", ["-c", `
import json,sys
from PIL import Image,ImageChops
import numpy as np
D=sys.argv[1]; R=json.load(open(D+'/rows.json')); bad=[]
for r in R:
  if r['f'] is None: bad.append((-1,r)); continue
  a=Image.open(f"{D}/{r['f']}a.png").convert('RGB'); b=Image.open(f"{D}/{r['f']}b.png").convert('RGB')
  d=np.asarray(ImageChops.difference(a,b)).astype(int).sum(2); v=float((d>9).mean()*100); m=float(d.mean())
  if v<4 or m<1.2: bad.append((round(v,1),r))
for v,r in sorted(bad,key=lambda x:x[0]): print(f"{v:5}% {'' if r.get('hit') else '(لم يُصب) '}[{r['n']}] {r['s']} | {r['a'][:40]} | {r['t']}")
`, OUT], { encoding: "utf8" })); })();
