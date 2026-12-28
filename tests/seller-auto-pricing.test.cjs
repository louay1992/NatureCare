// «استخدمي هذا القالب للمنتجات الجديدة» (owner's brief, 25 December 2026), on the real migration chain: a new product is
// priced once, with the app closed, by the template of each seller who turned it on. Nothing older is ever touched.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

const LIMITS=[1000,2000,3000,4000,5000], TEN=[10,9,8,7,6,5], TWELVE=[12,11,10,9,8,7];

async function sellers(t,prefix){
 const c=await company(prefix);
 t.after(()=>c.db.close());
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rima','0933000072',c.teams.A,'sup');
 c.desk=(who='m1')=>c.call(who,'select seller_pricing_desk()');
 c.lib=(p,who='m1')=>c.call(who,'select seller_pricing_template($1::jsonb)',[JSON.stringify(p)]);
 c.template=async(name,values,who='m1')=>{const tid=randomUUID();
  const d=await c.lib({action:'save',id:tid,name,limits:LIMITS,values},who);return d.templates.find(x=>x.id===tid);};
 c.auto=(p,who='m1')=>c.call(who,'select seller_auto_pricing_set($1::jsonb)',[JSON.stringify(p)]);
 c.on=async(x,who='m1',extra={})=>c.auto({active:true,template:{id:x.id,version:x.version},...extra},who);
 let n=500;
 // The console publishes a product as it does today; a new one gets its first publication then.
 c.publish=async(price,{cap=20,category}={})=>{
  const p=id(n++);
  await c.raw('insert into products(id,name,price,cost,marketer_points) values($1,$2,$3,1,0)',[p,'New '+n,price]);
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,50)',[id(3),p]);
  c.category??=(await c.raw('select category_id from products where id=$1',[id(1)]))[0].category_id;
  await c.as('admin');
  await c.save('product',p,{category_id:category??c.category,profit_cap:cap,published:true,description:'x',media:[]});
  return p;
 };
 // The minutes in which the console may still add its options pass, then the job runs as the scheduler calls it.
 c.minute=async()=>{await c.db.exec("reset role;select set_config('request.jwt.claims','',false)");await c.db.query('call naturecare_private.seller_auto_tick()');};
 c.later=async()=>{await c.minute();
  await c.raw("update naturecare_private.new_products set available_at=available_at-interval '11 minutes' where available_at is not null and finished_at is null");
  await c.raw("update naturecare_private.seller_auto_pricing set activated_at=activated_at-interval '11 minutes'");
  await c.raw("update naturecare_private.seller_auto_plans set from_at=from_at-interval '11 minutes'");
  await c.minute();};
 c.price=async(p,who='m1')=>(await c.desk(who)).prefs[p]?.[0];
 return c;
}

test('off for everyone at first; a new product stays without a price',async t=>{
 const c=await sellers(t,'aua');
 assert.equal((await c.desk()).auto.active,false);
 const p=await c.publish(200);await c.later();
 assert.equal(await c.price(p),undefined);
});

test('a new product is priced for each seller who turned it on, by her own template, with the app closed',async t=>{
 const c=await sellers(t,'aub');
 await c.on(await c.template('عشرة',TEN));
 await c.on(await c.template('اثنا عشر',TWELVE,'sup'),'sup');
 const p=await c.publish(200);await c.later();
 // Lina pays 220 with her team's margin; her supervisor pays the administration's 200.
 assert.deepEqual([await c.price(p),await c.price(p,'sup'),await c.price(p,'m2')],[22,24,undefined]);
 const d=await c.desk();
 assert.deepEqual([d.auto.active,d.auto.template.name,d.auto.last.count,d.auto.issues],[true,'عشرة',1,[]]);
 assert.equal(d.undo,null,'it is no batch of hers to undo');
});

test('nothing that existed before is touched: old products, stock that returns, a new price, a hide and a show, a new option',async t=>{
 const c=await sellers(t,'auc');
 await c.raw('update stock set qty=0 where product_id=$1',[id(4)]);
 await c.on(await c.template('عشرة',TEN));
 await c.raw('update stock set qty=60 where product_id=$1',[id(4)]);
 await c.raw('update products set price=70 where id=$1',[id(4)]);
 await c.raw('update products set app_published=false where id=$1',[id(1)]);
 await c.raw('update products set app_published=true where id=$1',[id(1)]);
 await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[id(1),JSON.stringify({option_name:'اللون',options:[{id:id(1),value:'أحمر'},{value:'وردي'}]})]);
 await c.later();
 assert.deepEqual((await c.desk()).prefs,{});
});

test('the options the console adds with a new product are priced with it',async t=>{
 const c=await sellers(t,'aud');
 await c.on(await c.template('عشرة',TEN));
 const p=await c.publish(200);await c.minute();
 const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[p,JSON.stringify({option_name:'اللون',options:[{id:p,value:'أحمر'},{value:'وردي'}]})]);
 await c.later();
 assert.deepEqual([await c.price(p),await c.price(family.options[1].id)],[22,22]);
});

test('a price she set first stays, even zero, and running again writes nothing twice',async t=>{
 const c=await sellers(t,'aue');
 await c.on(await c.template('عشرة',TEN));
 const a=await c.publish(200), b=await c.publish(300);
 await c.call('m1','select marketer_save_profit($1,0)',[a]);
 await c.later();
 assert.deepEqual([await c.price(a),await c.price(b)],[0,33]);
 await c.call('m1','select marketer_save_profit($1,null)',[b]);
 await c.minute();await c.later();
 assert.equal(await c.price(b),undefined,'what she removed does not come back');
});

test('turned on after a product came out: that product is not new for her',async t=>{
 const c=await sellers(t,'auf');
 const p=await c.publish(200);await c.minute();
 await c.on(await c.template('عشرة',TEN));
 await c.later();
 assert.equal(await c.price(p),undefined);
});

test('without the scheduler too, a product that came out before she turned it on is not new for her',async t=>{
 const c=await sellers(t,'aum');
 const p=await c.publish(200);
 await c.raw("update naturecare_private.new_products set published_at=published_at-interval '1 day'");
 await c.on(await c.template('عشرة',TEN));
 await c.later();
 assert.deepEqual((await c.desk()).prefs,{},p);
});

test('an edited template prices only products that come after the edit',async t=>{
 const c=await sellers(t,'aug'), x=await c.template('عشرة',TEN);
 await c.on(x);
 const before=await c.publish(200);await c.minute();
 await c.lib({action:'save',id:x.id,name:'عشرة',limits:LIMITS,values:TWELVE,version:1});
 const after=await c.publish(200);
 await c.later();
 // Rates of 10% and 12% on 220.
 assert.deepEqual([await c.price(before),await c.price(after)],[22,26]);
 assert.equal((await c.desk()).auto.template.version,2);
});

test('switching asks which template it replaces; turning off or deleting stops what was not priced yet and keeps every price',async t=>{
 const c=await sellers(t,'auh'), x=await c.template('عشرة',TEN), y=await c.template('اثنا عشر',TWELVE);
 await c.on(x);
 const kept=await c.publish(200);await c.later();
 const asked=await c.on(y);
 assert.deepEqual([asked.status,asked.auto.template.id],['auto_replace',x.id]);
 const since=(await c.desk()).auto.activated_at;
 assert.equal((await c.on(x)).auto.activated_at,since,'turning on what is on changes nothing');
 const waiting=await c.publish(300);await c.minute();
 assert.equal((await c.on(y,'m1',{replace:x.id})).auto.template.id,y.id);
 await c.later();
 assert.deepEqual([await c.price(kept),await c.price(waiting)],[22,undefined]);
 assert.equal((await c.lib({action:'delete',id:y.id,version:1})).status,'auto_active');
 const gone=await c.lib({action:'delete',id:y.id,version:1,stop_auto:true});
 assert.deepEqual([gone.status,gone.auto.active,gone.auto.stopped,gone.prefs[kept][0]],['ok',false,'deleted',22]);
 const p=await c.publish(200);await c.later();
 assert.equal(await c.price(p),undefined);
});

test('a ceiling the rate does not fit is no guess: no price, a reason, and it clears once she prices it',async t=>{
 const c=await sellers(t,'aui');
 await c.on(await c.template('عشرة',TEN));
 await c.raw(`update naturecare_private.marketer_tier_versions set bands='[{"until":null,"rate":5}]' where revision=1`);
 const p=await c.publish(200,{cap:80});await c.later();
 let d=await c.desk();
 assert.deepEqual([d.prefs[p],d.auto.issues.map(i=>[i.product_id,i.reason]),d.auto.last],[undefined,[[p,'limit']],null]);
 await c.call('m1','select marketer_save_profit($1,3)',[p]);
 assert.deepEqual((await c.desk()).auto.issues,[]);
});

test('a price is never a permission to appear: her published store does not gain the product',async t=>{
 const c=await sellers(t,'auj');
 await c.call('m1','select marketer_save_profit($1,5)',[id(1)]);
 const {state}=await c.call('m1','select showcase_publish($1)',[(await c.call('m1','select showcase_open()')).draft_revision]);
 await c.on(await c.template('عشرة',TEN));
 const p=await c.publish(200);await c.later();
 assert.equal(await c.price(p),22);
 await c.db.exec('reset role;set role anon');
 const seen=(await c.db.query('select customer_store($1) r',[state.store.code])).rows[0].r;
 await c.db.exec('reset role');
 assert.deepEqual(seen.products.map(x=>x.id),[id(1)]);
});

test('without the scheduler, her own visit prices what is due for her alone',async t=>{
 const c=await sellers(t,'auk');
 await c.on(await c.template('عشرة',TEN));await c.on(await c.template('عشرة',TEN,'m2'),'m2');
 const p=await c.publish(200);
 // The company's first products came out long before.
 await c.raw("update naturecare_private.new_products set available_at=now()-interval '1 day',finished_at=now() where product_id<>$1",[p]);
 await c.raw("update naturecare_private.seller_auto_pricing set activated_at=activated_at-interval '1 hour'");
 await c.raw("update naturecare_private.seller_auto_plans set from_at=from_at-interval '1 hour'");
 await c.call('m1','select seller_auto_run()');
 await c.raw("update naturecare_private.new_products set available_at=available_at-interval '11 minutes'");
 assert.equal((await c.desk()).auto.pending,1);
 const d=await c.call('m1','select seller_auto_run()');
 assert.deepEqual([d.prefs[p][0],d.auto.pending,await c.price(p,'m2')],[22,0,undefined]);
 await c.minute();
 assert.equal(await c.price(p,'m2'),22,'the job goes on where the visit stopped');
});

test('nothing is lost while the server is closed for maintenance: the product waits and is priced after it',async t=>{
 const c=await sellers(t,'aun');
 await c.on(await c.template('عشرة',TEN));
 const p=await c.publish(200);
 await c.raw('update owner_private.runtime_state set maintenance=true');await c.later();
 await c.raw('update owner_private.runtime_state set maintenance=false');
 assert.equal(await c.price(p),undefined);
 await c.minute();
 assert.equal(await c.price(p),22);
});

test('a category that is deleted stops the pricing it was chosen for; it never widens to every product',async t=>{
 const c=await sellers(t,'auq'), only=id(990);
 await c.raw("insert into product_categories(id,name,active) values($1,'موسمي',true)",[only]);
 await c.on(await c.template('عشرة',TEN),'m1',{scope:only});
 await c.raw('delete from product_categories where id=$1',[only]);
 const p=await c.publish(200);await c.later();
 const {auto}=await c.desk();
 assert.deepEqual([await c.price(p),auto.active,auto.stopped],[undefined,false,'scope']);
});

test('after a restore, which ends the older sessions, the job still prices with the app closed',async t=>{
 const c=await sellers(t,'auo');
 await c.on(await c.template('عشرة',TEN));
 const p=await c.publish(200);
 await c.raw('update owner_private.runtime_state set session_cutoff=now()');await c.later();
 await c.raw('update owner_private.runtime_state set session_cutoff=null');
 assert.equal(await c.price(p),22);
});

test('saving the template in use over another one keeps the pricing on, with the template that stays',async t=>{
 const c=await sellers(t,'aur'), x=await c.template('عشرة',TEN), y=await c.template('أخرى',[5,5,5,5,5,5]);
 await c.on(x);
 const d=await c.lib({action:'save',id:x.id,version:1,name:'أخرى',limits:LIMITS,values:TWELVE,replace:y.id});
 assert.deepEqual([d.status,d.auto.active,d.auto.template?.id],['ok',true,y.id]);
 const p=await c.publish(200);await c.later();
 assert.equal(await c.price(p),26);
});

test('a teammate whose account is stopped does not stop the others',async t=>{
 const c=await sellers(t,'aup');
 await c.on(await c.template('عشرة',TEN));await c.on(await c.template('عشرة',TEN,'m2'),'m2');
 const p=await c.publish(200);
 // The first of the team by its id was the one the catalogue is read as.
 const [first,other]=c.members.m1<c.members.m2?['m1','m2']:['m2','m1'];
 await c.raw('update marketers set active=false where id=(select marketer_id from marketer_memberships where id=$1)',[c.members[first]]);
 await c.later();
 assert.equal(await c.price(p,other),22);
 assert.equal(await c.count('select count(*) n from naturecare_private.marketer_saved_profits where membership_id=$1',[c.members[first]]),0);
});

test('a seller who is stopped gets nothing, and one failing team does not hold the others',async t=>{
 const c=await sellers(t,'aul');
 await c.on(await c.template('عشرة',TEN));await c.on(await c.template('عشرة',TEN,'m2'),'m2');await c.on(await c.template('عشرة',TEN,'sup'),'sup');
 await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.m2]);
 const p=await c.publish(200);await c.later();
 assert.deepEqual([await c.price(p),await c.price(p,'sup')],[22,20]);
 assert.equal(await c.count('select count(*) n from naturecare_private.marketer_saved_profits where membership_id=$1',[c.members.m2]),0);
 assert.equal(await c.count('select count(*) n from naturecare_private.new_products where finished_at is null'),0);
 for(const q of ['select * from naturecare_private.seller_auto_pricing','call naturecare_private.seller_auto_tick()'])await assert.rejects(c.call('m1',q),/permission denied/);
});
