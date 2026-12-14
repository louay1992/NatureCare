// Amount pins and rate pins share the existing sale engine. A blocked amount
// must stay recoverable but cannot fall back to a sale at the stored percent.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {priceDatabase}=require('./supervisor-price-plan-fixture.cjs');

test('protected prices | exact money, blocked sales, catalogue changes and recovery',async t=>{
 const db=await priceDatabase(t);
 const c=await company('pinpr',db,{availability:true});
 const {raw,call,teams}=c;
 const rose=id(1),oil=id(4),team=teams.A;
 let seq=42000;
 const key=()=>id(seq++);
 await c.marketer('Mira',key(),key(),'Mira','0900000401',team,'sup');
 await c.marketer('Sara',key(),key(),'Sara','0900000402',teams.B,'supB');
 const repriced=(p,price)=>raw('update products set price=$2 where id=$1',[p,price]);
 const book=()=>call('sup','select supervisor_pricing_book($1)',[team]);
 const find=(doc,p=rose)=>doc.products.find(x=>x.id===p);
 const row=async(p=rose)=>find(await book(),p);
 const pin=async(kind,id,locked,mode='amount')=>call('sup','select supervisor_pricing_preference($1,$2,$3)',
  [team,{kind,id,locked,mode},(await book()).revision]);
 const preview=async plan=>call('sup','select supervisor_price_plan($1,$2,$3)',[team,plan,(await book()).revision]);
 const apply=async plan=>call('sup','select supervisor_price_apply($1,$2,$3)',[team,plan,(await preview(plan)).revision]);
 const limits=async(min,max)=>{await c.as('admin');await c.save('limits',null,{min,max});};
 const add=async(name,price,category,visible=true)=>{
  const pid=key();
  await raw(`insert into products(id,name,price,cost,category_id,active,app_published,marketer_profit_cap)
    values($1,$2,$3,0,$4,true,$5,20)`,[pid,name,price,category,visible]);
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,80)',[id(3),pid]);
  return pid;
 };
 const family=options=>call('admin','select admin_save_product_options($1,$2)',[rose,{option_name:'اللون',options}]);
 const catalog=(who='Mira')=>call(who,'select commerce_catalog()');
 const one=p=>[{product_id:p,qty:1,profit:0}];
 const quote=(who,p)=>call(who,who==='sup'?'select supervisor_quote_sale($1,$2,$3)':'select commerce_quote_order($1,$2,$3)',
  [c.province,c.area,JSON.stringify(one(p))]);
 const adminPrice=async p=>(await quote('sup',p)).items[0].price;
 const teamPrice=async(p,who='Mira')=>(await quote(who,p)).items[0].price;
 const archived=o=>raw(`select to_jsonb(s) as invoice from order_price_snapshots s
    join order_items i on i.id=s.item_id where i.order_id=$1`,[o]);
 const blocked=async ids=>c.count('select count(*) n from team_product_margins where team_id=$1 and product_id=any($2::uuid[]) and pin_blocked',[team,ids]);
 await repriced(rose,600);
 const pink=(await family([{id:rose,value:'أحمر'},{value:'وردي'}])).options[1].id;
 await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,80)',[id(3),pink]);
 await raw('update commerce_settings set personal_orders_enabled=true where id');
 const care=(await row()).category_id;
 await c.as('admin');
 const skin=await c.save('category',null,{name:'Skin care'});
 const order=await c.place('Mira',key(),one(pink)),before=await archived(order);
 await apply({kind:'amount',product:rose,amount:50});
 await pin('product',rose,true);

 await t.test('a cash pin survives a new price, a stricter ceiling and a later relaxation without changing an old invoice',async()=>{
  await repriced(rose,900);
  let current=await row();
  assert.deepEqual([current.pin_mode,current.pinned_amount,current.before],['amount',50,950]);
  assert.deepEqual([await teamPrice(pink),await teamPrice(rose),await teamPrice(pink,'Sara'),await adminPrice(pink)],[950,950,990,900]);
  const fresh=await c.place('Mira',key(),one(pink));
  assert.equal((await archived(fresh))[0].invoice.supervisor_net_share,50);
  await limits(6,15);
  current=await row();
  assert.deepEqual([current.before,current.pinned_amount],[null,50]);
  assert.equal(await blocked([rose,pink]),2);
  await assert.rejects(quote('Mira',pink),/مراجعة|غير متاح/);
  await limits(5,15);
  assert.equal(await blocked([rose,pink]),0);
  assert.equal(await teamPrice(pink),950);
  await repriced(rose,900.25);
  assert.deepEqual([(await row()).before,(await row()).pinned_amount],[null,50]);
  await assert.rejects(quote('Mira',pink));
  assert.equal(await adminPrice(pink),900.25);
  await repriced(rose,400);
  assert.equal(await teamPrice(pink),450);
  await limits(5,12);
  await assert.rejects(quote('Mira',rose),/مراجعة|غير متاح/);
  await limits(5,15);
  assert.equal(await teamPrice(rose),450);
  await c.deliver(fresh);
  assert.equal((await archived(fresh))[0].invoice.supervisor_net_share,50);
  assert.deepEqual(await archived(order),before);
 });

 let purple;
 await t.test('a zero price or a required rate over 1000% never leaks into checkout, even through a newly added option',async()=>{
  for(const price of [0,1]){
   await repriced(rose,price);
   const item=await row();
   assert.deepEqual([item.before,item.pinned_amount,item.pin_mode],[null,50,'amount']);
   assert.ok(item.margin>=0&&item.margin<=1000);
   assert.equal(await blocked([rose,pink]),2);
   assert.equal(find(await catalog()),undefined);
   assert.equal(await adminPrice(rose),price);
   assert.equal(await teamPrice(rose,'Sara'),Math.round(price*1.1));
   await assert.rejects(quote('Mira',rose));
   await assert.rejects(quote('Mira',pink));
  }
  const expanded=await family([{id:rose,value:'أحمر'},{id:pink,value:'وردي'},{value:'بنفسجي'}]);
  purple=expanded.options.find(x=>x.id!==rose&&x.id!==pink).id;
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,80)',[id(3),purple]);
  assert.equal(await blocked([rose,pink,purple]),3);
  await assert.rejects(quote('Mira',purple));
  await assert.rejects(call('Mira','select personal_order_quote($1,$2,$3)',
   [team,c.area,JSON.stringify(one(purple))]),/مراجعة|غير متاح/);
  const old=await call('sup',"select supervisor_team_pricing($1,'catalog',null,null)",[team]);
  assert.equal(find(old).before,null);
  assert.equal(find(await call('sup','select commerce_team_console($1)',[team])),undefined);
  assert.equal(find(await call('Mira','select personal_order_context($1)',[team]),purple),undefined);
  assert.equal(find(await call('cap1','select captain_catalog($1)',[order]),purple),undefined);
  const alternatives=await call('Mira','select marketer_product_alternatives($1,$2,1)',[c.area,purple]);
  assert.deepEqual(alternatives.items,[]);
  const [terms]=await raw('select naturecare_private.order_product_terms(o,$2) p from orders o where o.id=$1',[order,purple]);
  assert.equal(terms.p,null);
  await assert.rejects(call('sup','select commerce_set_margins($1,$2,8)',[team,[purple]]),/تثبيت/);
  await assert.rejects(call('sup','select naturecare_private.supervisor_reprice_pins($1,$2)',[team,rose]),/permission denied/);
  await assert.rejects(call('sup','update team_product_margins set pin_blocked=false returning product_id'),/permission denied/);
  await assert.rejects(preview({kind:'amount',product:rose,amount:0.1}),/تثبيت/);
  await repriced(rose,600);
  assert.equal(await blocked([rose,pink,purple]),0);
  assert.equal(await teamPrice(purple),650);
 });

 await t.test('a release with no other pin inherits the normal rate when blocked and allows an explicit correction',async()=>{
  await repriced(rose,1);
  const released=find(await pin('product',rose,false));
  assert.deepEqual([released.before,released.pin_mode,released.custom],[1,null,false]);
  assert.equal(await blocked([rose,pink,purple]),0);
  await repriced(rose,100);
  await apply({kind:'amount',product:rose,amount:12});
  assert.equal(await teamPrice(purple),112);
  await repriced(rose,600);
  await apply({kind:'inherit',product:rose});
  assert.deepEqual(await archived(order),before);
 });

 await t.test('new publication and category transfer snapshot the current amount exactly once',async()=>{
  const aloe=await add('Aloe',200,skin);
  await pin('category',skin,true);
  const newcomer=await add('New',250,skin,false);
  await raw('update products set app_published=true where id=$1',[newcomer]);
  assert.equal((await row(newcomer)).pinned_amount,25);
  await repriced(newcomer,350);
  assert.equal(await teamPrice(newcomer),375);
  await raw('update products set category_id=$2 where id=$1',[newcomer,care]);
  assert.equal((await row(newcomer)).pin_mode,null);
  assert.equal(await c.count('select count(*) n from naturecare_private.supervisor_category_prices where product_id=$1',[newcomer]),0);
  await apply({kind:'amount',product:newcomer,amount:35});
  await raw('update products set category_id=$2 where id=$1',[newcomer,skin]);
  assert.equal((await row(newcomer)).pinned_amount,35);
  await raw('update products set app_published=false where id=$1',[newcomer]);
  await repriced(newcomer,400);
  await raw('update products set app_published=true where id=$1',[newcomer]);
  assert.equal(await teamPrice(newcomer),435);
  await repriced(aloe,1);
  assert.equal((await row(aloe)).before,null);
  await raw('update products set category_id=$2 where id=$1',[aloe,care]);
  assert.equal(await teamPrice(aloe),1);
  await pin('category',skin,false);
 });

 await t.test('a blocked item removes the entire bundle only for the affected team',async()=>{
  const serum=await add('Serum',100,skin);
  await pin('product',oil,true);
  await call('admin','select admin_save_offer(null,$1)',[{title:'باقة',kind:'combo',parts:[
   {product_id:oil,qty:1},{product_id:serum,qty:1}],bundle_price:120,
   starts_at:new Date(Date.now()-86400000).toISOString(),active:true}]);
  assert.equal((await catalog()).combos.length,1);
  await repriced(oil,200);
  assert.equal((await catalog()).combos.length,0);
  assert.equal((await catalog('Sara')).combos.length,1);
  assert.equal((await call('sup','select supervisor_storefront_catalog()')).combos.length,1);
  await assert.rejects(call('Mira','select commerce_quote_order($1,$2,$3)',
    [c.province,c.area,JSON.stringify([...one(oil),...one(serum)])]));
  await repriced(oil,50);
  assert.equal((await catalog()).combos.length,1);
  assert.deepEqual(await archived(order),before);
 });
});
