// Run against the deploy-preview build on disk only. No real user, OTP or order service.
const {chromium}=require("playwright");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const assert=require("node:assert/strict");
const dist=path.resolve(__dirname,"../../../dist");
const entry=path.join(dist,"shop-v3/index.html");
assert.match(fs.readFileSync(entry,"utf8"),/shop-v3\/server.js/);
const server=http.createServer((req,res)=>{
  const file=path.resolve(dist, "."+new URL(req.url,"http://localhost").pathname);
  if(!file.startsWith(dist+"/")) return res.end();
  const actual=fs.existsSync(file)&&fs.statSync(file).isFile()?file:entry;
  const mime={".webp":"image/webp",".woff2":"font/woff2",".html":"text/html; charset=utf-8",
    ".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png"};
  res.setHeader("Content-Type",mime[path.extname(actual)]||"application/octet-stream");
  fs.createReadStream(actual).pipe(res);
});
const sizes=[[320,568],[360,740],[375,667],[390,844],[412,915],[430,932],[768,1024],[844,390]];
const test=async()=>{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port, base=url+"/s/DEMQ23";
  const browser=await chromium.launch(process.env.PW_BROWSER ? { executablePath: process.env.PW_BROWSER } : {});
  const errors=[];
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:"ar-SY"});
    page.setDefaultTimeout(12000);
    page.on("pageerror",error=>errors.push(error.message));
    const id=name=>page.getByTestId(name).first();
    const click=name=>id(name).click();
    const pause=ms=>page.waitForTimeout(ms);
    await page.goto(base);
    const dock = page.locator("#dock");
    await dock.waitFor();
    await pause(1250);
    const shots = process.env.SHOTS;
    if (shots) fs.mkdirSync(shots,{recursive:true});
    const capture = async name=>{ if (shots) await page.screenshot({path:path.join(shots,name+".png")}); };
    await capture("home");
    const cells = page.locator('[data-testid=category-rail] .cat[aria-label]');
    assert.equal(await cells.count(),13);
    const names=await cells.evaluateAll(nodes=>nodes.map(n=>n.getAttribute("aria-label")).sort());
    const pictures = cells.locator(".nc-art");
    assert.equal(await pictures.count(), names.length);
    assert.ok(await pictures.evaluateAll(nodes=>nodes.every(n=>{
      const r = n.getBoundingClientRect();
      return Math.abs(r.width-r.height)<1 && r.width>0 && getComputedStyle(n.firstElementChild).backgroundImage.includes("categories5.webp");
    })));
    assert.ok(await cells.last().isVisible());
    const keys=["home","sections","cart","orders","account"];
    const check = async key=>{
      const delta=await page.evaluate(key=>{
        const item=document.querySelector('[data-testid="tab-'+key+'"]');
        const mid=el=>{const r=el.getBoundingClientRect();return r.left+r.width/2;};
        const flower=document.querySelector(".halo");
        if(!item.matches("[aria-current]") || !flower.querySelector("img").naturalWidth) return -1;
        return Math.abs(mid(item)-mid(flower));
      },key);
      assert.ok(delta>=0&&delta<.6,key+" missed: "+delta);
    };
    for(const key of keys){
      await click("tab-"+key);
      await pause(950);
      await capture(key);
      await check(key);
      if(key==="sections")assert.deepEqual((await page.locator(".cats .catbox b").allTextContents()).slice(-13).sort(), names);
    }
    await page.emulateMedia({reducedMotion:"reduce"});
    for(const width of [320,360,376,390,412,468,768,844]){
      await page.setViewportSize({width,height:width===844?390:770});
      for(const key of keys){
        await click("tab-"+key);
        await pause(120);
        await check(key);
      }
      console.log("5 tabs at",width);
    }
    await page.setViewportSize({width:320,height:640});
    await click("tab-sections");await click("way-offers");
    await page.locator("#results .offerTerms").first().waitFor();
    assert.equal(await page.locator("#results .offerTerms").count(),6);
    await capture("offers");
    assert.ok(await page.locator(".productButtons:has(.askProduct):has(.add)").evaluateAll(nodes=>nodes.length>0&&nodes.every(n=>Math.abs(n.children[0].offsetWidth-n.children[1].offsetWidth)<=1)));
    await click("tab-sections");await click("section-all");
    await id("next-batch").waitFor();
    await page.context().setOffline(true);
    await page.getByText(/انقطع الاتصال، نعرض المنتجات/).waitFor();
    await id("next-batch").scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelectorAll("#results article").length>=36);
    await page.context().setOffline(false);
    await id("next-batch").scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelectorAll("#results article").length===45);
    await page.locator(".askProduct").last().click();
    await page.locator(".ncm-editor").waitFor();
    await capture("ask");
    console.log("offers, automatic reveal, offline, ask OK");
    await page.goto(base);
    await dock.waitFor();
    const popup=page.waitForEvent("popup");
    await page.evaluate(async()=>{
      const store=await fetch("https://demo.naturecare.invalid/rest/v1/rpc/customer_store_light",{method:"POST",body:JSON.stringify({p_code:"DEMQ23"})}).then(r=>r.json());
      store.store.code="PREVIEW";
      window.tools=[];
      addEventListener("message",e=>{
        if(e.origin!==location.origin)return;
        if(e.data==="shop-ready")e.source.postMessage({type:"shop-draft",store,edit:true},location.origin);
        else window.tools.push(e.data);
      });
      window.open("/s/preview/draft");
    });
    const child=await popup;
    child.setDefaultTimeout(7500);
    await child.locator(".draftTools").waitFor();
    await child.locator(".card").first().waitFor();
    await child.getByText("عروضي",{exact:true}).first().click();
    await page.waitForFunction(()=>window.tools.includes("offers"));
    await child.close();
    assert.deepEqual(errors,[]);
    console.log("draft renderer bridge OK");
  } finally {console.log("Layout and runtime errors",JSON.stringify(errors));await browser.close();}
};
test().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
