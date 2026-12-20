// T7 of the change-only catalogue (catalogue-delta spec §6, §14 and the owner's corrections §20.1–§20.3), part 1:
// content changes. Four viewers (marketer A1 of team A, marketer B1 of team B, the supervisor of A and the supervisor of
// B) download their catalogue once through catalogue_sync / supervisor_catalogue_sync, then every change below is
// followed by one sync per viewer, merged by the test client (tests/support/catalogue-sync-client.cjs, the merge rules
// of the app's merge.ts). After every step the assembled catalogue is deep-equal to a fresh commerce_catalog() /
// supervisor_storefront_catalog() of that viewer, card order and top-level keys included. A price-only change is sent
// as a field patch, never as a full card (§20.1); content changes send only the cards of the changed families.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');
const {P,D,id}=require('./support/catalogue-delta-fixture.cjs');

const total=(stats,key)=>Object.values(stats).reduce((n,s)=>n+s[key],0);

test('catalogue sync | content changes recombine exactly for every viewer',async t=>{
 const {c,check,states}=await syncFixture(t);
 const first=await check('first download');
 for(const v of Object.keys(states)){
  assert.ok(states[v].cursor,`${v} holds a cursor after the first download`);
  assert.equal(first[v].complete,true,v);assert.equal(first[v].reason,'first',v);
 }
 const step=async(label,write)=>{await write();return check(label);};

 await t.test('nothing changed: an empty answer of a few bytes',async()=>{
  const s=await check('no change');
  for(const [v,x] of Object.entries(s)){
   assert.equal(x.cards+x.patches+x.removed,0,v);
   assert.ok(x.bytes<300,`${v}: ${x.bytes} bytes`);
   assert.equal(x.complete,false,v);
  }
 });

 await t.test('a price change is a field patch, never a full card',async()=>{
  const s=await step('price',()=>c.raw('update products set price=110 where id=$1',[P(1)]));
  assert.equal(total(s,'cards'),0);
  for(const v of ['A1','B1','sup','supB']){
   assert.ok(s[v].patches>=1,v);
   // The card order (names) cannot move: the server does not rebuild the whole order for a field patch (§20.1).
   assert.ok(s[v].answers.every(a=>!('order_hash' in a)&&!('after' in a)),`${v}: no order computed`);
  }
 });

 await t.test('text, media and a hidden family head send only the changed families',async()=>{
  let s=await step('text',()=>c.raw("update products set description='new words' where id=$1",[P(3)]));
  for(const x of Object.values(s))assert.equal(x.cards,1);
  s=await step('media',()=>c.raw(`insert into product_media(product_id,kind,url,alt,position) values($1,'image','https://images.example/x.png','x',5)`,[P(2)]));
  for(const x of Object.values(s))assert.ok(x.cards>=1&&x.cards<=3);
  await step('head hidden',()=>c.raw('update products set active=false where id=$1',[c.drop]));
  await step('head shown',()=>c.raw('update products set active=true where id=$1',[c.drop]));
 });

 await t.test('a member goes standalone and back; a product joins and leaves a family',async()=>{
  const alone='family_id=null,family_name=null,option_name=null,option_value=null';
  const into="family_id=$2,family_name='Musk',option_name='الحجم'";
  await step('standalone',()=>c.raw(`update products set ${alone} where id=$1`,[c.loose[1]]));
  await step('option again',()=>c.raw(`update products set ${into},option_value='10 مل',option_position=1 where id=$1`,[c.loose[1],c.loose[0]]));
  await step('join',()=>c.raw(`update products set ${into},option_value='كبير جداً',option_position=2 where id=$1`,[P(5),c.loose[0]]));
  await step('leave',()=>c.raw(`update products set ${alone},option_position=0 where id=$1`,[P(5)]));
 });

 await t.test('insert, rename (order), option position, hard delete',async()=>{
  await step('insert',()=>c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
   values($1,'Aloe',45,10,$2,20,true,now()-interval '20 days','aloe')`,[D(900),c.care]));
  await step('rename',()=>c.raw("update products set name='Zeta oil' where id=$1",[P(2)]));
  await step('option position',()=>c.raw('update products set option_position=case id when $1 then 2 when $2 then 1 end where id in ($1,$2)',[c.options[1],c.options[2]]));
  // With a hidden head the family's card is its first option by position: the relation lists pointing at it follow.
  await step('option position, hidden head',()=>c.raw('update products set option_position=0 where id=$1',[c.hiddenOptions[1]]));
  const s=await step('hard delete',()=>c.raw('delete from products where id=$1',[D(900)]));
  for(const x of Object.values(s))assert.ok(x.removed>=1);
 });

 await t.test('a category off and on, collection items, relations',async()=>{
  await step('category off',()=>c.raw('update product_categories set active=false where id=$1',[c.hair]));
  await step('category on',()=>c.raw('update product_categories set active=true where id=$1',[c.hair]));
  await step('collection item',()=>c.raw('insert into product_collection_items(collection_id,product_id,position) values($1,$2,9)',[id(61),P(3)]));
  await step('relation added',()=>c.raw("insert into product_relations(product_id,related_id,kind,position) values($1,$2,'complement',3)",[P(3),c.hiddenOptions[1]]));
  await step('relation target hidden',()=>c.raw('update products set app_published=false where id=$1',[c.hiddenOptions[1]]));
  await step('relation removed',()=>c.raw('delete from product_relations where product_id=$1 and related_id=$2',[P(3),c.hiddenOptions[1]]));
 });

 await t.test('a daytime publication shows «new» at once (§20.2)',async()=>{
  const s=await step('publish',()=>c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
   values($1,'Fresh balm',33,10,$2,20,true,now(),'fresh')`,[D(901),c.care]));
  for(const v of Object.keys(s)){
   const card=states[v].byKey.get('s:'+D(901));
   assert.equal(card.fresh,true,v);assert.equal(card.fresh_rank,1,v);
  }
 });
});
