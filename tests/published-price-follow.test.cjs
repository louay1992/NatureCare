// A price the seller saves in the product gallery reaches her published store at once, on the real migration chain.
// - Only what she already published follows: a saved price never publishes a product, a cover, an offer or an order.
// - Publishing her content later keeps the newest price, whatever was in the draft.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);

async function store(t,prefix){
 const c=await company(prefix);
 t.after(()=>c.db.close());
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.open=()=>c.call('Mira','select showcase_open()');
 c.draft=async change=>{const s=await c.open();return c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,...change(s.draft)}),s.draft_revision]);};
 c.publish=async()=>c.call('Mira','select showcase_publish($1)',[(await c.open()).draft_revision]);
 c.profit=(product,amount)=>c.call('Mira','select marketer_save_profit($1,$2)',[product,amount]);
 // The store as a guest reads it: product id → price.
 c.guest=async()=>{await c.db.exec('reset role;set role anon');
  try{return (await c.db.query('select customer_store($1) r',[c.code])).rows[0].r;}finally{await c.db.exec('reset role');}};
 c.prices=async()=>Object.fromEntries((await c.guest()).products.map(p=>[p.id,p.price]));
 await c.profit(ROSE,10);
 await c.publish();
 c.code=(await c.open()).store.code;
 return c;
}

test('a saved price reaches her published store without publishing again',async t=>{
 const c=await store(t,'follow');
 assert.deepEqual(await c.prices(),{[ROSE]:120});
 await c.profit(ROSE,15);
 assert.deepEqual(await c.prices(),{[ROSE]:125});
});

test('a saved price publishes nothing else: a product she never published stays away, and so does her draft cover',async t=>{
 const c=await store(t,'quiet');
 await c.draft(d=>({identity:{...d.identity,welcome:'ترحيب ما زال مسودة'}}));
 await c.profit(OIL,5);
 await c.profit(ROSE,12);
 const seen=await c.guest();
 assert.deepEqual(seen.products.map(p=>[p.id,p.price]),[[ROSE,122]]);
 assert.ok(!JSON.stringify(seen).includes('ترحيب ما زال مسودة'),'the draft welcome stays a draft');
});

test('publishing new content later keeps the newest price',async t=>{
 const c=await store(t,'later');
 const draft=await c.draft(d=>({identity:{...d.identity,welcome:'أهلاً بكم'}}));
 await c.profit(ROSE,18);
 await c.call('Mira','select showcase_publish($1)',[draft.draft_revision]);
 assert.deepEqual(await c.prices(),{[ROSE]:128});
});

test('holding a price moves nothing: a store published at another price keeps it until she changes the price',async t=>{
 const c=await store(t,'held');
 // As the upgrade finds an older store: published at 115 while the profit saved says 120.
 await c.raw('update seller_showcases set prices=$1::jsonb',[JSON.stringify({[ROSE]:5})]);
 await c.call('Mira','select seller_pin_prices($1::uuid[],true)',[[ROSE]]);
 assert.deepEqual(await c.prices(),{[ROSE]:115});
 await c.profit(ROSE,11);
 assert.deepEqual(await c.prices(),{[ROSE]:121});
});

test('a price that already reached her store is not left as something to publish',async t=>{
 const c=await store(t,'settled');
 await c.profit(ROSE,16);
 assert.equal((await c.open()).changes.count,0);
});

test('a product she hid stays hidden whatever its price, and returns at its newest price when she shows it',async t=>{
 const c=await store(t,'hidden');
 await c.profit(OIL,5);await c.publish();
 await c.draft(()=>({hidden:[ROSE]}));await c.publish();
 await c.profit(ROSE,14);
 assert.deepEqual(await c.prices(),{[OIL]:60});
 await c.draft(()=>({hidden:[]}));await c.publish();
 assert.deepEqual(await c.prices(),{[OIL]:60,[ROSE]:124});
});

test('a price taken back removes the product until it is priced again, with no second publish',async t=>{
 const c=await store(t,'back');
 await c.profit(OIL,5);await c.publish();
 await c.profit(ROSE,null);
 assert.deepEqual(await c.prices(),{[OIL]:60});
 await c.profit(ROSE,11);
 assert.deepEqual(await c.prices(),{[OIL]:60,[ROSE]:121});
});

test('a paused store takes the new price and stays paused',async t=>{
 const c=await store(t,'pause');
 await c.call('Mira','select showcase_set_status($1)',['paused']);
 await c.profit(ROSE,17);
 const paused=await c.guest();
 assert.ok(!paused.products?.length,'nothing is sold while she is paused');
 await c.call('Mira','select showcase_set_status($1)',['active']);
 assert.deepEqual(await c.prices(),{[ROSE]:127});
});

test('a draft store is not opened by a price',async t=>{
 const c=await company('firstpub');t.after(()=>c.db.close());
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.call('Mira','select showcase_open()');
 await c.call('Mira','select marketer_save_profit($1,$2)',[ROSE,10]);
 const s=await c.call('Mira','select showcase_open()');
 assert.deepEqual([s.store.published_revision,s.published],[0,null]);
});

test('the supervisor\'s own gallery moves her own store, and never a store of her team',async t=>{
 const c=await store(t,'owner');
 await c.call('sup','select showcase_open()');
 await c.call('sup','select marketer_save_profit($1,$2)',[ROSE,20]);
 const s=await c.call('sup','select showcase_open()');
 await c.call('sup','select showcase_publish($1)',[s.draft_revision]);
 await c.call('sup','select marketer_save_profit($1,$2)',[ROSE,19]);
 const own=c.code;assert.deepEqual(await c.prices(),{[ROSE]:120});
 c.code=s.store.code;assert.deepEqual(await c.prices(),{[ROSE]:119});
 c.code=own;
});
