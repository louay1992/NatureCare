// Use the real locally bundled graphics, both rendering hosts and a deterministic
// server double. No phone permissions, customer sessions or campaign writes.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const app = path.resolve(__dirname,"../apps/marketer");
const source = path.join(app,"src/live/plus/unified");
const csp = fs.readFileSync(path.join(__dirname,"../netlify.toml"),"utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];

module.exports = async function ticketBrowser(browser) {
  require("../apps/marketer/build/plus-surface.cjs")(app);
  const generated = name=>require(path.join(app,".expo/plus-"+name+".js"));
  const native = fs.readFileSync(path.join(source,"tearNative.ts"),"utf8").split(String.fromCharCode(96))[1]
    .replace("$"+"{script}",()=>generated("tearDocument"));
  for (const [theme,width,height,isNative] of [
    ["original",390,790,false],["jasmine",390,790,true],
    ["jasmine",320,568,false],["original",375,553,true],["jasmine",740,410,false],["original",860,932,true],
  ]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:"reduce",locale:"ar-SY"});
    page.setDefaultTimeout(5500);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,160))});
    try {
      // Mock only the host's JSON boundary. The ticket frame is the shipping code.
      await page.addInitScript(({theme,isNative})=>{
        const ticket={id:"test-draw",uid:"test-ticket",status:"attached",orderNo:"9103",code:"NC-48216",
          seq:1,rule:"order",min:500,amount:1250,firstName:"هدى",name:"قرعة الأسبوع",deliveredAt:new Date().toISOString(),
          count:3,waiting:1,close:new Date(Date.now()+86400000*3).toISOString()};
        const options={theme,mute:true,haptics:false,reduce:true,hideAmounts:false};
        window.sent=[];
        window.answer=data=>isNative?window.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(data),source:window})):window.surface.receive(JSON.stringify(data));
        window.report=message=>{
          const m=JSON.parse(message);
          if(m.kind==="ready")return window.answer({kind:"open",ticket,...options});
          window.sent.push(m);
        };
        window.confirmResult=(status,error)=>window.answer({kind:"answer",n:window.sent.at(-1).n,error,
          value:{...ticket,status,count:status==="deposited"?4:3}});
        window.ReactNativeWebView={postMessage:window.report};
      },{theme,isNative});
      await page.route("**/*",async route=>{
        const url=new URL(route.request().url());
        assert.equal(url.origin,"https://localhost");
        if(url.pathname==="/")return route.fulfill({contentType:"text/html",headers:isNative?{}:{"Content-Security-Policy":csp},
          body:isNative?native:'<!doctype html><style>body{margin:0}main{position:absolute;inset:0}</style><main></main><script type="module" src="/host.js"></script>'});
        if(url.pathname==="/host.js")return route.fulfill({contentType:"application/javascript",
          body:"import {mountTear} from '/src/live/plus/unified/tearDocument.js'; window.surface=mountTear(document.querySelector('main').attachShadow({mode:'open'}),window.report);"});
        if(url.pathname==="/.expo/plus-tearArt.js")return route.fulfill({contentType:"application/javascript",body:"export default "+JSON.stringify(generated("tearArt"))});
        if(url.pathname==="/src/live/plus/unified/tearDocument.js")return route.fulfill({contentType:"application/javascript",path:path.join(source,'tearDocument.js')});
        return route.abort();
      });
      const $=s=>page.locator(s);
      const open=async()=>{
        await page.goto("https://localhost/");
        await $("#tearTouch").waitFor();
        assert.equal(await $("#paper h2").innerText(),"وصلكِ كوبون قرعة!");
        assert.equal(await $("#orderNo").innerText(),"#9103");
        assert.equal(await $("#ticketValue").innerText(),"1,250");
        assert.equal(await $("[data-op=defer]").isVisible(),false);
      };
      await open();
      const snap=async name=>{
        if(process.env.TICKET_SHOTS)await page.screenshot({path:path.join(process.env.TICKET_SHOTS,theme+width+"-"+name+".png")});
      };
      const confirm=async(status,error)=>page.evaluate(([s,e])=>window.confirmResult(s,e),[status,error]);
      const checkNotice=async selector=>{
        const notice=$(selector);
        await notice.waitFor();
        const rect=await notice.boundingBox();
        assert.ok(rect && rect.y>=0 && rect.y+rect.height<=height,"the notice is inside the viewport");
        for (const action of ["deposit","defer"]) {
          const button=await $("button[data-op="+action+"]").boundingBox();
          assert.ok(button && button.y>=0 && button.y+button.height<=height,"the decision is visible without scrolling");
          assert.ok(rect.y+rect.height<=button.y,"the notice clears both actions");
        }
        assert.equal(await notice.evaluate(el=>getComputedStyle(el).pointerEvents),"none");
      };
      await snap('start');
      await $("button[data-op=cut]").click();
      assert.equal(await page.evaluate(()=>window.sent.at(-1).action),"tear");
      await confirm("saved","انقطع الاتصال");
      await $("#tearTouch").waitFor(); // cannot claim a save after a failed write
      await $("button[data-op=cut]").click();
      await confirm("saved");
      await $("#award").waitFor();
      await snap('award');
      await $("#dropTouch").waitFor();
      await snap('ready');
      assert.equal(await $("#depositActions .meta b").innerText(),"3");
      await $("button[data-op=defer]").tap();
      await $("#savedChoice").waitFor();
      assert.equal(await $(".keepId b").innerText(),"NC-48216");
      await snap('saved');
      await $("button[data-op=raffle]").tap();
      assert.deepEqual(await page.evaluate(()=>window.sent.map(x=>x.action||x.destination)),["tear","tear","draw"]);
      await open();
      // Exercise the actual pointer capture, including incomplete gestures.
      async function drag(selector, fromX, toX, deltaY) {
        const b = await $(selector).boundingBox();
        assert.ok(b && b.width > 0 && b.height > 0);
        const y = b.y + b.height * 0.35;
        await page.mouse.move(b.x + fromX * b.width, y);
        await page.mouse.down();
        await page.mouse.move(b.x + toX * b.width, y + b.height * deltaY, { steps: 8 });
        await page.mouse.up();
      }
      if (width === 390) {
        await drag("#tearTouch", .94, .82, 0);
        await page.waitForTimeout(360);
        assert.equal(await page.evaluate(()=>window.sent.length),0);
        await drag("#tearTouch", .94, .08, 0);
      } else await $("#tearTouch").tap();
      await page.waitForFunction(()=>window.sent.at(-1)?.action === "tear");
      await confirm("saved");
      await $("#dropTouch").waitFor();
      await $("button[data-op=deposit]").evaluate(b=>{b.click();b.click()});
      assert.deepEqual(await page.evaluate(()=>window.sent.map(x=>x.action)),["tear","deposit"]);
      assert.equal(await $("#receipt").isVisible(),false);
      await checkNotice("#pending");
      await confirm("saved",null); // RPC succeeded but the requested ticket is absent
      await $("#dropTouch").waitFor();
      assert.equal(await $("#receipt").isVisible(),false);
      await checkNotice("#bubble");
      if (width === 390) {
        await drag("#dropTouch", .5, .5, .15);
        await page.waitForTimeout(410);
        assert.equal(await page.evaluate(()=>window.sent.length),2);
        await drag("#dropTouch", .5, .5, 1.2);
      } else await $("#dropTouch").tap();
      await page.waitForFunction(()=>window.sent.filter(x=>x.action==="deposit").length===2);
      await confirm("deposited");
      await $("#receipt").waitFor();
      assert.equal(await $("#receipt b").last().innerText(),"4");
      assert.equal(await $("#depositActions").isVisible(),false);
      await snap('success');
      await $("button[data-op=logged]").tap();
      assert.equal(await page.evaluate(()=>window.sent.at(-1).destination),"tickets");
      await open();
      await page.evaluate(theme=>window.answer({kind:"settings",theme,reduce:true,hideAmounts:true,mute:true}),theme);
      assert.ok(!(await $("#voucher").innerText()).includes("1,250"));
      assert.ok(!(await $("#voucher").getAttribute("aria-label")).includes("1,250"));
      assert.deepEqual(errors,[]);
      console.log("Verified Plus ticket",theme,width,isNative?"native document":"web CSP");
    } catch (e){
      console.error(errors);
      throw e;
    } finally {await page.close()}
  }
};
if(require.main===module){
  (async()=>{
    const browser=await require("playwright").chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined});
    try{await module.exports(browser)}finally{await browser.close()}
  })().catch(e=>{console.error(e);process.exitCode=1});
}
