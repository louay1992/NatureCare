/* lines.cjs: while a page moves, no hair line may show between two sheets that belong together. Every motion is stopped at several moments and every row and column of the picture is read.
   env F W H TH TS DPR SH=i/n C=<part of a name> AT=16,32,64,96,144,208 V=1 */
const { chromium } = require("playwright"), { execFileSync } = require("child_process"), path = require("path"), fs = require("fs");
const F = process.env.F || path.join(__dirname, "../preview.html"), W = +(process.env.W || 390), H = +(process.env.H || 844), [si, sn] = (process.env.SH || "0/1").split("/").map(Number), part = process.env.C || "", AT = (process.env.AT || "16,32,48,80,112,160,224").split(",").map(Number);
const L = require("./moves.cjs").filter((x) => x[0].includes(part)).filter((_, k) => k % sn === si), OUT = path.join(__dirname, "../out/lines"); fs.mkdirSync(OUT, { recursive: true });
(async () => { const b = await chromium.launch({ args: ["--disable-threaded-animation"] }), all = []; let k = 0;
 for (const [n, setup, act] of L) { const id = `${process.pid}_${k++}`, cx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 2) }), p = await cx.newPage(); await p.clock.install({ time: new Date("2026-12-27T10:42:00Z") }); await p.goto("file://" + F + "#intro=0&tools=0"); await p.clock.pauseAt(new Date("2026-12-27T10:42:05Z")); await p.clock.runFor(900); await p.waitForFunction(() => window.K?.nav?.stack?.length); await p.evaluate(([th, ts]) => { if (th) K.S.prefs.theme = th; if (ts) K.S.prefs.ts = +ts; K.S.prefs.askPlan = false; K.up(); }, [process.env.TH, process.env.TS]);
  const rest = async () => { await p.clock.runFor(1600); await p.waitForTimeout(50); await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState === "running").map((a) => a.finished.catch(() => {})))); await p.clock.runFor(700); }, step = (s) => p.evaluate((s) => (s.startsWith("js:") ? (0, eval)(s.slice(3)) : K.do(s)), s);
  const hold = () => p.evaluate(() => { const l = document.getAnimations(); for (const a of l) { const t = a.currentTime; a.pause(); a.currentTime = t; } return Promise.race([Promise.all(l.map((a) => a.ready.catch(() => {}))), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))]).then(() => 0); }), go = () => p.evaluate(() => document.getAnimations().forEach((a) => a.playState === "paused" && a.play())), shot = async (x) => { const f = path.join(OUT, `${id}_${x}.png`); await p.screenshot({ path: f }); return f; };
  try { await rest(); for (const s of setup.split(";;").filter(Boolean)) { await step(s); await rest(); } const A = await shot("s"), M = []; await step(act); let t = 0; for (const at of AT) { while (t < at) { await p.clock.runFor(16); t += 16; } await hold(); M.push([at, await shot(at)]); await go(); } await rest(); await rest(); all.push([n, A, await shot("e"), M]); } catch (e) { all.push([n, "", "", String(e.message).split("\n")[0].slice(0, 140)]); } await cx.close(); } await b.close();
 console.log(execFileSync("python3", ["-c", `
import sys,json,os
import numpy as np
from PIL import Image
V=sys.argv[1]=="1"; bad=0; R=json.loads(sys.stdin.read())
def runs(m):
    out=[]
    for i,row in enumerate(m):
        if row.sum()<row.size*.34: continue
        g=np.convolve(row,np.ones(9),"same")>6; d=np.diff(np.concatenate(([0],g.astype(int),[0]))); a=np.where(d==1)[0]; b=np.where(d==-1)[0]
        if len(a):
            j=int((b-a).argmax()); n=int(b[j]-a[j])
            if n>=row.size*.34: out.append((i,n))
    return out
def lines(f):
    im=np.asarray(Image.open(f).convert("L"),dtype=np.int16); res=[]
    for ax,a in (("أفقي",im),("عمودي",im.T)):
        m=np.zeros(a.shape,bool); u=a[:-6]; v=a[3:-3]; w=a[6:]
        m[3:-3]=(np.abs(u-w)<9)&(((v<u-13)&(v<w-13))|((v>u+13)&(v>w+13)))
        res+=[(ax,i,n) for i,n in runs(m)]
    return res
for n,s,e,M in R:
    if not s: print("✗",n,M); bad+=1; continue
    ok=[(x[0],x[2]) for x in lines(s)+lines(e)]; hit=[]
    for at,f in M:
        l=[x for x in lines(f) if not any(q[0]==x[0] and abs(q[1]-x[2])<x[2]*.12 for q in ok)]
        if l: hit.append((at,l[:2],f.rsplit("/",1)[1]))
        else: os.unlink(f)
    os.unlink(s); os.unlink(e)
    if hit: bad+=1; print("✗",n," ؛ ".join("عند %d: %s"%(a,"، ".join("%s %d طوله %d"%x for x in l))+" "+f for a,l,f in hit[:3]))
    elif V: print("✓",n)
print(len(R),"حركة،",bad,"فيها خط"); 
`, process.env.V || "0"], { input: JSON.stringify(all), maxBuffer: 1 << 26 }).toString().trim()); })();
