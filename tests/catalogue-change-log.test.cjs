// T5 of the change-only catalogue (spec §4, §14, and the owner's corrections §20): every write that can change what a
// seller catalogue or the availability labels show leaves exactly the expected rows in
// naturecare_private.catalogue_changes, and nothing else. Each case runs one representative write in its own
// transaction (rolled back) on the delta fixture and compares the distinct (kind, key, aud, ord, patch) rows that
// transaction logged. A no-op update logs nothing. `patch` marks a write that changed only price, offer or points inputs
// (team margins, tiers, campaigns, offers, open margins, the product price), which the sync answers with field patches
// instead of full cards (§20.1). The last test measures what the capture costs on the order hot path (§4 budget).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');
const {deltaCatalogue,P,id,D}=require('./support/catalogue-delta-fixture.cjs');

const BASE=null;
// `ord`: the write may hide or show a card for some viewer (it drives the top-level keys, the order and the relations);
// `pos`: it may only move a card within the order (a rename, an option's position) (gap plan step 2).
const row=(kind,key=null,aud=null,{ord=false,patch=false,pos=false}={})=>[kind,key??'',aud??'',ord?'ord':'',patch?'patch':'',pos?'pos':''].join('|');
const sorted=a=>[...new Set(a)].sort();

async function setup(t){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 // Committed helpers some cases need: a second warehouse (transfers), a product nothing references (hard delete).
 c.w2=D(950);c.spare=D(951);
 await c.raw("insert into warehouses(id,name,province_id) values($1,'W2',$2)",[c.w2,c.province]);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,description)
  values($1,'Spare',40,10,$2,20,false,'spare')`,[c.spare,c.care]);
 return c;
}

// The rows one write logs: run it in a transaction, read the rows of that transaction's xid, roll back.
async function logged(c,write){
 const db=c.db;
 await db.exec('reset role;begin');
 try{
  await write();
  await db.exec('reset role');
  const rows=(await db.query(`select kind,key,aud,ord,patch,pos from naturecare_private.catalogue_changes
   where xid=pg_current_xact_id()`)).rows;
  return sorted(rows.map(r=>row(r.kind,r.key,r.aud,{ord:r.ord,patch:r.patch,pos:r.pos})));
 }finally{await db.exec('reset role;rollback');}
}
async function expectLog(c,label,write,expected){
 const got=await logged(c,write).catch(e=>{throw new Error(`${label}: ${e.message}`);});
 const want=sorted(typeof expected==='function'?await expected():expected);
 assert.deepEqual(got,want,label);
}
const fam=async(c,x)=>(await c.raw('select coalesce(family_id,id) f from products where id=$1',[x]))[0].f;

test('catalogue change log | products, media, relations, categories and collections',async t=>{
 const c=await setup(t);const q=(s,a)=>c.raw(s,a);
 const box=c.box,sachet=c.sachet;
 await expectLog(c,'a rename moves the card, it hides nothing',()=>q("update products set name='Tea box XL' where id=$1",[box]),[row('p',box,BASE,{pos:true})]);
 await expectLog(c,"an option's position moves its card",()=>q('update products set option_position=option_position+5 where id=$1',[c.dropLarge]),[row('p',c.dropLarge,BASE,{pos:true}),row('p',c.drop,BASE,{pos:true})]);
 await expectLog(c,'a text change',()=>q("update products set description='new' where id=$1",[box]),[row('p',box)]);
 await expectLog(c,'a price change that hides nothing is a field patch only',()=>q('update products set price=price+1 where id=$1',[box]),[row('p',box,BASE,{patch:true})]);
 await expectLog(c,'+1000 with no visibility flip',()=>q('update products set price=price+1000 where id=$1',[P(1)]),[row('p',P(1),BASE,{patch:true})]);
 await expectLog(c,'points only: a field patch in place',()=>q('update products set marketer_points=marketer_points+1 where id=$1',[box]),[row('p',box,BASE,{patch:true})]);
 await expectLog(c,'price and text together are a card',()=>q("update products set price=price+1,description='x' where id=$1",[box]),[row('p',box)]);
 // Visibility flips (ord): the drop rule (Drop999 at 999 is dropped for team B: a 15% discount gives an admin price of
 // 849.15, and B's margin of 0 rounds it to 849; at 1000 the admin price is 850, B sees it again), a price no team can
 // sell (the team price overflows), and a profit cap switched off or on.
 // (Its option member shares the family's price and the discount covers the family: both flip.)
 await expectLog(c,'a price that lifts the drop rule for one team',()=>q('update products set price=1000 where id=$1',[c.drop]),
  [row('p',c.drop,BASE,{ord:true,patch:true}),row('p',c.dropLarge,BASE,{ord:true,patch:true})]);
 await expectLog(c,'a price no team can sell',()=>q('update products set price=9999999999 where id=$1',[box]),[row('p',box,BASE,{ord:true,patch:true})]);
 await expectLog(c,'a profit cap switched off',()=>q('update products set marketer_profit_cap=null where id=$1',[box]),[row('p',box,BASE,{ord:true,patch:true}),row('a',box)]);
 await expectLog(c,'a profit cap changed',()=>q('update products set marketer_profit_cap=marketer_profit_cap+5 where id=$1',[box]),[row('p',box,BASE,{patch:true}),row('a',box)]);
 await expectLog(c,'a no-op update logs nothing',()=>q('update products set name=name,price=price where id=$1',[box]),[]);
 await expectLog(c,'console-only columns log nothing',()=>q("update products set cost=cost+1,supervisor_points=supervisor_points+1,barcode='6291041500213',manual_prices=not manual_prices,price_usd=1,cost_usd=1 where id=$1",[box]),[]);
 await expectLog(c,'hiding a product: its card and its label',()=>q('update products set active=false where id=$1',[box]),
  [row('p',box,BASE,{ord:true}),row('a',box)]);
 await expectLog(c,'a sachet resized: its label and its box',()=>q('update products set pack_size=12 where id=$1',[sachet]),
  [row('p',sachet),row('a',sachet),row('a',box)]);
 await expectLog(c,'a member leaves its family: both families',()=>q('update products set family_id=null,family_name=$2 where id=$1',[c.loose[1],'Musk travel']),
  // (Leaving a family also clears the member's option fields: it moves as well.)
  [row('p',c.loose[1],BASE,{ord:true,pos:true}),row('p',c.loose[0],BASE,{ord:true,pos:true})]);
 await expectLog(c,'a new product',()=>q(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,description)
  values($1,'Fresh',25,5,$2,20,true,'fresh')`,[D(960),c.care]),[row('p',D(960),BASE,{ord:true}),row('a',D(960))]);
 await expectLog(c,'a hard delete',()=>q('delete from products where id=$1',[c.spare]),[row('p',c.spare,BASE,{ord:true}),row('a',c.spare)]);
 await expectLog(c,'truncate is a complete set',()=>q('truncate products cascade'),[row('g')]);

 await expectLog(c,'media added',()=>q("insert into product_media(product_id,kind,url,alt) values($1,'image','https://images.example/x.png','x')",[box]),[row('p',box)]);
 await expectLog(c,'media size bookkeeping logs nothing',()=>q('update product_media set bytes=coalesce(bytes,0)+1,mime=$2 where product_id=$1',[P(1),'image/png']),[]);
 await expectLog(c,'media alt text',()=>q("update product_media set alt='rose' where product_id=$1",[P(1)]),[row('p',P(1))]);
 await expectLog(c,'a relation added and moved',()=>q("insert into product_relations(product_id,related_id,kind,position) values($1,$2,'complement',3)",[box,P(1)]),[row('p',box)]);
 await expectLog(c,'a relation removed',()=>q('delete from product_relations where product_id=$1',[P(1)]),[row('p',P(1))]);

 await expectLog(c,'a category renamed: top-level only',()=>q("update product_categories set name='Care+' where id=$1",[c.care]),[row('o')]);
 await expectLog(c,'a category image logs nothing',()=>q("update product_categories set image_url='https://images.example/c.png' where id=$1",[c.care]),[]);
 await expectLog(c,'a category switched off: every product in it',()=>q('update product_categories set active=false where id=$1',[c.hair]),async()=>{
  const ids=(await q('select id from products where category_id=$1',[c.hair])).map(r=>r.id);
  assert.ok(ids.length>10);
  return [row('o'),...ids.map(x=>row('p',x,BASE,{ord:true})),...ids.map(x=>row('a',x))];
 });
 await expectLog(c,'a collection renamed',()=>q("update product_collections set name='Evening' where id=$1",[id(61)]),[row('o')]);
 await expectLog(c,'a collection item added',()=>q('insert into product_collection_items(collection_id,product_id,position) values($1,$2,9)',[id(61),box]),
  [row('o'),row('p',box,BASE,{ord:true})]);
 await expectLog(c,'a collection item moved',()=>q('update product_collection_items set position=position+1 where collection_id=$1 and product_id=$2',[id(61),P(14)]),
  [row('o'),row('p',P(14),BASE,{ord:true})]);
 await expectLog(c,'the initial catalogue (the «new» rule)',()=>q('insert into naturecare_private.initial_catalogue(product_id) values($1) on conflict do nothing',[c.bulk[5]]),[row('p',c.bulk[5])]);
});

test('catalogue change log | offers, campaigns, margins, tiers, guidance and settings',async t=>{
 const c=await setup(t);const q=(s,a)=>c.raw(s,a);const O=c.offers;
 const cover=async o=>(await q('select naturecare_private.offer_cover_fams(o) f from product_offers o where id=$1',[o])).map(r=>r.f);
 // Every offer of the fixture, touched once: card kinds log their covered families (with ord for a discount, as a
 // field patch), a store-wide card offer is a complete set of patches, top-level kinds and styles log `o`, and an
 // offer with a total limit logs its id for the remaining lane.
 const offers=await q('select id,kind,scope,style,total_limit from product_offers order by id');
 assert.ok(offers.length>40);
 for(const o of offers){
  const card=['discount','bundle','gift','multibuy','delivery'].includes(o.kind);
  await expectLog(c,`offer ${o.id} (${o.kind}/${o.scope}/${o.style}) edited`,()=>q("update product_offers set description=description||'.' where id=$1",[o.id]),async()=>[
   ...(card&&o.scope==='all'?[row('g',null,BASE,{patch:true})]:[]),
   ...(card&&o.scope!=='all'?(await cover(o.id)).map(f=>row('p',f,BASE,{ord:o.kind==='discount',patch:true})):[]),
   ...(!card||o.style!=='regular'?[row('o')]:[]),
   ...(o.total_limit!=null?[row('r',o.id)]:[])]);
 }
 await expectLog(c,'an offer moved to other products logs both',()=>q('update product_offers set product_ids=$2 where id=$1',[O[2],[c.box]]),
  [row('p',P(1),BASE,{ord:true,patch:true}),row('p',c.box,BASE,{ord:true,patch:true})]);
 await expectLog(c,'an offer bookkeeping column logs nothing',()=>q('update product_offers set updated_at=now()+interval \'1 hour\',queue_position=coalesce(queue_position,0)+1 where id=$1',[O[2]]),[]);
 await expectLog(c,'a new limited bundle',()=>q(`insert into product_offers(id,title,kind,scope,product_ids,buy_qty,get_qty,total_limit,active)
  values($1,'Box 2+1','bundle','products',$2,2,1,5,true)`,[D(970),[c.box]]),[row('p',c.box,BASE,{patch:true}),row('r',D(970))]);
 await expectLog(c,'an offer deleted',()=>q('delete from product_offers where id=$1',[O[42]]),[row('p',P(1),BASE,{patch:true})]);
 await expectLog(c,'combo parts and basket gifts are top-level',()=>q('insert into product_offer_gifts(offer_id,product_id,position) values($1,$2,1)',[O[52],c.box]),[row('o')]);

 await expectLog(c,'a campaign for team A on a collection',()=>q(`insert into marketer_point_campaigns(title,collection_id,team_id,extra_points,starts_at,ends_at,active)
  values('Morning A2',$1,$2,2,now(),now()+interval '1 day',true)`,[id(61),c.teams.A]),async()=>
  (await q('select product_id from product_collection_items where collection_id=$1',[id(61)])).map(r=>row('p',r.product_id,c.teams.A,{patch:true})));
 await expectLog(c,'a campaign for everyone ended',()=>q("update marketer_point_campaigns set ends_at=now() where id=$1",[id(71)]),[row('p',P(8),BASE,{patch:true})]);

 await expectLog(c,'a team pin',()=>q('insert into team_product_margins(team_id,product_id,margin) values($1,$2,9)',[c.teams.A,c.box]),[row('m',c.box,c.teams.A,{ord:true,patch:true})]);
 await expectLog(c,'a team pin removed',()=>q('delete from team_product_margins where team_id=$1 and product_id=$2',[c.teams.A,P(1)]),[row('m',P(1),c.teams.A,{ord:true,patch:true})]);
 await expectLog(c,'a no-op pin update',()=>q('update team_product_margins set margin=margin where team_id=$1',[c.teams.A]),[]);
 await expectLog(c,'a team default margin: that team only, as patches',()=>q('update sales_teams set default_margin=default_margin+1 where id=$1',[c.teams.A]),[row('t',null,c.teams.A,{patch:true})]);
 await expectLog(c,'a team renamed: its top-level keys',()=>q("update sales_teams set name='Team A+' where id=$1",[c.teams.A]),[row('o',null,c.teams.A)]);
 await expectLog(c,'a team code or activity logs nothing (gate)',()=>q("update sales_teams set join_code='ZZZ2026X',active=not active where id=$1",[c.teams.C]),[]);
 await expectLog(c,'an open margin',()=>q('insert into naturecare_private.open_seller_margins(product_id) values($1)',[c.box]),[row('p',c.box,BASE,{patch:true})]);

 const latest=Number((await q('select max(revision) r from naturecare_private.marketer_tier_versions'))[0].r);
 const tiered=(await q('select product_id from naturecare_private.marketer_tier_products where revision=$1',[latest])).map(r=>r.product_id);
 assert.equal(tiered.length,3);
 await expectLog(c,'a product joins the tiers',()=>q('insert into naturecare_private.marketer_tier_products(revision,product_id) values($1,$2)',[latest,c.box]),[row('p',c.box,BASE,{patch:true})]);
 await expectLog(c,'a new tier revision, then the old one edited: only the latest list counts',async()=>{
  await q(`insert into naturecare_private.marketer_tier_versions(revision,enabled,bands)
   select revision+1,enabled,bands from naturecare_private.marketer_tier_versions where revision=$1`,[latest]);
  await q('insert into naturecare_private.marketer_tier_products(revision,product_id) values($1,$2)',[latest,c.box]);
 },tiered.map(x=>row('p',x,BASE,{patch:true})));
 await expectLog(c,'a new tier revision: the products of the old and new lists',()=>q(`insert into naturecare_private.marketer_tier_versions(revision,enabled,bands)
  select revision+1,enabled,bands from naturecare_private.marketer_tier_versions where revision=$1`,[latest]),tiered.map(x=>row('p',x,BASE,{patch:true})));
 await expectLog(c,'tiers on every product: a complete set of patches',()=>q(`insert into naturecare_private.marketer_tier_products(revision,product_id)
  select $1,id from products on conflict do nothing`,[latest]),[row('g',null,BASE,{patch:true})]);
 await expectLog(c,'tier bands edited',()=>q('update naturecare_private.marketer_tier_versions set enabled=not enabled where revision=$1',[latest]),tiered.map(x=>row('p',x,BASE,{patch:true})));
 await expectLog(c,'seller guidance',()=>q(`insert into naturecare_private.seller_guidance(revision,settings) select revision+1,settings from naturecare_private.seller_guidance order by revision desc limit 1`),[row('o')]);

 // The settings range: exactly the (team, product) pairs whose team price flips, computed here from the before and
 // after states (not from the trigger's formula).
 const validity=async()=>new Map((await q(`select t.id||'|'||p.id k,naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max) v
  from sales_teams t cross join products p cross join commerce_settings s left join team_product_margins m on m.team_id=t.id and m.product_id=p.id`)).map(r=>[r.k,r.v]));
 const before=await validity();
 let flips=[];
 await expectLog(c,'the supervisor range: the flipping pairs only',async()=>{
  await q('update commerce_settings set supervisor_max=11.5');
  const after=await validity();
  flips=[...after].filter(([k,v])=>before.get(k)!==v).map(([k])=>{const [team,product]=k.split('|');return row('m',product,team,{ord:true,patch:true});});
 },()=>flips);
 assert.ok(flips.length>50,`${flips.length} pairs flip`);
 await expectLog(c,'stock lead time: every label',()=>q('update commerce_settings set stock_lead_days=stock_lead_days+1'),[row('A')]);
 await expectLog(c,'ranking windows wait for the night',()=>q('update commerce_settings set new_days=new_days+1,popular_count=popular_count+1'),[]);
 await expectLog(c,'unrelated settings log nothing',()=>q('update commerce_settings set withdrawal_note=$1,team_capacity=team_capacity+1',['x']),[]);
});

test('catalogue change log | geography, stock and orders (labels and limited offers)',async t=>{
 const c=await setup(t);const q=(s,a)=>c.raw(s,a);const O=c.offers;
 await expectLog(c,'a province renamed: top-level, labels and its clearance offer',()=>q("update delivery_provinces set name='Halab' where id=$1",[c.provinceB]),
  [row('o'),row('A'),row('p',P(7),BASE,{patch:true})]);
 await expectLog(c,'an area fee',()=>q('update delivery_areas set delivery_fee=delivery_fee+1 where id=$1',[c.area]),[row('o'),row('A')]);
 await expectLog(c,'an area carrier logs nothing',()=>q('update delivery_areas set shipping_company_id=null where id=$1',[c.area]),[]);
 await expectLog(c,'the main warehouse',async()=>{
  await q('update warehouses set is_main=false where is_main');
  await q('update warehouses set is_main=true where id=$1',[c.w2]);
 },[row('A')]);
 await expectLog(c,'warehouse governorates log nothing',()=>q("update warehouses set governorate='x',governorates='{x}' where id=$1",[id(3)]),[]);
 await expectLog(c,'a captain moves warehouse',()=>q('update captains set warehouse_id=$2 where id=$1',[id(2),c.w2]),[row('A')]);
 await expectLog(c,'a captain phone logs nothing',()=>q("update captains set phone='0944000999' where id=$1",[id(2)]),[]);
 await expectLog(c,'the low-stock threshold',()=>q("insert into settings(key,value) values('low_stock','5') on conflict(key) do update set value=excluded.value"),[row('A')]);
 await expectLog(c,'another setting logs nothing',()=>q("insert into settings(key,value) values('currency','SYP') on conflict(key) do update set value=excluded.value||''"),[]);

 await expectLog(c,'stock moved',()=>q('update stock set qty=qty+1 where product_id=$1',[c.box]),[row('a',c.box)]);
 await expectLog(c,'stock untouched',()=>q('update stock set qty=qty where product_id=$1',[c.box]),[]);
 await expectLog(c,'stock in a new warehouse',()=>q('insert into stock(warehouse_id,product_id,qty) values($1,$2,4)',[c.w2,c.box]),[row('a',c.box)]);
 await expectLog(c,'a reservation',()=>q('insert into stock_reservations(order_id,warehouse_id,product_id,qty) values($1,$2,$3,1)',[id(907),id(3),c.box]),[row('a',c.box)]);
 await expectLog(c,'an availability decision',()=>q("insert into product_availability(product_id,mode,state) values($1,'manual','soon')",[c.box]),[row('a',c.box)]);
 await expectLog(c,'an availability area',()=>q('insert into product_availability_areas(product_id,area_id) values($1,$2)',[c.box,c.area]),[row('a',c.box)]);
 await expectLog(c,'an availability province',()=>q('insert into product_availability_provinces(product_id,province_id) values($1,$2)',[c.box,c.province]),[row('a',c.box)]);
 await expectLog(c,'a supply claim',()=>q(`insert into order_supply_claims(order_id,product_id,warehouse_id,source_warehouse_id,route,qty)
  values($1,$2,$3,$4,'shipping',1)`,[id(907),c.box,c.w2,id(3)]),[row('a',c.box)]);
 await expectLog(c,'a transfer and its line',async()=>{
  await q(`insert into stock_transfers(id,transfer_no,source_id,destination_id,source_name,destination_name,captain_name,note,status,revision,
   dispatched_at,dispatched_by,shipping_reference) values($1,99001,$2,$3,'W1','W2','-','','in_transit',1,now(),'admin','REF-1')`,[D(980),id(3),c.w2]);
  await q("insert into stock_transfer_items(transfer_id,product_id,name,requested,prepared,shipped) values($1,$2,'Tea box',2,2,2)",[D(980),c.box]);
 },[row('a',c.box)]);
 await expectLog(c,'a held line',()=>q(`insert into order_stock_holds(order_id,product_id,warehouse_id,needed,short,state,eta,eta_basis)
  values($1,$2,$3,2,1,'low',now()+interval '2 days','lead')`,[id(907),c.box,id(3)]),[row('a',c.box)]);
 await expectLog(c,'a transfer dispatched: its lines',async()=>{
  await q(`insert into stock_transfers(id,transfer_no,source_id,destination_id,source_name,destination_name,captain_name,note,status,revision)
   values($1,99002,$2,$3,'W1','W2','-','','draft',1)`,[D(981),id(3),c.w2]);
  await q("insert into stock_transfer_items(transfer_id,product_id,name,requested) values($1,$2,'Tea box',2)",[D(981),c.box]);
  await q("update stock_transfers set status='ready',revision=2 where id=$1",[D(981)]);
  await q("update stock_transfers set note='ok' where id=$1",[D(981)]);
 },[row('a',c.box)]);

 // Limited offers: a sale is the remaining lane (`u`), a restore or an edit `r`; lines of open orders move the labels.
 const open=id(907);  // a synthetic «new» order with one line of the limited clearance offer O7 on Rose
 assert.equal((await q('select status from orders where id=$1',[open]))[0].status,'new');
 await expectLog(c,'a sold line of a limited offer',()=>q(`insert into order_items(order_id,product_id,qty,unit_price,list_price,offer)
  values($1,$2,1,1,1,jsonb_build_object('id',$3::text,'role','discounted'))`,[open,P(7),O[7]]),[row('a',P(7)),row('u',O[7])]);
 await expectLog(c,'a line of an unlimited offer',()=>q(`insert into order_items(order_id,product_id,qty,unit_price,list_price,offer)
  values($1,$2,1,1,1,jsonb_build_object('id',$3::text,'role','discounted'))`,[open,P(1),O[2]]),[row('a',P(1))]);
 await expectLog(c,'a line with a non-offer id',()=>q(`insert into order_items(order_id,product_id,qty,unit_price,list_price,offer)
  values($1,$2,1,1,1,'{"id":"basket-5","role":"basket"}')`,[open,P(1)]),[row('a',P(1))]);
 await expectLog(c,'a line quantity edited',()=>q('update order_items set qty=qty+1 where order_id=$1',[open]),[row('a',P(1)),row('r',O[7])]);
 await expectLog(c,'a line untouched',()=>q('update order_items set qty=qty where order_id=$1',[open]),[]);
 await expectLog(c,'a line deleted',()=>q('delete from order_items where order_id=$1',[open]),[row('a',P(1)),row('r',O[7])]);
 await expectLog(c,'an order assigned (still open)',()=>q("update orders set status='assigned' where id=$1",[open]),[]);
 await expectLog(c,'an open order changes captain',()=>q('update orders set captain_id=$2 where id=$1',[open,id(2)]),[row('a',P(1))]);
 await expectLog(c,'an order cancelled: labels and the restored offer',()=>q("update orders set status='cancelled' where id=$1",[open]),[row('a',P(1)),row('r',O[7])]);
 await expectLog(c,'a delivered order returned: the restored offer only',()=>q("update orders set status='returned' where id=$1",[id(900)]),[row('r',O[1])]);
 await expectLog(c,'an order note logs nothing',()=>q("update orders set note='call first' where id=$1",[open]),[]);
});

test('catalogue change log | the capture is private, definer, path-less, and cheap on the order hot path',async t=>{
 const c=await setup(t);const q=(s,a)=>c.raw(s,a);
 const fns=await q(`select p.proname,p.prosecdef,p.proconfig,has_function_privilege('anon',p.oid,'execute') anon,
  has_function_privilege('authenticated',p.oid,'execute') auth,has_function_privilege('public',p.oid,'execute') pub
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='naturecare_private' and p.proname like 'catalogue\\_cap\\_%'`);
 assert.ok(fns.length>=25,`${fns.length} capture functions`);
 for(const f of fns){
  assert.equal(f.prosecdef,true,f.proname);assert.deepEqual(f.proconfig,['search_path=""'],f.proname);
  assert.deepEqual([f.anon,f.auth,f.pub],[false,false,false],f.proname);
 }
 for(const tbl of ['catalogue_changes','catalogue_compact','catalogue_log_state']){
  const [r]=await q(`select c.relrowsecurity rls,has_table_privilege('anon',c.oid,'select') anon,has_table_privilege('authenticated',c.oid,'select') auth
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='naturecare_private' and c.relname=$1`,[tbl]);
  assert.deepEqual(r,{rls:true,anon:false,auth:false},tbl);
 }
 assert.equal(Number((await q('select count(*) n from naturecare_private.catalogue_log_state'))[0].n),1);

 // Cost: the time spent inside the capture functions (pg_stat_xact_user_functions, self time) per stock statement,
 // per order line statement and per whole order (quote, submit, captain, cancel). PGlite runs Postgres in WebAssembly,
 // slower than a native server, so its numbers are an upper bound of the native ones; the spec budget is ≤ 0.2 ms per
 // statement and ≤ 2 ms per order (§4, §12).
 const db=c.db;
 const probe=async()=>{
  const r=(await db.query(`select (select coalesce(sum(self_time),0) from pg_stat_xact_user_functions
    where schemaname='naturecare_private' and funcname like 'catalogue\\_cap\\_%') t,
   (select coalesce(sum(calls),0) from pg_stat_xact_user_functions where schemaname='naturecare_private' and funcname like 'catalogue\\_cap\\_%') n,
   (select count(*) from naturecare_private.catalogue_changes where xid=pg_current_xact_id()) rows`)).rows[0];
  return {t:Number(r.t),n:Number(r.n),rows:Number(r.rows)};
 };
 const capTime=async()=>(await probe()).t;
 const N=200,counts={};
 await db.exec("reset role;begin;set local track_functions='all'");
 let stockMs,lineMs,orderMs,wallStock;
 try{
  let p0=await probe();const w0=performance.now();
  for(let i=0;i<N;i++)await db.query('update stock set qty=qty+1 where warehouse_id=$1 and product_id=$2',[id(3),c.bulk[i%50]]);
  wallStock=(performance.now()-w0)/N;
  let p1=await probe();
  stockMs=(p1.t-p0.t)/N;Object.assign(counts,{stock_calls:p1.n-p0.n,stock_rows:p1.rows-p0.rows});
  p0=p1;
  for(let i=0;i<N;i++)await db.query(`insert into order_items(order_id,product_id,qty,unit_price,list_price,offer)
   values($1,$2,1,1,1,jsonb_build_object('id',$3::text,'role','discounted'))`,[id(907),c.bulk[i%50],c.offers[2]]);
  p1=await probe();
  lineMs=(p1.t-p0.t)/N;Object.assign(counts,{line_calls:p1.n-p0.n,line_rows:p1.rows-p0.rows});
  let t0;
  // A whole marketer order through the real RPCs: two lines, one of them a limited offer. The first order of a
  // session also compiles the capture functions' plans; the second, measured, is what a pooled connection pays.
  const lifecycle=async key=>{
   const lines=JSON.stringify([{product_id:P(1),qty:1,profit:2},{product_id:P(7),qty:1,profit:2}]);
   await c.as('A1','commerce_quote_order');
   const quote=Object.values((await db.query('select commerce_quote_order($1,$2,$3::jsonb) r',[c.province,c.area,lines])).rows[0])[0];
   await c.as('A1','commerce_submit_order');
   const order=Object.values((await db.query('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb) r',[key,quote.revision,c.province,c.area,
    JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),lines])).rows[0])[0];
   await db.exec('reset role');
   await db.query('update orders set captain_id=$1 where id=$2',[id(2),order]);
   await db.query("update orders set status='assigned' where id=$1",[order]);
   await db.query("update orders set status='cancelled' where id=$1",[order]);
  };
  await lifecycle(D(990));
  p0=await probe();
  await lifecycle(D(991));
  p1=await probe();
  orderMs=p1.t-p0.t;Object.assign(counts,{order_calls:p1.n-p0.n,order_rows:p1.rows-p0.rows});
 }finally{await db.exec('reset role;rollback');}
 t.diagnostic(JSON.stringify({stock_statement_ms:+stockMs.toFixed(4),stock_statement_wall_ms:+wallStock.toFixed(3),order_line_statement_ms:+lineMs.toFixed(4),order_lifecycle_ms:+orderMs.toFixed(3),
  ...counts}));
 // Hardware-independent: one capture call and one log row per hot statement, at most 12 log rows per order (§13).
 assert.deepEqual([counts.stock_calls,counts.stock_rows],[N,N],'one capture call and one row per stock statement');
 assert.deepEqual([counts.line_calls,counts.line_rows],[N,N],'one capture call and one row per order-line statement');
 assert.ok(counts.order_rows<=12,`${counts.order_rows} log rows per order lifecycle`);
 assert.ok(counts.order_calls<=12,`${counts.order_calls} capture calls per order lifecycle`);
 // Time: a loose guard against a capture that starts scanning (PGlite in WebAssembly, possibly on a loaded CI runner,
 // is several times slower than a native server, where these measure about 0.05, 0.09 and 0.7 ms).
 assert.ok(stockMs<=1,`${stockMs} ms of capture per stock statement`);
 assert.ok(lineMs<=1,`${lineMs} ms of capture per order line statement`);
 assert.ok(orderMs<=10,`${orderMs} ms of capture per order lifecycle`);
});
