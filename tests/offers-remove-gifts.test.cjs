// Removing the free pieces of an order (owner, 7 December 2026). The captain's «إزالة الهدية» removes every free piece of
// the order in one edit: the basket gift, the product that comes free with another, and the free piece of a 1+1 or 2+1.
// The paid lines stay at their price, their stock comes back, and what brought the gift is marked so no check asks for it
// again. The administration may remove a gift alone when it edits the order.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const bundle=(extra={})=>({title:'1+1 ماء الورد',description:'قطعة مجانية مع كل قطعة',kind:'bundle',scope:'products',product_ids:[ROSE],
 buy_qty:1,get_qty:1,starts_at:iso(-day),ends_at:iso(3*day),active:true,...extra});
const gift=(extra={})=>({title:'ماء ورد هدية مع الزيت',kind:'gift',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,gift_product_id:ROSE,
 starts_at:iso(-day),active:true,...extra});

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
 c.saveOffer=(data,key=null)=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.lines=o=>c.raw("select product_id,qty,unit_price::float8 unit_price,offer->>'role' role,offer->>'gift_removed' removed from order_items where order_id=$1 order by unit_price desc,product_id,qty desc",[o]);
 c.total=async o=>Number((await c.raw('select total from orders where id=$1',[o]))[0].total);
 return c;
}

test('the captain removes every free piece in one edit: the paid lines keep their price and the stock comes back',async()=>{
 const c=await shop('rgcap');
 try{
  await c.saveOffer(bundle());
  await c.saveOffer(gift());
  const o=await c.place('Mira',id(701),[{product_id:ROSE,qty:2,profit:0},{product_id:OIL,qty:2,profit:2}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,2,110,'paid'],[OIL,2,57,'trigger'],[ROSE,2,0,'free'],[ROSE,1,0,'free']]);
  const total=await c.total(o);
  const edit=(items,drop,note=null)=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3,$4)',[o,JSON.stringify(items),note,drop]);
  const r=await edit([{product_id:ROSE,qty:2},{product_id:OIL,qty:2}],true,'الزبونة لا تريد الهدية');
  assert.deepEqual([r.changed,r.gifts_removed.length,Number(r.total)],[true,2,total],'two free lines leave and the total stays');
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role,l.removed]),[[ROSE,2,110,'paid','true'],[OIL,2,57,'trigger','true']],
   'the paid lines keep their price and are marked');
  const note=(await c.raw("select note from order_events where order_id=$1 and note like 'أزال الكابتن%'",[o])).map(e=>e.note);
  assert.equal(note.length,1);
  assert.match(note[0],/القطع المجانية: Rose ×2، Rose ×1 — الزبونة لا تريد الهدية/);
  await edit([{product_id:ROSE,qty:3},{product_id:OIL,qty:1}],false);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.role]),[[ROSE,3,'paid'],[OIL,1,'trigger']],'a later edit brings no free piece back and asks for none');
  await assert.rejects(edit([{product_id:ROSE,qty:3},{product_id:OIL,qty:1}],true),/لا توجد في الطلب قطع مجانية/);
  await c.deliver(o);
  const stock=async()=>Number((await c.raw('select qty from stock where product_id=$1',[ROSE]))[0].qty);
  assert.equal(await stock(),1997,'only the three paid roses leave the stock; the removed free ones stay');
  const rose=(await c.raw('select id from order_items where order_id=$1 and product_id=$2',[o,ROSE]))[0].id;
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(71),o,ctx.revision,JSON.stringify([{item_id:rose,qty:1}]),'مرتجع',true]);
  assert.equal(await stock(),1998,'a paid piece returns on its own once the gift is gone');
 }finally{await c.db.close();}
});

test('the captain removes a basket gift, and may then take its counted lines below the threshold in the same edit',async()=>{
 const c=await shop('rgbasket');
 try{
  await c.saveOffer({title:'هدية 300',description:'هدية مع السلة',kind:'basket',min_total:300,gift_product_id:OIL,get_qty:1,starts_at:iso(-day),active:true});
  const o=await c.place('Mira',id(711),[{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  const edit=(items,drop)=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3,$4)',[o,JSON.stringify(items),null,drop]);
  await assert.rejects(edit([{product_id:ROSE,qty:2}],false),/هدية السلة «هدية 300»/,'without removing the gift the counted lines keep the threshold');
  const r=await edit([{product_id:ROSE,qty:2}],true);
  assert.deepEqual(r.gifts_removed,['Oil ×1']);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role,l.removed]),[[ROSE,2,110,'basket','true']]);
  assert.equal(await c.total(o),227);
  await c.deliver(o);
  assert.equal(Number((await c.raw('select earned from naturecare_private.marketer_point_lots where order_id=$1',[o]))[0].earned),10,'the counted lines keep their points');
 }finally{await c.db.close();}
});

test('the administration removes a gift alone when it edits a marketer order, and keeps a named one with its paid pieces',async()=>{
 const c=await shop('rgadmin');
 try{
  await c.saveOffer({title:'هدية 300',description:'هدية مع السلة',kind:'basket',min_total:300,gift_product_id:OIL,get_qty:1,starts_at:iso(-day),active:true});
  const edit=(o,items)=>c.call('admin','select edit_order($1,null,$2::jsonb)',[o,JSON.stringify(items)]);
  const basket=await c.place('Mira',id(721),[{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  await edit(basket,[{product_id:ROSE,qty:3}]);
  assert.deepEqual((await c.lines(basket)).map(l=>[l.product_id,l.qty,l.unit_price,l.role,l.removed]),[[ROSE,3,110,'basket','true']],'the basket gift leaves alone');
  await c.saveOffer(bundle());
  const o=await c.place('Mira',id(722),[{product_id:ROSE,qty:2,profit:0},{product_id:OIL,qty:1,profit:2}]);
  const free=(await c.raw("select id from order_items where order_id=$1 and offer->>'role'='free'",[o]))[0].id;
  await edit(o,[{product_id:ROSE,qty:3},{item_id:free,product_id:ROSE,qty:2,unit_price:0},{product_id:OIL,qty:1}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.role,l.removed]),[[ROSE,3,'paid',null],[OIL,1,null,null],[ROSE,3,'free',null]],
   'the named free piece stays and follows the paid quantity');
  await edit(o,[{product_id:ROSE,qty:3},{product_id:OIL,qty:1}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role,l.removed]),[[ROSE,3,110,'paid','true'],[OIL,1,57,null,null]],
   'the free piece of the 1+1 leaves alone and its paid pieces keep their price');
  assert.equal(await c.total(o),394);
 }finally{await c.db.close();}
});

test('the administration edit of a direct order matches the paid line, keeps a named free piece and removes one left out',async()=>{
 const c=await shop('rgdirect');
 try{
  await c.saveOffer(bundle());
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:2}])]);
  const o=await c.call('admin','select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(731),direct.revision,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111114',address:'Mazza street 4'}),JSON.stringify([{product_id:ROSE,qty:2}])]);
  const free=(await c.raw("select id from order_items where order_id=$1 and offer->>'role'='free'",[o]))[0].id;
  const edit=items=>c.call('admin','select edit_order($1,null,$2::jsonb)',[o,JSON.stringify(items)]);
  await edit([{product_id:ROSE,qty:4},{item_id:free,product_id:ROSE,qty:2,unit_price:0}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.qty,l.unit_price,l.role,l.removed]),[[4,100,'paid',null],[4,0,'free',null]],'the paid line takes the quantity and its free piece follows');
  await edit([{product_id:ROSE,qty:4}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.qty,l.unit_price,l.role,l.removed]),[[4,100,'paid','true']],'the free piece left out leaves alone');
  assert.equal(await c.total(o),400+Number((await c.raw('select delivery_fee from orders where id=$1',[o]))[0].delivery_fee));
 }finally{await c.db.close();}
});

test('the offers report leaves out an order whose gift was removed',async()=>{
 const c=await shop('rgreport');
 try{
  const offer=await c.saveOffer(bundle());
  await c.place('Mira',id(741),[{product_id:ROSE,qty:2,profit:0}]);
  const removed=await c.place('Mira',id(742),[{product_id:ROSE,qty:3,profit:0}]);
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3,$4)',[removed,JSON.stringify([{product_id:ROSE,qty:3}]),null,true]);
  const report=await c.call('admin',"select admin_offer_report('{}')");
  const row=report.offers.find(f=>f.id===offer.id);
  assert.deepEqual([row.orders,Number(row.sold_units),Number(row.free_units)],[1,2,2],'only the order that kept its free pieces counts');
 }finally{await c.db.close();}
});
