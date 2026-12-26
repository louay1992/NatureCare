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
    const survey=async name=>{
      for(const [width,height] of sizes){
        await page.setViewportSize({width,height});
        await pause(125);
        const issues=await page.evaluate(()=>{
          const bad=[];
          const scrolls=document.querySelectorAll(".v3[data-page]");
          for(const node of scrolls) if(node.clientWidth && node.scrollWidth>node.clientWidth+1)bad.push(node.dataset.page+" overflow "+(node.scrollWidth-node.clientWidth));
          for(const button of document.querySelectorAll("button.primary, .nc-foot, #foot .row, .ncm-editor, .ad-input, .ad-head, .bar h1")){
            const r=button.getBoundingClientRect();
            if(r.width && (r.left < -1 || r.right>innerWidth+1) && !button.closest(".rail,.horizontal,.gallery,.hero")) bad.push(button.className+" clipped horizontally");
          }
          return bad;
        });
        if(issues.length)errors.push(name+" "+width+" "+issues.join("/"));
        if(process.env.SHOTS){
          fs.mkdirSync(process.env.SHOTS,{recursive:true});
          await page.screenshot({path:path.join(process.env.SHOTS,name+"-"+width+".png")});
        }
      }
      console.log(name, sizes.length, errors.length);
      await page.setViewportSize({width:390,height:844});
    };
    const screen=async(name,href,selector)=>{
      await page.goto(href);
      await page.locator(selector).first().waitFor();
      await pause(450); await survey(name);
    };
    await screen("home",url+"/shop-v3/",".v3 .hero");
    await screen("sections",base+"/sections",".cats");
    await screen("empty",base+"?cart","[data-testid=cart-empty]");
    await page.emulateMedia({reducedMotion:"reduce"});
    await pause(150);
    assert.equal(await page.locator(".nc-empty").evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==="running").length),0);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await screen("chat",base+"/chat",".ncm-editor");
    await screen("orders",url+"/orders","[data-page=orders]");
    await screen("account",base+"/account","[data-testid=account-sign-in]");
    await click("account-sign-in");
    await id("sign-in-phone").fill("0944499018"); await click("sign-in-send"); await id("sign-in-demo").waitFor();
    await pause(350); await page.keyboard.type("123456",{delay:40});
    await id("sign-in-name").fill("حساب المعاينة");await click("sign-in-name-done");await click("account-addresses");
    await click("address-add");await survey("form");
    const save=async i=>{
      await id("address-province").selectOption({index:i});await id("address-area").selectOption({index:1});
      await id("address-detail").fill("شارع تجريبي، بناء "+i);
      await click("address-save");await id("address-add").waitFor();
    };
    await save(1);await click("address-add");await page.getByText("العمل",{exact:true}).last().click();await save(2);
    await survey("book");
    const product=base+"/p/00000000-0000-4000-8001-000000000002";
    await screen("product",product,"[data-testid=product-options]");
    const options=id("product-options").getByRole("radio");
    await options.nth(1).click();await pause(450);await click("media-0");await pause(650);
    assert.equal(await options.nth(1).getAttribute("aria-checked"),"true");
    assert.match(await id("photo-label").innerText(),/بني/);
    await click("product-add");await click("product-view-cart");await id("cart-checkout").waitFor();
    await survey("basket");
    await page.goto(product);await options.first().click();await click("product-add");await click("product-view-cart");
    const rows=page.locator(".nc-line");
    await rows.nth(1).waitFor();await rows.first().locator("button.nc-option").click();
    await id("cart-options").locator("button.choice:not(.chosen)").first().click();
    assert.match(await id("cart-switch-preview").innerText(),/٢|قطعت/);
    await click("cart-switch-confirm"); await id("cart-option-undo-back").waitFor();assert.equal(await rows.count(),1);
    await click("cart-option-undo-back");await rows.nth(1).waitFor();
    await click("cart-checkout");await page.locator("button.ad-head").last().click();
    assert.match(await id("address-delta").innerText(),/زادت/);await survey("choose");
    await click("address-confirm");await id("checkout-confirm").waitFor();await survey("review");
    assert.equal(await id("checkout-confirm").isEnabled(),true);
    await click("checkout-confirm"); await id("checkout-done").waitFor();await survey("placed");
    await screen("orderList",url+"/orders",".ord-ticket");
    assert.deepEqual(errors,[]);
  } finally {console.log("Layout and runtime errors",JSON.stringify(errors));await browser.close();}
};
test().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
