// The console's cost report of offers and gifts (docs/offers-variants-plan.ar.md, phase 7; admin_offer_report).
// The administration bears every offer: the discount it gives off its console price, and the pieces it gives away
// (1+1, a gift with a product, the basket gift), counted at their console price and at their cost. The report reads the
// order lines' own offer stamps, so an offer edited or ended later still reports what it gave. It counts net pieces
// (after the wallet returns), never a cancelled or returned order, and reads a period of order dates.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4),MUSK=id(7),CEDAR=id(8);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.raw(`insert into products(id,name,price,cost,marketer_points) values('${MUSK}','Musk',80,30,4),('${CEDAR}','Cedar',150,60,6)`);
 await c.raw(`insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${MUSK}',100),('${id(3)}','${CEDAR}',100)`);
 const category=(await c.raw('select category_id from products where id=$1',[ROSE]))[0].category_id;
 await c.as('admin');
 for(const p of [MUSK,CEDAR])await c.save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
 c.saveOffer=data=>c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({starts_at:iso(-day),active:true,...data})]);
 c.report=(p={},who='admin')=>c.call(who,'select admin_offer_report($1::jsonb)',[JSON.stringify(p)]);
 // What the offer lines of some orders sold, read straight from the lines: net pieces at the customer's unit price.
 c.sales=async orders=>Number((await c.raw("select coalesce(sum(unit_price*(qty-wallet_returned_qty)),0) n from order_items where order_id=any($1) and offer ? 'id' and offer->>'role'<>'free'",[orders]))[0].n);
 return c;
}
const pick=(r,keys)=>keys.map(k=>Number(r[k]));
const KEYS=['orders','sold_units','discount','free_units','free_value','free_cost'];

test('the report counts what each offer gave: the discount, and the free pieces at their console price and their cost',async()=>{
 const c=await shop('rpt');
 try{
  const d=await c.saveOffer({title:'خصم الزيت',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:10});
  const b=await c.saveOffer({title:'1+1 ماء الورد',kind:'bundle',scope:'products',product_ids:[ROSE],buy_qty:1,get_qty:1});
  const g=await c.saveOffer({title:'ورد مع المسك',kind:'gift',scope:'products',product_ids:[MUSK],buy_qty:2,get_qty:1,gift_product_id:ROSE});
  const k=await c.saveOffer({title:'هدية 300',kind:'basket',min_total:300,gift_product_id:OIL,get_qty:1});
  const o1=await c.place('Mira',id(501),[{product_id:OIL,qty:2,profit:0}]);
  const o2=await c.place('Mira',id(502),[{product_id:ROSE,qty:2,profit:0}]);
  const o3=await c.place('Mira',id(503),[{product_id:MUSK,qty:2,profit:0}]);
  const o4=await c.place('Mira',id(504),[{product_id:CEDAR,qty:2,profit:0},{basket_gift:OIL}]);
  // An order without an offer, a returned one and a cancelled one never reach the report.
  await c.place('Mira',id(505),[{product_id:CEDAR,qty:1,profit:0}]);
  const gone=await c.place('Mira',id(506),[{product_id:ROSE,qty:3,profit:0}]);
  const cancelled=await c.place('Mira',id(507),[{product_id:ROSE,qty:1,profit:0}]);
  await c.call('admin','select cancel_order($1,$2)',[cancelled,'ألغاه الزبون']);
  await c.deliver(gone);await c.giveBack(gone);
  await c.deliver(o1);await c.deliver(o4);
  // One discounted oil comes back on its own: the discount counts the piece the customer kept.
  const oil=(await c.raw("select id from order_items where order_id=$1",[o1]))[0];
  const ctx=await c.call('admin','select order_return_context($1)',[o1]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(508),o1,ctx.revision,JSON.stringify([{item_id:oil.id,qty:1}]),'مرتجع',true]);

  const r=await c.report();
  assert.deepEqual(pick(r.totals,KEYS),[4,7,5,4,350,140],'four orders, one discounted oil kept (5 off), four free pieces worth 350 that cost 140');
  assert.equal(Number(r.totals.sales),await c.sales([o1,o2,o3,o4]));
  const by=Object.fromEntries(r.offers.map(x=>[x.id,x]));
  assert.deepEqual(r.offers.map(x=>x.id).sort(),[d.id,b.id,g.id,k.id].sort(),'only the offers used in the period');
  assert.deepEqual(pick(by[d.id],KEYS),[1,1,5,0,0,0]);
  assert.deepEqual(pick(by[b.id],KEYS),[1,2,0,2,200,80],'two roses paid, two free: worth 200 at the console price, 80 at cost');
  assert.deepEqual(pick(by[g.id],KEYS),[1,2,0,1,100,40]);
  assert.deepEqual(pick(by[k.id],KEYS),[1,2,0,1,50,20],'the basket counts its cedar and gives its oil');
  assert.deepEqual([by[k.id].kind,by[k.id].title,by[d.id].kind,by[b.id].status],['basket','هدية 300','discount','active']);
  assert.deepEqual(r.offers.map(x=>x.id),[b.id,g.id,k.id,d.id],'the costliest offer first, at its console value');
  assert.deepEqual(r.kinds.map(x=>[x.kind,Number(x.offers),...pick(x,KEYS)]),[
   ['discount',1,1,1,5,0,0,0],['bundle',1,1,2,0,2,200,80],['gift',1,1,2,0,1,100,40],['basket',1,1,2,0,1,50,20]]);

  const done=await c.report({delivered_only:true});
  assert.deepEqual(pick(done.totals,KEYS),[2,3,5,1,50,20],'delivered orders only: the oil and the cedar');
  assert.deepEqual(done.offers.map(x=>x.id).sort(),[d.id,k.id].sort());
  assert.equal(done.delivered_only,true);

  const later=await c.report({from:iso(day)});
  assert.deepEqual([pick(later.totals,KEYS),later.offers,later.kinds],[[0,0,0,0,0,0],[],[]],'a period with no order reads empty');
  const earlier=await c.report({to:iso(-day)});
  assert.equal(earlier.offers.length,0);
  const now=await c.report({from:iso(-day),to:iso(day)});
  assert.equal(Number(now.totals.orders),4);
  assert.ok(now.from&&now.to);
 }finally{await c.db.close();}
});

test('the report is the administration\'s, and refuses a period that ends before it starts',async()=>{
 const c=await shop('rptx');
 try{
  await assert.rejects(c.report({},'Mira'),/غير مسموح/);
  await assert.rejects(c.report({from:iso(day),to:iso(-day)}),/بداية الفترة بعد نهايتها/);
  await assert.rejects(c.report({from:'yesterday-ish'}),/تاريخ غير صالح/);
  const r=await c.report();
  assert.deepEqual([pick(r.totals,[...KEYS,'sales']),r.offers,r.kinds,r.delivered_only],[[0,0,0,0,0,0,0],[],[],false]);
 }finally{await c.db.close();}
});
