// «مشرفة NatureCare» after #359 (20261214010000): her own sale passes the same final availability check as every other
// submitter (check_priced_lines). The offer's free units and a box sold with its sachets are checked on the priced lines,
// after her lock and quote and before anything is written, so her sale never promises stock it cannot send.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4),BOX=id(30),SACHET=id(31),WH=id(3);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});

async function shop(prefix){
 const c=await company(prefix,null,{availability:true});
 c.sell=async(key,items)=>{
  const list=JSON.stringify(items);
  const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,list]);
  return c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,c.province,c.area,customer,list]);
 };
 c.mine=()=>c.count('select count(*) n from orders where seller_auth_id=$1',[c.who('sup').uid]);
 return c;
}

test('availability | her own sale with a 1+1 offer needs stock for the whole offer',async()=>{
 const c=await shop('sspl1');
 try{
  await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'1+1 الزيت',kind:'bundle',scope:'products',
   product_ids:[OIL],buy_qty:1,get_qty:1,starts_at:iso(-day),active:true})]);
  await c.raw('update stock set qty=1 where product_id=$1',[OIL]);
  await assert.rejects(c.sell(id(5201),[{product_id:OIL,qty:1,profit:0}]),e=>e.hint==='availability_benefit',
   'the free unit has no stock: refused, not left as a hidden shortage');
  assert.equal(await c.mine(),0,'nothing is written');
  await c.raw('update stock set qty=qty+1 where product_id=$1',[OIL]);
  const o=await c.sell(id(5202),[{product_id:OIL,qty:1,profit:0}]);
  assert.equal(await c.count('select sum(qty) n from order_items where order_id=$1',[o]),2,'the whole offer is sent');
 }finally{await c.db.close()}
});

test('availability | her review shows an automatic gift that cannot be sent, and her sale waits for its stock',async()=>{
 const c=await shop('ssplgift');
 try{
  await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'ماء ورد هدية مع الزيت',kind:'gift',scope:'products',
   product_ids:[OIL],buy_qty:3,get_qty:1,gift_product_id:ROSE,starts_at:iso(-day),active:true})]);
  await c.raw('update stock set qty=3 where product_id=$1',[OIL]);
  await c.raw('update stock set qty=0 where product_id=$1',[ROSE]);
  const oil=[{product_id:OIL,qty:3,profit:0}];
  const review=async()=>(await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(oil)]))
   .availability.map(l=>[l.product_id,l.qty,l.state==='immediate',l.extra]);
  for(const time of ['first','second'])assert.deepEqual(await review(),[[ROSE,1,false,true],[OIL,3,true,false]],
   `the gift has no stock: her ${time} review of the same cart says so, apart from the paid oil`);
  await assert.rejects(c.sell(id(5401),oil),e=>e.hint==='availability_benefit','and her sale is refused, never sent with a hidden shortage');
  assert.equal(await c.mine(),0,'nothing is written');
  await c.raw('update stock set qty=1 where product_id=$1',[ROSE]);
  assert.deepEqual(await review(),[[ROSE,1,true,true],[OIL,3,true,false]],'stocked, the gift is ready');
  const o=await c.sell(id(5401),oil);
  assert.equal(await c.sell(id(5401),oil),o,'the same request sent again returns the same order');
  assert.equal(await c.mine(),1,'one order');
  assert.deepEqual((await c.raw('select product_id,qty from order_items where order_id=$1 order by product_id',[o])).map(r=>[r.product_id,r.qty]),
   [[ROSE,1],[OIL,3]],'the gift goes with the oil');
 }finally{await c.db.close()}
});

test('availability | her own sale of a box with its sachets cannot promise the same stock twice',async()=>{
 const c=await shop('ssplpack');
 try{
  const category=(await c.raw('select category_id from products where id=$1',[id(1)]))[0].category_id;
  await c.raw("insert into products(id,name,price,cost) values($1,'Mask box',90,30),($2,'Mask sachet',10,3)",[BOX,SACHET]);
  await c.as('admin');
  for(const p of [BOX,SACHET])await c.save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,3)',[WH,BOX]);
  await c.call('admin','select admin_save_product_pack($1,$2::jsonb)',[SACHET,JSON.stringify({box_id:BOX,size:10})]);
  const box={product_id:BOX,qty:3,profit:0},sachet={product_id:SACHET,qty:2,profit:0};
  await assert.rejects(c.sell(id(5301),[box,sachet]),/تتشارك/,'three boxes leave no box to open for the sachets');
  assert.equal(await c.mine(),0,'nothing is written');
  const o=await c.sell(id(5302),[{...box,qty:2},sachet]);
  assert.deepEqual((await c.raw('select product_id,qty from order_items where order_id=$1 order by product_id',[o])).map(r=>[r.product_id,r.qty]),
   [[BOX,2],[SACHET,2]],'two boxes leave one to open for the sachets');
 }finally{await c.db.close()}
});

test('availability | her review shows sachets that need the boxes she takes, before she slides',async()=>{
 const c=await shop('ssplpackq');
 try{
  const category=(await c.raw('select category_id from products where id=$1',[id(1)]))[0].category_id;
  await c.raw("insert into products(id,name,price,cost) values($1,'Mask box',90,30),($2,'Mask sachet',10,3)",[BOX,SACHET]);
  await c.as('admin');
  for(const p of [BOX,SACHET])await c.save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,3)',[WH,BOX]);
  await c.call('admin','select admin_save_product_pack($1,$2::jsonb)',[SACHET,JSON.stringify({box_id:BOX,size:10})]);
  const box={product_id:BOX,qty:3,profit:0},sachet={product_id:SACHET,qty:2,profit:0};
  const review=async items=>(await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify(items)]))
   .availability.map(l=>[l.product_id,l.state,l.shared_with??null,l.shared_free??null]);
  for(const time of ['first','second'])assert.deepEqual(await review([box,sachet]),[[BOX,'immediate',null,null],[SACHET,'immediate',BOX,0]],
   `three boxes leave none to open: her ${time} review names the sachets with their box`);
  await assert.rejects(c.sell(id(5501),[box,sachet]),/تتشارك/,'and the final check still refuses them');
  assert.deepEqual(await review([{...box,qty:2},sachet]),[[BOX,'immediate',null,null],[SACHET,'immediate',null,null]],
   'two boxes leave one to open for the sachets');
 }finally{await c.db.close()}
});
