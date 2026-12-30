/* redraw.cjs: news can arrive in the middle of any motion. Drawing the page again half-way must change nothing the eye sees, and the motion must end exactly where a calm one ends.
   Each motion is stopped on a clock the test moves, photographed, drawn again, photographed again. env F W H TH TS SH=i/n C=<part of a name> AT=48,112,208 V=1 */
const { chromium } = require("playwright"), { execFileSync } = require("child_process"), path = require("path"), fs = require("fs");
const F = process.env.F || path.join(__dirname, "../preview.html"), W = +(process.env.W || 390), H = +(process.env.H || 844), [si, sn] = (process.env.SH || "0/1").split("/").map(Number), part = process.env.C || "", AT = (process.env.AT || "48,112,208").split(",").map(Number);
const L = require("./moves.cjs").filter((x) => x[0].includes(part)).flatMap((x) => AT.map((t) => [...x, t])).filter((_, k) => k % sn === si);
const OUT = path.join(__dirname, "../out/redraw"); fs.mkdirSync(OUT, { recursive: true });
(async () => { const b = await chromium.launch({ args: ["--disable-threaded-animation"] }), all = []; let k = 0;
 for (const [n, setup, act, at] of L) { const id = `${process.pid}_${k++}`, er = [], cx = await b.newContext({ viewport: { width: W, height: H } }), p = await cx.newPage(); p.on("pageerror", (e) => er.push(e.message.slice(0, 120))); await p.clock.install({ time: new Date("2026-12-27T10:42:00Z") }); await p.goto("file://" + F + "#intro=0&tools=0"); await p.clock.pauseAt(new Date("2026-12-27T10:42:05Z")); await p.clock.runFor(900); await p.waitForFunction(() => window.K?.nav?.stack?.length); await p.evaluate(([th, ts]) => { if (th) K.S.prefs.theme = th; if (ts) K.S.prefs.ts = +ts; K.S.prefs.askPlan = false; K.up(); }, [process.env.TH, process.env.TS]);
  const rest = async () => { await p.clock.runFor(1600); await p.waitForTimeout(50); await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState === "running").map((a) => a.finished.catch(() => {})))); await p.clock.runFor(700); }, step = (s) => p.evaluate((s) => (s.startsWith("js:") ? (0, eval)(s.slice(3)) : K.do(s)), s), hold = () => p.evaluate(() => { const l = document.getAnimations(); for (const a of l) { if (a.playState === "paused" && !a._held) a._scrub = 1; a._held = 1; const t = a.currentTime; a.pause(); a.currentTime = t; } return Promise.race([Promise.all(l.map((a) => a.ready.catch(() => {}))), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))]).then(() => 0); }), shot = async (x) => { const f = path.join(OUT, `${id}_${x}.png`); await p.screenshot({ path: f }); return f; };
  try { await rest(); for (const s of setup.split(";;").filter(Boolean)) { await step(s); await rest(); } await step(act); for (let i = 0; i < at; i += 16) await p.clock.runFor(16); await hold(); const A = await shot("a"); await p.evaluate(() => { K.redraw(); for (const a of document.getAnimations()) { if (a.playState === "paused" && !a._held) a._scrub = 1; a._held = 1; const t = a.currentTime; a.pause(); a.currentTime = t; } }); await hold(); const B = await shot("b"); await p.evaluate(() => document.getAnimations().forEach((a) => a.playState === "paused" && !a._scrub && a.play())); await rest(); await p.clock.runFor(6000); await rest(); const C = await shot("c"), mv = await p.evaluate(() => K.fx.moving()), stuck = await p.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.playState === "paused" || (a.playState === "finished" && a.effect?.target?.closest?.(".app") && a.effect.getKeyframes().some((k) => k.clipPath && k.clipPath !== "none"))).map((a) => (a.effect?.target?.className?.baseVal ?? a.effect?.target?.className) || a.effect?.target?.nodeName))].slice(0, 6).join("، ")); await p.evaluate(() => K.redraw()); await rest(); const D = await shot("d"); all.push([n, at, er.join(" | ") + (mv ? " ما زال يتحرك" : "") + (stuck ? " بقي معلّقاً: " + stuck : ""), A, B, C, D]); } catch (e) { all.push([n, at, "تعذّر: " + String(e.message).split("\n")[0].slice(0, 140), "", "", "", ""]); } await cx.close(); } await b.close();
 const o = execFileSync("python3", ["-c", `
import sys,json,os
import numpy as np
from PIL import Image
V=sys.argv[1]=="1"; bad=0; R=json.loads(sys.stdin.read())
def load(f): return np.asarray(Image.open(f).convert("L"),dtype=np.int16)
def span(a):
    s=[np.roll(np.roll(a,i,0),j,1) for i in (-1,0,1) for j in (-1,0,1)]; return np.min(s,0),np.max(s,0)
def diff(a,b):
    a,b=load(a),load(b); lo,hi=span(a); l2,h2=span(b); return float((((b<lo-30)|(b>hi+30))|((a<l2-30)|(a>h2+30))).mean())*100
for n,at,er,a,b,c,d in R:
    if not a: print("✗",n,at,er); bad+=1; continue
    x=diff(a,b); y=diff(c,d); f=x>.12 or y>.12 or er.strip()
    if f: bad+=1
    if f or V: print(("✗" if f else "✓"),n,"عند",at,"تغيّر %.2f%%"%x,"بعد الوصول %.2f%%"%y,er)
    if not f:
        for q in (a,b,c,d): os.unlink(q)
    else: print("   ",a.rsplit("/",1)[1][:-6])
print(len(R),"حالة،",bad,"فيها خلل"); 
`, process.env.V || "0"], { input: JSON.stringify(all) }).toString().trim(); console.log(o); })();
