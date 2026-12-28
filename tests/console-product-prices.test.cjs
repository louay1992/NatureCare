// The prices of several products in one table (20261231035600_product_prices.sql): what the pricing tab of a product saves,
// for up to 100 products, reviewed before it is written.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {orderWorld,states}=require('./support/console-order-world.cjs');
const {id}=require('./support/console-people.cjs');

test('the prices of several products are reviewed, then saved in one step',async t=>{
 const {db,raw,call}=await orderWorld();t.after(()=>db.close());
 await db.exec(`set session_replication_role=replica;
  insert into settings(key,value) values('usd_exchange_rate','100') on conflict(key) do update set value='100';
  insert into product_categories(id,name) values('${id(300)}','العناية');
  insert into products(id,name,price,price_usd,cost,cost_usd,manual_prices,marketer_profit_cap,app_published,category_id,max_order_qty,family_id,family_name,option_name,option_value,pack_of,pack_size) values
   ('${id(301)}','كريم اليدين',100,null,40,null,true,50,true,'${id(300)}',5,null,null,null,null,null,null),
   ('${id(302)}','سيروم الورد',1000,10,400,4,false,50,true,'${id(300)}',5,null,null,null,null,null,null),
   ('${id(303)}','أحمر شفاه · أحمر',60,null,20,null,true,50,true,'${id(300)}',5,null,'أحمر شفاه','اللون','أحمر',null,null),
   ('${id(304)}','أحمر شفاه · وردي',60,null,20,null,true,50,true,'${id(300)}',5,'${id(303)}','أحمر شفاه','اللون','وردي',null,null),
   ('${id(305)}','علبة أقنعة',90,null,40,null,true,50,true,'${id(300)}',5,null,null,null,null,null,null),
   ('${id(306)}','ظرف قناع',10,null,4,null,true,50,true,'${id(300)}',5,null,null,null,null,'${id(305)}',10);
  set session_replication_role=origin;`);
 const FIELDS=['price','price_usd','cost','cost_usd','fx','profit_cap'];
 const now=async n=>{
  const p=(await raw('select price,price_usd,cost,cost_usd,not manual_prices fx,marketer_profit_cap profit_cap from products where id=$1',[id(n)]))[0];
  return Object.fromEntries(FIELDS.map(k=>[k,typeof p[k]==='boolean'||p[k]==null?p[k]:Number(p[k])]));
 };
 // What the screen sends: the prices as it read them, and those that were typed.
 const item=async(n,set)=>({id:id(n),was:await now(n),set});
 const send=(items,args={},who='catalogue')=>call(who,'admin_product_prices_save',{p_items:JSON.stringify(items),...args});
 const save=(items,args={},who)=>send(items,{p_request:randomUUID(),p_preview:false,...args},who);
 const changes=r=>Object.fromEntries(r.changes.map(c=>[c.field,[c.old,c.new].map(v=>v==null?null:Number(v))]));
 const writes=async()=>(await raw("select count(*)::int n from commerce_audit_log where entity_kind='products'"))[0].n;

 await t.test('the review says what would change, and writes nothing',async()=>{
  const before=[await now(301),await now(302),await writes()];
  const answer=await send([await item(301,{price:120,cost:50}),await item(302,{price_usd:12})]);
  assert.deepEqual([answer.preview,answer.ready,answer.already,answer.refused],[true,2,0,0]);assert.deepEqual(states(answer),['ready','ready']);
  assert.deepEqual(changes(answer.results[0]),{price:[100,120],cost:[40,50]});
  assert.deepEqual([answer.results[0].name,Number(answer.results[0].margin_old),Number(answer.results[0].margin_new)],['كريم اليدين',60,70]);
  // The price in pounds follows the dollar, and the review shows it.
  assert.deepEqual(changes(answer.results[1]),{price:[1000,1200],price_usd:[10,12]});assert.equal(Number(answer.rate),100);
  assert.deepEqual([await now(301),await now(302),await writes()],before);
 });

 await t.test('the save writes what the review said, once, and in the history of each product',async()=>{
  const args={p_request:randomUUID()},items=[await item(302,{price_usd:12}),await item(301,{price:120,cost:50})],written=await writes();
  const review=await send(items),answer=await save(items,args);
  assert.deepEqual([answer.preview,answer.done,answer.already,answer.refused],[false,2,0,0]);
  assert.deepEqual(answer.results.map(r=>[r.id,r.state,r.changes]),review.results.map(r=>[r.id,'done',r.changes]));
  assert.deepEqual([(await now(301)).price,(await now(301)).cost,(await now(302)).price],[120,50,1200]);
  assert.equal(await writes(),written+2);
  assert.deepEqual(await save(items,args),answer);
  assert.equal(await writes(),written+2);
  await assert.rejects(save([items[0]],args),/معرف العملية استُخدم لبيانات مختلفة/);
  // The same prices sent as a new step: nothing is left to change.
  const again=await save(items);
  assert.deepEqual([states(again),again.already],[['already','already'],2]);assert.equal(await writes(),written+2);
 });

 await t.test('a price somebody else changed is not overwritten, and does not stop the others',async()=>{
  const stale=await item(301,{price:130}),other=await item(305,{price:95});
  await raw('update products set price=125 where id=$1',[id(301)]);
  const answer=await save([stale,other]);
  assert.deepEqual(answer.results.map(r=>[r.state,r.reason]),[['refused','تغيّر سعر المنتج بعد فتح الجدول؛ يلزم تحديثه قبل الحفظ'],['done',null]]);
  assert.equal(Number(answer.results[0].current.price),125);assert.equal((await now(301)).price,125);assert.equal((await now(305)).price,95);
  // The rate moved: the price in pounds is not the one that was on screen.
  const automatic=await item(302,{cost:450});
  await call('full','set_usd_exchange_rate',{p_rate:110});
  assert.deepEqual(states(await save([automatic])),['refused']);assert.equal((await now(302)).cost,400);
 });

 await t.test('the rules are those of the product’s own save',async()=>{
  const single=async(n,set)=>{
   const p=(await raw('select * from products where id=$1',[id(n)]))[0],v={...(await now(n)),...set};
   return call('catalogue','commerce_save_product',{p_id:id(n),p_create:false,p_data:JSON.stringify({name:p.name,category_id:p.category_id,sales_unit:p.sales_unit,max_order_qty:p.max_order_qty,
    marketer_points:0,supervisor_points:0,published:p.app_published,media:[],...v})}).then(()=>null,e=>e.message);
  };
  const cases=[[301,{price:null},'راجع أسعار المنتج وتكلفته'],[301,{cost:null},'راجع أسعار المنتج وتكلفته'],[301,{price:-1},'راجع أسعار المنتج وتكلفته'],
   [301,{price:10000000000},'راجع أسعار المنتج وتكلفته'],[301,{cost_usd:-2},'راجع أسعار المنتج وتكلفته'],[302,{price_usd:null},'يلزم سعر الدولار وسعر الصرف للتسعير الآلي'],
   [301,{fx:true},'يلزم سعر الدولار وسعر الصرف للتسعير الآلي'],[301,{profit_cap:1001},'سقف إضافة المسوّقة من 0 إلى 1000٪'],
   [301,{profit_cap:null},'للنشر: منتج وصنف فعالان وسقف ربح وحدود مشرفة محددة']];
  for(const [n,set,reason] of cases){
   const before=await now(n),bad={...set,...(n===301&&!('cost' in set)?{cost:41}:{})};
   assert.ok(await single(n,set),JSON.stringify(set));
   for(const answer of [await send([await item(n,bad)]),await save([await item(n,bad)])])
    assert.deepEqual(answer.results.map(r=>[r.state,r.reason,r.changes]),[['refused',reason,[]]],JSON.stringify(set));
   assert.deepEqual(await now(n),before,'never half a product');
  }
  // And what the one accepts, the other writes the same way.
  for(const [n,set] of [[301,{price:111.115,cost:44.5}],[302,{price_usd:9.99,cost_usd:3.5}],[302,{fx:false}],[302,{price:777}],[302,{fx:true}],[301,{profit_cap:35.5}]]){
   const before=await now(n);
   assert.equal(await single(n,set),null);const want=await now(n);
   await raw('update products set price=$2,price_usd=$3,cost=$4,cost_usd=$5,manual_prices=not $6,marketer_profit_cap=$7 where id=$1',[id(n),...FIELDS.map(k=>before[k])]);
   assert.deepEqual(states(await save([await item(n,set)])),['done']);assert.deepEqual(await now(n),want,JSON.stringify(set));
  }
 });

 await t.test('an automatic price is changed in dollars, or taken off the rate',async()=>{
  assert.deepEqual((await save([await item(302,{price:900})])).results.map(r=>r.reason),['سعر الليرة يُحسب آليًا من سعر الدولار؛ يلزم تعديل سعر الدولار أو إيقاف الحساب الآلي']);
  assert.deepEqual(states(await save([await item(302,{price:900,fx:false})])),['done']);
  assert.deepEqual([(await now(302)).price,(await now(302)).fx],[900,false]);
  const back=await save([await item(302,{fx:true})]);
  assert.deepEqual(changes(back.results[0]).price,[900,(await now(302)).price]);
 });

 await t.test('a product without a dollar price is not automatic, whatever its old mark says',async()=>{
  await raw('update products set manual_prices=false,price_usd=null where id=$1',[id(305)]);
  const answer=await save([{id:id(305),was:{price:(await now(305)).price,fx:false},set:{price:96}}]);
  assert.deepEqual(answer.results.map(r=>[r.state,r.reason,r.current.fx,changes(r)]),[['done',null,false,{price:[95,96]}]]);
  await raw('update products set price=95 where id=$1',[id(305)]);
 });

 await t.test('the options of a product have one price: its own; a box and its sachets have two',async()=>{
  const answer=await save([await item(304,{price:70}),await item(303,{price:65}),await item(306,{price:11})]);
  assert.deepEqual(answer.results.map(r=>[r.state,r.reason,r.main_id,r.options]),[['refused','السعر واحد لكل خيارات المنتج؛ يُعدَّل من المنتج الأساسي',id(303),0],['done',null,null,2],['done',null,null,0]]);
  assert.deepEqual([(await now(303)).price,(await now(304)).price,(await now(306)).price,(await now(305)).price],[65,65,11,95]);
 });

 await t.test('what the new price does to an offer, to the company’s margin and to a team’s fixed profit is said in the review',async()=>{
  await raw('update products set price=100,cost=60 where id=$1',[id(301)]);
  const offer=(await raw(`insert into product_offers(title,kind,scope,product_ids,discount_type,discount_value,active,starts_at,channels) values('عرض الأسبوع','discount','products',$1,'amount',30,true,now()-interval '1 day','{customer}') returning id`,[[id(301)]]))[0].id;
  await db.exec(`insert into naturecare_private.supervisor_pricing_products(team_id,product_id,mode,amount,rate) values('${id(31)}','${id(301)}','amount',10,10);
   select naturecare_private.supervisor_reprice_pins('${id(31)}','${id(301)}');`);
  const look=async set=>{const r=(await send([await item(301,set)])).results[0];return [r.offer&&[r.offer.title,Number(r.offer.old),r.offer.new==null?null:Number(r.offer.new)],r.below_cost,r.teams_stopped];};
  assert.deepEqual(await look({price:120}),[['عرض الأسبوع',70,90],false,0]);
  assert.deepEqual(await look({price:80}),[['عرض الأسبوع',70,50],true,0]);
  assert.deepEqual(await look({price:30}),[['عرض الأسبوع',70,null],true,1]);
  // A warning is not a refusal: the product's own save asks no question either.
  assert.deepEqual(states(await save([await item(301,{price:30})])),['done']);
  assert.deepEqual((await raw('select pin_blocked from team_product_margins where team_id=$1 and product_id=$2',[id(31),id(301)])).map(m=>m.pin_blocked),[true]);
  await raw('delete from product_offers where id=$1',[offer]);
 });

 await t.test('for the accounts that write the catalogue, with a list that makes sense',async()=>{
  const one=await item(301,{price:31});
  for(const who of ['ordersWrite','followupsWrite','captain','marketer','supervisor'])await assert.rejects(send([one],{},who),/غير مسموح|permission denied/);
  assert.equal((await send([one],{},'full')).ready,1);
  await assert.rejects(send([]),/لم يُحدَّد أي منتج/);
  await assert.rejects(send(Array.from({length:101},(_,i)=>({...one,id:id(500+i)}))),/الحد 100 منتج في المرة الواحدة/);
  await assert.rejects(send([one,one]),/تكرّر منتج في القائمة/);
  await assert.rejects(send([one],{p_preview:false}),/معرف العملية مطلوب/);
  for(const bad of [{...one,id:'x'},{id:one.id,set:{price:1}},{...one,set:{name:1}},{...one,was:{cost:1}},{...one,set:{price:[1]}},7])
   await assert.rejects(send([bad]),/قائمة الأسعار غير صالحة/,JSON.stringify(bad));
  assert.deepEqual((await send([{...one,id:id(999)}])).results.map(r=>[r.state,r.reason]),[['refused','المنتج غير موجود']]);
 });
});
