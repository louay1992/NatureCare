// Drives the real console order sheet and its edit form against a synthetic server, for the free pieces of an order
// (owner, 7 December 2026; server 20261207110000): a line whose gift was removed says so in amber; the edit form shows a
// free piece as its own fixed row, sends it back with its line id (so a 1+1 product listed twice saves), and its
// «إزالة الهدية» button takes it out alone; on a phone the row stays inside the sheet.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901),C1=uuid(1),ROSE=uuid(10),OIL=uuid(11);
const order={id:'o1',order_no:201,status:'assigned',order_source:'marketer_app',customer_name:'عادل',customer_phone:'0933111111',customer_address:'المزة',province_id:P,province:'دمشق',
 area_id:A,area:'المزة',delivery_fee:5,created_at:'2026-12-07T08:00:00Z',status_at:'2026-12-07T08:00:00Z',captain_id:C1,captain:'سامي',team_no:7,team:'فريق الشام',marketer:'ميرا',
 total:535,items_total:530,items_count:7,products:[{name:'ورد',qty:4},{name:'زيت',qty:3}]};
const bundle={id:'f1',kind:'bundle',title:'1+1 الورد',buy_qty:1,get_qty:1};
const details={...order,map_url:'',area_fee:5,area_captain:'سامي',warehouse:'مستودع المزة',reserved:false,member_status:'approved',supervisor:null,manager:null,deputy:null,
 items:[{id:'i1',product_id:ROSE,name:'ورد',qty:2,unit_price:100,list_price:100,line_total:200,offer:{...bundle,role:'paid',regular_unit_price:100}},
        {id:'i2',product_id:ROSE,name:'ورد',qty:2,unit_price:0,list_price:0,line_total:0,offer:{...bundle,role:'free',regular_unit_price:0,for_product:ROSE}},
        {id:'i3',product_id:OIL,name:'زيت',qty:3,unit_price:110,list_price:110,line_total:330,offer:{id:'b1',kind:'basket',role:'basket',title:'هدية 300',min_total:300,regular_admin_price:100,gift_removed:true}}],
 breakdown:{items_total:530,delivery_fee:5,total:535},events:[],price_requests:[],ledger:[],can:{edit:true,cancel:true,reassign:true,change_marketer:true}};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const rows={captains:[{id:C1,name:'سامي',active:true}]}[table]||[];const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer([{id:ROSE,name:'ورد',price:100},{id:OIL,name:'زيت',price:100}]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_order_directory')return answer({total:1,amount:535,offset:0,limit:50,rows:[order],facets:{all:1}});
  if(name==='admin_order_details')return answer(details);
  if(name==='edit_order'){if(args.p_items&&!args.p_items.some(i=>i.item_id==='i2'))details.items=details.items.filter(i=>i.id!=='i2');return answer(null);}
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  const errors=[];
  await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const sheet=page.locator('#sheet'),rows=page.locator('#page .orders-table tbody tr');
  const lastCall=name=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).pop()?.[1],name);

  // 1) The order sheet: the 1+1 lines with their tags, and an amber mark on the line whose basket gift was removed.
  await page.goto(origin+'/console#orders');
  await rows.filter({hasText:'#201'}).waitFor();
  await rows.filter({hasText:'#201'}).locator('[data-action="order"]').first().click();
  // The offers of the lines are with their prices and shares, folded at the end of the order.
  await sheet.locator('.order-shares > summary').click();
  await sheet.locator('.order-lines tbody tr').nth(2).waitFor();
  const removed=sheet.locator('.offer-tag.line.removed');
  assert.equal(await removed.count(),1,'the line whose gift was removed is marked');
  assert.equal((await removed.textContent()).trim(),'أُزيلت هدية السلة');
  assert.equal(await removed.getAttribute('title'),'أُزيلت هدية السلة «هدية 300»');
  const tone=await removed.evaluate(e=>getComputedStyle(e).backgroundColor);
  assert.equal(tone,'rgb(248, 239, 221)','the amber of the console, not the offer gold');

  // 2) The edit form: the free piece is its own fixed row with «إزالة الهدية»; saved as is, it goes back with its id.
  await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
  let form=sheet.locator('#editor');
  const free=form.locator('.oe-line.oe-free');
  assert.equal(await free.count(),1,'the free piece has its own row');
  // Every free piece: the gold «هدية» tag and its value 0 (owner, 7 December 2026), then which offer brought it.
  assert.match(await free.textContent(),/ورد × 2.*هدية.*0 ل\.س.*بعرض «1\+1 الورد» · تتبع كمية القطع المدفوعة عند الحفظ/);
  assert.equal((await free.locator('[data-free-tag]').textContent()).trim(),'هدية');
  assert.equal(await free.locator('input[name=oe_qty][type=hidden]').count(),1,'its quantity is not typed: it follows the paid pieces');
  await free.getByRole('button',{name:'إزالة الهدية'}).waitFor();
  await form.locator('button[type=submit]').click();
  await sheet.getByRole('button',{name:'تعديل الطلب'}).waitFor();
  assert.deepEqual((await lastCall('edit_order')).p_items,[{product_id:ROSE(),qty:2,unit_price:100},{item_id:'i2',product_id:ROSE(),qty:2,unit_price:0},{product_id:OIL(),qty:3,unit_price:110}],
   'a 1+1 product listed twice saves: the free row goes back with its line id');

  // 3) «إزالة الهدية» marks the free piece to leave, as in the captain app: the row stays, dimmed and struck, with «تُزال»,
  //    the button becomes «إعادة الهدية» and keeps the focus, and pressing it again restores the piece before saving.
  await sheet.getByRole('button',{name:'تعديل الطلب'}).click();
  form=sheet.locator('#editor');
  const gift=form.locator('.oe-line.oe-free');
  await gift.getByRole('button',{name:'إزالة الهدية'}).click();
  assert.equal(await gift.count(),1,'the row stays after «إزالة الهدية»');
  assert.equal(await gift.getAttribute('data-removed'),'1','the row stays, marked to leave');
  assert.equal((await gift.locator('[data-free-tag]').textContent()).trim(),'تُزال');
  assert.match(await gift.textContent(),/تُزال.*تُزال القطعة المجانية عند حفظ التعديل، وتبقى المنتجات المدفوعة بسعرها، ويعود المجاني إلى المخزون/);
  assert.equal(await gift.locator('[aria-live=polite]').count(),1,'the change is announced');
  assert.equal(await page.evaluate(()=>document.activeElement?.textContent.trim()),'إعادة الهدية','the focus stays on the same button');
  assert.equal(await gift.locator('.oe-free-name b').evaluate(e=>getComputedStyle(e).textDecorationLine),'line-through');
  await gift.getByRole('button',{name:'إعادة الهدية'}).click();
  assert.equal(await gift.getAttribute('data-removed'),null,'«إعادة الهدية» restores it');
  await gift.getByRole('button',{name:'إزالة الهدية'}).click();
  await form.locator('button[type=submit]').click();
  await sheet.getByRole('button',{name:'تعديل الطلب'}).waitFor();
  assert.deepEqual((await lastCall('edit_order')).p_items,[{product_id:ROSE(),qty:2,unit_price:100},{product_id:OIL(),qty:3,unit_price:110}],'the paid pieces stay, the free one leaves');

  // 4) A phone: the free row stays inside the sheet, and its button is big enough to tap.
  await page.setViewportSize({width:375,height:760});
  await page.reload();
  await page.locator('[data-action="order"][data-value="o1"]').first().click();
  // On a phone the other actions of the order stand behind one button.
  await sheet.getByRole('button',{name:'إجراءات أخرى'}).click();
  await page.locator('#order-more').getByRole('button',{name:'تعديل الطلب'}).click();
  form=sheet.locator('#editor');
  const row=await form.locator('.oe-line.oe-free').boundingBox(),box=await sheet.boundingBox();
  assert.ok(row.x>=box.x-1&&row.x+row.width<=box.x+box.width+1,'the free row stays inside the sheet');
  assert.equal(await form.evaluate(f=>f.scrollWidth<=f.clientWidth+1),true,'no sideways scroll');
  const tap=await form.locator('.oe-line.oe-free').getByRole('button',{name:'إزالة الهدية'}).boundingBox();
  assert.ok(tap.height>=44,'the button is big enough to tap: '+tap.height);
  console.log('Console order gifts passed: the removed-gift mark, the free row sent with its id, «إزالة الهدية», and the phone.');
  assert.equal(errors.length,0,'no page errors: '+errors.join('; '));
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});

function ROSE(){return '00000000-0000-4000-8000-000000000010';}
function OIL(){return '00000000-0000-4000-8000-000000000011';}
