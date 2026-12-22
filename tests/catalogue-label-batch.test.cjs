// The labels of many products in one pass (catalogue-delta notes §22.3): naturecare_private.catalogue_label_batch(ids)
// gives every asked product exactly the label of naturecare_private.availability_label(id), which stays the commerce
// definition (stock_position, queued_units, claims_uncovered, openable_units, promised_packs and warehouse_net are not
// changed). The world is random but seeded: the heavy geography of the labels budget (ten warehouses, six governorates,
// several warehouses per governorate) plus random stock in every warehouse including the main one, open and closed
// orders of every source with captains of every warehouse, reservations by order and by reward order, transfers in
// every status with reservations at the source, peer transfers, open and closed supply claims on every route, boxes
// with sachets (a sachet that is itself a box), and auto and manual availability rows with soon lines and dates.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id}=require('./database-fixture.cjs');
const {deltaCatalogue}=require('./support/catalogue-delta-fixture.cjs');
const {heavyGeography}=require('./support/catalogue-label-seed.cjs');

// Ids of this test's rows (the heavy seed uses 300000-460000).
const R=n=>id(700000+n);
function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}

async function world(t,seed){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 const have=Number((await c.raw('select count(*) n from products'))[0].n);
 const geo=await heavyGeography(c,have+300);
 const rand=rng(seed),pick=xs=>xs[Math.floor(rand()*xs.length)],int=(a,b)=>a+Math.floor(rand()*(b-a+1));
 // The random world uses the first 240 grown products; the cells below use spare ones that neither the heavy seed's
 // open lines nor its manual labels touch.
 const U=geo.grown.slice(0,240),g=geo.grown.length;
 const seeded=new Set(Array.from({length:60},(_,k)=>[(k*41+11)%g,(k*67+23)%g]).flat());
 const spare=geo.grown.filter((_,i)=>i>=240&&!seeded.has(i)&&i%35!==7);
 assert.ok(spare.length>=30,`${spare.length} spare products`);
 const main=(await c.raw('select id from warehouses where is_main'))[0].id;
 const W=[...geo.warehouses,main,id(3)];
 const captains=(await c.raw('select id,warehouse_id from captains where warehouse_id is not null')).map(r=>r.id);
 const areas=(await c.raw('select id from delivery_areas')).map(r=>r.id);
 let n=0;
 await c.db.exec('reset role;set session_replication_role=replica');
 try{
  // Boxes and sachets: twenty pairs, and a sachet (U[40]) that is itself the box of another sachet (U[42]).
  const pairs=Array.from({length:20},(_,i)=>[U[i],U[i+20]]).concat([[U[40],U[41]],[U[42],U[40]]]);
  for(const [s,b] of pairs)await c.db.query('update products set pack_of=$1,pack_size=$2 where id=$3',[b,int(2,30),s]);
  // Stock: a third of the cells of every warehouse, zero included.
  for(const p of U)for(const w of W)if(rand()<0.33)await c.db.query(`insert into stock(warehouse_id,product_id,qty) values($1,$2,$3)
   on conflict (warehouse_id,product_id) do update set qty=excluded.qty`,[w,p,int(0,14)]);
  // Orders of every status and source, with one to three lines.
  const statuses=['new','new','assigned','assigned','in_delivery','delivered','cancelled'];
  const sources=['marketer_app','personal_wallet','operations','operations','captain_sale'];
  const orders=[];
  for(let k=0;k<90;k++){
   const o=R(n++),src=pick(sources);
   await c.db.query(`insert into orders(id,customer_name,customer_phone,status,captain_id,order_source,area_id,items_total,total,list_total,created_at)
    values($1,'Batch client','0933000000',$2,$3,$4,$5,0,0,0,now()-make_interval(mins=>$6))`,
    [o,pick(statuses),rand()<0.9?pick(captains):null,src,rand()<0.6?pick(areas):null,int(1,5000)]);
   const lines=[];
   for(let j=int(1,3);j>0;j--){const p=pick(U);if(lines.some(l=>l.p===p))continue;lines.push({p,q:int(1,6)});}
   for(const l of lines)await c.db.query('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,$3,1,1,0)',[o,l.p,l.q]);
   orders.push({o,lines});
  }
  // Reservations by order (at the captain's warehouse or elsewhere) and by reward order, sometimes both on one line.
  for(const {o,lines} of orders)for(const l of lines){
   const w=rand()<0.7?(await c.db.query('select c.warehouse_id w from orders x join captains c on c.id=x.captain_id where x.id=$1',[o])).rows[0]?.w??pick(W):pick(W);
   if(rand()<0.45)await c.db.query('insert into stock_reservations(order_id,warehouse_id,product_id,qty) values($1,$2,$3,$4)',[o,w,l.p,int(1,l.q+1)]);
   if(rand()<0.15)await c.db.query('insert into stock_reservations(reward_order_id,warehouse_id,product_id,qty) values($1,$2,$3,$4)',[o,w,l.p,int(1,3)]);
  }
  // Transfers in every status, with items on the way and reservations at the source.
  const routes=[];
  for(let k=0;k<24;k++){
   const tr=R(n++),src=pick(W);let dst=pick(W);while(dst===src)dst=pick(W);
   const status=pick(['ready','in_transit','in_transit','partial','completed','cancelled']);
   const sent=['in_transit','partial','completed'].includes(status);
   await c.db.query(`insert into stock_transfers(id,source_id,destination_id,source_name,destination_name,captain_name,note,status,revision,
     shipping_reference,dispatched_at,dispatched_by) values($1,$2,$3,'S','D','C','',$4,1,$5,$6,$7)`,
    [tr,src,dst,status,sent?'REF'+k:null,sent?new Date():null,sent?'test':null]);
   const items=[...new Set(Array.from({length:int(1,4)},()=>pick(U)))];
   for(const p of items){
    const req=int(1,9),prep=int(0,req),ship=sent&&rand()<0.8?prep:0,recv=ship?int(0,ship):0;
    await c.db.query(`insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped,received) values($1,$2,'x',$3,$4,$5,$6)`,[tr,p,req,prep,ship,recv]);
    if(rand()<0.5)await c.db.query('insert into stock_reservations(transfer_id,warehouse_id,product_id,qty) values($1,$2,$3,$4)',[tr,src,p,int(1,5)]);
    routes.push({src,dst,p});
   }
  }
  // Peer stock transfers with reservations at the source.
  for(let k=0;k<12;k++){
   const pt=R(n++),src=pick(W);let dst=pick(W);while(dst===src)dst=pick(W);
   await c.db.query(`insert into naturecare_private.peer_transfers(id,kind,source_id,destination_id,sender_name,receiver_name,status,revision)
    values($1,'stock',$2,$3,'a','b',$4,1)`,[pt,src,dst,pick(['pending','accepted','cancelled'])]);
   const p=pick(U);
   await c.db.query('insert into stock_reservations(peer_transfer_id,warehouse_id,product_id,qty) values($1,$2,$3,$4)',[pt,src,p,int(1,4)]);
   routes.push({src,dst,p,peer:true});
  }
  // Supply claims on every route, often on a pair a transfer covers.
  for(const {o,lines} of orders)for(const l of lines){
   if(rand()>0.3)continue;
   const r=rand()<0.6?pick(routes):null;
   const src=r?r.src:pick(W);let dst=r?r.dst:pick(W);if(dst===src)dst=W.find(w=>w!==src);
   await c.db.query(`insert into order_supply_claims(order_id,product_id,warehouse_id,source_warehouse_id,route,qty,status)
    values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
    [o,r&&rand()<0.7?r.p:l.p,dst,src,r?.peer?'direct_peer':pick(['shipping','shipping','direct_main','direct_peer']),int(1,6),rand()<0.8?'open':'closed']);
  }
  // Availability rows: auto with soon lines and dates, and manual in every state.
  for(const p of U){
   if(rand()>0.18)continue;
   const manual=rand()<0.5,eta=rand()<0.4;
   await c.db.query(`insert into product_availability(product_id,mode,state,soon_line,eta_date,eta_source,blocked_visibility,label_text)
    values($1,$2,$3,$4,$5,$6,$7,$8) on conflict (product_id) do nothing`,
    [p,manual?'manual':'auto',pick(['available','out','soon','unavailable','provinces']),rand()<0.4,eta?'2027-02-01':null,
     eta||rand()<0.3?'شحنة':null,pick(['show','hide']),rand()<0.3?'نص':null]);
  }
  await c.db.query(`insert into product_availability_provinces(product_id,province_id)
   select a.product_id,p from product_availability a cross join unnest($1::uuid[]) with ordinality u(p,k)
   where a.state='provinces' and a.product_id=any($2::uuid[]) and k<=2 on conflict do nothing`,[geo.provinces,U]);
  // Cells whose label turns on one input, each in the warehouse of a captain who serves an area:
  // - ten of 10 in stock, one open order of 6 held 1 by the order and 5 by its reward order (nothing pending);
  // - ten boxes of 1 in stock whose sachet (5 a box, none in stock) has an open order of 3 (one box promised);
  // - five of 3 or 4 in stock with an open shipping claim of 6 from there, half covered by a transfer on the way.
  const cell=async(p,w,qty)=>{await c.db.query('delete from stock where product_id=$1',[p]);
   if(qty)await c.db.query('insert into stock(warehouse_id,product_id,qty) values($1,$2,$3)',[w,p,qty]);};
  const openOrder=async(cap,p,qty)=>{const o=R(n++);
   await c.db.query(`insert into orders(id,customer_name,customer_phone,status,captain_id,order_source,items_total,total,list_total)
    values($1,'Cell client','0933000000','new',$2,'marketer_app',0,0,0)`,[o,cap]);
   await c.db.query('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,$3,1,1,0)',[o,p,qty]);
   return o;};
  const captainOf=async w=>(await c.db.query('select id from captains where warehouse_id=$1 limit 1',[w])).rows[0].id;
  for(let k=0;k<10;k++){
   const p=spare[k],w=geo.warehouses[k],cap=await captainOf(w);
   await cell(p,w,10);
   const o=await openOrder(cap,p,6);
   await c.db.query('insert into stock_reservations(order_id,warehouse_id,product_id,qty) values($1,$2,$3,1)',[o,w,p]);
   await c.db.query('insert into stock_reservations(reward_order_id,warehouse_id,product_id,qty) values($1,$2,$3,5)',[o,w,p]);
  }
  for(let k=0;k<10;k++){
   const box=spare[10+k],sachet=spare[20+k],w=geo.warehouses[k],cap=await captainOf(w);
   await c.db.query('update products set pack_of=$1,pack_size=5 where id=$2',[box,sachet]);
   await cell(box,w,1);await cell(sachet,w,0);
   await openOrder(cap,sachet,3);
  }
  for(let k=0;k<5;k++){
   const p=spare[30+k],w=geo.warehouses[k],dst=geo.warehouses[k+5],tr=R(n++);
   await cell(p,w,3+k%2);
   const o=await openOrder(await captainOf(dst),p,6);
   await c.db.query(`insert into order_supply_claims(order_id,product_id,warehouse_id,source_warehouse_id,route,qty,status)
    values($1,$2,$3,$4,'shipping',6,'open')`,[o,p,dst,w]);
   await c.db.query(`insert into stock_transfers(id,source_id,destination_id,source_name,destination_name,captain_name,note,status,revision,
     shipping_reference,dispatched_at,dispatched_by) values($1,$2,$3,'S','D','C','','in_transit',1,'CELL',now(),'test')`,[tr,w,dst]);
   await c.db.query(`insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped) values($1,$2,'x',3,3,3)`,[tr,p]);
  }
 }finally{await c.db.exec('set session_replication_role=origin');}
 await c.raw('analyze');
 return {c,U,W,main,geo,rand,spare};
}

// Every product whose label differs between the batch and availability_label, and the batch's row count.
async function compare(c,ids){
 const rows=await c.raw(`with b as (select * from naturecare_private.catalogue_label_batch($1::uuid[]))
  select (select count(*) from b)::int n, (select count(distinct x) from unnest($1::uuid[]) x)::int asked,
   coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'want',naturecare_private.availability_label(x.id),'got',b.label))
    from (select distinct unnest($1::uuid[]) id) x left join b on b.product_id=x.id
    where b.label is distinct from naturecare_private.availability_label(x.id)),'[]') diff`,[ids]);
 return rows[0];
}

test('catalogue label batch | one pass gives every product the label availability_label gives it',async t=>{
 const {c,U,W,main,rand,geo,spare}=await world(t,20261221);
 const all=[...geo.grown,...(await c.raw('select id from products where not (id=any($1::uuid[])) order by id limit 60',[geo.grown])).map(r=>r.id)];
 // The cells' labels: the reward hold, the promised box and the uncovered claim each decide one.
 const cells=await c.raw(`select x, naturecare_private.availability_label(x) l from unnest($1::uuid[]) x`,[spare.slice(0,35)]);
 const avail=l=>l.state!=='out';
 assert.ok(cells.slice(0,10).every(r=>avail(r.l)),'held by the order and its reward order: nothing pending');
 assert.ok(cells.slice(10,20).every(r=>!avail(r.l)),'a box promised to its sachet');
 assert.deepEqual(cells.slice(30,35).map(r=>avail(r.l)),[false,true,false,true,false],'claims half covered by a transfer');
 const kinds=await c.raw(`select count(distinct naturecare_private.availability_label(x)::text)::int n from unnest($1::uuid[]) x`,[all]);
 assert.ok(kinds[0].n>=10,`varied labels: ${kinds[0].n}`);
 for(const [label,ids] of [['every product',all],['one product',[U[7]]],['a box and its sachets',[U[20],U[0],U[40],U[41],U[42]]],
  ['a random third, with repeats',[...all.filter(()=>rand()<0.33),U[3],U[3]]],['none',[]]]){
  const r=await compare(c,ids);
  assert.deepEqual(r.diff,[],`${label}: labels differ`);
  assert.equal(r.n,r.asked,`${label}: one row per asked product`);
 }
 // The main warehouse serving areas itself, then no stock reservations at all.
 const setMain=async w=>{await c.raw('update warehouses set is_main=false where is_main');await c.raw('update warehouses set is_main=true where id=$1',[w]);};
 await setMain(W[0]);
 assert.deepEqual((await compare(c,all)).diff,[],'a main warehouse that serves areas');
 await setMain(main);
 await c.db.exec('reset role;set session_replication_role=replica');
 await c.db.query('delete from stock_reservations');
 await c.db.exec('set session_replication_role=origin');
 assert.deepEqual((await compare(c,all)).diff,[],'no reservations');
});

// catalogue_labels computes its auto labels in that one pass: none of the per-warehouse, per-product functions runs,
// and availability_label runs only for a manual label.
test('catalogue label batch | catalogue_labels runs no per-product stock function',async t=>{
 const {c,geo}=await world(t,7);
 const visible=(await c.raw(`select p.id from products p join product_categories k on k.id=p.category_id and k.active
  where p.active and p.app_published and p.archived_at is null and p.id=any($1::uuid[])`,[geo.grown])).map(r=>r.id);
 const manual=Number((await c.raw("select count(*) n from product_availability where mode<>'auto' and product_id=any($1::uuid[])",[visible]))[0].n);
 const PER=['availability_label','availability_auto_scope','warehouse_net','stock_position','stock_position_before_packs',
  'queued_units','claims_uncovered','openable_units','promised_packs','free_units','supply_cover'];
 const db=c.db;
 await db.exec("reset role;begin;set local track_functions='all'");
 let got,calls;
 try{
  got=(await db.query('select coalesce(jsonb_object_agg(product_id,label),\'{}\') m from naturecare_private.catalogue_labels($1::uuid[])',[visible])).rows[0].m;
  calls=Object.fromEntries((await db.query('select funcname f,sum(calls)::int n from pg_stat_xact_user_functions where funcname=any($1) group by funcname',[PER])).rows.map(r=>[r.f,r.n]));
 }finally{await db.exec('rollback');}
 const want=(await c.raw('select coalesce(jsonb_object_agg(x,naturecare_private.availability_label(x)),\'{}\') m from unnest($1::uuid[]) x',[visible]))[0].m;
 assert.deepEqual(got,want,'catalogue_labels equals availability_label for every visible product');
 assert.ok((calls.availability_label??0)<=manual,`availability_label ran ${calls.availability_label} times for ${manual} manual labels`);
 for(const f of PER.slice(1))assert.equal(calls[f]??0,0,`${f} ran ${calls[f]} times`);
});
