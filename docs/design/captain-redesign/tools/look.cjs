/* look.cjs <out.png> "name=step;;step" ...   env: W H DPR TS TH WAIT F COL  — many states side by side in one picture */
const { chromium } = require("playwright"), { execFileSync } = require("child_process"), path = require("path"), fs = require("fs");
const [out, ...list] = process.argv.slice(2), W = +(process.env.W || 390), H = +(process.env.H || 844), DPR = +(process.env.DPR || 1.5), WAIT = +(process.env.WAIT || 520), F = process.env.F || path.join(__dirname, "../preview.html");
(async () => { const b = await chromium.launch(), cx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true }); const files = [], errs = []; let k = 0; const todo = list.map((s, i) => { const [n, ...r] = s.split("="); return [i, n, r.join("=")]; });
  const work = async () => { while (todo.length) { const [i, n, st] = todo.shift(); const p = await cx.newPage(); p.on("pageerror", (e) => errs.push(n + ": " + e.message)); p.on("console", (m) => /error|warn/.test(m.type()) && errs.push(n + ": " + m.text())); await p.goto("file://" + F + "#intro=0&tools=0"); await p.waitForFunction(() => window.K?.nav?.stack?.length); await p.waitForTimeout(160); if (process.env.TS) await p.evaluate((v) => { K.S.prefs.ts = +v; K.up(); }, process.env.TS); if (process.env.TH) await p.evaluate((v) => { K.S.prefs.theme = v; K.up(); }, process.env.TH); if (process.env.PRE) await p.evaluate((v) => { (0, eval)(v); K.up(); }, process.env.PRE);
      for (const s of st.split(";;").filter(Boolean)) { if (/^w\d+$/.test(s)) { await p.waitForTimeout(+s.slice(1)); continue; } await p.evaluate((s) => { const S = K.S; if (s.startsWith("js:")) { const r = (0, eval)(s.slice(3).replace(/(?<!\.)\bS\./g, "K.S.")); K.up(); return; } if (s.startsWith("lab:")) K.labAct(s.slice(4)); else if (s.startsWith("click:")) document.querySelector(s.slice(6))?.click(); else K.do(s); K.up(); }, s); await p.waitForTimeout(140); }
      await p.waitForTimeout(WAIT); const f = `${__dirname}/../shots/_${process.pid}_${i}.png`; await p.screenshot({ path: f }); files[i] = f; await p.close(); } };
  await Promise.all([work(), work(), work(), work()]); await b.close(); console.log(errs.length ? "ERR " + [...new Set(errs)].join("\n    ") : "no errors");
  execFileSync("python3", ["-c", `
import sys
from PIL import Image
out,col,*fs=sys.argv[1:]; col=int(col); ims=[Image.open(f).convert("RGB") for f in fs]; w,h=ims[0].size; g=14; n=len(ims); c=min(col,n); r=(n+c-1)//c
s=Image.new("RGB",(w*c+g*(c-1),h*r+g*(r-1)),(110,110,110))
for i,im in enumerate(ims): s.paste(im,((i%c)*(w+g),(i//c)*(h+g)))
if s.width>2560: s=s.resize((2560,int(s.height*2560/s.width)),Image.LANCZOS)
s.save(out)`, out, process.env.COL || "5", ...files]); for (const f of files) fs.unlinkSync(f); console.log(out); })();
