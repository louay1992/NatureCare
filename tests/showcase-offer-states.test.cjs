// Her own offers after they are published (owner's brief, 25 December 2026), on the real migration chain:
// - She pauses, resumes or deletes one at once, and nothing else of her draft is published with it.
// - A copy starts as a draft, beside the offer it came from.
// - An offer her profit no longer covers, or whose gift ran out, stops for new sales alone: its product keeps its price,
//   its setup stays, and she is told once. It returns when it holds again, unless she stopped it or it ended.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);
const day=86400000, iso=ms=>new Date(Date.now()+ms).toISOString();
const discount=(extra={})=>({id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:5,ends_at:null,...extra});
const gift=(extra={})=>({id:'rose-gift',kind:'gift',product_id:ROSE,buy_qty:3,gift_product_id:OIL,ends_at:null,...extra});

// Mira's published store: Rose 110 for her team and 20 profit, Oil 55 and 5.
async function store(t,prefix,offers){
 const c=await company(prefix);
 t.after(()=>c.db.close());
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.open=()=>c.call('Mira','select showcase_open()');
 c.draft=async change=>{const s=await c.open();return c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,...change(s.draft)}),s.draft_revision]);};
 c.publish=async()=>(await c.call('Mira','select showcase_publish($1)',[(await c.open()).draft_revision])).state;
 c.act=async(offer,action)=>c.call('Mira','select showcase_offer_action($1,$2,$3)',[offer,action,(await c.open()).draft_revision]);
 c.profit=(product,amount)=>c.call('Mira','select marketer_save_profit($1,$2)',[product,amount]);
 c.guest=async()=>{await c.db.exec('reset role;set role anon');
  try{return (await c.db.query('select customer_store($1) r',[c.code])).rows[0].r;}finally{await c.db.exec('reset role');}};
 c.offered=async()=>(await c.guest()).offers.map(o=>o.id);
 c.reason=async offer=>{const x=(await c.open()).published_offer_checks.find(o=>o.id===offer);return x?.reason??x?.status;};
 c.told=()=>c.raw("select title,body from naturecare_private.marketer_notices where member_id=$1 and title like 'توقّف عرضكِ%' order by id",[c.members.Mira]);
 await c.profit(ROSE,20);await c.profit(OIL,5);
 await c.draft(()=>({offers}));
 c.code=(await c.publish()).store.code;
 return c;
}

test('she stops an offer and resumes it at once, and her unfinished draft stays hers',async t=>{
 const c=await store(t,'osa',[discount()]);
 await c.draft(d=>({identity:{...d.identity,welcome:'ما زال مسودة'}}));
 await c.act('rose-off','pause');
 assert.deepEqual([await c.offered(),(await c.guest()).products.find(p=>p.id===ROSE).price],[[],130]);
 assert.equal(await c.reason('rose-off'),'paused');
 await c.act('rose-off','resume');
 assert.deepEqual(await c.offered(),['rose-off']);
 assert.ok(!JSON.stringify(await c.guest()).includes('ما زال مسودة'));
});

test('an offer she stopped does not come back with a price or a publish',async t=>{
 const c=await store(t,'osb',[discount()]);
 await c.act('rose-off','pause');
 await c.profit(ROSE,3);await c.profit(ROSE,21);
 await c.draft(d=>({identity:{...d.identity,welcome:'أهلاً'}}));await c.publish();
 assert.deepEqual(await c.offered(),[]);
 assert.deepEqual(await c.told(),[],'she stopped it herself: nothing to explain');
});

test('deleting an offer takes it off her store at once',async t=>{
 const c=await store(t,'osc',[discount()]);
 const state=await c.act('rose-off','delete');
 assert.deepEqual([state.draft.offers,await c.offered(),state.changes.count],[[],[],0]);
});

test('an offer that ended is not resumed without a new end',async t=>{
 const c=await store(t,'osd',[discount({ends_at:iso(day)})]);
 await c.raw(`update seller_showcases set draft=jsonb_set(draft,'{offers,0,ends_at}',to_jsonb($1::text)),published=jsonb_set(published,'{offers,0,ends_at}',to_jsonb($1::text))`,[iso(-day)]);
 assert.deepEqual(await c.offered(),[]);
 await assert.rejects(c.act('rose-off','resume'),/انتهى موعد هذا العرض/);
});

test('an action from a page that another device changed is refused',async t=>{
 const c=await store(t,'ose',[discount()]);
 const old=(await c.open()).draft_revision;
 await c.draft(d=>({identity:{...d.identity,welcome:'جهاز آخر'}}));
 await assert.rejects(c.call('Mira','select showcase_offer_action($1,$2,$3)',['rose-off','pause',old]),/جهاز آخر/);
 await assert.rejects(c.act('unknown','pause'),/لم يعد هذا العرض موجوداً/);
 await assert.rejects(c.act('rose-off','burn'),/راجعي الإجراء/);
});

test('a copy starts as a draft beside its original, and customers never see it',async t=>{
 const c=await store(t,'osf',[discount()]);
 const saved=await c.draft(d=>({offers:[...d.offers,discount({id:'copy',discount_value:7,draft:true})]}));
 assert.deepEqual(saved.offer_checks.map(o=>o.reason??o.status),['ok','draft']);
 assert.equal(saved.changes.count,0,'a draft offer is nothing to publish');
 await c.draft(d=>({identity:{...d.identity,welcome:'أهلاً'}}));await c.publish();
 assert.deepEqual(await c.offered(),['rose-off']);
});

test('a lower profit stops only the offer, once explained, and a price that covers it again brings it back',async t=>{
 const c=await store(t,'osg',[discount({discount_value:15})]);
 await c.profit(ROSE,10);
 const now=await c.guest();
 assert.deepEqual([now.offers,now.products.find(p=>p.id===ROSE).price],[[],120]);
 assert.equal(await c.reason('rose-off'),'too_deep');
 await c.profit(ROSE,9);await c.open();
 const told=await c.told();
 assert.equal(told.length,1,'told once');
 assert.match(told[0].body,/خفّفي الخصم من «عروضي»/);
 assert.equal((await c.open()).draft.offers[0].discount_value,15,'its setup stays');
 await c.profit(ROSE,20);
 assert.deepEqual(await c.offered(),['rose-off']);
 await c.profit(ROSE,10);
 assert.equal((await c.told()).length,2,'a new stop is a new word');
});

test('an offer that waits is no unpublished change, and publishing a new cover keeps it',async t=>{
 const c=await store(t,'osh',[discount({discount_value:15})]);
 await c.profit(ROSE,10);
 assert.equal((await c.open()).changes.count,0);
 await c.draft(d=>({identity:{...d.identity,cover:'rose'}}));await c.publish();
 await c.profit(ROSE,20);
 assert.deepEqual(await c.offered(),['rose-off']);
});

test('a gift equal to her profit is offered; when it runs out only the offer stops',async t=>{
 // Three roses leave her 60; the oil costs 55 for her team.
 const c=await store(t,'osi',[gift()]);
 assert.deepEqual(await c.offered(),['rose-gift']);
 await c.raw('update commerce_settings set availability_gate=true');
 await c.raw('update stock set qty=0 where product_id=$1',[OIL]);
 const now=await c.guest();
 assert.deepEqual([now.offers,now.products.find(p=>p.id===ROSE).price],[[],130]);
 assert.equal(await c.reason('rose-gift'),'gift_out');
 assert.match((await c.told())[0].body,/نفدت الهدية/);
});

test('a sachet is still a gift while its box can be opened, and runs out with it',async t=>{
 const c=await store(t,'osl',[gift()]);
 await c.raw("insert into products(id,name,price,cost,marketer_points) values($1,'Oil box',500,200,0)",[id(5)]);
 await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,2)',[id(3),id(5)]);
 await c.raw('update products set pack_of=$1,pack_size=10 where id=$2',[id(5),OIL]);
 await c.raw('update commerce_settings set availability_gate=true');
 await c.raw('update stock set qty=0 where product_id=$1',[OIL]);
 assert.deepEqual([await c.offered(),await c.reason('rose-gift')],[['rose-gift'],'ok']);
 await c.raw('update stock set qty=0 where product_id=$1',[id(5)]);
 assert.deepEqual([await c.offered(),await c.reason('rose-gift')],[[],'gift_out']);
});

test('a supervisor hears of her stopped offer however long the product name is',async t=>{
 const c=await store(t,'osm',[discount()]), sup=(sql,args)=>c.call('sup',sql,args);
 await c.raw('update products set name=$1 where id=$2',['و'.repeat(200),ROSE]);
 await sup('select marketer_save_profit($1,20)',[ROSE]);
 const s=await sup('select showcase_open()');
 const saved=await sup('select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,offers:[discount({discount_value:15})]}),s.draft_revision]);
 await sup('select showcase_publish($1)',[saved.draft_revision]);
 await sup('select marketer_save_profit($1,10)',[ROSE]);
 const told=await c.raw("select title from naturecare_private.leader_notices where user_id=$1 and title like 'توقّف عرضكِ على ووو%'",[c.who('sup').uid]);
 assert.deepEqual(told.map(x=>x.title.length),[160]);
});

test('a gift she hid from her store is not promised',async t=>{
 const c=await store(t,'osj',[gift()]);
 await c.draft(()=>({hidden:[OIL]}));await c.publish();
 assert.deepEqual(await c.offered(),[]);
 assert.equal(await c.reason('rose-gift'),'gift_not_visible');
});

test('a batch of an installed app that lowers her profit explains the stopped offer too',async t=>{
 const c=await store(t,'osk',[discount()]);
 const card=(await c.call('Mira','select commerce_catalog()')).products.find(p=>p.id===ROSE);
 await c.call('Mira','select marketer_save_profits_bulk($1::jsonb,true)',[JSON.stringify([{id:ROSE,amount:2,previous:20,price:card.price,cap:card.max_profit}])]);
 assert.deepEqual([await c.offered(),(await c.told()).length],[[],1]);
});
