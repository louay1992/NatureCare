// The marketer's own edit of an order she placed (marketer_edit_order, 20261202040000) with the offers of phases 5 and 6.
// The owner's rules: an edit never leaves an offer half applied, and the free pieces follow the paid ones. The app names
// the sold lines only, never the free pieces: the server keeps a free piece while what brought it stays, makes a 1+1
// follow its paid quantity, keeps a basket gift while its counted lines stay at its threshold, and refuses an edit that
// takes them below it.
const assert=require('node:assert/strict');
const test=require('node:test');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const customer={name:'Adel',phone:'0933111111',address:'Mazza street 1'};

async function shop(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.saveOffer=data=>c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({starts_at:iso(-day),active:true,...data})]);
 c.lines=o=>c.raw("select product_id,qty,offer->>'role' role from order_items where order_id=$1",[o])
  .then(r=>r.map(l=>[l.product_id===ROSE?'Rose':'Oil',l.qty,l.role]).sort((a,b)=>String(a)<String(b)?-1:1));
 c.edit=async(key,o,items,who=customer)=>{
  const status=(await c.raw('select status from orders where id=$1',[o]))[0].status;
  return c.call('Mira','select marketer_edit_order($1,$2,$3,$4::jsonb,$5::jsonb)',[key,o,status,JSON.stringify(items),JSON.stringify(who)]);
 };
 return c;
}

test('the marketer edit keeps the free pieces it does not name and makes a 1+1 follow its paid quantity',async()=>{
 const c=await shop('meb');
 try{
  await c.saveOffer({title:'1+1 ماء الورد',kind:'bundle',scope:'products',product_ids:[ROSE],buy_qty:1,get_qty:1});
  const o=await c.place('Mira',id(501),[{product_id:ROSE,qty:2,profit:0}]);
  assert.deepEqual(await c.lines(o),[['Rose',2,'free'],['Rose',2,'paid']]);
  await c.edit(id(502),o,[{product_id:ROSE,qty:2}],{...customer,name:'Adel Haddad'});
  assert.deepEqual(await c.lines(o),[['Rose',2,'free'],['Rose',2,'paid']],'a change of the customer alone keeps the offer whole');
  await c.edit(id(503),o,[{product_id:ROSE,qty:3}]);
  assert.deepEqual(await c.lines(o),[['Rose',3,'free'],['Rose',3,'paid']],'the free pieces follow the paid quantity');
  assert.equal(Number((await c.raw('select count(*) n from stock_reservations where order_id=$1',[o]))[0].n),0);
  await c.saveOffer({title:'ماء ورد هدية مع الزيت',kind:'gift',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,gift_product_id:ROSE});
  const g=await c.place('Mira',id(505),[{product_id:OIL,qty:2,profit:0}]);
  assert.deepEqual(await c.lines(g),[['Oil',2,'trigger'],['Rose',1,'free']]);
  await c.edit(id(506),g,[{product_id:OIL,qty:2}],{...customer,address:'Mazza street 2'});
  assert.deepEqual(await c.lines(g),[['Oil',2,'trigger'],['Rose',1,'free']],'the product that came free stays with the one that brought it');
  await assert.rejects(c.edit(id(507),g,[{product_id:OIL,qty:1}]),/شرط العرض/,'the paid pieces never go below the condition');
 }finally{await c.db.close();}
});

test('the marketer edit keeps a basket gift while its counted lines stay at the threshold, and never below it',async()=>{
 const c=await shop('mek');
 try{
  await c.saveOffer({title:'هدية 300',kind:'basket',min_total:300,gift_product_id:OIL,get_qty:1});
  const o=await c.place('Mira',id(511),[{product_id:ROSE,qty:3,profit:0},{basket_gift:OIL}]);
  assert.deepEqual(await c.lines(o),[['Oil',1,'free'],['Rose',3,'basket']]);
  await c.edit(id(512),o,[{product_id:ROSE,qty:3}],{...customer,name:'Adel Haddad'});
  assert.deepEqual(await c.lines(o),[['Oil',1,'free'],['Rose',3,'basket']],'the gift stays when she changes the customer');
  await c.edit(id(513),o,[{product_id:ROSE,qty:4}]);
  assert.deepEqual(await c.lines(o),[['Oil',1,'free'],['Rose',4,'basket']]);
  await assert.rejects(c.edit(id(514),o,[{product_id:ROSE,qty:2}]),/هدية السلة «هدية 300»/,'the counted lines never drop below the threshold');
  assert.deepEqual(await c.lines(o),[['Oil',1,'free'],['Rose',4,'basket']]);
 }finally{await c.db.close();}
});

test('the captain catalogue and the personal order context show the free offer a product brings',async()=>{
 const c=await shop('mec');
 try{
  const b=await c.saveOffer({title:'1+1 ماء الورد',kind:'bundle',scope:'products',product_ids:[ROSE],buy_qty:1,get_qty:1});
  const g=await c.saveOffer({title:'ماء ورد هدية مع الزيت',kind:'gift',scope:'products',product_ids:[OIL],buy_qty:2,get_qty:1,gift_product_id:ROSE});
  const offers=doc=>[ROSE,OIL].map(p=>{
   const f=doc.products.find(x=>x.id===p)?.free_offer;
   return f?[f.id,f.kind,Number(f.buy_qty),Number(f.get_qty),f.gift_product_id,f.unit_price==null?null:Number(f.unit_price)]:null;
  });
  const want=[[b.id,'bundle',1,1,ROSE,null],[g.id,'gift',2,1,ROSE,null]];
  assert.deepEqual(offers(await c.call('cap1','select captain_catalog(null)')),want,'the private sale shows the offer before the sale');
  assert.deepEqual(offers(await c.call('Mira','select personal_order_context($1)',[c.teams.A])),want,'so does the personal balance order');
 }finally{await c.db.close();}
});
