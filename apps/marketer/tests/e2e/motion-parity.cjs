// This is an acceptance probe for the built web bundle. It observes live compositor
// keyframes and visible endpoints, not test-only engine state. All accounts are fixtures.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
module.exports = async function check({page, tap, tab, out, original, supervisor, errors}){
 const stamp=(supervisor?"supervisor":"marketer")+"-"+(original?"original":"jasmine");
 const ms=original?268:318;
 const wait=t=>page.waitForTimeout(t);
 const id=k=>page.getByTestId(k).filter({visible:true}).first()
 const go=async k=>{await tap(tab(k));await wait(750)}
 const back=()=>page.getByRole("button",{name:/^رجوع/}).filter({visible:true}).first()
 const rows=[];
 const assertRest=async()=>{
   await page.waitForFunction(()=>!document.querySelector('[data-nc-hero],[data-nc-leaving],[data-nc-source]'),null,{timeout:4000})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)
 }
 await id("bottom-navigation").waitFor();
 await page.getByTestId("portal-intro").waitFor({state:"hidden",timeout:40000})
 if(original)await require("./choose-original.cjs")(page)
 await wait(700)
 await page.evaluate(()=>{
   const animate=Element.prototype.animate;
   const start=()=>{const t=performance.now();const run=window.__measured={gap:0,frames:[],time:t};
    let prev=t;function frame(){const n=performance.now();run.gap=Math.max(run.gap,Math.round(n-prev));prev=n;if(n-t<780)requestAnimationFrame(frame)}requestAnimationFrame(frame)
   };
   addEventListener("pointerdown",start,true)
   Element.prototype.animate=function(...args){
    const a=animate.apply(this,args);
    if(window.__measured&&this.parentElement?.dataset.ncHero&&this.matches("span,img")){
      const k=a.effect.getKeyframes();
      const xy=f=>{const m=new DOMMatrix(f.transform.split(" translate(")[0]);return [m.m41,m.m42]}
      window.__measured.frames.push({tag:this.tagName,text:this.textContent?.slice(0,28),ms:a.effect.getTiming().duration,start:xy(k[0]),end:xy(k.at(-1))})
    }
    return a
   }
 })
 async function run(name,source,action,check){
   await action.waitFor({timeout:5500})
   await action.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest'}));await wait(210)
   await tap(action);await wait(930);await assertRest()
   const r=await page.evaluate(()=>window.__measured)
   rows.push({name,...r})
   fs.writeFileSync(path.join(out,stamp+".json"),JSON.stringify(rows,null,2))
   assert.ok(r?.frames.length,name+" lost all shared elements")
   assert.ok(r.frames.every(f=>Math.abs(f.ms-ms)<1),name+" wrong theme or duration")
   assert.ok(r.frames.some(f=>f.tag==="SPAN" && f.text && Math.hypot(f.end[0]-f.start[0],f.end[1]-f.start[1])>3),name+" static title")
   assert.ok(r.frames.every(f=>[...f.start,...f.end].every(Number.isFinite)),name+" invalid geometry")
   const labels=r.frames.map(f=>f.text||"").join("|")
   if(name.endsWith("product")) assert.ok(labels.includes("45,000") && labels.includes("كريم") && r.frames.some(f=>f.tag==="IMG"),name+" amount, photo or label missing")
   if(name.endsWith("order")) assert.ok(labels.includes("101") && labels.includes("ريم أحمد"),name+" order identity missing")
   if(name.endsWith("wallet")) assert.ok(labels.includes("الرصيد المتاح") && labels.includes("رصيدي المالي") && (original || r.frames.some(f=>f.tag==="IMG")),name+" wallet identity missing")
   if(check)check(r)
   if(source){
    const a=source.frames.find(f=>f.tag==='IMG')||source.frames[0]
    const b=r.frames.find(f=>f.tag===a.tag&&f.text===a.text)
    assert.ok(b&&Math.hypot(b.end[0]-a.start[0],b.end[1]-a.start[1])<24,name+" failed to return to source")
   }
   return r
 }
 await go("المنتجات")
 const active=page.getByTestId("sales-active")
 const product=active.locator('[data-testid^=shop-card-] button[aria-label="كريم مرطّب"]').first()
 const p=await run("product",null,product,r=>assert.ok(r.frames.some(f=>f.tag==='IMG')&&r.frames.some(f=>f.text?.includes('كريم'))))
 await id("product-section-about").waitFor({timeout:4000})
 await run("back-product",p,back())
 await go("طلباتي")
 const order=active.locator('button[aria-label^="طلب 101"]').first()
 const o=await run("order",null,order,r=>assert.ok(r.frames.some(f=>f.text?.includes("101"))))
 await run("back-order",o,back())
 await go("حسابي")
 const wallet=page.getByRole("button",{name:/^الرصيد وكشف الحركات/}).filter({visible:true}).first()
 // The Jasmine dock belongs to the tab, not the detail. Inspect inline
 // padding outside the timed flights so the probe never forces layout.
 const parkedPadding=()=>page.locator('[data-testid=sales-parked] [data-testid^=shop-card-]').first().evaluate(card=>{
   const padding=[]
   for(let el=card;el && el.dataset.testid!=="sales-parked";el=el.parentElement){
     if(el.style.paddingBottom)padding.push(el.style.paddingBottom)
   }
   return padding
 })
 const beforeWallet=original?null:await parkedPadding()
 const w=await run("wallet",null,wallet)
 if(beforeWallet){
   assert.ok(beforeWallet.length,"parked products list padding not found")
   assert.deepEqual(await parkedPadding(),beforeWallet,"wallet resized the hidden products list")
 }
 await run("back-wallet",w,back())
 await go("الرئيسية")
 await page.evaluate(async()=>{
  for(const key of ["المنتجات","طلباتي","المنتجات"]){
   document.querySelector('[data-testid=bottom-navigation] [aria-label="'+key+'"]').click()
   await new Promise(r=>setTimeout(r,80))
  }
 })
 await wait(850);await assertRest()
 await active.getByTestId("selling-modes").waitFor({timeout:4500})
 // Follow the physical pointer until the gesture is released. The
 // two swipes are kept separate from the timed samples above.
 const client = await page.context().newCDPSession(page);
 const touch = (type,x,y) => client.send("Input.dispatchTouchEvent", {
   type, touchPoints: type==="touchEnd"?[]:[{x,y}]
 })
 const edge = page.locator("#edge108")
 const swipe = async fractions => {
   const r = await edge.boundingBox()
   assert.ok(r && r.width > 0 && r.height > 20, "missing back edge")
   const y = Math.round(r.y+r.height/2), x = Math.round(r.x+r.width/2)
   await touch("touchStart",x,y)
   for (const t of fractions) {
     await touch("touchMove",Math.round(x-t*x),y)
     await wait(33)
   }
   const held=await page.evaluate(()=>document.querySelector("[data-nc-hero=product]")?.querySelector("img")?.getBoundingClientRect().width)
   await touch("touchEnd",x,y)
   assert.ok(held>0, "swipe lost shared art")
   await wait(800)
   await assertRest()
 }
 await tap(product);await wait(950)
 await swipe([0.09,0.23,0.29,0.17,0.04])
 assert.ok(await back().isVisible(),"direction change closed detail")
 await swipe([0.1,0.25,0.4,0.63])
 assert.ok(await product.isVisible(),"committed gesture stayed on detail")
 await wait(460)
 await client.detach()

 // Keep CPU throttling away from all measured flights and swipe samples.
 // Two distinct presses from the same painted list before the deferred
 // detail can commit. A single Back must return to the original list.
 async function rapidCards(kind, first, second, expected){
   const list=()=>new URL(page.url()).searchParams.get("s")
   const source=list()
   const cpu=await page.context().newCDPSession(page)
   try {
     await cpu.send("Emulation.setCPUThrottlingRate",{rate:4})
     await active.evaluate((root,[a,b])=>{
       const one=root.querySelector(a), two=root.querySelector(b)
       if(!one||!two||one===two)throw Error("Missing distinct cards: "+[a,b])
       one.click()
       two.click()
     },[first,second])
     await page.waitForFunction(k=>new URL(location.href).searchParams.get("s")?.includes("/"+k+":"),kind,{timeout:15000})
   } finally {
     await cpu.send("Emulation.setCPUThrottlingRate",{rate:1})
     await cpu.detach()
   }
   await wait(800);await assertRest()
   const detail=list()
   assert.equal(detail,source+"/"+kind+":"+expected,kind+" must keep only the first press")
   await tap(back());await wait(850);await assertRest()
   assert.equal(list(),source,kind+" required more than one Back: "+detail)
   assert.ok(!(await back().isVisible()),kind+" still covers the list")
   await active.locator(first).first().waitFor({timeout:3500})
 }
 await rapidCards("product",'[data-testid^=shop-card-] button[aria-label="كريم مرطّب"]','[data-testid^=shop-card-] button[aria-label^="شامبو"]',"p1")
 await go("طلباتي")
 await rapidCards("order",'button[aria-label^="طلب 101"]','button[aria-label^="طلب 102"]',"6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b")
 await go("المنتجات")

 await page.emulateMedia({reducedMotion:"reduce"});await wait(200)
 await tap(product);await wait(820)
 assert.equal(await page.evaluate(()=>window.__measured.frames.length),0,"reduced motion ran a flight")
 await tap(back());await wait(520);await assertRest()
 assert.deepEqual(errors,[])
 // Smoke budget for the shared CI host. The full parity check uses paired
 // measurements from the same runner and a separate visual sign-off.
 assert.ok(rows.every(r=>r.gap>0&&r.gap<400),stamp+" missed the responsiveness budget")
 console.log("Verified",stamp,rows.map(r=>[r.name,r.frames.length,r.gap]))
}
