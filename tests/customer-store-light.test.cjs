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
  const rest=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!HEAVY.includes(k)&&!['media','media_count','options'].includes(k)));
  assert.deepEqual(rest(l),rest(f));
  // The product read gives it whole.
  assert.deepEqual(await guest('select customer_product($1,$2)',[codes.sara,f.id]),{status:'open',product:f});
 }
 // Two products here, so the store's own fields weigh much; the products alone shrink by more than 40 %.
 assert.ok(JSON.stringify(lp).length<JSON.stringify(fp).length*0.6,'the light products are much lighter');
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
