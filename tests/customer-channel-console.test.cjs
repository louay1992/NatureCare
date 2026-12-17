// The console's orders show and filter where an order came from (docs/customer-app-plan.ar.md, §5.6 and phase 3:
// «فلتر قناة الإدخال»): an order the customer confirmed herself from the store, or one the team entered.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

async function twoOrders(t){
 const s=await shop(t);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const q=await s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const mine=await s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000c901',q.quote.id,JSON.stringify(contact)]);
 const theirs=await s.c.place('Sara',id(902),[{product_id:id(1),qty:1,profit:2}]);
 const directory=filters=>s.c.call('admin','select admin_order_directory($1::jsonb,50,0)',[JSON.stringify(filters)]);
 return {...s,customerOrder:mine.order.id,sellerOrder:theirs,directory};
}

test('console orders | each row says its channel, and the customer order names her account',async t=>{
 const {customerOrder,sellerOrder,directory,c}=await twoOrders(t);
 const rows=Object.fromEntries(((await directory({})).rows).map(o=>[o.id,o]));
 assert.equal(rows[customerOrder].entry_channel,'customer');
 assert.equal(rows[sellerOrder].entry_channel,'seller');
 const [account]=await c.raw('select customer_account_id id from orders where id=$1',[customerOrder]);
 assert.deepEqual(rows[customerOrder].customer_account,{id:account.id,name:'أحمد',phone:'0944300001'});
 assert.equal(rows[sellerOrder].customer_account,null);
});

const ids=page=>page.rows.map(o=>o.id).sort();

test('console orders | the channel filter keeps only the customer app\'s orders, or only the team\'s, and refuses anything else',async t=>{
 const {customerOrder,sellerOrder,directory}=await twoOrders(t);
 assert.deepEqual(ids(await directory({channel:'customer'})),[customerOrder]);
 assert.deepEqual(ids(await directory({channel:'seller'})),[sellerOrder]);
 assert.deepEqual(ids(await directory({channel:''})),[customerOrder,sellerOrder].sort());
 // With another filter, the channel still narrows: both orders come from the marketer app.
 assert.deepEqual(ids(await directory({channel:'customer',source:'marketer_app'})),[customerOrder]);
 await assert.rejects(directory({channel:'website'}),/CHANNEL/);
});
