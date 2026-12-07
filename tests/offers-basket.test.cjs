// Basket-value gift tiers (docs/offers-variants-plan.ar.md, phase 6) on the real migration chain. The owner's rules: a
// tier gives a free product when the order reaches its threshold, and the highest tier reached applies; the threshold is
// counted on the console prices of the lines that carry no other offer (no marketer addition, no delivery or fees), so
// the gift never combines with another offer; no share, profit or point on the gift; the gift and the lines counted toward
// it return together and whole; an edit never takes the counted lines below the threshold; offers work in every channel.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const basket=(extra={})=>({title:'هدية 500',description:'هدية مع السلة',kind:'basket',min_total:500,gift_product_id:OIL,get_qty:1,
 starts_at:iso(-day),ends_at:iso(3*day),active:true,...extra});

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
const brief=q=>q.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),Number(i.profit),i.offer?.role??null]);
const tier=b=>b&&[b.id,Number(b.min_total),b.get_qty,b.gift_name];

test('the marketer quote adds the gift of the highest tier reached by the console prices of the lines without an offer',async()=>{
 const c=await shop('bkquote');
 try{
  const low=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const high=await c.saveOffer(basket({get_qty:2}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const q=await c.quote([{product_id:ROSE,qty:4,profit:5},{product_id:OIL,qty:2,profit:1}]);
  assert.deepEqual(brief(q),[[ROSE,4,115,5,'basket'],[OIL,2,50.5,1,'discount'],[OIL,1,0,0,'free']],'four roses (400 at console prices) reach the 300 tier; the discounted oil stays out');
  assert.deepEqual([Number(q.basket.counted_total),tier(q.basket.reached),tier(q.basket.next),Number(q.basket.next.missing)],
   [400,[low.id,300,1,'Oil'],[high.id,500,2,'Oil'],100],'the quote names the tier reached and what the next one still needs');
  assert.deepEqual([Number(q.items_total),Number(q.total)],[561,568],'the gift adds nothing to the totals');
  const out=await c.quote([{product_id:ROSE,qty:4,profit:5},{product_id:OIL,qty:2,profit:1,offer:false}]);
  assert.deepEqual(brief(out),[[ROSE,4,115,5,'basket'],[OIL,2,56,1,'basket'],[OIL,2,0,0,'free']],'an item out of its offer sells normally and counts: 500 reaches the higher tier');
  assert.equal(out.basket.next,null);
 }finally{await c.db.close();}
});

test('the placed order keeps the gift line: it leaves the same stock and pays no share or point, the counted lines pay theirs',async()=>{
 const c=await shop('bkplace');
 try{
  await c.saveOffer(basket({get_qty:2}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const o=await c.place('Mira',id(501),[{product_id:ROSE,qty:5,profit:5},{product_id:OIL,qty:2,profit:1}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,5,115,'basket'],[OIL,2,50.5,'discount'],[OIL,2,0,'free']]);
  await c.deliver(o);
  assert.equal(Number((await c.raw('select qty from stock where product_id=$1',[OIL]))[0].qty),56,'the gift leaves the same stock');
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',5.9],['manager',11.8],['marketer',27],['supervisor',59]],'the counted lines pay their shares; the gift pays none');
  const points=await c.raw("select offer->>'role' role,sum(k.marketer_points*i.qty)::int n from order_items i join order_item_capital k on k.item_id=i.id where i.order_id=$1 group by 1 order by 1",[o]);
  assert.deepEqual(points.map(p=>[p.role,p.n]),[['basket',25],['discount',0],['free',0]],'the counted lines keep their points; no point on the gift');
  assert.equal(Number((await c.raw('select earned from naturecare_private.marketer_point_lots where order_id=$1',[o]))[0].earned),25);
  const gift=(await c.raw("select offer from order_items where order_id=$1 and offer->>'role'='free'",[o]))[0].offer;
  assert.deepEqual([gift.kind,Number(gift.min_total),Number(gift.regular_admin_price),Number(gift.admin_price),gift.for_product??null],['basket',500,50,0,null],'the gift keeps its console value for the cost of the offer');
 }finally{await c.db.close();}
});

test('the marketer catalogue lists the live basket tiers without administration prices',async()=>{
 const c=await shop('bkcat');
 try{
  const low=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const high=await c.saveOffer(basket({get_qty:2}));
  await c.saveOffer(basket({title:'مسودة',min_total:200,active:false}));
  const cat=await c.catalog();
  assert.deepEqual(cat.basket_offers.map(tier),[[low.id,300,1,'Oil'],[high.id,500,2,'Oil']],'live tiers only, lowest threshold first');
  assert.ok(cat.basket_offers.every(b=>b.title&&b.gift_product_id===OIL&&b.ends_at&&!('price' in b)&&!('cost' in b)&&!('regular_admin_price' in b)));
 }finally{await c.db.close();}
});

test('the administration ordering for a marketer and the direct order add the basket gift',async()=>{
 const c=await shop('bkadmin');
 try{
  const t=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const items=JSON.stringify([{product_id:ROSE,qty:3,profit:0}]);
  const admin=await c.call('admin','select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[c.members.Mira,c.province,c.area,items]);
  assert.deepEqual(brief(admin),[[ROSE,3,110,0,'basket'],[OIL,1,0,0,'free']]);
  const placed=await c.call('admin','select commerce_admin_submit_order($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[id(531),admin.revision,c.members.Mira,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111113',address:'Mazza street 3'}),items]);
  assert.deepEqual((await c.lines(placed)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,3,110,'basket'],[OIL,1,0,'free']]);
  assert.equal(await c.count("select count(*) n from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1 and i.offer->>'role'='free' and (s.manager_share>0 or s.deputy_share>0 or s.marketer_price>0)",[placed]),0,'no share on the gift');
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:3},{product_id:OIL,qty:1}])]);
  assert.deepEqual(direct.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),i.offer?.role]),[[ROSE,3,100,'basket'],[OIL,1,50,'basket'],[OIL,1,0,'free']],'a direct order counts its console prices');
  assert.deepEqual([Number(direct.basket.counted_total),direct.basket.reached.id,Number(direct.items_total)],[350,t.id,350]);
  assert.equal(Number(direct.items[2].offer.regular_admin_price),50,'the administration sees the console value of the gift');
  const order=await c.call('admin','select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(532),direct.revision,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111114',address:'Mazza street 4'}),JSON.stringify([{product_id:ROSE,qty:3},{product_id:OIL,qty:1}])]);
  assert.deepEqual((await c.lines(order)).map(l=>[l.product_id,l.qty,l.role]),[[ROSE,3,'basket'],[OIL,1,'basket'],[OIL,1,'free']]);
 }finally{await c.db.close();}
});

test('the personal balance order adds the basket gift, and the balance tiers do not stack on its counted lines',async()=>{
 const c=await shop('bkself');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true,personal_offers:[{min:200,kind:'amount',value:10}]})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(300),c.who('Mira').uid]);
  const quote=items=>c.call('Mira','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,JSON.stringify(items)]);
  const below=await quote([{product_id:ROSE,qty:2}]);
  assert.deepEqual([below.items.length,Number(below.discount),Number(below.total),Number(below.basket.next.missing)],[1,10,217,100],'below the tier the balance tier applies');
  const q=await quote([{product_id:ROSE,qty:3}]);
  assert.deepEqual(q.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),i.offer?.role]),[[ROSE,3,110,'basket'],[OIL,1,0,'free']]);
  assert.deepEqual([Number(q.discount),Number(q.delivery_discount),q.offers_applied,Number(q.total)],[0,0,[],337],'the gift does not combine with the balance tier');
  assert.ok(q.items.every(i=>!('admin_price' in i)&&!('shares' in i)&&!(i.offer&&'regular_admin_price' in i.offer)));
  const o=await c.call('Mira','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(541),q.revision,c.teams.A,c.area,
   JSON.stringify({name:'مستلمة',phone:'0933000777',address:'عنوان تفصيلي'}),JSON.stringify([{product_id:ROSE,qty:3}])]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,3,110,'basket'],[OIL,1,0,'free']]);
  assert.equal(await c.balance('Mira'),1000-337);
  await c.deliver(o);
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit' group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',3],['manager',6],['supervisor',30]],'the counted lines pay their shares; the gift pays none');
  assert.equal(Number((await c.raw('select qty from stock where product_id=$1',[OIL]))[0].qty),59);
 }finally{await c.db.close();}
});

test('the captain private sale adds the basket gift and holds it from his warehouse',async()=>{
 const c=await shop('bksale');
 try{
  const t=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  assert.deepEqual((await c.call('cap1','select captain_catalog(null)')).basket_offers.map(b=>b.id),[t.id]);
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(551),JSON.stringify([{product_id:ROSE,qty:3,profit:4},{product_id:OIL,qty:2,profit:0}])]);
  assert.deepEqual([Number(sale.total),Number(sale.owed),Number(sale.profit)],[402,390,12],'the gift adds nothing to what the captain owes');
  assert.deepEqual([sale.basket.reached.id,Number(sale.basket.counted_total)],[t.id,300],'the discounted oil stays out of the threshold');
  assert.deepEqual((await c.lines(sale.order_id)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,3,104,'basket'],[OIL,2,45,'discount'],[OIL,1,0,'free']]);
  assert.equal(Number((await c.raw('select qty from stock_reservations where order_id=$1 and product_id=$2',[sale.order_id,OIL]))[0].qty),3,'the gift is held too');
  const small=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(552),JSON.stringify([{product_id:ROSE,qty:2,profit:0}])]);
  assert.deepEqual([(await c.lines(small.order_id)).length,small.basket.reached,Number(small.basket.next.missing)],[1,null,100]);
 }finally{await c.db.close();}
});

test('the gift and the lines counted toward it return together and whole, or stay',async()=>{
 const c=await shop('bkback');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const o=await c.place('Mira',id(561),[{product_id:ROSE,qty:3,profit:0},{product_id:OIL,qty:2,profit:0}]);
  await c.deliver(o);
  const rows=await c.raw("select id,product_id,offer->>'role' role from order_items where order_id=$1",[o]);
  const gift=rows.find(r=>r.role==='free'),rose=rows.find(r=>r.role==='basket'),oil=rows.find(r=>r.role==='discount');
  const back=async(key,items)=>{const ctx=await c.call('admin','select order_return_context($1)',[o]);
   return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,o,ctx.revision,JSON.stringify(items),'مرتجع',true]);};
  await assert.rejects(back(id(61),[{item_id:gift.id,qty:1}]),/هدية السلة «هدية 300».*تُسترجع معاً/,'the gift never returns alone');
  await assert.rejects(back(id(62),[{item_id:rose.id,qty:1}]),/تُسترجع معاً/,'nor one counted piece');
  await assert.rejects(back(id(63),[{item_id:rose.id,qty:3}]),/تُسترجع معاً/,'nor the counted lines without their gift');
  await back(id(64),[{item_id:oil.id,qty:1}]);
  await back(id(65),[{item_id:rose.id,qty:3},{item_id:gift.id,qty:1}]);
  const stock=await c.raw('select product_id,qty from stock order by product_id');
  assert.deepEqual(stock.map(s=>Number(s.qty)),[2000,59],'the whole offer came back, and the discounted oil returned on its own');
 }finally{await c.db.close();}
});

test('a personal balance order returns its basket gift with the lines counted toward it',async()=>{
 const c=await shop('bkselfback');
 try{
  await c.saveOffer(basket({title:'هدية 200',min_total:200}));
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(300),c.who('Mira').uid]);
  const items=JSON.stringify([{product_id:ROSE,qty:2}]);
  const q=await c.call('Mira','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,items]);
  const o=await c.call('Mira','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(571),q.revision,c.teams.A,c.area,
   JSON.stringify({name:'مستلمة',phone:'0933000777',address:'عنوان تفصيلي'}),items]);
  await c.deliver(o);
  const rows=await c.raw("select id,offer->>'role' role from order_items where order_id=$1",[o]);
  const gift=rows.find(r=>r.role==='free'),rose=rows.find(r=>r.role==='basket');
  const back=async(key,picked)=>{const ctx=await c.call('admin','select personal_return_context($1)',[o]);
   return c.call('admin','select personal_return_submit($1,$2,$3,$4::jsonb,$5,true)',[key,o,ctx.revision,JSON.stringify(picked),'قطعة مرتجعة']);};
  await assert.rejects(back(id(72),[{item_id:rose.id,qty:1}]),/هدية السلة/,'a partial return inside the offer is refused');
  const r=await back(id(73),[{item_id:rose.id,qty:2},{item_id:gift.id,qty:1}]);
  assert.deepEqual([Number(r.amount),r.all_returned],[220,true],'the whole offer returns, and the gift refunds nothing');
 }finally{await c.db.close();}
});

test('a captain edit keeps the gift while its lines stay above the threshold, and never takes them below it',async()=>{
 const c=await shop('bkedit');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const o=await c.place('Mira',id(581),[{product_id:ROSE,qty:4,profit:0},{product_id:OIL,qty:1,profit:1}]);
  const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify(items),null]);
  const lines=async()=>(await c.lines(o)).map(l=>[l.product_id,l.qty,l.role]);
  await edit([{product_id:ROSE,qty:3},{product_id:OIL,qty:1}]);
  assert.deepEqual(await lines(),[[ROSE,3,'basket'],[OIL,1,'discount'],[OIL,1,'free']],'300 still reaches the tier: the gift stays');
  await edit([{product_id:ROSE,qty:5},{product_id:OIL,qty:1}]);
  await assert.rejects(edit([{product_id:ROSE,qty:2},{product_id:OIL,qty:1}]),/هدية السلة «هدية 300»/,'the counted lines never drop below the threshold');
  await edit([{product_id:OIL,qty:1}]);
  assert.deepEqual(await lines(),[[OIL,1,'discount']],'removing every counted line removes the whole offer');
  assert.equal(Number((await c.raw('select total from orders where id=$1',[o]))[0].total),57.5);
 }finally{await c.db.close();}
});

test('no path keeps a gift below its threshold, and an edit never adds a gift',async()=>{
 const c=await shop('bkwhole');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const o=await c.place('Mira',id(591),[{product_id:ROSE,qty:3,profit:0}]);
  const rows=await c.raw("select id,offer->>'role' role from order_items where order_id=$1",[o]);
  const rose=rows.find(r=>r.role==='basket'),gift=rows.find(r=>r.role==='free');
  await assert.rejects(c.call('admin','select edit_order($1,null,$2::jsonb)',[o,JSON.stringify([{item_id:rose.id,product_id:ROSE,qty:2,unit_price:110},{item_id:gift.id,product_id:OIL,qty:1,unit_price:0}])]),
   /هدية السلة «هدية 300»/,'the integrity check refuses a gift whose counted lines fall below its threshold');
  const small=await c.place('Mira',id(592),[{product_id:ROSE,qty:2,profit:0}]);
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[small,JSON.stringify([{product_id:ROSE,qty:4}]),null]);
  assert.deepEqual((await c.lines(small)).map(l=>[l.qty,l.role]),[[4,null]],'the basket applies when the order is placed, not on later edits');
 }finally{await c.db.close();}
});

test('the administration saves and previews basket tiers with Arabic checks, and their kind never changes',async()=>{
 const c=await shop('bkform');
 try{
  await assert.rejects(c.saveOffer(basket({min_total:0})),/حد قيمة السلة/);
  await assert.rejects(c.saveOffer(basket({get_qty:0})),/قطع الهدية من 1 إلى 100/);
  await assert.rejects(c.saveOffer(basket({gift_product_id:null})),/منتج الهدية/);
  const saved=await c.saveOffer(basket({max_per_order:3}));
  assert.deepEqual([saved.max_per_order,saved.gift.name,Number(saved.gift.price)],[null,'Oil',50],'one gift per order, named with its console price');
  await assert.rejects(c.saveOffer({...basket(),kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10},saved.id),/لا يتغير نوع العرض/);
  await assert.rejects(c.saveOffer({title:'خصم',kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true},saved.id),/لا يتغير نوع العرض/);
  const preview=await c.call('admin','select admin_offer_preview($1::jsonb)',[JSON.stringify({kind:'basket',title:'هدية الألف',min_total:1000,gift_product_id:ROSE,get_qty:2})]);
  assert.deepEqual([preview.status,preview.basket.gift.name,Number(preview.basket.gift_value),Number(preview.basket.gift_cost),Number(preview.basket.cost_rate)],
   ['draft','Rose',200,80,8],'two roses worth 200 at console prices cost 80, 8% of the threshold');
  assert.deepEqual(preview.basket.tiers.map(t=>[t.title,Number(t.min_total),t.status]),[['هدية 500',500,'active']],'the other tiers of the ladder');
  assert.deepEqual(preview.products,[]);
 }finally{await c.db.close();}
});

test('a spent tier gives way to the next one down, and the administration counts and duplicates basket tiers',async()=>{
 const c=await shop('bkuse');
 try{
  const low=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const high=await c.saveOffer(basket({gift_product_id:ROSE,get_qty:2,total_limit:2}));
  const o=await c.place('Mira',id(601),[{product_id:ROSE,qty:5,profit:0}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,5,110,'basket'],[ROSE,2,0,'free']]);
  const q=await c.quote([{product_id:ROSE,qty:5,profit:0}]);
  assert.deepEqual([q.basket.reached.id,brief(q).at(-1)],[low.id,[OIL,1,0,0,'free']],'the spent tier leaves the ladder');
  assert.deepEqual((await c.catalog()).basket_offers.map(b=>b.id),[low.id]);
  const listed=(await c.call('admin','select admin_offers()')).offers.find(f=>f.id===high.id);
  assert.deepEqual([listed.usage.orders,listed.usage.units,Number(listed.usage.discount_total)],[1,2,200],'orders, gift pieces and their console value');
  const copy=await c.call('admin','select admin_offer_action($1,$2)',[high.id,'duplicate']);
  assert.deepEqual([copy.kind,Number(copy.min_total),copy.gift_product_id,copy.get_qty,copy.status],['basket',500,ROSE,2,'draft']);
 }finally{await c.db.close();}
});
