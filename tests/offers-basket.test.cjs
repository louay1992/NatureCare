// Basket-value gift tiers (docs/offers-variants-plan.ar.md, phase 6) on the real migration chain. The owner's rules: a
// tier offers free products when the order reaches its threshold; the threshold is counted on the console prices of the
// lines that carry no other offer (no marketer addition, no delivery or fees), so the gift never combines with another
// offer; no share, profit or point on the gift; the gift and the lines counted toward it return together and whole; an
// edit never takes the counted lines below the threshold; offers work in every channel. Since 7 December 2026 (owner) the
// gift is her choice: a tier lists several gifts, the order offers the gifts of every tier it reaches, and only the gift
// she picks (an item {"basket_gift": product}) joins the order; without a pick there is no gift.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const basket=(extra={})=>({title:'هدية 500',description:'هدية مع السلة',kind:'basket',min_total:500,gift_product_id:OIL,get_qty:1,
 starts_at:iso(-day),ends_at:iso(3*day),active:true,...extra});

async function shop(prefix){
 const c=await company(prefix,null,{availability:true});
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

test('the marketer quote offers the gifts of every tier reached, and adds only the one she picks',async()=>{
 const c=await shop('bkquote');
 try{
  const low=await c.saveOffer(basket({title:'هدية 300',min_total:300,gift_product_ids:[OIL,ROSE]}));
  const high=await c.saveOffer(basket({get_qty:2}));
  const items=[{product_id:ROSE,qty:4,profit:5}];
  const q=await c.quote(items);
  assert.deepEqual(brief(q),[[ROSE,4,115,5,null]],'reaching a tier adds nothing by itself: the gift is her choice');
  assert.deepEqual([Number(q.basket.counted_total),tier(q.basket.reached),tier(q.basket.next),Number(q.basket.next.missing),q.basket.chosen],
   [400,[low.id,300,1,'Oil'],[high.id,500,2,'Oil'],100,null],'four roses (400 at console prices) reach the 300 tier');
  assert.deepEqual(q.basket.gifts.map(g=>[g.tier_id,g.product_id,g.name,g.get_qty]),[[low.id,OIL,'Oil',1],[low.id,ROSE,'Rose',1]],
   'the gifts of the tier reached, in the order the administration set');
  const picked=await c.quote([...items,{basket_gift:ROSE}]);
  assert.deepEqual(brief(picked),[[ROSE,4,115,5,'basket'],[ROSE,1,0,0,'free']],'the gift she picks follows the counted lines at zero');
  assert.equal(picked.basket.chosen,ROSE);
  assert.deepEqual([Number(picked.items_total),Number(picked.total)],[460,467],'the gift adds nothing to the totals');
  const out=[{product_id:ROSE,qty:4,profit:5},{product_id:OIL,qty:2,profit:1,offer:false}];
  const all=await c.quote([...out,{basket_gift:OIL}]);
  assert.deepEqual(brief(all),[[ROSE,4,115,5,'basket'],[OIL,2,56,1,'basket'],[OIL,2,0,0,'free']],'an item out of its offer counts: 500 reaches the higher tier, whose oil comes two by two');
  assert.deepEqual(all.basket.gifts.map(g=>[g.tier_id,g.product_id,g.get_qty]),[[high.id,OIL,2],[low.id,ROSE,1]],
   'every tier reached offers its gifts, each from the highest tier that has it, the highest first');
  assert.equal(all.basket.next,null);
  const lower=await c.quote([...out,{basket_gift:ROSE}]);
  assert.deepEqual(brief(lower).at(-1),[ROSE,1,0,0,'free']);
  assert.ok(lower.items.every(i=>Number(i.offer?.min_total??300)===300),'a gift of a lower tier binds its lines to that lower threshold');
  const wrong=await c.quote([...items,{basket_gift:id(9)}]);
  assert.deepEqual([brief(wrong).length,wrong.basket.chosen,wrong.basket.dropped],[1,null,true],'a gift no tier offers is dropped, and the quote says so');
  const below=await c.quote([{product_id:ROSE,qty:2,profit:5},{basket_gift:OIL}]);
  assert.deepEqual([brief(below).length,below.basket.reached,below.basket.gifts,below.basket.dropped,Number(below.basket.next.missing)],[1,null,[],true,100],
   'below every tier the choice brings nothing');
 }finally{await c.db.close();}
});

test('the placed order keeps the gift line: it leaves the same stock and pays no share or point, the counted lines pay theirs',async()=>{
 const c=await shop('bkplace');
 try{
  await c.saveOffer(basket({get_qty:2}));
  const o=await c.place('Mira',id(501),[{product_id:ROSE,qty:5,profit:5},{product_id:OIL,qty:2,profit:1},{basket_gift:OIL}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,5,115,'basket'],[OIL,2,56,'basket'],[OIL,2,0,'free']]);
  await c.deliver(o);
  assert.equal(Number((await c.raw('select qty from stock where product_id=$1',[OIL]))[0].qty),56,'the gift leaves the same stock');
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',6],['manager',12],['marketer',27],['supervisor',60]],'the counted lines pay their shares; the gift pays none');
  const points=await c.raw("select offer->>'role' role,sum(k.marketer_points*i.qty)::int n from order_items i join order_item_capital k on k.item_id=i.id where i.order_id=$1 group by 1 order by 1",[o]);
  assert.deepEqual(points.map(p=>[p.role,p.n]),[['basket',45],['free',0]],'the counted lines keep their points; no point on the gift');
  assert.equal(Number((await c.raw('select earned from naturecare_private.marketer_point_lots where order_id=$1',[o]))[0].earned),45);
  const gift=(await c.raw("select offer from order_items where order_id=$1 and offer->>'role'='free'",[o]))[0].offer;
  assert.deepEqual([gift.kind,Number(gift.min_total),Number(gift.regular_admin_price),Number(gift.admin_price),gift.for_product??null],['basket',500,50,0,null],'the gift keeps its console value for the cost of the offer');
 }finally{await c.db.close();}
});

test('the marketer catalogue lists the live basket tiers and their gifts without administration prices',async()=>{
 const c=await shop('bkcat');
 try{
  const low=await c.saveOffer(basket({title:'هدية 300',min_total:300,gift_product_ids:[ROSE,OIL]}));
  const high=await c.saveOffer(basket({get_qty:2}));
  await c.saveOffer(basket({title:'مسودة',min_total:200,active:false}));
  const cat=await c.catalog();
  assert.deepEqual(cat.basket_offers.map(tier),[[low.id,300,1,'Rose'],[high.id,500,2,'Oil']],'live tiers only, lowest threshold first, named by their first gift');
  assert.deepEqual(cat.basket_offers.map(b=>b.gifts.map(g=>[g.product_id,g.name])),[[[ROSE,'Rose'],[OIL,'Oil']],[[OIL,'Oil']]],'each tier lists its gifts in order');
  assert.ok(cat.basket_offers.every(b=>b.title&&b.ends_at&&!('price' in b)&&!('cost' in b)&&!('regular_admin_price' in b)&&b.gifts.every(g=>!('price' in g)&&!('cost' in g))));
 }finally{await c.db.close();}
});

test('the administration ordering for a marketer and the direct order add the basket gift picked for them',async()=>{
 const c=await shop('bkadmin');
 try{
  const t=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const none=await c.call('admin','select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[c.members.Mira,c.province,c.area,JSON.stringify([{product_id:ROSE,qty:3,profit:0}])]);
  assert.deepEqual([brief(none),none.basket.gifts.map(g=>g.product_id)],[[[ROSE,3,110,0,null]],[OIL]],'without a pick the quote offers the gift and adds nothing');
  const items=JSON.stringify([{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  const admin=await c.call('admin','select commerce_admin_quote_order($1,$2,$3,$4::jsonb)',[c.members.Mira,c.province,c.area,items]);
  assert.deepEqual(brief(admin),[[ROSE,3,110,0,'basket'],[OIL,1,0,0,'free']]);
  const placed=await c.call('admin','select commerce_admin_submit_order($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[id(531),admin.revision,c.members.Mira,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111113',address:'Mazza street 3'}),items]);
  assert.deepEqual((await c.lines(placed)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,3,110,'basket'],[OIL,1,0,'free']]);
  assert.equal(await c.count("select count(*) n from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1 and i.offer->>'role'='free' and (s.manager_share>0 or s.deputy_share>0 or s.marketer_price>0)",[placed]),0,'no share on the gift');
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:3},{product_id:OIL,qty:1},{basket_gift:OIL}])]);
  assert.deepEqual(direct.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),i.offer?.role]),[[ROSE,3,100,'basket'],[OIL,1,50,'basket'],[OIL,1,0,'free']],'a direct order counts its console prices');
  assert.deepEqual([Number(direct.basket.counted_total),direct.basket.reached.id,Number(direct.items_total)],[350,t.id,350]);
  assert.equal(Number(direct.items[2].offer.regular_admin_price),50,'the administration sees the console value of the gift');
  const order=await c.call('admin','select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(532),direct.revision,c.province,c.area,
   JSON.stringify({name:'Adel',phone:'0933111114',address:'Mazza street 4'}),JSON.stringify([{product_id:ROSE,qty:3},{product_id:OIL,qty:1},{basket_gift:OIL}])]);
  assert.deepEqual((await c.lines(order)).map(l=>[l.product_id,l.qty,l.role]),[[ROSE,3,'basket'],[OIL,1,'basket'],[OIL,1,'free']]);
 }finally{await c.db.close();}
});

test('the personal balance order adds the basket gift she picks, and the balance tiers do not stack on its counted lines',async()=>{
 const c=await shop('bkself');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true})]);
  // The balance tier lives in the offers engine (20261207140000): a basket tier of the balance channel with an order discount.
  await c.saveOffer({title:'حد 200',kind:'basket',min_total:200,discount_type:'amount',discount_value:10,channels:['personal'],starts_at:iso(-day),active:true});
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(300),c.who('Mira').uid]);
  const quote=items=>c.call('Mira','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,JSON.stringify(items)]);
  const below=await quote([{product_id:ROSE,qty:2}]);
  assert.deepEqual([below.items.length,Number(below.discount),Number(below.total),Number(below.basket.next.missing)],[1,10,217,80],
   'below the tier the balance tier applies; the balance purchase counts at her price (220 of 300)');
  const plain=await quote([{product_id:ROSE,qty:3}]);
  assert.deepEqual([plain.items.length,Number(plain.discount),Number(plain.total),plain.basket.gifts.map(g=>g.product_id)],[1,10,327,[OIL]],
   'without a pick the balance tier stays and the gift is only offered');
  const q=await quote([{product_id:ROSE,qty:3},{basket_gift:OIL}]);
  assert.deepEqual(q.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),i.offer?.role]),[[ROSE,3,110,'basket'],[OIL,1,0,'free']]);
  assert.deepEqual([Number(q.discount),Number(q.delivery_discount),q.offers_applied,Number(q.total)],[0,0,[],337],'the gift does not combine with the balance tier');
  assert.ok(q.items.every(i=>!('admin_price' in i)&&!('shares' in i)&&!(i.offer&&'regular_admin_price' in i.offer)));
  const o=await c.call('Mira','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(541),q.revision,c.teams.A,c.area,
   JSON.stringify({name:'مستلمة',phone:'0933000777',address:'عنوان تفصيلي'}),JSON.stringify([{product_id:ROSE,qty:3},{basket_gift:OIL}])]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,3,110,'basket'],[OIL,1,0,'free']]);
  assert.equal(await c.balance('Mira'),1000-337);
  await c.deliver(o);
  const shares=await c.raw("select role,sum(amount)::float8 n from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit' group by role order by role",[o]);
  assert.deepEqual(shares.map(s=>[s.role,s.n]),[['deputy',3],['manager',6],['supervisor',30]],'the counted lines pay their shares; the gift pays none');
  assert.equal(Number((await c.raw('select qty from stock where product_id=$1',[OIL]))[0].qty),59);
 }finally{await c.db.close();}
});

test('the captain private sale adds the basket gift he picks and holds it from his warehouse',async()=>{
 const c=await shop('bksale');
 try{
  const t=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  assert.deepEqual((await c.call('cap1','select captain_catalog(null)')).basket_offers.map(b=>b.id),[t.id]);
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(551),JSON.stringify([{product_id:ROSE,qty:4,profit:4},{basket_gift:OIL}])]);
  assert.deepEqual([Number(sale.total),Number(sale.owed),Number(sale.profit)],[416,400,16],'the gift adds nothing to what the captain owes');
  assert.deepEqual([sale.basket.reached.id,Number(sale.basket.counted_total),sale.basket.chosen],[t.id,400,OIL]);
  assert.deepEqual((await c.lines(sale.order_id)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,4,104,'basket'],[OIL,1,0,'free']]);
  assert.equal(Number((await c.raw('select qty from stock_reservations where order_id=$1 and product_id=$2',[sale.order_id,OIL]))[0].qty),1,'the gift is held too');
  const small=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(552),JSON.stringify([{product_id:ROSE,qty:2,profit:0},{basket_gift:OIL}])]);
  assert.deepEqual([(await c.lines(small.order_id)).length,small.basket.reached,small.basket.dropped,Number(small.basket.next.missing)],[1,null,true,100]);
  const unpicked=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(553),JSON.stringify([{product_id:ROSE,qty:3,profit:0}])]);
  assert.deepEqual([(await c.lines(unpicked.order_id)).map(l=>l.role),unpicked.basket.reached.id,unpicked.basket.chosen],[[null],t.id,null],'without a pick a sale above the tier takes no gift');
 }finally{await c.db.close();}
});

test('the gift and the lines counted toward it return together and whole, or stay',async()=>{
 const c=await shop('bkback');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const o=await c.place('Mira',id(561),[{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  await c.deliver(o);
  const rows=await c.raw("select id,product_id,offer->>'role' role from order_items where order_id=$1",[o]);
  const gift=rows.find(r=>r.role==='free'),rose=rows.find(r=>r.role==='basket');
  const back=async(key,items)=>{const ctx=await c.call('admin','select order_return_context($1)',[o]);
   return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,o,ctx.revision,JSON.stringify(items),'مرتجع',true]);};
  await assert.rejects(back(id(61),[{item_id:gift.id,qty:1}]),/هدية السلة «هدية 300».*تُسترجع معاً/,'the gift never returns alone');
  await assert.rejects(back(id(62),[{item_id:rose.id,qty:1}]),/تُسترجع معاً/,'nor one counted piece');
  await assert.rejects(back(id(63),[{item_id:rose.id,qty:3}]),/تُسترجع معاً/,'nor the counted lines without their gift');
  await back(id(65),[{item_id:rose.id,qty:3},{item_id:gift.id,qty:1}]);
  const stock=await c.raw('select product_id,qty from stock order by product_id');
  assert.deepEqual(stock.map(s=>Number(s.qty)),[2000,60],'the whole offer came back');
 }finally{await c.db.close();}
});

test('a personal balance order returns its basket gift with the lines counted toward it',async()=>{
 const c=await shop('bkselfback');
 try{
  await c.saveOffer(basket({title:'هدية 200',min_total:200}));
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد للتجربة')",[id(300),c.who('Mira').uid]);
  const items=JSON.stringify([{product_id:ROSE,qty:2},{basket_gift:OIL}]);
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
  const o=await c.place('Mira',id(581),[{product_id:ROSE,qty:4,profit:0},{product_id:OIL,qty:1,profit:1},{basket_gift:OIL}]);
  const edit=items=>c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[o,JSON.stringify(items),null]);
  const lines=async()=>(await c.lines(o)).map(l=>[l.product_id,l.qty,l.role]);
  await edit([{product_id:ROSE,qty:3},{product_id:OIL,qty:1}]);
  assert.deepEqual(await lines(),[[ROSE,3,'basket'],[OIL,1,'basket'],[OIL,1,'free']],'350 still reaches the tier: the gift stays');
  await edit([{product_id:ROSE,qty:5},{product_id:OIL,qty:1}]);
  await assert.rejects(edit([{product_id:ROSE,qty:2},{product_id:OIL,qty:1}]),/هدية السلة «هدية 300»/,'the counted lines never drop below the threshold');
  await assert.rejects(edit([{product_id:OIL,qty:1}]),/هدية السلة «هدية 300»/,'the oil counts too');
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3,true)',[o,JSON.stringify([{product_id:OIL,qty:1}]),null]);
  assert.deepEqual(await lines(),[[OIL,1,'basket']],'removing the gift lets the order shrink');
  assert.equal(Number((await c.raw('select total from orders where id=$1',[o]))[0].total),63);
 }finally{await c.db.close();}
});

test('no path keeps a gift below its threshold, and an edit never adds a gift',async()=>{
 const c=await shop('bkwhole');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const o=await c.place('Mira',id(591),[{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  const rows=await c.raw("select id,offer->>'role' role from order_items where order_id=$1",[o]);
  const rose=rows.find(r=>r.role==='basket'),gift=rows.find(r=>r.role==='free');
  await assert.rejects(c.call('admin','select edit_order($1,null,$2::jsonb)',[o,JSON.stringify([{item_id:rose.id,product_id:ROSE,qty:2,unit_price:110},{item_id:gift.id,product_id:OIL,qty:1,unit_price:0}])]),
   /هدية السلة «هدية 300»/,'the integrity check refuses a gift whose counted lines fall below its threshold');
  const small=await c.place('Mira',id(592),[{product_id:ROSE,qty:2,profit:0},{basket_gift:OIL}]);
  await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[small,JSON.stringify([{product_id:ROSE,qty:4}]),null]);
  assert.deepEqual((await c.lines(small)).map(l=>[l.qty,l.role]),[[4,null]],'the basket applies when the order is placed, not on later edits');
 }finally{await c.db.close();}
});

test('the administration saves and previews basket tiers with Arabic checks, and their kind never changes',async()=>{
 const c=await shop('bkform');
 try{
  await assert.rejects(c.saveOffer(basket({min_total:0})),/حد قيمة السلة/);
  await assert.rejects(c.saveOffer(basket({get_qty:0})),/قطع الهدية من 1 إلى 100/);
  await assert.rejects(c.saveOffer(basket({gift_product_id:null})),/هدية أو خصماً أو توصيلاً مجانياً/,'a tier gives a gift, a discount or free delivery (20261207140000)');
  await assert.rejects(c.saveOffer(basket({gift_product_id:null,gift_product_ids:[]})),/هدية أو خصماً أو توصيلاً مجانياً/);
  await assert.rejects(c.saveOffer(basket({gift_product_ids:[id(9)]})),/منتج الهدية/,'a gift must be a product on sale');
  await assert.rejects(c.saveOffer(basket({gift_product_ids:[OIL,id(9)]})),/منتج الهدية/,'every gift must be a product on sale');
  await assert.rejects(c.saveOffer(basket({gift_product_ids:Array.from({length:13},(_,n)=>id(100+n))})),/من هدية إلى 12 هدية/);
  const saved=await c.saveOffer(basket({max_per_order:3}));
  assert.deepEqual([saved.max_per_order,saved.gift.name,Number(saved.gift.price),saved.gifts.map(g=>g.name)],[null,'Oil',50,['Oil']],'one gift per order, named with its console price');
  const two=await c.saveOffer(basket({gift_product_ids:[ROSE,OIL,ROSE]}),saved.id);
  assert.deepEqual([two.gift_product_id,two.gifts.map(g=>[g.id,g.name,Number(g.price)])],[ROSE,[[ROSE,'Rose',100],[OIL,'Oil',50]]],'several gifts, in order, once each; the first leads');
  const one=await c.saveOffer(basket({gift_product_ids:[OIL]}),saved.id);
  assert.deepEqual(one.gifts.map(g=>g.id),[OIL],'saving replaces the list');
  await assert.rejects(c.saveOffer({...basket(),kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10},saved.id),/لا يتغير نوع العرض/);
  await assert.rejects(c.saveOffer({title:'خصم',kind:'discount',scope:'products',product_ids:[ROSE],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true},saved.id),/لا يتغير نوع العرض/);
  const preview=await c.call('admin','select admin_offer_preview($1::jsonb)',[JSON.stringify({kind:'basket',title:'هدية الألف',min_total:1000,gift_product_ids:[OIL,ROSE],get_qty:2})]);
  assert.deepEqual([preview.status,preview.basket.gift.name,Number(preview.basket.gift_value),Number(preview.basket.gift_cost),Number(preview.basket.cost_rate)],
   ['draft','Rose',200,80,8],'the dearest gift leads the preview: two roses worth 200 at console prices cost 80, 8% of the threshold');
  assert.deepEqual(preview.basket.gifts.map(g=>[g.name,Number(g.value),Number(g.cost)]),[['Oil',100,40],['Rose',200,80]],'each gift with its value and cost');
  assert.deepEqual(preview.basket.tiers.map(t=>[t.title,Number(t.min_total),t.status,t.gift_name,Number(t.gift_count)]),[['هدية 500',500,'active','Oil',1]],'the other tiers of the ladder, each with its first gift and how many it offers');
  assert.deepEqual(preview.products,[]);
 }finally{await c.db.close();}
});

test('a spent tier gives way to the next one down, and the administration counts and duplicates basket tiers',async()=>{
 const c=await shop('bkuse');
 try{
  const low=await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const high=await c.saveOffer(basket({gift_product_id:ROSE,get_qty:2,total_limit:2}));
  const o=await c.place('Mira',id(601),[{product_id:ROSE,qty:5,profit:0},{basket_gift:ROSE}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,5,110,'basket'],[ROSE,2,0,'free']]);
  const gone=await c.quote([{product_id:ROSE,qty:5,profit:0},{basket_gift:ROSE}]);
  assert.deepEqual([gone.basket.reached.id,gone.basket.gifts.map(g=>g.product_id),gone.basket.dropped],[low.id,[OIL],true],'the spent tier leaves the ladder with its gift');
  const q=await c.quote([{product_id:ROSE,qty:5,profit:0},{basket_gift:OIL}]);
  assert.deepEqual([q.basket.reached.id,brief(q).at(-1)],[low.id,[OIL,1,0,0,'free']]);
  assert.deepEqual((await c.catalog()).basket_offers.map(b=>b.id),[low.id]);
  const listed=(await c.call('admin','select admin_offers()')).offers.find(f=>f.id===high.id);
  assert.deepEqual([listed.usage.orders,listed.usage.units,Number(listed.usage.discount_total)],[1,2,200],'orders, gift pieces and their console value');
  const copy=await c.call('admin','select admin_offer_action($1,$2)',[high.id,'duplicate']);
  assert.deepEqual([copy.kind,Number(copy.min_total),copy.gift_product_id,copy.get_qty,copy.status,copy.gifts.map(g=>g.id)],['basket',500,ROSE,2,'draft',[ROSE]],'the copy keeps its gifts');
 }finally{await c.db.close();}
});

// The gift is for orders without offers (owner, 8 December 2026, replacing «الهدية تلغي غيرها»: «عروض هدية السلة لا يمكن
// جمعها مع أي عروض أخرى… لا يمكن إضافة هدية السلة ولا تظهر للمسوق لإضافتها. عرض هدية السلة للطلبات التي بدون عروض»).
test('an order with another offer offers no basket gift, names the offers that keep it away, and drops a pick',async()=>{
 const c=await shop('bkblocked');
 try{
  const t=await c.saveOffer(basket());
  const d=await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10,starts_at:iso(-day),active:true});
  const items=[{product_id:ROSE,qty:4,profit:5},{product_id:OIL,qty:2,profit:1}];
  const q=await c.quote(items);
  assert.deepEqual(brief(q),[[ROSE,4,115,5,null],[OIL,2,50.5,1,'discount']],'the offer stays');
  assert.deepEqual([q.basket.gifts,q.basket.reached,q.basket.next,q.basket.chosen,q.basket.blocked],[[],null,null,null,[{id:d.id,title:'خصم الزيت'}]],
   'no gift to offer, and the offers that keep it away');
  const picked=await c.quote([...items,{basket_gift:OIL}]);
  assert.deepEqual(brief(picked),brief(q),'a pick changes nothing: the order keeps its offer and takes no gift');
  assert.deepEqual([picked.basket.chosen,picked.basket.dropped,Number(picked.items_total)],[null,true,Number(q.items_total)]);
  const o=await c.place('Mira',id(601),[...items,{basket_gift:OIL}]);
  assert.deepEqual((await c.lines(o)).map(l=>[l.product_id,l.qty,l.unit_price,l.role]),[[ROSE,4,115,null],[OIL,2,50.5,'discount']],'nor does a placed order');
  // «عرض هدية السلة يضاف فقط لسلة منتجات لا تحتوي منتجات بعروض» (owner, 8 December 2026): the product has the offer, so a
  // line sold without it («إزالة العرض») still keeps the gift away.
  const removed=await c.quote([{product_id:ROSE,qty:4,profit:5},{product_id:OIL,qty:2,profit:1,offer:false},{basket_gift:OIL}]);
  assert.deepEqual([brief(removed),removed.basket.blocked,removed.basket.gifts,removed.basket.dropped],
   [[[ROSE,4,115,5,null],[OIL,2,56,1,null]],[{id:d.id,title:'خصم الزيت'}],[],true],'a product with an offer, even sold without it');
  const plain=[{product_id:ROSE,qty:5,profit:5}];
  const without=await c.quote(plain);
  assert.deepEqual([without.basket.blocked,without.basket.reached.id,without.basket.gifts.map(g=>g.product_id)],[[],t.id,[OIL]],'a basket of products without offers is offered the gift');
  const gifted=await c.quote([...plain,{basket_gift:OIL}]);
  assert.deepEqual(brief(gifted),[[ROSE,5,115,5,'basket'],[OIL,1,0,0,'free']]);
  assert.deepEqual([gifted.basket.chosen,gifted.basket.blocked],[OIL,[]]);
 }finally{await c.db.close();}
});

test('1+1 keeps the gift away in the direct order and the captain sale too, and an order without offers takes it',async()=>{
 const c=await shop('bkblockall');
 try{
  const t=await c.saveOffer(basket({min_total:300}));
  const b=await c.saveOffer({title:'1+1 ماء الورد',kind:'bundle',scope:'products',product_ids:[ROSE],buy_qty:1,get_qty:1,starts_at:iso(-day),active:true});
  const plain=await c.quote([{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  assert.deepEqual([brief(plain),plain.basket.blocked,plain.basket.dropped],[[[ROSE,3,110,0,'paid'],[ROSE,3,0,0,'free']],[{id:b.id,title:'1+1 ماء الورد'}],true]);
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:2},{product_id:OIL,qty:2},{basket_gift:OIL}])]);
  assert.deepEqual([direct.items.map(i=>[i.product_id,i.qty,i.offer?.role??null]),direct.basket.blocked.map(o=>o.title),direct.basket.chosen],
   [[[ROSE,2,'paid'],[OIL,2,null],[ROSE,2,'free']],['1+1 ماء الورد'],null]);
  const oil=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:OIL,qty:6},{basket_gift:OIL}])]);
  assert.deepEqual([oil.items.map(i=>[i.product_id,i.qty,Number(i.unit_price),i.offer?.role]),oil.basket.chosen],[[[OIL,6,50,'basket'],[OIL,1,0,'free']],OIL]);
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(651),JSON.stringify([{product_id:ROSE,qty:2,profit:0},{product_id:OIL,qty:4,profit:0},{basket_gift:OIL}])]);
  assert.deepEqual([sale.basket.chosen,sale.basket.dropped,sale.basket.blocked.map(o=>o.title)],[null,true,['1+1 ماء الورد']]);
  assert.deepEqual((await c.lines(sale.order_id)).map(l=>[l.product_id,l.qty,l.role]),[[ROSE,2,'paid'],[OIL,4,null],[ROSE,2,'free']],'the sale keeps its 1+1');
  const own=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(652),JSON.stringify([{product_id:OIL,qty:6,profit:0},{basket_gift:OIL}])]);
  assert.deepEqual([own.basket.reached.id,own.basket.chosen,(await c.lines(own.order_id)).map(l=>l.role)],[t.id,OIL,['basket','free']]);
 }finally{await c.db.close();}
});

test('a product with an offer keeps the gift away even when its offer does not apply: below its condition or its group',async()=>{
 const c=await shop('bkproduct');
 try{
  const t=await c.saveOffer(basket({min_total:300}));
  const b=await c.saveOffer({title:'2+1 الزيت',kind:'bundle',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,starts_at:iso(-day),active:true});
  const one=await c.quote([{product_id:ROSE,qty:4,profit:0},{product_id:OIL,qty:1,profit:0},{basket_gift:OIL}]);
  assert.deepEqual([brief(one),one.basket.blocked,one.basket.gifts,one.basket.chosen],
   [[[ROSE,4,110,0,null],[OIL,1,55,0,null]],[{id:b.id,title:'2+1 الزيت'}],[],null],'one oil is below the 2+1, and the oil still has the offer');
  const sale=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(661),JSON.stringify([{product_id:ROSE,qty:4,profit:0},{product_id:OIL,qty:1,profit:0},{basket_gift:OIL}])]);
  assert.deepEqual([sale.basket.chosen,sale.basket.dropped,sale.basket.blocked.map(o=>o.title)],[null,true,['2+1 الزيت']],'the captain sale too');
  const direct=await c.call('admin','select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:ROSE,qty:4},{product_id:OIL,qty:1}])]);
  assert.deepEqual(direct.basket.blocked.map(o=>o.title),['2+1 الزيت'],'and the administration\'s order');
  const roses=await c.quote([{product_id:ROSE,qty:4,profit:0}]);
  assert.deepEqual([roses.basket.blocked,roses.basket.reached.id],[[],t.id],'without the oil the gift is offered');
  const m=await c.saveOffer({title:'الثالثة بنصف السعر',kind:'multibuy',scope:'products',product_ids:[ROSE],buy_qty:2,get_qty:1,discount_value:50,starts_at:iso(-day),active:true});
  const pair=await c.quote([{product_id:ROSE,qty:4,profit:0}]);
  assert.deepEqual([pair.basket.blocked,pair.basket.gifts],[[{id:m.id,title:'الثالثة بنصف السعر'}],[]],'four roses take a half piece: an offer');
  const two=await c.quote([{product_id:ROSE,qty:2,profit:0},{product_id:OIL,qty:2,profit:0}]);
  assert.deepEqual(two.basket.blocked.map(o=>o.title),['الثالثة بنصف السعر','2+1 الزيت'],'two roses are below their group, and the rose still has the offer');
 }finally{await c.db.close();}
});

test('availability | a stopped or missing basket gift cannot create a hidden shortage',async()=>{
 const c=await shop('bstgate');
 try{
  await c.saveOffer(basket({title:'هدية 300',min_total:300}));
  const send=()=>c.place('Mira',id(322),[{product_id:ROSE,qty:3,profit:2},{basket_gift:OIL}]);
  await c.raw("insert into product_availability(product_id,mode,state) values($1,'manual','unavailable')",[OIL]);
  await assert.rejects(send(),e=>e.hint==='availability_benefit');
  await c.raw('delete from product_availability where product_id=$1',[OIL]);
  await c.raw('update stock set qty=0 where product_id=$1',[OIL]);
  await assert.rejects(send(),e=>e.hint==='availability_benefit');
  assert.equal(await c.count('select count(*) n from orders'),0);
  await c.raw('update stock set qty=1 where product_id=$1',[OIL]);
  assert.equal((await c.lines(await send())).length,2);
 }finally{await c.db.close()}
});

for(const buy of [1,2]) test('availability | '+buy+'+1 needs stock for the whole offer',async()=>{
 const c=await shop('avbundle'+buy);
 try{
  await c.saveOffer({title:buy+'+1 الزيت',kind:'bundle',scope:'products',product_ids:[OIL],buy_qty:buy,get_qty:1,starts_at:iso(-day),active:true});
  await c.raw('update stock set qty=$1 where product_id=$2',[buy,OIL]);
  const send=()=>c.place('Mira',id(833),[{product_id:OIL,qty:buy,profit:0}]);
  await assert.rejects(send(),e=>e.hint==='availability_benefit');
  await c.raw('update stock set qty=qty+1 where product_id=$1',[OIL]);
  await c.deliver(await send());
  assert.equal(await c.count('select sum(qty) n from stock where product_id=$1',[OIL]),0);
 }finally{await c.db.close()}
});
