// A customer's visit reads the products of that store and not the whole catalogue (20261224024000): the same page and the
// same priced cart as the definitions it replaces, for a marketer's store, a supervisor's and a team without members.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chainAround}=require('./support/catalogue-delta-fixture.cjs');

test('a store and its cart answer as they did when they read the whole catalogue',async t=>{
 const before=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).find(f=>/_customer_store_subset\.sql$/.test(f));
 const read=async c=>{
  const out={},ask=async(key,sql,args)=>{await c.db.exec('savepoint ask');
   try{out[key]=(await c.db.query(sql,args)).rows[0].r;}catch(e){out[key]=e.message;}finally{await c.db.exec('rollback to savepoint ask;release savepoint ask');}};
  const {rows:stores}=await c.db.query('select s.id,s.code,sc.prices from seller_stores s join seller_showcases sc on sc.store_id=s.id order by s.id');
  for(const s of stores){
   await ask(s.code,'select customer_store($1) r',[s.code]);
   const priced=Object.keys(s.prices).sort(),{rows:cards}=await c.db.query('select id,coalesce(family_id,id) card from products where id=any($1::uuid[]) order by id',[priced.concat(c.drop)]);
   const lines=cards.map((p,i)=>({product_id:p.card,option_id:p.id,qty:1+i%4}));
   for(const [name,cart] of Object.entries({one:lines.slice(0,1),several:lines.slice(1,9),all:lines.slice(0,30)}))
    await ask(s.code+' '+name,"select naturecare_private.customer_quote_items($1,$2::jsonb) r",[s.id,JSON.stringify(cart)]);
  }
  return out;
 };
 // Compare through the last migration before global profit bands deliberately changed which products are priced.
 const {c,state}=await chainAround(t,{before,until:'20261231035800_list_sorts.sql',inside:async c=>{
  // Every store open, with a price on one product in four, her offers on some of them and one product hidden.
  await c.raw(`with priced as (select array_agg(id order by id) ids from (select id,row_number() over(order by id) n from products) x where n%4=1 or id=any($1::uuid[]))
   update seller_showcases sc set prices=(select jsonb_object_agg(x,3) from unnest(p.ids) x),
    published=(select published from seller_showcases where published is not null limit 1)||jsonb_build_object('hidden',jsonb_build_array(p.ids[7]),'offers',jsonb_build_array(
     jsonb_build_object('id','cut','kind','discount','product_id',p.ids[1],'discount_type','amount','discount_value',1),
     jsonb_build_object('id','two','kind','bundle','product_id',p.ids[2],'buy_qty',2),
     jsonb_build_object('id','gift','kind','gift','product_id',p.ids[3],'buy_qty',3,'gift_product_id',p.ids[4]),
     jsonb_build_object('id','far','kind','gift','product_id',p.ids[5],'buy_qty',3,'gift_product_id',(select id from products where not id=any(p.ids) limit 1))))
   from priced p`,[[c.dropLarge,...c.hiddenOptions]]);
  await c.raw("update seller_stores set status='active',published_revision=1");
  await c.db.exec('reset role');
  return read(c);
 }});
 assert.ok(Object.values(state).filter(r=>r.products?.length>10).length>=3,'the stores show products');
 assert.ok(Object.values(state).some(r=>r.offers?.length)&&Object.values(state).filter(r=>r.items).length>=3,'with offers, and carts are priced');
 await c.db.exec('reset role;begin');
 assert.deepEqual(await read(c),state);
 await c.db.exec('commit');
});
