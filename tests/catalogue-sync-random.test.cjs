// T8 of the change-only catalogue (catalogue-delta spec §6, §14 and the owner's corrections §20.1, §20.3): 200 seeded
// random changes on the delta fixture, each followed by one sync of a marketer (A1) and a supervisor (sup), merged by
// the test client. After every change the assembled catalogue is deep-equal to a fresh full read. Price, margin, offer
// and stock changes send zero full cards and only a few kilobytes (a team's default margin: a fraction of a full read);
// a content change sends only the cards of the touched family and the families that point at it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,fresh}=require('./support/catalogue-sync-client.cjs');
const {P,D}=require('./support/catalogue-delta-fixture.cjs');

const SEED=Number(process.env.CATALOGUE_SYNC_SEED||20261219);
const STEPS=Number(process.env.CATALOGUE_SYNC_STEPS||200);
// B1 sees team B's drop rule (Drop999), whose price flips are among the changes.
const VIEWERS=['A1','B1','sup'];

function rng(seed){
 let a=seed>>>0;
 return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}

test(`catalogue sync | ${STEPS} seeded random changes recombine exactly (seed ${SEED})`,async t=>{
 const {c,check}=await syncFixture(t,{viewers:VIEWERS});
 await check('first download');
 const fullBytes=Buffer.byteLength(JSON.stringify(await fresh(c,'A1')));
 const r=rng(SEED);
 const pick=a=>a[Math.floor(r()*a.length)];
 const int=(lo,hi)=>lo+Math.floor(r()*(hi-lo+1));
 const named=Array.from({length:30},(_,i)=>P(i+1));
 const exist=new Set((await c.raw('select id from products where id=any($1::uuid[])',[named])).map(x=>x.id));
 const pool=[...named.filter(p=>exist.has(p)),...c.bulk.slice(0,120)];
 const relations=new Set();const offers=[];let made=0,relPos=0;

 // Each change: [label, class, write]. class 'narrow' = field patches only, 'wide' = a team's wide patch,
 // 'lane' = the stock lane only, 'content' = full cards of the touched families.
 const changes=[
  [3,()=>{const p=pick(pool);return ['price','narrow',()=>c.raw('update products set price=price+$2 where id=$1',[p,int(1,9)])];}],
  // Prices that flip a card's visibility for one team (gap plan step 2: only these log `ord`): Drop999 across the drop
  // rule of team B (999 dropped, 1000 shown), and a price no team with a margin can sell (overflow) and back.
  [1,()=>['drop rule flip','narrow',()=>c.raw('update products set price=case when price=999 then 1000 else 999 end where id=$1',[c.drop])]],
  [1,()=>{const p=pick(pool);return ['unsellable price','narrow',()=>c.raw(`update products set price=case when price>=9999999999 then 40 else 9999999999 end
   where id=$1`,[p])];}],
  [2,()=>{const p=pick(pool);return ['description','content',()=>c.raw("update products set description='random '||$2 where id=$1",[p,String(r())])];}],
  [1,()=>{const p=pick(c.bulk.slice(0,120));return ['visibility','content',()=>c.raw('update products set active=not active where id=$1',[p])];}],
  [3,()=>{const p=pick(pool);const m=int(5,15);return ['pin','narrow',()=>c.raw(`insert into team_product_margins(team_id,product_id,margin) values($1,$2,$3)
   on conflict (team_id,product_id) do update set margin=excluded.margin`,[c.teams.A,p,m])];}],
  [1,()=>{const p=pick(pool);return ['unpin','narrow',()=>c.raw('delete from team_product_margins where team_id=$1 and product_id=$2',[c.teams.A,p])];}],
  [1,()=>{const m=int(10,15);return ['default margin','wide',()=>c.raw('update sales_teams set default_margin=$2 where id=$1',[c.teams.A,m])];}],
  [2,()=>{const p=pick(c.bulk.slice(0,120));return ['stock','lane',()=>c.raw('update stock set qty=$2 where product_id=$1',[p,int(0,9)])];}],
  [2,()=>{const ids=[pick(pool),pick(pool)];const o=D(1000+offers.length);offers.push(o);
   return ['offer','narrow',()=>c.raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,channels)
    values($1,'Random '||$3,'discount','products',$2::uuid[],'percent',$4,7,true,now()-interval '1 hour',array['customer','personal'])`,[o,ids,offers.length,int(2,20)])];}],
  [1,()=>{const o=offers.length?pick(offers):null;return ['offer off','narrow',()=>o&&c.raw('update product_offers set active=not active where id=$1',[o])];}],
  [1,()=>{const a=pick(pool),b=pick(pool);const k=a+b;const has=relations.has(k);if(a!==b)has?relations.delete(k):relations.add(k);
   return ['relation','content',()=>a===b?null:has?c.raw('delete from product_relations where product_id=$1 and related_id=$2',[a,b])
    // A distinct position each time: relations of equal position have no defined order, in commerce_catalog() too.
    :c.raw("insert into product_relations(product_id,related_id,kind,position) values($1,$2,'complement',$3) on conflict do nothing",[a,b,10+(++relPos)])];}],
  [1,()=>{const n=made++;return ['new product','content',()=>c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
   values($1,'Random new '||$3,30,10,$2,20,true,now(),'new')`,[D(1500+n),c.care,n])];}],
  [1,()=>{const p=pick(pool);return ['rename','content',()=>c.raw("update products set name='Renamed '||$2 where id=$1",[p,String(int(100,999))])];}],
 ];
 const bag=changes.flatMap(([w,f])=>Array(w).fill(f));

 const seen={};let maxNarrow=0,maxWide=0;
 for(let i=0;i<STEPS;i++){
  const [label,kind,write]=pick(bag)();
  await write();
  const s=await check(`#${i} ${label}`);
  seen[label]=(seen[label]||0)+1;
  for(const v of VIEWERS){
   const x=s[v],at=`#${i} ${label} · ${v}`;
   assert.equal(x.complete,false,at);
   if(kind==='narrow'||kind==='lane'||kind==='wide'){
    assert.equal(x.cards,0,`${at}: no full card`);
    if(kind==='lane')assert.equal(x.patches,0,`${at}: the lane only`);
    if(kind==='wide'){maxWide=Math.max(maxWide,x.bytes);assert.ok(x.bytes<fullBytes*0.35,`${at}: ${x.bytes} of ${fullBytes} bytes`);}
    else{
     maxNarrow=Math.max(maxNarrow,x.bytes);assert.ok(x.bytes<12000,`${at}: ${x.bytes} bytes`);
     // A narrow patch never rebuilds the whole card order on the server (only a repair of a card it shows may).
     assert.ok(x.answers.slice(0,x.pages).every(a=>!('order_hash' in a)),`${at}: no order computed`);
    }
   }else assert.ok(x.cards+x.repairCards<=6,`${at}: ${x.cards} cards`);
  }
 }
 t.diagnostic(`changes: ${JSON.stringify(seen)}; largest narrow answer ${maxNarrow} bytes, largest wide ${maxWide} of ${fullBytes}`);
});
