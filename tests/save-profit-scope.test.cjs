// Saving a profit reads the card of that product and not the whole catalogue (20261224021000). The price and the ceiling
// it checks against are those of the full catalogue, for every product and every kind of seller.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deltaCatalogue}=require('./support/catalogue-delta-fixture.cjs');
const {bootstrap}=require('./database-fixture.cjs');

test('the card of one product is its card in the full catalogue',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db,{availability:true});const c=await deltaCatalogue(db);
  // The first forty have every kind of offer, options and boxes; the rest are three hundred of one kind.
  const ids=(await c.raw('select id from products order by id')).map(p=>p.id).filter((_,i)=>i<42||i%60===0);
  ids.push(c.drop,c.dropLarge,c.hiddenHead,...c.hiddenOptions);
  for(const role of ['A2','B1','sup','supB']){
   await c.as(role);await db.exec('reset role');
   const full=(await db.query('select naturecare_private.seller_catalog() r')).rows[0].r.products;
   assert.ok(full.length>20,role+' sees products');
   const holds=(card,id)=>card.id===id||(card.options??[]).some(o=>o.id===id);
   for(const id of ids){
    const some=(await db.query('select naturecare_private.seller_catalog_of(array[$1]::uuid[]) r',[id])).rows[0].r.products;
    assert.deepEqual(some.filter(card=>holds(card,id)),full.filter(card=>holds(card,id)),`${role} ${id}`);
   }
  }
 }finally{await db.close();}
});
