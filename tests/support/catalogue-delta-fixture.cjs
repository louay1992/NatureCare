/* The shared fixture of the change-only catalogue sync tests (catalogue-delta spec §14), on the real migration chain.
   It starts from the offer engine's fixture (every offer kind and scope, families, collections, club campaigns, the
   role matrix, a published store) and adds what the delta needs:
   - three teams: A with its default margin, B with 300 pinned margins, a team campaign and one margin-0 pair, and C
     with no members;
   - B's supervisor, a deputy and a manager (the leader shop);
   - families with a hidden head, an option family, a member that can go standalone, and a box with sachets
     (`pack_of`);
   - a store-wide offer, a limited and exhausting offer, a clearance offer with provinces;
   - relations to hidden products, tiers, open margins, guidance, and the discount drop case (price 999, 15% off,
     margin 0) used both as a relation target and as a family head;
   - delivered sales spread over days and products, so that the «الأكثر طلباً» and «وصل حديثاً» ranks differ by team.

   `deltaCatalogue(db)` needs only a database on which the chain (or the chain up to a given migration) has run, so a
   test can seed it from bootstrap's beforeMigration hook and read the old answers before a migration runs. */
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,userId}=require('../database-fixture.cjs');
const {catalogue,P,capture}=require('../catalogue-offer-fixture.cjs');

const D=n=>id(2000+n);                       // the delta fixture's own rows
const BULK=300;                               // B pins a margin on each of these products
const day=86400000;

async function deltaCatalogue(db,prefix='dlt'){
 const c=await catalogue(db,prefix);
 const {raw,save,call}=c;
 c.D=D;

 // Team C: a supervisor and no members. B's supervisor, the deputy and the manager come from the offer fixture.
 c.emails.supC=prefix+'-supc@test';
 await seedAccount(db,c.emails.supC);
 await raw(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
  values($1,$2,$3,'supervisor','رهف المشرفة','0911000085')`,[userId(c.emails.supC),D(80),userId(c.emails.admin)]);
 c.teams.C=await save('team',null,{name:'Team C',join_code:prefix.toUpperCase()+'C2026',supervisor_email:c.emails.supC,default_margin:11});

 // A margin of 0 is a valid pin (the drop case below needs it); the teams' defaults stay inside the range.
 await raw('update commerce_settings set supervisor_min=0');

 // The drop case: Drop999 costs 999 and a 15% discount brings its admin price to 849.15. Team B pins a margin of 0, so
 // its team price before the offer is 999 (visible) and after the offer round(849.15) = 849, below the offer price:
 // B's sellers lose it (supervisor_unit_price is null). It heads a family (option «كبير», 1200) and is a relation
 // target of Rose.
 c.drop=D(1);c.dropLarge=D(2);
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,
   family_id,family_name,option_name,option_value,option_position) values
  ($1,'Drop999',999,400,$2,20,true,now()-interval '3 days','drop',null,'Drop999','الحجم','عادي',0)`,[c.drop,c.care]);
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,
   family_id,option_value,option_position) values
  ($1,'Drop999 large',1200,500,$3,20,true,now()-interval '3 days','drop large',$2,'كبير',1)`,[c.dropLarge,c.drop,c.care]);
 await raw("insert into team_product_margins(team_id,product_id,margin) values($1,$2,0)",[c.teams.B,c.drop]);
 c.offers.drop=D(500);
 await raw(`insert into product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Drop999 -15%','discount','products',array[$2]::uuid[],'percent',15,80,true,now()-interval '3 days',array['customer','personal'])`,[c.offers.drop,c.drop]);

 // A family whose head is hidden (not published) while its two options are on sale.
 c.hiddenHead=D(3);c.hiddenOptions=[D(4),D(5)];
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,
   family_id,family_name,option_name,option_value,option_position) values
  ($1,'Henna',80,30,$2,20,true,now()-interval '1 day','head',null,'Henna','اللون','بني',0)`,[c.hiddenHead,c.hair]);
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,
   family_id,option_value,option_position) values
  ($1,'Henna red',85,30,$4,20,true,now()-interval '1 day','red',$3,'أحمر',1),
  ($2,'Henna black',90,30,$4,20,true,now()-interval '1 day','black',$3,'أسود',2)`,[...c.hiddenOptions,c.hiddenHead,c.hair]);
 // The options take the head's terms (price, publication); only the head is switched off.
 await raw('update products set active=false where id=$1',[c.hiddenHead]);

 // A family of two whose second member can leave it and stand alone (the delta tests move it).
 c.loose=[D(6),D(7)];
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,
   family_id,family_name,option_name,option_value,option_position) values
  ($1,'Musk',60,20,$2,20,true,now()-interval '6 days','musk',null,'Musk','الحجم','50 مل',0)`,[c.loose[0],c.care]);
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,
   family_id,option_value,option_position) values
  ($1,'Musk travel',30,10,$3,20,true,now()-interval '6 days','musk travel',$2,'10 مل',1)`,[c.loose[1],c.loose[0],c.care]);

 // A box of 10 sachets: the sachet's availability follows the box's stock.
 c.box=D(8);c.sachet=D(9);
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description) values
  ($1,'Tea box',100,40,$3,20,true,now()-interval '8 days','box'),($2,'Tea sachet',12,4,$3,20,true,now()-interval '8 days','sachet')`,[c.box,c.sachet,c.care]);
 await raw('update products set pack_of=$1,pack_size=10 where id=$2',[c.box,c.sachet]);
 await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,3),($1,$3,0)',[id(3),c.box,c.sachet]);

 // 300 products that team B pins (5 to 15%, and blocks every 50th), published over the last 60 hours.
 c.bulk=Array.from({length:BULK},(_,i)=>D(100+i));
 await raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,marketer_points)
  select b.id,'Bulk '||lpad(b.n::text,3,'0'),20+(b.n*7)%480,5+(b.n*3)%100,case when b.n%2=0 then $2::uuid else $3::uuid end,20,true,
   now()-make_interval(hours=>(b.n/5)::int),'bulk '||b.n,b.n%5
  from unnest($1::uuid[]) with ordinality b(id,n)`,[c.bulk,c.care,c.hair]);
 await raw(`insert into team_product_margins(team_id,product_id,margin,pin_blocked)
  select $1,b.id,5+(b.n%11),b.n%50=0 from unnest($2::uuid[]) with ordinality b(id,n)`,[c.teams.B,c.bulk]);
 await raw('insert into stock(warehouse_id,product_id,qty) select $1,x,5 from unnest($2::uuid[]) x',[id(3),[...c.bulk,c.drop,c.dropLarge,...c.hiddenOptions,...c.loose]]);

 // A store-wide offer: one off everything, for customers and personal orders.
 c.offers.all=D(501);
 await raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Store-wide -1','discount','all','amount',1,90,true,now()-interval '2 days',array['customer','personal'])`,[c.offers.all]);

 // Relations: Rose to a hidden product, to Oil and to Drop999; Oil to the hidden head's options.
 await raw(`insert into product_relations(product_id,related_id,kind,position) values
  ($1,$2,'complement',0),($1,$3,'complement',1),($1,$4,'alternative',0),($3,$5,'alternative',0)`,[P(1),P(40),P(2),c.drop,c.hiddenOptions[0]]);

 // Tiers, open margins and guidance.
 await raw(`insert into naturecare_private.marketer_tier_products(revision,product_id)
  select (select max(revision) from naturecare_private.marketer_tier_versions),x from unnest($1::uuid[]) x`,[[P(5),c.bulk[0],c.bulk[1]]]);
 await raw('insert into naturecare_private.open_seller_margins(product_id) values($1),($2)',[P(3),c.bulk[2]]);
 await raw(`insert into naturecare_private.seller_guidance(revision,settings)
  select revision+1,settings||jsonb_build_object('open',jsonb_build_array($1::text)) from naturecare_private.seller_guidance order by revision desc limit 1`,[P(3)]);

 // Team B's own campaign on a bulk product; B's sellers also lose the 50th bulk product (blocked pin).
 await raw(`insert into marketer_point_campaigns(id,title,product_id,team_id,extra_points,starts_at,ends_at,active)
  values($1,'B bulk week',$2,$3,4,now()-interval '1 day',now()+interval '4 days',true)`,[D(600),c.bulk[10],c.teams.B]);

 // Delivered sales over the last days. Bulk 050 (blocked for B) sells the most, so A's and B's best sellers differ.
 const sales=[[c.bulk[49],30,1],[c.bulk[3],20,2],[P(6),18,3],[c.drop,15,1],[c.dropLarge,9,4],[c.hiddenOptions[1],12,2],
  [c.loose[1],11,5],[P(2),10,6],[c.bulk[120],8,2],[c.bulk[200],7,3],[P(30),6,1],[c.sachet,5,2],[P(14),4,7],[c.bulk[7],3,8],
  [P(9),2,9],[c.bulk[250],2,40],[P(11),1,3]];
 await db.exec('reset role;set session_replication_role=replica');
 for(const [k,[product,qty,ago]] of sales.entries()){
  await db.query(`insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at,items_total,total,list_total)
   values($1,'Client','0933000000','delivered',now()-make_interval(days=>$2),now()-make_interval(days=>$2),0,0,0)`,[D(700+k),ago]);
  await db.query('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,$3,1,1,0)',[D(700+k),product,qty]);
 }
 await db.exec('set session_replication_role=origin');
 return c;
}

// The same matrix of answers as the offer engine's parity tests, plus the availability labels (whose `checked_at` is
// the call's time and is left out).
const LABELS=['anon','customer','pending','A1','A2','B1','sup','supB','deputy','manager','cap1','admin'];
async function captureAll(c){
 const out=await capture(c);
 for(const role of LABELS){
  await c.db.exec('savepoint labels');
  try{
   await c.as(role,'marketer_availability_catalogue');
   const r=(await c.db.query('select marketer_availability_catalogue() - \'checked_at\' r')).rows[0].r;
   out[`${role} · marketer_availability_catalogue`]=JSON.stringify(r);
  }catch(e){out[`${role} · marketer_availability_catalogue`]=`error ${e.code}: ${e.message}`;}
  finally{await c.db.exec('rollback to savepoint labels;release savepoint labels;reset role');}
 }
 return out;
}

// Every public function's identity: name and argument list (PostgREST resolves an RPC by name and named arguments).
async function signatures(db){
 return (await db.query(`select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' s from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by 1`)).rows.map(r=>r.s);
}

// The chain up to (not including) `before`; the hook seeds the fixture, opens the transaction the following
// migrations run in (one now() for every answer), and runs `inside` there. `until` stops the chain after that file.
// `order` replaces filename order (production's real order, tests/support/production-order.cjs), and `beforeMigration`
// runs before every file (production's Supabase defaults and stubs).
async function chainAround(t,{before,until,inside,order,beforeMigration}){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 const all=order??fs.readdirSync(path.join(__dirname,'../../supabase/migrations')).sort();
 const files=until?all.filter(f=>f<=until):all;
 let c,state;
 await bootstrap(db,{availability:true,migrationFiles:files,beforeMigration:async file=>{
  await beforeMigration?.(file,db);
  if(file!==before)return;
  c=await deltaCatalogue(db);
  // A seller's first showcase_open creates her store with a random code; create them now, outside the comparison.
  for(const role of ['A2','B1','sup','supB'])await c.call(role,'select showcase_open()');
  await db.exec('begin');
  state=await inside(c);
 }});
 return {db,c,state};
}

module.exports={deltaCatalogue,captureAll,signatures,chainAround,D,P,id,claims,seedAccount,userId,BULK,day};
