// The owner's new offers (8 December 2026) on the real migration chain:
//   * a clearance: a product at a clearance price for a limited number of pieces, with a counter («باقي ١٢ قطعة») and,
//     optionally, the governorates where it is found (shown only: the owner chose «عرض فقط»);
//   * the 24-hour offer: the administration queues offers, and the system runs them one a day, from midnight to midnight
//     in Damascus (owner's choice), skipping a product that is archived or out of stock, with a countdown to its end.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.saveOffer=(data,key=null)=>c.call('admin','select admin_save_offer($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.catalog=async()=>c.call('Mira','select commerce_catalog()');
 c.quote=async items=>c.call('Mira','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]);
 c.lines=o=>c.raw("select product_id,qty,unit_price::float8 unit_price,offer->>'role' role from order_items where order_id=$1 order by unit_price desc,product_id",[o]);
 return c;
}
const product=(cat,pid)=>cat.products.find(p=>p.id===pid);

test('a clearance sells a limited number of pieces at its price, counts them down and names its governorates',async()=>{
 const c=await shop('dlclear');
 try{
  const clearance={title:'تصفية الزيت',kind:'discount',style:'clearance',scope:'products',product_ids:[OIL],discount_type:'amount',discount_value:20,
   province_ids:[c.province],starts_at:iso(-day),active:true};
  await assert.rejects(c.saveOffer(clearance),/عدد قطع التصفية/,'a clearance needs its number of pieces');
  const saved=await c.saveOffer({...clearance,total_limit:12});
  assert.deepEqual([saved.style,saved.total_limit,saved.province_ids],['clearance',12,[c.province]]);
  const oil=product(await c.catalog(),OIL);
  assert.deepEqual([oil.offer.style,oil.offer.remaining,oil.offer.total_limit,oil.offer.provinces],['clearance',12,12,['Damascus']]);
  await c.place('Mira',id(701),[{product_id:OIL,qty:3,profit:0}]);
  assert.equal(product(await c.catalog(),OIL).offer.remaining,9,'«باقي 9 قطع»');
 }finally{await c.db.close();}
});

test('the 24-hour queue runs one offer a day from Damascus midnight, skips a product out of stock, and starts the next when today ends',async()=>{
 const c=await shop('dldaily');
 try{
  const daily=(title,pid,extra={})=>c.saveOffer({title,kind:'discount',style:'daily',scope:'products',product_ids:[pid],discount_type:'percent',discount_value:20,active:true,...extra});
  const a=await daily('عرض اليوم: ماء الورد',ROSE);
  const b=await daily('عرض اليوم: الزيت',OIL);
  const cc=await daily('عرض اليوم: ماء الورد مجدداً',ROSE);
  const midnight=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Damascus'}).format(new Date())+'T00:00:00+03:00');
  const list=async()=>Object.fromEntries((await c.call('admin','select admin_offers()')).offers.map(o=>[o.id,o]));
  let l=await list();
  assert.deepEqual([l[a.id].status,new Date(l[a.id].ends_at).getTime()-new Date(l[a.id].starts_at).getTime()],['active',day],'the first runs today for one whole day');
  assert.equal(new Date(l[a.id].starts_at).getTime(),midnight.getTime(),'from Damascus midnight');
  assert.deepEqual([l[b.id].status,l[b.id].starts_at],['scheduled',l[a.id].ends_at],'the second runs tomorrow');
  assert.equal(new Date(l[cc.id].starts_at).getTime(),new Date(l[a.id].starts_at).getTime()+2*day);
  const cat=await c.catalog();
  assert.deepEqual([cat.daily_deals.live.id,cat.daily_deals.live.name,cat.daily_deals.next.id],[a.id,'Rose',b.id]);
  assert.deepEqual([product(cat,ROSE).offer.style,product(cat,ROSE).offer.ends_at],['daily',l[a.id].ends_at],'the product carries the countdown');
  assert.equal(product(cat,OIL).offer??null,null,'tomorrow\'s offer is not on its product yet');
  await c.raw('update stock set qty=0 where product_id=$1',[OIL]);
  l=await list();
  assert.deepEqual([l[b.id].waiting,l[cc.id].starts_at],[true,l[a.id].ends_at],'an offer out of stock waits and the next takes its day');
  await c.call('admin','select admin_offer_action($1,$2)',[a.id,'end']);
  l=await list();
  assert.deepEqual([l[a.id].status,l[cc.id].status],['ended','active'],'ending today\'s offer starts the next one at once');
  await c.raw('update stock set qty=60 where product_id=$1',[OIL]);
  const order=(await c.call('admin','select admin_daily_queue($1)',[[b.id,cc.id]])).offers.filter(o=>o.style==='daily'&&o.status!=='ended').map(o=>[o.id,o.status]);
  assert.deepEqual(order,[[cc.id,'active'],[b.id,'scheduled']],'today\'s offer keeps its day; the reordered queue follows');
 }finally{await c.db.close();}
});

// «اشترِ ١ او اشتر ٢ وخذ الثالث بنصف السعر» (owner, 8 December 2026): the half-price piece is priced like a discount
// (owner's choice): the company bears the half, the supervisor's margin and the marketer's profit come from the half price,
// and it earns no points; the full pieces stay a normal sale. She enters the whole quantity and the system splits it.
const multibuy=(extra={})=>({title:'اشتري 2 والثالثة بنصف السعر',kind:'multibuy',scope:'products',product_ids:[ROSE],buy_qty:2,get_qty:1,
 discount_value:50,starts_at:iso(-day),active:true,...extra});
const brief=q=>q.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),Number(i.profit??0),i.offer?.role??null]);

test('buy two and the third is half price: the whole quantity splits into full pieces and half-price pieces',async()=>{
 const c=await shop('dlmulti');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  const saved=await c.saveOffer(multibuy());
  assert.deepEqual([saved.kind,saved.buy_qty,saved.get_qty,Number(saved.discount_value),saved.status],['multibuy',2,1,50,'active']);
  const rose=product(await c.catalog(),ROSE);
  assert.deepEqual([rose.deal_offer.kind,rose.deal_offer.buy_qty,rose.deal_offer.get_qty,Number(rose.deal_offer.discount_value)],['multibuy',2,1,50]);
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:2,profit:5}])),[[ROSE,2,115,5,null]],'below three pieces the line sells normally');
  const q=await c.quote([{product_id:ROSE,qty:3,profit:5}]);
  assert.deepEqual(brief(q),[[ROSE,2,115,5,'paid'],[ROSE,1,60,5,'half']],'the third at half the console price, with her profit');
  assert.deepEqual([q.items[1].offer.for_product,Number(q.items[1].offer.regular_price),Number(q.items[1].offer.regular_unit_price)],[ROSE,110,115]);
  assert.ok(!('regular_admin_price' in q.items[1].offer),'no administration price reaches the marketer');
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:7,profit:0}])),[[ROSE,5,110,0,'paid'],[ROSE,2,55,0,'half']],'seven pieces: two groups of three and one more');
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:3,profit:5,offer:false}])),[[ROSE,3,115,5,null]],'without the offer it sells normally');
  const o=await c.place('Mira',id(711),[{product_id:ROSE,qty:3,profit:5}]);
  assert.deepEqual((await c.raw("select qty,unit_price::float8 u,offer->>'role' r from order_items where order_id=$1 order by u desc",[o])).map(l=>[l.qty,l.u,l.r]),[[2,115,'paid'],[1,60,'half']]);
  await c.deliver(o);
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',2.5],['manager',5],['marketer',15],['supervisor',25]],'the half piece pays its shares from the half price');
  const points=await c.raw("select i.offer->>'role' r,coalesce(k.marketer_points,0)::float8 n from order_items i left join order_item_capital k on k.item_id=i.id where i.order_id=$1 order by r",[o]);
  assert.deepEqual(points.map(p=>[p.r,p.n]),[['half',0],['paid',5]],'no points on the half piece');
  const report=await c.call('admin','select admin_offer_report($1::jsonb)',[JSON.stringify({})]);
  const kind=report.kinds.find(k=>k.kind==='multibuy');
  assert.deepEqual([Number(kind.sold_units),Number(kind.discount)],[3,50],'the report counts the half piece\'s discount at the console price');
 }finally{await c.db.close();}
});

test('the half-price pieces follow their product: edits shrink them, returns take them together, other offers keep their order',async()=>{
 const c=await shop('dlmultiedit');
 try{
  await assert.rejects(c.saveOffer(multibuy({channels:['personal']})),/طلبات الزبائن فقط/,'a customer-order offer only');
  await c.saveOffer(multibuy());
  await c.saveOffer({title:'خصم الورد',kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:2,profit:0}])).map(l=>l[4]),['discount'],'below a group the discount still applies');
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:3,profit:0}])).map(l=>l[4]),['paid','half'],'from a group the half price wins over the discount');
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:3}])]);
  assert.deepEqual(direct.items.map(i=>[i.qty,Number(i.unit_price),i.offer?.role]),[[2,100,'paid'],[1,50,'half']],'a direct order sells the third at half the console price');
  const bundle=await c.saveOffer({title:'1+1 الورد',kind:'bundle',scope:'products',product_ids:[ROSE],buy_qty:1,get_qty:1,starts_at:iso(-day),active:true});
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:3,profit:0}])).map(l=>l[4]),['paid','free'],'a free-piece offer wins over the half price');
  await c.call('admin','select admin_offer_action($1,$2)',[bundle.id,'pause']);

  const o=await c.place('Mira',id(721),[{product_id:ROSE,qty:7,profit:0}]);
  const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify(items),null]);
  const lines=async()=>(await c.lines(o)).map(l=>[l.qty,l.role]).sort((a,b)=>b[0]-a[0]);
  assert.deepEqual(await lines(),[[5,'paid'],[2,'half']]);
  await edit([{product_id:ROSE,qty:3}]);
  assert.deepEqual(await lines(),[[3,'paid'],[1,'half']],'three full-price pieces keep one reduced piece');
  await edit([{product_id:ROSE,qty:5}]);
  assert.deepEqual(await lines(),[[5,'paid'],[1,'half']],'an edit never adds reduced pieces');
  await edit([{product_id:ROSE,qty:1}]);
  assert.deepEqual(await lines(),[[1,'paid']],'below one group the reduced piece goes and the rest sells at its price');

  const r=await c.place('Mira',id(722),[{product_id:ROSE,qty:3,profit:0}]);
  await c.deliver(r);
  const rows=await c.raw("select id,offer->>'role' role from order_items where order_id=$1",[r]);
  const paid=rows.find(x=>x.role==='paid'),half=rows.find(x=>x.role==='half');
  const back=async(key,items)=>{const ctx=await c.call('admin','select order_return_context($1)',[r]);
   return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,r,ctx.revision,JSON.stringify(items),'مرتجع',true]);};
  await assert.rejects(back(id(81),[{item_id:half.id,qty:1}]),/تُسترجع معاً/,'the reduced piece never returns alone');
  await assert.rejects(back(id(82),[{item_id:paid.id,qty:2}]),/تُسترجع معاً/,'nor the full-price pieces without it');
  await back(id(83),[{item_id:paid.id,qty:2},{item_id:half.id,qty:1}]);
 }finally{await c.db.close();}
});

// A bundle of several products at one price below their prices apart, showing the saving (owner, 8 December 2026). The
// administration sets the bundle's console price; each part sells at its share of it, with the supervisor's margin and the
// marketer's profit on top like a discount, and no points. The system applies it to every whole set in the order.
const combo=(extra={})=>({title:'باقة العناية',kind:'combo',parts:[{product_id:ROSE,qty:1},{product_id:OIL,qty:2}],bundle_price:160,
 starts_at:iso(-day),active:true,...extra});

test('a bundle sells every whole set at its price, shows the saving, and its pieces stay and return together',async()=>{
 const c=await shop('dlcombo');
 try{
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  await assert.rejects(c.saveOffer(combo({bundle_price:200})),/أقل من مجموع أسعار منتجاتها \(200\)/,'a bundle costs less than its parts');
  await assert.rejects(c.saveOffer(combo({parts:[{product_id:ROSE,qty:2}]})),/منتجين على الأقل/,'a bundle has two products or more');
  const saved=await c.saveOffer(combo());
  assert.deepEqual([saved.kind,Number(saved.bundle_price),saved.parts.map(p=>[p.product_id,p.qty]),saved.status],['combo',160,[[ROSE,1],[OIL,2]],'active']);
  const listed=(await c.catalog()).combos;
  assert.deepEqual(listed.map(b=>[b.title,Number(b.price),Number(b.regular_price),Number(b.saving)]),[['باقة العناية',176,220,44]],'the marketer sees the bundle price and the saving');
  assert.deepEqual(listed[0].parts.map(p=>[p.product_id,p.qty,Number(p.price),Number(p.regular_price)]),[[ROSE,1,88,110],[OIL,2,44,55]]);
  const q=await c.quote([{product_id:ROSE,qty:3,profit:5},{product_id:OIL,qty:4,profit:1}]);
  const sorted=q.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),i.offer?.role??null]).sort();
  assert.deepEqual(sorted,[[ROSE,1,115,null],[ROSE,2,93,'combo'],[OIL,4,45,'combo']].sort(),'two whole sets at the bundle price, the third rose apart');
  const part=q.items.find(i=>i.offer?.role==='combo'&&i.product_id===OIL).offer;
  assert.deepEqual([part.sets,part.part_qty,part.parts,Number(part.regular_unit_price)],[2,2,2,56]);
  assert.deepEqual(brief(await c.quote([{product_id:ROSE,qty:1,profit:0},{product_id:OIL,qty:1,profit:0}])).map(l=>l[4]),[null,null],'no whole set, no bundle');
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:1},{product_id:OIL,qty:2}])]);
  assert.deepEqual(direct.items.map(i=>[i.product_id,Number(i.unit_price),i.offer?.role]).sort(),[[ROSE,80,'combo'],[OIL,40,'combo']].sort(),'a direct order pays the console bundle price');

  const o=await c.place('Mira',id(731),[{product_id:ROSE,qty:2,profit:5},{product_id:OIL,qty:4,profit:1}]);
  await c.deliver(o);
  const points=await c.raw("select coalesce(sum(k.marketer_points),0)::float8 n from order_items i left join order_item_capital k on k.item_id=i.id where i.order_id=$1",[o]);
  assert.equal(points[0].n,0,'no points on bundle pieces');
  const report=await c.call('admin','select admin_offer_report($1::jsonb)',[JSON.stringify({})]);
  assert.deepEqual(report.kinds.map(k=>[k.kind,Number(k.discount)]),[['combo',80]],'the report counts what two bundles took off the console prices');
  const rows=await c.raw("select id,product_id from order_items where order_id=$1",[o]);
  const rose=rows.find(x=>x.product_id===ROSE),oil=rows.find(x=>x.product_id===OIL);
  const back=async(key,items)=>{const ctx=await c.call('admin','select order_return_context($1)',[o]);
   return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,o,ctx.revision,JSON.stringify(items),'مرتجع',true]);};
  await assert.rejects(back(id(91),[{item_id:oil.id,qty:2}]),/الباقة «باقة العناية».*تُسترجع معاً/,'a bundle never returns in part');
  await back(id(92),[{item_id:rose.id,qty:2},{item_id:oil.id,qty:4}]);

  const e=await c.place('Mira',id(732),[{product_id:ROSE,qty:2,profit:0},{product_id:OIL,qty:2,profit:0}]);
  const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[e,JSON.stringify(items),null]);
  await assert.rejects(edit([{product_id:ROSE,qty:1}]),/الباقة «باقة العناية»/,'an edit keeps the bundle whole');
  await assert.rejects(edit([{product_id:ROSE,qty:1},{product_id:OIL,qty:1}]),/الباقة «باقة العناية»/);
  await edit([{product_id:ROSE,qty:3},{product_id:OIL,qty:2}]);
  assert.deepEqual((await c.lines(e)).map(l=>[l.product_id,l.qty,l.role]).sort(),[[ROSE,3,null],[ROSE,1,'combo'],[OIL,2,'combo']].sort(),'the pieces apart change around it');
 }finally{await c.db.close();}
});

// Free delivery for a product (owner, 8 December 2026); free delivery above an invoice amount is a basket tier's free
// delivery. An order with a product of the offer pays no delivery, and like every offer it keeps the basket gift away.
test('free delivery for a product waives the order delivery fee while the product stays in the order',async()=>{
 const c=await shop('dldelivery');
 try{
  await assert.rejects(c.saveOffer({title:'توصيل',kind:'delivery',scope:'products',product_ids:[OIL],channels:['personal'],active:true}),/طلبات الزبائن فقط/);
  const saved=await c.saveOffer({title:'توصيل مجاني مع الزيت',kind:'delivery',scope:'products',product_ids:[OIL],starts_at:iso(-day),active:true});
  assert.deepEqual([saved.kind,saved.free_delivery,saved.status],['delivery',true,'active']);
  const cat=await c.catalog();
  assert.equal(product(cat,OIL).delivery_offer.title,'توصيل مجاني مع الزيت');
  assert.equal(product(cat,ROSE).delivery_offer,undefined);
  const plain=await c.quote([{product_id:ROSE,qty:1,profit:0}]);
  assert.deepEqual([Number(plain.delivery_fee),Number(plain.delivery_discount),Number(plain.total)],[7,0,117]);
  const q=await c.quote([{product_id:ROSE,qty:1,profit:0},{product_id:OIL,qty:1,profit:0}]);
  assert.deepEqual([Number(q.delivery_discount),Number(q.total),q.offer.scope,q.offer.title,q.offer.free_delivery],[7,165,'product','توصيل مجاني مع الزيت',true]);
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:OIL,qty:1}])]);
  assert.equal(Number(direct.delivery_discount),7,'a direct order too');

  await c.saveOffer({title:'هدية 100',kind:'basket',min_total:100,gift_product_id:OIL,get_qty:1,starts_at:iso(-day),active:true});
  const gifted=await c.quote([{product_id:ROSE,qty:1,profit:0},{product_id:OIL,qty:1,profit:0},{basket_gift:OIL}]);
  assert.deepEqual([gifted.basket.chosen,gifted.basket.dropped,gifted.basket.blocked.map(o=>o.title),Number(gifted.delivery_discount)],[null,true,['توصيل مجاني مع الزيت'],7],
   'the free delivery keeps the gift away');
  const away=await c.quote([{product_id:ROSE,qty:1,profit:0},{basket_gift:OIL}]);
  assert.deepEqual([away.basket.chosen,away.basket.blocked],[OIL,[]],'an order without it takes the gift');

  const o=await c.place('Mira',id(741),[{product_id:ROSE,qty:1,profit:0},{product_id:OIL,qty:1,profit:0}]);
  const order=async()=>(await c.raw('select delivery_discount::float8 dd,total::float8 t,offer from orders where id=$1',[o]))[0];
  assert.deepEqual([(await order()).dd,(await order()).offer.scope],[7,'product']);
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify([{product_id:ROSE,qty:2},{product_id:OIL,qty:1}]),null]);
  assert.equal((await order()).dd,7,'it stays while the product stays');
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify([{product_id:ROSE,qty:2}]),null]);
  assert.deepEqual([(await order()).dd,(await order()).offer],[0,null],'removing the product ends it');
 }finally{await c.db.close();}
});

test('the console preview shows the reduced piece, the bundle saving and the products with free delivery',async()=>{
 const c=await shop('dlpreview');
 try{
  const preview=data=>c.call('admin','select admin_offer_preview($1::jsonb)',[JSON.stringify(data)]);
  const m=await preview(multibuy());
  assert.deepEqual(m.products.map(p=>[p.product_id,Number(p.regular_price),Number(p.price),Number(p.group_margin)]),[[ROSE,100,50,130]],'two at 100 and one at 50, less three costs of 40');
  const b=await preview(combo());
  assert.deepEqual([Number(b.combo.regular_total),Number(b.combo.bundle_price),Number(b.combo.saving),Number(b.combo.saving_rate),Number(b.combo.cost_total),Number(b.combo.margin)],[200,160,40,20,80,80]);
  assert.deepEqual(b.combo.parts.map(p=>[p.product_id,p.qty,Number(p.price)]),[[ROSE,1,80],[OIL,2,40]]);
  const d=await preview({title:'توصيل',kind:'delivery',scope:'products',product_ids:[OIL]});
  assert.deepEqual([d.status,d.products.map(p=>p.product_id)],['draft',[OIL]]);
 }finally{await c.db.close();}
});
