/* film.cjs <out.png> <setup;;steps> <action> <t1,t2,…ms at normal speed>   env W H DPR SLOW TH TS F COL
   action: an app action, js:…, tap:<selector>, or  path:x,y>x,y>x,y  (a finger; one frame at each point, the last frames after release) */
const { chromium } = require("playwright"), { execFileSync } = require("child_process"), path = require("path"), fs = require("fs");
const [out, setup, action, times] = process.argv.slice(2), W = +(process.env.W || 390), H = +(process.env.H || 844), DPR = +(process.env.DPR || 1), SLOW = +(process.env.SLOW || 12), F = process.env.F || path.join(__dirname, "../preview.html");
(async () => { const b = await chromium.launch(), cx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true }), p = await cx.newPage(), errs = [], files = []; p.on("pageerror", (e) => errs.push(e.message + " " + (e.stack || "").split("\n")[1])); p.on("console", (m) => /error|warn/.test(m.type()) && errs.push(m.text()));
  await p.goto("file://" + F + "#intro=0&tools=0"); await p.waitForFunction(() => window.K?.nav?.stack?.length);  await p.waitForTimeout(250); await p.evaluate(([th, ts]) => { if (th) K.S.prefs.theme = th; if (ts) K.S.prefs.ts = +ts; K.up(); }, [process.env.TH, process.env.TS]);
  const step = async (s) => { if (/^w\d+$/.test(s)) return p.waitForTimeout(+s.slice(1)); if (/^tap1?:/.test(s)) { const r = await p.evaluate((q) => { const one = q.startsWith("tap1:"), e = [...document.querySelectorAll(q.replace(/^tap1?:/, ""))].filter((x) => x.offsetParent && !x.closest("[inert]")).at(one ? 0 : -1); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, s); if (!r) return errs.push("no " + s); return p.touchscreen.tap(...r); } await p.evaluate((s) => { if (s.startsWith("js:")) { (0, eval)(s.slice(3).replace(/(?<!K\.)\bS\./g, "K.S.")); K.up(); } else if (s.startsWith("lab:")) { K.labAct(s.slice(4)); K.up(); } else K.do(s); }, s); };
  for (const s of setup.split(";;").filter(Boolean)) { await step(s); await p.waitForTimeout(500); }
  await p.evaluate((n) => { K.slow = n; const f = () => { for (const a of document.getAnimations()) if ((a instanceof CSSTransition || a instanceof CSSAnimation) && a.playbackRate === 1) a.playbackRate = 1 / n; requestAnimationFrame(f); }; f(); }, SLOW); const shot = async () => { const f = `${__dirname}/../shots/_f${process.pid}_${files.length}.png`; await p.screenshot({ path: f }); files.push(f); };
  const ts = times.split(",").map(Number); let t0 = Date.now();
  if (action.startsWith("path:")) { const c = await cx.newCDPSession(p), pt = action.slice(5).split(">").map((x) => x.split(",").map(Number)); const send = (type, x, y) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] }); await send("touchStart", ...pt[0]); if (process.env.HOLD) await p.waitForTimeout(+process.env.HOLD); let [x0, y0] = pt[0]; for (const [x, y] of pt.slice(1)) { for (let i = 1; i <= 8; i++) { await send("touchMove", x0 + ((x - x0) * i) / 8, y0 + ((y - y0) * i) / 8); await p.waitForTimeout(12); } [x0, y0] = [x, y]; await shot(); } await send("touchEnd"); t0 = Date.now(); }
  else await step(action);
  for (const t of ts) { const w = t0 + t * SLOW - Date.now(); if (w > 0) await p.waitForTimeout(w); await shot(); }
  await b.close(); console.log(errs.length ? "ERR " + [...new Set(errs)].join("\n    ") : "no errors");
  execFileSync("python3", ["-c", `
import sys
from PIL import Image
out,col,*fs=sys.argv[1:]; col=int(col); ims=[Image.open(f).convert("RGB") for f in fs]; w,h=ims[0].size; g=10; n=len(ims); c=min(col,n); r=(n+c-1)//c
s=Image.new("RGB",(w*c+g*(c-1),h*r+g*(r-1)),(120,120,120))
for i,im in enumerate(ims): s.paste(im,((i%c)*(w+g),(i//c)*(h+g)))
if s.width>2400: s=s.resize((2400,int(s.height*2400/s.width)),Image.LANCZOS)
s.save(out)`, out, process.env.COL || "7", ...files]); for (const f of files) fs.unlinkSync(f); console.log(out, files.length); })();
