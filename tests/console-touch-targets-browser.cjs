// On a phone every control answers a thumb and no field makes the page zoom (finding 61: 42 px buttons in nearly every
// section, checkboxes of 21 px, lists to choose from at 12 px). Every section is opened at 390 px, everything in it that
// opens something is pressed once, and what stands there is measured: 44 × 44 px of answer for a control, 16 px of text for
// a field. The mark may be smaller than its answer: what counts is where a finger reaches it and nothing else.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const orders=Array.from({length:12},(_,i)=>({id:id(100+i),order_no:600+i,status:i%3?'no_answer':'new',customer_name:'زبون '+(i+1),customer_phone:'09123456'+String(i).padStart(2,'0'),customer_address:'دمشق',total:150000,items_total:140000,delivery_fee:10000,
 created_at:'2026-12-20T10:00:00Z',status_at:'2026-12-20T10:00:00Z',order_source:'marketer_app',captain:'كابتن المزة',captain_id:'c1',area:'المزة',province:'دمشق',products:[{name:'زيت الأرغان',qty:1}]}));
const products=Array.from({length:30},(_,i)=>({id:id(i+1),name:i?'منتج '+(i+1):'زيت',category_id:id(900),category:'العناية بالبشرة',price:12500,price_usd:1,cost:7000,cost_usd:.5,manual_prices:false,max_order_qty:5,marketer_profit_cap:2000,marketer_points:0,supervisor_points:0,
 sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-12-20T08:00:00Z',created_at:'2026-11-01T08:00:00Z',media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:i?12:0,reserved:0},sold_30d:7}));
const offer={id:id(700),title:'خصم الشتاء',description:'',kind:'discount',scope:'all',product_ids:[],products:[],category_id:null,collection_id:null,discount_type:'percent',discount_value:10,starts_at:'2026-12-01T00:00:00Z',ends_at:null,active:true,status:'active',max_per_order:null,
 total_limit:null,position:0,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',usage:{orders:0,units:0,discount_total:0},used:false};
const collection={id:id(950),name:'اختيارات الإدارة',description:'',kind:'curated',cover_url:null,position:0,active:true,starts_at:null,ends_at:null,status:'active',product_ids:[id(1)]};
const ANSWERS={admin_order_directory:{total:400,amount:9e6,offset:0,limit:50,rows:orders,facets:{all:400,stale:0,waiting:0}},admin_catalogue:{products,collections:[collection],tags:['ترطيب']},admin_offers:{offers:[offer]},diagnostics_permission:true,diagnostics_directory:{total:0,rows:[],summary:{new:0,critical:0,issues:0,events:0},can_write:true},admin_ambience:{settings:{paused:false,founded_on:null,order:[],version:1},scenes:[],audit:[],now:'2026-12-20T10:00:00Z'},
 commerce_admin_data:{categories:[{id:id(900),name:'العناية بالبشرة',active:true,position:0}],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[{id:'a1',name:'المزة',province_id:'p1',active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}}};

/** Runs in the page: what in `root` is too small for a thumb, and which field is too small to read without a zoom. */
const measure=root=>{
 const scope=document.querySelector(root),CONTROL='a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=option],[role=menuitem]';
 const kind=e=>e.tagName.toLowerCase()+[...e.classList].slice(0,3).map(c=>'.'+c).join('')+['data-action','name','type'].map(a=>e.getAttribute(a)?`[${a}=${e.getAttribute(a)}]`:'').join(''),name=e=>kind(e)+' «'+(e.innerText||e.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ').slice(0,24)+'»';
 const out=[];
 for(const e of scope?.querySelectorAll(CONTROL)||[]){
  if(!e.getClientRects().length||!e.checkVisibility({visibilityProperty:true,opacityProperty:true})||e.closest('[aria-hidden=true],[inert]'))continue;
  const box=e.getBoundingClientRect();if(box.width<2||box.height<2)continue;
  if(e.matches('select,textarea,input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=color])')){const size=parseFloat(getComputedStyle(e).fontSize);if(size<16)out.push([kind(e)+' text',name(e)+' text '+size]);}
  if(e.disabled)continue;
  const labels=[...e.labels||[]],big=b=>b.width>=43.5&&b.height>=43.5;
  if([e,...labels].some(x=>big(x.getBoundingClientRect())))continue;
  // A smaller mark: how far from its middle a finger still reaches it.
  // The console hears of a scroll before the next frame is drawn; here it is told at once, so its bars stand where they will be.
  e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});dispatchEvent(new Event('scroll'));
  const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,mine=(dx,dy)=>{const at=document.elementFromPoint(x+dx,y+dy);return !!at&&(e.contains(at)||labels.some(l=>l.contains(at)));};
  const reach=(dx,dy)=>{let all=0;for(const way of [-1,1])for(let d=0;d<22;d+=.5){if(!mine(dx*d*way,dy*d*way))break;all+=.5;}return all;};
  const w=Math.max(b.width,reach(1,0)),h=Math.max(b.height,reach(0,1));
  if(w<43.5||h<43.5)out.push([kind(e),name(e)+` ${Math.round(w)}×${Math.round(h)}`]);
 }
 return out;
};
// What leaves the console or only reads again opens nothing.
const LEAVES=/^(refresh|signout|logout|print)$/;

withConsole(async open=>{
 const visit=async()=>{const it=await open({viewport:{width:390,height:844}});Object.assign(it.mode.answers,ANSWERS);
  const go=async route=>{await it.page.evaluate(to=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();if(location.hash==='#'+to)location.hash='home';location.hash=to;},route);await it.settle();};
  return {...it,go};};
 const broken=[],small=new Map(),look=async(page,root,where)=>{for(const [kind,what] of await page.evaluate(measure,root))if(!small.has(kind))small.set(kind,what+' @ '+where);};
 const first=await visit(),left=await first.page.evaluate(()=>[...new Set([...document.querySelectorAll('.nav-item')].flatMap(a=>a.dataset.routes.split(' ')))]);
 assert.ok(left.length>=36,'the owner has every section ('+left.length+')');const count=left.length;let presses=0;
 const key=()=>[...document.querySelectorAll('#page :is(button,summary,[role=tab])')].filter(e=>e.getClientRects().length&&!e.disabled).map(e=>({e,key:(e.dataset.action||e.className)+'|'+(e.getAttribute('role')==='tab'||/tab|kind|view/.test(e.dataset.action||'')?e.innerText.trim().slice(0,14):(e.dataset.value||'').split(':')[0].slice(0,10).replace(/[0-9a-f-]{8,}/,''))}));

 const walk=async({page,go,faults,context})=>{
  await page.addInitScript(`window.nameOfControls=${key}`);await page.evaluate(`window.nameOfControls=${key}`);
  for(let route;(route=left.shift());){
   const t=Date.now();await go(route);await look(page,'#page',route);
   for(const k of [...new Set(await page.evaluate(()=>window.nameOfControls().map(x=>x.key)))]){
    if(LEAVES.test(k.split('|')[0]))continue;
    if(!await page.evaluate(k=>{const c=window.nameOfControls().find(x=>x.key===k);c?.e.click();return !!c;},k)){await go(route);if(!await page.evaluate(k=>{const c=window.nameOfControls().find(x=>x.key===k);c?.e.click();return !!c;},k))continue;}
    await page.clock.fastForward(400);await page.waitForTimeout(60);presses++;
    const opened=await page.evaluate(()=>document.querySelector('dialog[open]')?.id||'');
    await look(page,opened?'dialog[open]':'#page',route+' › '+k);
    // A long window keeps its fields behind tabs of its own.
    if(opened)for(let i=1,n=await page.locator('dialog[open] [role=tab]:visible').count();i<n;i++){await page.locator('dialog[open] [role=tab]:visible').nth(i).evaluate(tab=>tab.click()).catch(()=>{});await page.waitForTimeout(60);await look(page,'dialog[open]',route+' › '+k+' › tab '+(i+1));}
    if(opened||await page.evaluate(r=>location.hash!=='#'+r,route))await go(route);
   }
   while(faults.length)broken.push(route+': '+faults.shift());
   if(process.env.SAY)console.log(route,((Date.now()-t)/1000).toFixed(1)+'s');
  }
  broken.push(...faults);await context.close();
 };
 // ---- what stands over every section: the bars, «المزيد», the search, the appearance and the notifications ----
 for(const bar of ['.topbar','.tabbar'])await look(first.page,bar,'every section');
 for(const [press,opens] of [['.tab-more','.sidebar'],['.command-trigger','dialog[open]'],['.nc-theme-trigger','dialog[open]'],['.topbar [data-action=notifications]','dialog[open]']]){
  await first.page.locator(press).first().click();await first.page.locator(opens).first().waitFor();await first.page.waitForTimeout(100);await look(first.page,opens,press);
  await first.page.keyboard.press('Escape');await first.go('home');
 }

 await Promise.all([walk(first),visit().then(walk)]);
 if(process.env.SAY)console.log([...small.values()].sort().join('\n'));
 assert.deepEqual([...small.values()],[],small.size+' controls or fields too small on a phone');
 assert.deepEqual(broken,[],'no page error');
 console.log(`console touch targets: ${count} sections, ${presses} presses, passed`);
}).catch(error=>{console.error(error);process.exit(1);});
