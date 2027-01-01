// Run with matching local Expo web exports built with demo.naturecare.invalid.
// Usage: PW_BROWSER=/usr/bin/chromium node e2e/image-window.cjs <baseline> <candidate> [rounds]
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const assert = require("node:assert/strict");
const app = path.resolve(__dirname, "..");
const demo = path.join(app, "demo");
const samples = fs.readdirSync(path.join(demo,"shelf")).filter(f=>f.endsWith(".webp")).sort();
const rounds = Number(process.argv[4] || 3);
const dirs = process.argv.slice(2,4).map(p=>path.resolve(p));
const cases = [[360,740],[768,1024]];
// Run separately from the transfer benchmark. Routing turns off Chromium's HTTP cache.
const hold = process.env.IMAGE_HOLD === "1";
async function boxes(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll(".grid .photo"), item => {
    const {x,y,width,height} = item.getBoundingClientRect();
    return [x,y,width,height];
  }));
}
// Same content and distinct image URLs in each aisle. Exercise section reordering,
// not the special case where the default store has one eager grid.
const fixture = fs.readFileSync(path.join(demo,"server.js"),"utf8")
  .replace("let byId = {};", 'products.forEach((p,i)=>{p.media[0].url="/fixture/"+i+".webp"; p.media[0].thumb=null; p._v3=true;}); let byId = {};')
  .replace('return { hash: "demo-"', `return { studio: {
    cats: [], ads: [{id:"welcome",title:"عالم السنتيلا",brand:"NatureCare",image:"centella",type:"category",dest:list[0].category_id,x:50,y:50}],
    sections:[{id:"ads"}, ...Array.from({length:8},(_,i)=>({id:"row"+i,title:"مختارات "+(i+1),style:"grid",custom:true,products:list.slice(i*4,i*4+4).map(p=>p.id)}))]
  }, hash: "demo-"`);
function serve(build) {
  const page = fs.readFileSync(path.join(build, "index.html"),"utf8");
  const js = page.match(/src="(\/_expo\/static\/js\/web\/[^"]+\.js)"/)[1];
  assert.ok(fs.readFileSync(path.join(build,js),"utf8").includes("https://demo.naturecare.invalid"),"local demo export only");
  return http.createServer((req,res)=>{
    const url = new URL(req.url,"http://localhost").pathname;
    const id = /^\/fixture\/(\d+)\.webp$/.exec(url);
    const file = id ? path.join(demo,"shelf", samples[Number(id[1])%samples.length]) : path.resolve(build,"."+url);
    if(url==="/s/DEMQ23") {
      res.setHeader("Content-Type","text/html; charset=utf-8");
      return res.end(page.replace("</head>",'<script src="/fixture.js"></script></head>'));
    }
    if(url==="/fixture.js") { res.setHeader("Content-Type","application/javascript"); return res.end(fixture); }
    if(!id && (!file.startsWith(build+"/") || !fs.existsSync(file) || !fs.statSync(file).isFile())) {
      res.writeHead(404); return res.end();
    }
    res.setHeader("Content-Type",({".webp":"image/webp",".js":"application/javascript",".css":"text/css",".woff2":"font/woff2",".svg":"image/svg+xml",".png":"image/png"})[path.extname(file)]||"application/octet-stream");
    res.setHeader("Cache-Control","public,max-age=3600");
    const bytes=fs.readFileSync(file);
    res.setHeader("Content-Length",bytes.length);
    res.end(bytes);
  });
}
async function bench(browser, build, width, height, round, changed) {
  const server=serve(build);
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,locale:"ar-SY",serviceWorkers:"block"});
  try {
    const errors=[];
    for (const warm of (hold ? [false] : [false,true])) {
      const page=await context.newPage();
      page.setDefaultTimeout(90000);
      page.on("pageerror",e=>errors.push(e.message));
      const cdp=await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:90,downloadThroughput:1500000,uploadThroughput:500000});
      await page.addInitScript(()=>{
        window.stats={lcp:0,cls:0};
        let first=0, last=0, score=0;
        new PerformanceObserver(l=>{for(const e of l.getEntries())window.stats.lcp=e.startTime;}).observe({type:"largest-contentful-paint",buffered:true});
        new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput){
          if(!score || e.startTime-last>=1000 || e.startTime-first>=5000) {first=e.startTime; score=0;}
          last=e.startTime;
          score+=e.value;
          window.stats.cls=Math.max(window.stats.cls,score);
        }}).observe({type:"layout-shift",buffered:true});
      });
      let release, pending;
      if (hold) {
        const gate = new Promise(resolve => { release = resolve; });
        await page.route("**/fixture/*.webp", async route => { await gate; await route.continue(); });
      }
      await page.goto("http://127.0.0.1:"+server.address().port+"/s/DEMQ23",
        { waitUntil: hold ? "domcontentloaded" : "load" });
      try { await page.locator(".grid .photo img").first().waitFor({timeout:90000}); }
      catch(e) { console.error(errors, (await page.locator("body").innerText().catch(()=>"")).slice(0,200)); throw e; }
      if (hold) {
        try {
          await page.evaluate(() => document.fonts.ready);
          // Keep the images unavailable while the card transition finishes.
          await page.waitForTimeout(1500);
          pending = await boxes(page);
          assert.equal(pending.length,32);
          assert.ok(pending.every(([, ,w,h]) => w > 0 && h > 0));
          assert.equal(await page.locator(".grid .photo img").first().evaluate(i=>i.naturalWidth),0);
        } finally { release(); }
      }
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => window.stats.lcp > 0);
      await page.waitForTimeout(700);
      const result=await page.evaluate(()=>{
        const images=Array.from(document.querySelectorAll(".grid .photo img"));
        const inView=im=>{const r=im.getBoundingClientRect();return r.top<innerHeight && r.bottom>0 && r.left<innerWidth && r.right>0;};
        const visible=images.filter(inView);
        const entries=performance.getEntriesByType("resource").filter(e=>e.name.includes("/fixture/"));
        const hero=document.querySelector(".poster img");
        return {total:images.length,visible:visible.length,empty:visible.filter(im=>!im.naturalWidth).length,
          lazyVisible:visible.filter(i=>i.loading==="lazy").length,farEager:images.filter(i=>!inView(i)&&i.loading==="eager").length,
          hero:hero?.fetchPriority,heroEnd:Math.round(performance.getEntriesByName(hero?.src).at(-1)?.responseEnd||0),
          requests:entries.filter(e=>e.transferSize>0).length,bytes:entries.reduce((n,e)=>n+(e.transferSize?e.encodedBodySize:0),0),lcp:Math.round(window.stats.lcp),cls:+window.stats.cls.toFixed(5)};
      });
      if (hold) {
        const ready = await boxes(page);
        assert.equal(ready.length,pending.length);
        const delta = Math.max(...ready.flatMap((r,i) => r.map((v,j) => Math.abs(v-pending[i][j]))));
        console.log(JSON.stringify({round,changed,width,boxes:ready.length,maxDeltaPx:delta,empty:result.empty}));
        assert.ok(delta <= 0.5, "a product box moved when the photos arrived");
      } else console.log(JSON.stringify({round,changed,width,warm,...result}));
      assert.equal(result.total,32);
      assert.equal(result.empty,0);
      if (changed) {
        assert.equal(result.farEager,0);
        assert.equal(result.lazyVisible,0);
        assert.equal(result.hero,"high");
      }
      if(warm) {
        for(const i of [13,31,0]) {
          const image=page.locator(".grid .photo img").nth(i);
          await image.evaluate(im=>im.scrollIntoView({block:"center",behavior:"instant"}));
          await image.evaluate(im=>im.decode());
          assert.ok(await image.evaluate(im=>im.naturalWidth && im.getBoundingClientRect().top<innerHeight));
        }
      }
      await page.close();
    }
    assert.deepEqual(errors,[]);
  } finally { await context.close(); server.close(); }
}
(async()=>{
  // Keep cold runs isolated. Only the return visit inside a case shares a cache.
  for(let r=1;r<=rounds;r++) for(const [w,h] of cases)
    for(const i of (r%2?[0,1]:[1,0])) if(dirs[i]) {
      if(process.env.IMAGE_CASE && process.env.IMAGE_CASE!==[r,w,i].join("-")) continue;
      const browser=await chromium.launch(process.env.PW_BROWSER?{
        executablePath:process.env.PW_BROWSER, timeout:90000, args:["--disable-gpu","--disable-dev-shm-usage"]
      }:{});
      try { await bench(browser,dirs[i],w,h,r,!!i); }
      finally {await browser.close();}
    }
})().catch(err=>{console.error(err);process.exitCode=1;});
