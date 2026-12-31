// The light store read (customer store v2): customer_store_light(code, known) answers what customer_store_sync answers,
// with every product's description, usage, ingredients and warnings left out and its pictures cut to the first one the
// app would draw (and media_count); customer_product(code, id) gives one product whole. Both come from customer_store
// itself, so light + product equal customer_store field by field, on a store with options, pictures, a seller offer,
// a NatureCare deal and pins. The store says whether chat is open to its guests (store.chat), inside the hash.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1),OIL=id(4),day=86400000,iso=ms=>new Date(Date.now()+ms).toISOString();
const HEAVY=['description','usage','ingredients','warnings'];

test('customer store light | the light read plus the product read is the store, field by field',async t=>{
 const s=await shop(t);
 const {c,codes}=s;
 const [{category_id}]=await c.raw('select category_id from products where id=$1',[ROSE]);
 await c.as('admin');
 const img=n=>({kind:'image',url:'https://images.example/'+n+'.png',thumb:'https://images.example/'+n+'-s.png',alt:n});
 await c.save('product',ROSE,{category_id,profit_cap:20,published:true,description:'كريم الورد '.repeat(40),usage:'صباحًا',
  ingredients:'ماء الورد',warnings:'للاستعمال الخارجي',media:[{kind:'video',url:'https://v.example/r.mp4',thumb:'https://images.example/v.png'},img('rose'),img('rose2')]});
 await c.save('product',OIL,{category_id,profit_cap:20,published:true,description:'زيت',media:[img('oil')]});
 const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[ROSE,
  JSON.stringify({option_name:'اللون',options:[{id:ROSE,value:'أحمر',swatch:'#c0392b'},{value:'وردي',swatch:'#f5a3b5'}]})]);
 const PINK=family.options[1].id;
 for(const [p,v] of [[PINK,7],[OIL,5]])await c.call('Sara','select marketer_save_profit($1,$2)',[p,v]);
 await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({starts_at:iso(-day),active:true,
  title:'توصيل مجاني مع الورد',kind:'delivery',scope:'products',product_ids:[ROSE]})]);
 const open=await c.call('Sara','select showcase_open()');
 await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...open.draft,pins:[{id:ROSE,note:'المفضل'}],
  offers:[{id:'oil-off',kind:'discount',product_id:OIL,discount_type:'amount',discount_value:2,ends_at:null}]}),open.draft_revision]);
 await s.publish('Sara','معرض سارة');
 const guest=async(sql,params)=>{
  await c.db.exec('reset role');
  await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
  await c.db.exec('set role anon');
  try{return Object.values((await c.db.query(sql,params)).rows[0])[0];}finally{await c.db.exec('reset role');}
 };
 const full=await guest('select customer_store($1)',[codes.sara]);
 const light=await guest('select customer_store_light($1)',[codes.sara]);
 assert.equal(light.status,'open');
 assert.match(light.hash,/^[0-9a-f]{32}$/);
 // Everything but the products is the store's, with store.chat (off by default).
 const {products:fp,...fullRest}=full, {products:lp,hash,...lightRest}=light;
 assert.deepEqual(lightRest,{...fullRest,store:{...fullRest.store,chat:false}});
 assert.deepEqual(lp.map(p=>p.id),fp.map(p=>p.id));
 const rose=fp.find(p=>p.id===ROSE);
 assert.ok(rose.offer||rose.deals.length,'the fixture has a deal on the rose');
 // A seller's offer is the store's (`offers`), not the product's.
 assert.deepEqual(full.offers.map(o=>o.id),['oil-off'],'the fixture has a seller offer on the oil');
 for(const f of fp){
  const l=lp.find(p=>p.id===f.id);
  for(const k of HEAVY)assert.equal(k in l,false,k);
  assert.equal(l.media_count,f.media.length);
  // The first picture the app draws: an image, else a video with its thumb.
  const pick=m=>m.find(x=>x.kind==='image'||x.kind==='panorama')??m.find(x=>x.kind==='video'&&x.thumb)??m.find(x=>x.kind==='spin360');
  assert.deepEqual(l.media,pick(f.media)?[pick(f.media)]:[]);
  assert.deepEqual(l.options,f.options.map(o=>({id:o.id,value:o.value,swatch:o.swatch,price:o.price,available:o.available,
   media:pick(o.media)?[pick(o.media)]:[]})));
  const rest=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!HEAVY.includes(k)&&!['media','media_count','options','dv'].includes(k)));
  assert.match(l.dv,/^[a-zA-Z0-9+/]{16}$/);
  assert.deepEqual(rest(l),rest(f));
  // The product read gives it whole.
  assert.deepEqual(await guest('select customer_product($1,$2)',[codes.sara,f.id]),{status:'open',product:f});
 }
 // Two products here, so the store's own fields weigh much; the products alone shrink by more than 40 %.
 assert.ok(JSON.stringify(lp).length<JSON.stringify(fp).length*0.6,`light ${JSON.stringify(lp).length} vs full ${JSON.stringify(fp).length}`);
 // The handshake: the same copy is the same; a store change, or chat turned on, is not.
 assert.deepEqual(await guest('select customer_store_light($1,$2)',[codes.sara,hash]),{status:'same',hash});
 await c.raw('update naturecare_private.customer_chat_settings set enabled=true');
 const chat=await guest('select customer_store_light($1,$2)',[codes.sara,hash]);
 assert.deepEqual([chat.status,chat.store.chat],['open',true]);
 assert.notEqual(chat.hash,hash);
 // A product that is not shown is gone, never why; a store that is not open answers as customer_store does.
 assert.deepEqual(await guest('select customer_product($1,$2)',[codes.sara,id(99)]),{status:'gone'});
 await c.call('Sara','select showcase_set_status($1)',['paused']);
 const paused=await guest('select customer_store($1)',[codes.sara]);
 assert.deepEqual(await guest('select customer_store_light($1)',[codes.sara]),paused);
 assert.deepEqual(await guest('select customer_product($1,$2)',[codes.sara,ROSE]),paused);
 assert.deepEqual(await guest('select customer_product($1,$2)',['ZZZZZ9',ROSE]),{status:'not_found'});
});

test('customer store | skip unchanged builds, catch a detail-only change and never extend a revoked store',async t=>{
 const {c,codes}=await shop(t);
 const {db}=c;
 await db.exec(`reset role; create sequence public.build_count; alter function public.customer_store(text) rename to measured_customer_store;
   create function public.customer_store(p_code text) returns jsonb language plpgsql volatile security definer set search_path='' as $$
   begin perform nextval('public.build_count');return public.measured_customer_store(p_code);end $$;`);
 const query=async (sql, params)=>(await db.query(sql,params)).rows[0].r;
 const light=(h=null)=>query("select customer_store_light($1,$2) r",[codes.sara,h]);
 const count=async()=>Number(await query("select last_value r from build_count"));
 // Measure the window starting *before* the first build. Studio ads switch on the minute.
 const minute=()=>query("select date_trunc('minute',statement_timestamp())::text r");
 const start=await minute();
 const first=await light();
 assert.equal(first.status,'open');
 const base=await count();
 for(let i=0;i<5;i++)assert.deepEqual(await light(first.hash),{status:'same',hash:first.hash});
 assert.ok(await count()-base <= ((await minute())===start?0:1));
 await db.query("update public.products set warnings='تنبيه جديد' where id=$1",[ROSE]);
 const changed=await light(first.hash);
 assert.equal(changed.status,'open');
 assert.notEqual(changed.products[0].dv,first.products[0].dv);
 assert.equal((await light(changed.hash)).status,'same');
 const current=await count();
 await db.exec("update naturecare_private.store_validator set checked_at=now()-interval '61 seconds'");
 assert.equal((await light(changed.hash)).status,'same');
 assert.equal(await count(),current+1);
 await db.exec("update naturecare_private.customer_chat_settings set enabled=true");
 assert.equal((await light(changed.hash)).store.chat,true);
 const saved=await light();
 await db.exec("insert into naturecare_private.catalogue_changes(kind) values ('g')");
 const beforeReset=await count();
 assert.equal((await light(saved.hash)).status,'same');
 assert.equal(await count(),beforeReset+1,'a reset requires a full calculation even if the answer is identical');
 await db.exec("begin");
 try{
   await db.query("update public.products set warnings='تجربة تراجع' where id=$1",[ROSE]);
   assert.equal((await light(saved.hash)).status,'open');
 }finally{await db.exec('rollback');}
 assert.equal((await light(saved.hash)).status,'same');
 assert.equal((await light('wrong')).status,'open');
 const last=await light();
 await c.call('Sara','select showcase_set_status($1)',['paused']);
 await db.exec('reset role');
 assert.equal((await light(last.hash)).status,'paused');
 await db.exec('set role anon');
 await assert.rejects(db.query('select * from naturecare_private.store_validator'),/permission denied/);
});

test('reference rollback | restore function definitions and grants, retain checked returns for installed captains',async t=>{
 const fs=require('node:fs'),path=require('node:path');
 const {bootstrap}=require('./database-fixture.cjs');
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(); t.after(()=>db.close());
 const root=path.join(__dirname,'..','supabase','migrations');
 const first='20261231122000_store_reference.sql',last='20261231122300_captain_reference.sql';
 const files=fs.readdirSync(root).sort().filter(file=>file<=last);
 const slice=files.filter(file=>file>=first);
 assert.equal(slice.length,4); assert.equal(slice[0],first); assert.equal(slice.at(-1),last);
 const rows=async sql=>(await db.query(sql)).rows;
 const signatures=()=>rows(`select p.oid::regprocedure::text as signature,md5(pg_get_functiondef(p.oid)) as body,p.proacl::text acl
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private')
  and p.prokind='f' and p.proname<>'captain_checked_return' order by 1`);
 const retained=()=>rows(`select pg_get_functiondef(p.oid) as body,p.proacl::text acl,
  has_function_privilege('authenticated',p.oid,'execute') as app,has_function_privilege('anon',p.oid,'execute') as guest
  from pg_proc p where p.oid=to_regprocedure('public.captain_checked_return(uuid,uuid,text,text,numeric,text)')`);
 let before;
 await bootstrap(db,{migrationFiles:files,beforeMigration:async file=>{if(file===first)before=await signatures();}});
 const guard=await retained();
 assert.equal(guard.length,1); assert.equal(guard[0].app,true); assert.equal(guard[0].guest,false);
 const revision=async()=> (await rows("select naturecare_private.sales_reference_revisions(null,null,null,false)->>'places' as token"))[0].token;
 // A previously allocated marker may become visible after a higher one.
 const old=await revision();
 await db.exec("insert into naturecare_private.reward_places_revision(revision) overriding system value values(-1)");
 assert.equal(await revision(),'-1,'+old);
 await db.exec('update public.delivery_areas set name=name where false');
 const compact=await revision(); assert.match(compact,/^\d+$/); assert.notEqual(compact,old);
 await db.exec('begin; update public.delivery_provinces set name=name where false; rollback');
 assert.equal(await revision(),compact);
 const rollback=fs.readFileSync(path.join(__dirname,'../docs/verification/reference-cache-rollback.sql'),'utf8');
 await db.exec(rollback);
 assert.deepEqual(await signatures(),before);
 assert.deepEqual(await retained(),guard);
 assert.deepEqual(await rows("select relname from pg_class where relnamespace='naturecare_private'::regnamespace and relname in ('reward_places_revision','store_validator')"),[]);
 for(const file of slice)await db.exec(fs.readFileSync(path.join(root,file),'utf8'));
 assert.deepEqual(await retained(),guard);
});
