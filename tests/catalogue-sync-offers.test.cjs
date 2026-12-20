// T7 of the change-only catalogue (catalogue-delta spec §6.3, §6.4, §14 and the owner's corrections §20.1–§20.3),
// part 3: offers, campaigns, limited offers, stock and the night. Every step is followed by one sync per viewer; the
// assembled catalogue must equal a fresh full read. Offers of every kind and scope patch only their covered cards; a
// store-wide offer (written or reaching its window by the clock) patches every card with zero full cards; a limited
// offer's sale travels in the `remaining` lane, and when it runs out or is revived its covered cards are patched at
// the very next sync (§20.3); an option selling out travels in the `stock` lane; the night's ranks are patches.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sleep}=require('./support/catalogue-sync-client.cjs');
const {P,D,id}=require('./support/catalogue-delta-fixture.cjs');

const total=(stats,key)=>Object.values(stats).reduce((n,s)=>n+s[key],0);
const O=n=>id(500+n);

test('catalogue sync | offers, campaigns, limited offers, stock and the night',async t=>{
 const {c,check,states}=await syncFixture(t);
 await check('first download');
 const step=async(label,write)=>{await write();return check(label);};
 const offer=async row=>{
  const cols=Object.keys(row);
  await c.raw(`insert into product_offers(${cols.join(',')}) select ${cols.map(k=>`r.${k}`).join(',')}
   from jsonb_populate_record(null::product_offers,$1::jsonb) r`,[JSON.stringify({active:true,channels:['customer','personal'],
   starts_at:new Date(Date.now()-3600e3).toISOString(),position:5,...row})]);
 };
 const sale=async(n,qty,status='new')=>{
  await c.raw(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total)
   values($1,'Client '||$3,'0933000000',$2,0,0,0)`,[D(800+n),status,n]);
  await c.raw(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer)
   values($1,$2,$3,1,1,0,jsonb_build_object('id',$4::text,'role','discounted'))`,[D(800+n),P(1),qty,O(1)]);
 };

 await t.test('a new offer of every kind and scope patches only its cards',async()=>{
  const kinds=[
   {title:'Spray -10%',kind:'discount',scope:'products',product_ids:[P(14)],discount_type:'percent',discount_value:10},
   {title:'Care 3+1',kind:'bundle',scope:'category',category_id:c.care,buy_qty:3,get_qty:1},
   {title:'Morning delivery',kind:'delivery',scope:'collection',collection_id:id(61),free_delivery:true,channels:['customer']},
   {title:'Lotion gift',kind:'gift',scope:'products',product_ids:[P(15)],buy_qty:1,get_qty:1,gift_product_id:P(44)},
   {title:'Balm half',kind:'multibuy',scope:'products',product_ids:[P(12)],buy_qty:1,get_qty:1,discount_type:'percent',discount_value:50,channels:['customer']},
   {title:'Mist of the day',kind:'discount',scope:'products',product_ids:[P(9)],discount_type:'percent',discount_value:15,style:'daily',queue_position:2},
  ];
  for(const row of kinds){
   const s=await step(row.title,()=>offer(row));
   assert.equal(total(s,'cards'),0,`${row.title}: no full card`);
  }
  const s=await step('basket tier',()=>offer({title:'Basket -7%',kind:'basket',scope:'all',min_total:150,discount_type:'percent',discount_value:7}));
  assert.equal(total(s,'cards')+total(s,'patches'),0,'a basket tier is top-level only');
 });

 await t.test('a store-wide offer, written and ending by the clock: every card patched, no full card',async()=>{
  let s=await step('store-wide',()=>offer({id:D(510),title:'All -4%',kind:'discount',scope:'all',discount_type:'percent',discount_value:4,channels:['customer']}));
  assert.equal(total(s,'cards'),0);assert.equal(total(s,'repairCards'),0);
  for(const v of Object.keys(s))assert.ok(s[v].patches>=states[v].order.length*0.9,`${v}: ${s[v].patches} patches`);
  // Late enough that every viewer's next sync still sees the offer live.
  const end=Date.now()+12000;
  await step('ends soon',()=>c.raw('update product_offers set ends_at=$2 where id=$1',[D(510),new Date(end).toISOString()]));
  await sleep(Math.max(0,end-Date.now())+500);
  s=await check('ended by the clock');
  assert.equal(total(s,'cards'),0,'the end by the clock sends patches only');
  // The team's previous wide patch (the edit above) is the base: only the fields the end changed travel, and a card
  // the offer never changed for this viewer (a customer-only discount on a seller card) is not sent at all.
  const OFFER=new Set(['price','regular_price','max_profit','offer','free_offer','deal_offer','delivery_offer','marketer_points','point_campaigns',
   'complements','alternatives','fresh','fresh_rank']);
  for(const v of Object.keys(s)){
   const f=s[v].answers.flatMap(a=>(a.patches||[]).flatMap(b=>b.f));
   assert.deepEqual(f.filter(x=>!OFFER.has(x)),[],`${v}: offer fields only`);
   assert.equal(f.includes('complements')||f.includes('alternatives'),false,`${v}: no relation list`);
   t.diagnostic(`${v}: end by the clock, ${s[v].patches} rows, ${s[v].bytes} bytes`);
  }
 });

 await t.test('an offer and a campaign starting and ending by the clock',async()=>{
  await step('offer later',()=>offer({title:'Towel soon',kind:'discount',scope:'products',product_ids:[P(20)],discount_type:'amount',discount_value:3,
   starts_at:new Date(Date.now()+2000).toISOString()}));
  await step('campaign later',()=>c.raw(`insert into marketer_point_campaigns(title,product_id,team_id,extra_points,starts_at,ends_at,active)
   values('Pad hour',$1,null,6,now()+interval '2 seconds',now()+interval '4 seconds',true)`,[P(21)]));
  await sleep(2500);
  let s=await check('started by the clock');
  assert.equal(total(s,'cards'),0);
  for(const v of Object.keys(s))assert.ok(s[v].patches>=1,v);
  await sleep(2000);
  s=await check('campaign ended by the clock');
  assert.equal(total(s,'cards'),0);
 });

 await t.test('a limited offer: a sale is a lane, running out and reviving patch its cards at once',async()=>{
  const left=Number(await c.one('select total_limit-naturecare_private.offer_used(id) from product_offers where id=$1',[O(1)]));
  assert.ok(left>=2,`${left} left`);
  let s=await step('sale',()=>sale(1,1));
  assert.equal(total(s,'cards')+total(s,'patches'),0,'a sale is the remaining lane only');
  assert.equal(s.A1.answers[0].remaining[O(1)],left-1);
  s=await step('sold out',()=>sale(2,left-1));
  assert.equal(total(s,'cards'),0);
  for(const v of Object.keys(s))assert.ok(s[v].patches>=2,`${v}: the covered cards lose the offer`);
  assert.equal(states.A1.byKey.get('s:'+P(1)).offer?.id===O(1),false);
  s=await step('cancelled',()=>c.raw("update orders set status='cancelled' where id=$1",[D(802)]));
  assert.equal(total(s,'cards'),0);
  for(const v of Object.keys(s))assert.ok(s[v].patches>=2,`${v}: the covered cards get the offer back`);
 });

 await t.test('an option sells out and is restocked: the stock lane',async()=>{
  let s=await step('sold out',()=>c.raw('update stock set qty=0 where product_id=$1',[c.options[1]]));
  assert.equal(total(s,'cards')+total(s,'patches'),0);
  assert.equal(s.A1.answers[0].stock[c.options[1]],false);
  s=await step('restocked',()=>c.raw('update stock set qty=9 where product_id=$1',[c.options[1]]));
  assert.equal(total(s,'cards')+total(s,'patches'),0);
 });

 await t.test('the night: new ranks are patches',async()=>{
  const s=await step('night',async()=>{
   await c.raw(`insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at,items_total,total,list_total)
    values($1,'Night client','0933000000','delivered',now()-interval '1 day',now()-interval '1 day',0,0,0)`,[D(850)]);
   await c.raw('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,90,1,1,0)',[D(850),P(19)]);
   await c.raw('select naturecare_private.refresh_catalogue_ranks()');
  });
  assert.equal(total(s,'cards'),0);
  assert.equal(states.A1.byKey.get('s:'+P(19)).popular_rank,1);
 });
});
