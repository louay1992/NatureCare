// Free-piece offers (docs/offers-variants-plan.ar.md, phase 5) on the real migration chain. The owner's rules: a 1+1 or
// 2+1 offer adds its free pieces to the order automatically, from the same stock; a product can come free with another
// product; no share and no marketer profit on the pieces of a 1+1 or 2+1 offer, nor on a free piece; no points or goals
// on a product with an offer; free offers never stack with 1+1 or 2+1; the marketer may remove the offer, and the line
// sells normally again; offer pieces return together or not at all, and an edit never leaves an offer half applied.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const bundle=(extra={})=>({title:'1+1 ماء الورد',description:'قطعة مجانية مع كل قطعة',kind:'bundle',scope:'products',product_ids:[ROSE],
 buy_qty:1,get_qty:1,starts_at:iso(-day),ends_at:iso(3*day),active:true,...extra});

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
 c.saveOffer=(data,key=null)=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.catalog=async()=>c.call('Mira','select commerce_catalog()');
 c.quote=async items=>c.call('Mira','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
 c.lines=o=>c.raw("select product_id,qty,unit_price::float8 unit_price,offer->>'role' role from order_items where order_id=$1 order by unit_price desc,product_id",[o]);
 return c;
}
const product=(cat,pid)=>cat.products.find(p=>p.id===pid);
const brief=q=>q.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),Number(i.profit),i.offer?.role??null]);

test('a 1+1 offer adds the free piece to the marketer order, with no profit, share or point on its pieces',async()=>{
 const c=await shop('bdmark');
 try{
  const saved=await c.saveOffer(bundle());
  assert.deepEqual([saved.status,saved.kind,saved.buy_qty,saved.get_qty],['active','bundle',1,1]);
  const rose=product(await c.catalog(),ROSE);
  assert.deepEqual([rose.free_offer.kind,rose.free_offer.buy_qty,rose.free_offer.get_qty,Number(rose.free_offer.unit_price)],['bundle',1,1,100],'each paid piece sells at the console price');
  assert.equal(rose.marketer_points,0);
  const q=await c.quote([{product_id:ROSE,qty:3,profit:5},{product_id:OIL,qty:1,profit:2}]);
  assert.deepEqual(brief(q),[[ROSE,3,100,0,'paid'],[OIL,1,57,2,null],[ROSE,3,0,0,'free']],'three paid pieces bring three free ones, and the profit is dropped');
  assert.equal(q.items[2].offer.title,'1+1 ماء الورد');
  assert.deepEqual([Number(q.items_total),Number(q.total)],[357,364]);
  const plain=await c.quote([{product_id:ROSE,qty:3,profit:5,offer:false}]);
  assert.deepEqual(brief(plain),[[ROSE,3,115,5,null]],'without the offer the line sells normally');
  const o=await c.place('Mira',id(501),[{product_id:ROSE,qty:3,profit:5},{product_id:OIL,qty:1,profit:2}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,3,100,'paid'],[OIL,1,57,null],[ROSE,3,0,'free']]);
  await c.deliver(o);
  assert.equal(Number((await c.raw('select qty from stock where product_id=$1',[ROSE]))[0].qty),1994,'the free pieces leave the same stock');
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',0.5],['manager',1],['marketer',2],['supervisor',5]],'only the oil line pays shares');
  assert.equal(await c.count("select coalesce(sum(c.marketer_points),0) n from order_item_capital c join order_items i on i.id=c.item_id where i.order_id=$1 and i.product_id=$2",[o,ROSE]),0);
  await c.saveOffer(bundle({buy_qty:2,get_qty:1}),saved.id);
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:5,profit:0}])),[[ROSE,5,100,0,'paid'],[ROSE,2,0,0,'free']],'2+1: five paid pieces bring two');
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:1,profit:3}])),[[ROSE,1,113,3,null]],'below the condition the line sells normally');
 }finally{await c.db.close();}
});

test('a product comes free with another, free offers never stack, and offer pieces return together',async()=>{
 const c=await shop('bdgift');
 try{
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const gift=await c.saveOffer({title:'ماء ورد هدية مع الزيت',kind:'gift',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,gift_product_id:ROSE,starts_at:iso(-day),active:true});
  await c.saveOffer(bundle({title:'1+1 الزيت',product_ids:[OIL],position:5}));
  assert.deepEqual([gift.kind,gift.gift_product_id],['gift',ROSE]);
  const q=await c.quote([{product_id:OIL,qty:4,profit:2},{product_id:ROSE,qty:1,profit:2}]);
  assert.deepEqual(brief(q),[[ROSE,1,112,2,null],[OIL,4,51.5,2,'discount'],[ROSE,2,0,0,'free']],'the oil keeps its discount and brings two free roses; the later 1+1 does not stack');
  assert.equal(q.items[2].offer.for_product,OIL);
  assert.ok(!('regular_admin_price' in q.items[2].offer),'the administration price of the gift never reaches the marketer');
  const o=await c.place('Mira',id(511),[{product_id:OIL,qty:4,profit:2},{product_id:ROSE,qty:1,profit:2}]);
  await c.deliver(o);
  const rows=await c.raw("select id,product_id,offer->>'role' role from order_items where order_id=$1",[o]);
  const free=rows.find(r=>r.role==='free'),oil=rows.find(r=>r.product_id===OIL),rose=rows.find(r=>r.product_id===ROSE&&r.role!=='free');
  const back=async(key,items)=>{const ctx=await c.call('admin','select order_return_context($1)',[o]);
   return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,o,ctx.revision,JSON.stringify(items),'مرتجع',true]);};
  await assert.rejects(back(id(41),[{item_id:free.id,qty:2}]),/تُسترجع معاً/,'a free piece never returns alone');
  await assert.rejects(back(id(42),[{item_id:oil.id,qty:1},{item_id:free.id,qty:1}]),/تُسترجع معاً/,'nor part of the offer');
  await back(id(43),[{item_id:rose.id,qty:1}]);
  await back(id(44),[{item_id:oil.id,qty:4},{item_id:free.id,qty:2}]);
  assert.equal(Number((await c.raw('select qty from stock where product_id=$1',[OIL]))[0].qty),60,'the whole offer came back');
 }finally{await c.db.close();}
});

test('an edit carries the free pieces with it and never leaves an offer half applied',async()=>{
 const c=await shop('bdedit');
 try{
  await c.saveOffer(bundle({title:'2+1 ماء الورد',buy_qty:2,get_qty:1}));
  const o=await c.place('Mira',id(521),[{product_id:ROSE,qty:4,profit:0},{product_id:OIL,qty:1,profit:2}]);
  const working=(await c.call('cap1','select working_orders(300,null)')).find(w=>w.id===o);
  assert.deepEqual(working.order_items.map(i=>i.offer?.role??'none').sort(),['free','none','paid'],'the captain sees what each line sells with');
  assert.ok(working.order_items.every(i=>!i.offer||!('regular_admin_price' in i.offer)));
  const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify(items),null]);
  const roses=async()=>(await c.lines(o)).filter(l=>l.product_id===ROSE).map(l=>[l.qty,l.role]);
  await edit([{product_id:ROSE,qty:5},{product_id:OIL,qty:1}]);
  assert.deepEqual(await roses(),[[5,'paid'],[2,'free']],'five paid pieces still bring two');
  await edit([{product_id:ROSE,qty:6},{product_id:OIL,qty:1}]);
  assert.deepEqual(await roses(),[[6,'paid'],[3,'free']],'six bring three');
  await assert.rejects(edit([{product_id:ROSE,qty:1},{product_id:OIL,qty:1}]),/شرط العرض/,'the paid pieces never drop below the condition');
  const paid=(await c.raw("select id from order_items where order_id=$1 and offer->>'role'='paid'",[o]))[0].id;
  const oil=(await c.raw('select id from order_items where order_id=$1 and product_id=$2',[o,OIL]))[0].id;
  await assert.rejects(c.call('admin','select edit_order($1,null,$2::jsonb)',[o,JSON.stringify([{item_id:paid,product_id:ROSE,qty:6,unit_price:100},{item_id:oil,product_id:OIL,qty:1,unit_price:57}])]),
   /المدفوعة والمجانية معاً/,'no path removes the free pieces alone');
  await edit([{product_id:OIL,qty:2}]);
  assert.deepEqual(await roses(),[],'removing the product removes the whole offer');
  assert.equal(Number((await c.raw('select total from orders where id=$1',[o]))[0].total),121);
 }finally{await c.db.close();}
});

test('every channel adds the free pieces: administration for a marketer, direct order, personal balance and the captain private sale',async()=>{
 const c=await shop('bdchan');
 try{
  await c.saveOffer({title:'خصم الورد',kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:20,starts_at:iso(-day),active:true});
  await c.saveOffer(bundle());
  const items=JSON.stringify([{product_id:ROSE,qty:2,profit:0}]);
  const admin=await c.call('admin','select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[c.members.Mira,c.province,c.area,items]);
  assert.deepEqual(brief(admin),[[ROSE,2,100,0,'paid'],[ROSE,2,0,0,'free']],'the 1+1 takes the place of the discount');
  const placed=await c.call('admin','select commerce_admin_submit_order($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[id(531),admin.revision,c.members.Mira,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111113',address:'Mazza street 3'}),items]);
  assert.deepEqual((await c.lines(placed)).map(l=>[l.qty,l.unit_price,l.role]),[[2,100,'paid'],[2,0,'free']]);
  assert.equal(await c.count("select count(*) n from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1 and (s.manager_share>0 or s.deputy_share>0 or s.marketer_price>s.admin_price)",[placed]),0,'no share on its pieces');
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:3}])]);
  assert.deepEqual(direct.items.map(i=>[i.qty,Number(i.unit_price),i.offer?.role]),[[3,100,'paid'],[3,0,'free']],'a direct order sells the paid pieces at the console price');
  const order=await c.call('admin','select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(532),direct.revision,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111114',address:'Mazza street 4'}),JSON.stringify([{product_id:ROSE,qty:3}])]);
  assert.deepEqual((await c.lines(order)).map(l=>[l.qty,l.role]),[[3,'paid'],[3,'free']]);
  await c.raw('update commerce_settings set personal_orders_enabled=true where id');
  const personal=await c.call('Mira','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,JSON.stringify([{product_id:ROSE,qty:2}])]);
  assert.deepEqual(personal.items.map(i=>[i.qty,Number(i.unit_price),i.offer?.role]),[[2,100,'paid'],[2,0,'free']],'the marketer buys the pieces of a 1+1 at the console price');
  assert.equal(Number(personal.items_total),200);
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(533),JSON.stringify([{product_id:ROSE,qty:2,profit:4}])]);
  assert.deepEqual([Number(sale.total),Number(sale.owed),Number(sale.profit)],[200,200,0],'the captain owes the console price of the paid pieces and adds no profit to them');
  assert.deepEqual((await c.lines(sale.order_id)).map(l=>[l.qty,l.unit_price,l.role]),[[2,100,'paid'],[2,0,'free']]);
  assert.equal(Number((await c.raw('select qty from stock_reservations where order_id=$1 and product_id=$2',[sale.order_id,ROSE]))[0].qty),4,'the free pieces are held too');
 }finally{await c.db.close();}
});

test('the administration saves, previews and counts free-piece offers',async()=>{
 const c=await shop('bdadmin');
 try{
  await assert.rejects(c.saveOffer(bundle({buy_qty:0})),/القطع المدفوعة من 1 إلى 100/);
  await assert.rejects(c.saveOffer(bundle({get_qty:101})),/القطع المجانية من 1 إلى 100/);
  await assert.rejects(c.saveOffer({...bundle(),kind:'gift'}),/اختر المنتج المجاني/);
  const saved=await c.saveOffer(bundle({max_per_order:4}));
  await assert.rejects(c.saveOffer({...bundle(),kind:'discount',discount_type:'percent',discount_value:10},saved.id),/لا يتغير نوع العرض/);
  const preview=await c.call('admin','select admin_offer_preview($1::jsonb)',[JSON.stringify({kind:'gift',title:'هدية',scope:'products',product_ids:[OIL],buy_qty:1,get_qty:2,gift_product_id:ROSE})]);
  assert.deepEqual(preview.products.map(p=>[p.product_id,Number(p.price),Number(p.set_price),Number(p.set_cost),Number(p.margin),p.below_cost]),
   [[OIL,50,50,100,-50,true]],'one oil at 50 brings two roses that cost 40 each: the set sells under its cost');
  assert.equal(preview.products[0].gift.name,'Rose');
  const o=await c.place('Mira',id(541),[{product_id:ROSE,qty:6,profit:0}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.qty,l.role]),[[6,'paid'],[4,'free']],'four free pieces at most in one order');
  const listed=(await c.call('admin','select admin_offers()')).offers.find(f=>f.id===saved.id);
  assert.deepEqual([listed.usage.orders,listed.usage.units,Number(listed.usage.discount_total)],[1,4,400],'the usage counts the free pieces and their console value');
  const copy=await c.call('admin','select admin_offer_action($1,$2)',[saved.id,'duplicate']);
  assert.deepEqual([copy.kind,copy.buy_qty,copy.get_qty,copy.status],['bundle',1,1,'draft']);
  await c.saveOffer({title:'زيت هدية',kind:'gift',scope:'products',product_ids:[ROSE],buy_qty:3,get_qty:1,gift_product_id:OIL,starts_at:iso(-day),active:true,position:-1});
  const rose=product(await c.catalog(),ROSE);
  assert.deepEqual([rose.free_offer.kind,rose.free_offer.gift_name,rose.free_offer.unit_price??null],['gift','Oil',null],'the earlier offer by position wins, and a gift keeps the product price');
 }finally{await c.db.close();}
});
