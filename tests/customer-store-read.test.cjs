// The customer's store (docs/customer-app-plan.ar.md, phase 2): a guest who opens a seller's link reads her published
// showcase, and only that, on the real migration chain. What reaches the guest is the published arrangement of an active
// store, its visible products and options at the prices customers pay, and nothing a seller or the company keeps to
// itself: no cost, profit, ceiling, points, draft, phone or account.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);
// Keys that must never reach a guest, at any depth.
const PRIVATE=['cost','max_profit','profit_cap','profit','published_profit','prices','marketer_points','point_campaigns',
 'supervisor_points','saved_profit','draft','draft_revision','phone','seller_auth_id','auth_user_id','member','membership_id',
 'team_id','profit_after','free_cost','customer_price','live_price','status_note','regular_cost'];
const keysOf=(v,out=new Set())=>{
 if(Array.isArray(v))v.forEach(x=>keysOf(x,out));
 else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){out.add(k);keysOf(x,out);}
 return out;
};

test('customer store | a guest reads the published showcase and nothing private',async t=>{
 const c=await company('cstore');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000701',c.teams.A,'sup');
  await c.marketer('Nour',id(21),id(121),'Nour','0900000702',c.teams.A,'sup');
  const [{category_id}]=await c.raw('select category_id from products where id=$1',[ROSE]);
  await c.as('admin');
  for(const [p,name] of [[ROSE,'rose'],[OIL,'oil']])
   await c.save('product',p,{category_id,profit_cap:20,published:true,description:name,
    media:[{kind:'image',url:'https://images.example/'+name+'.png',alt:name}]});
  const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[ROSE,
   JSON.stringify({option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'وردي'}]})]);
  const PINK=family.options[1].id;
  // A real guest: the anon role with the claims PostgREST gives a request without a session, never the claims of
  // whoever called last.
  const guest=async code=>{await c.db.exec('reset role');
   await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
   await c.db.exec('set role anon');
   return (await c.db.query('select customer_store($1) r',[code])).rows[0].r;};
  const open=name=>c.call(name,'select showcase_open()');
  const save=async(name,change)=>{const s=await open(name);
   return c.call(name,'select showcase_save($1::jsonb,$2)',[JSON.stringify(change(s.draft)),s.draft_revision]);};
  const publish=async name=>{const s=await open(name);return c.call(name,'select showcase_publish($1)',[s.draft_revision]);};

  // Mira: red Rose at 5, Oil at 3, the pink option without a profit. She pins Rose, picks Oil, and builds a routine
  // of both; then she publishes.
  for(const [p,v] of [[ROSE,5],[OIL,3]])await c.call('Mira','select marketer_save_profit($1,$2)',[p,v]);
  await save('Mira',d=>({...d,identity:{...d.identity,display_name:'معرض ميرا',bio:'عناية طبيعية',welcome:'أهلاً بكِ',
   reply_hours:{from:'09:00',to:'21:00'}},pins:[{id:ROSE,note:'أستعمله كل صباح'}],picks:[OIL],
   collections:[{id:'morning',name:'الصباح',product_ids:[ROSE,OIL]}],
   routines:[{id:'day',name:'روتين اليوم',note:'',steps:[{product_id:ROSE,label:'تونر'},{product_id:OIL,label:'زيت'}]}]}));
  await publish('Mira');
  const code=(await open('Mira')).store.code;

  await t.test('a wrong or malformed code is simply not found',async()=>{
   for(const bad of ['ZZZZZ9','abc',"' or 1=1 --",'',null])assert.deepEqual(await guest(bad),{status:'not_found'});
  });

  await t.test('the guest sees her identity, her arrangement and her products at the prices customers pay',async()=>{
   const s=await guest(code);
   assert.equal(s.status,'open');
   assert.deepEqual([s.store.code,s.store.display_name,s.store.bio,s.store.welcome],[code,'معرض ميرا','عناية طبيعية','أهلاً بكِ']);
   assert.deepEqual(s.store.reply_hours,{from:'09:00',to:'21:00'});
   const rose=s.products.find(p=>p.id===ROSE), oil=s.products.find(p=>p.id===OIL);
   // Team price 110 and her 5; the pink option has no profit, so customers do not see it.
   assert.equal(rose.price,115);
   assert.deepEqual(rose.options.map(o=>[o.id,o.value,o.price]),[[ROSE,'أحمر',115]]);
   assert.equal(rose.option_name,'اللون');
   assert.equal(oil.price,58);
   assert.equal(rose.media[0].url,'https://images.example/rose.png');
   assert.deepEqual(s.pins,[{id:ROSE,note:'أستعمله كل صباح'}]);
   assert.deepEqual(s.picks,[OIL]);
   assert.deepEqual(s.collections,[{id:'morning',name:'الصباح',product_ids:[ROSE,OIL]}]);
   assert.deepEqual(s.routines[0].steps,[{product_id:ROSE,label:'تونر'},{product_id:OIL,label:'زيت'}]);
   assert.deepEqual(s.categories.map(x=>x.id),[category_id]);
   assert.ok(s.sections.includes('routines'));
  });

  await t.test('nothing private reaches the guest, at any depth',async()=>{
   const keys=keysOf(await guest(code));
   assert.deepEqual(PRIVATE.filter(k=>keys.has(k)),[]);
   // The read leaves no seller context behind it.
   assert.equal((await c.raw('select count(*)::int n from naturecare_private.store_views'))[0].n,0);
   await c.db.exec('reset role; set role anon');
   await assert.rejects(c.db.query('select commerce_catalog()'));
  });

  await t.test('her draft stays hers until she publishes it, except the price of what she already published',async()=>{
   await c.call('Mira','select marketer_save_profit($1,$2)',[ROSE,9]);
   await c.call('Mira','select marketer_save_profit($1,$2)',[PINK,4]);
   await save('Mira',d=>({...d,identity:{...d.identity,display_name:'اسم جديد'},picks:[ROSE]}));
   const s=await guest(code);
   assert.equal(s.store.display_name,'معرض ميرا');
   assert.deepEqual(s.picks,[OIL]);
   // Only her price is no draft: what she already published follows it at once (the owner's brief, 25 December 2026).
   assert.equal(s.products.find(p=>p.id===ROSE).price,119);
   assert.equal(s.products.find(p=>p.id===ROSE).options.length,1);
   await publish('Mira');
   const now=await guest(code), rose=now.products.find(p=>p.id===ROSE);
   assert.equal(now.store.display_name,'اسم جديد');
   assert.deepEqual(rose.options.map(o=>o.price),[119,114]);
   assert.equal(rose.price,114);
  });

  await t.test('a hidden or withdrawn product leaves the showcase, and every place that named it',async()=>{
   await save('Mira',d=>({...d,hidden:[OIL]}));await publish('Mira');
   const s=await guest(code);
   assert.equal(s.products.find(p=>p.id===OIL),undefined);
   assert.ok(!s.picks.includes(OIL));
   assert.deepEqual(s.collections[0].product_ids,[ROSE]);
   // A routine with fewer than two visible steps is not shown.
   assert.deepEqual(s.routines,[]);
   // A profit frozen above today's ceiling withdraws the option until she reprices it.
   await c.raw("update seller_showcases set prices=jsonb_set(prices,array[$2::text],'30') where store_id=(select id from seller_stores where code=$1)",[code,ROSE]);
   assert.deepEqual((await guest(code)).products.find(p=>p.id===ROSE).options.map(o=>o.id),[PINK]);
  });

  await t.test('a stopped showcase says so, a showcase never published is not found, a seller who left is closed',async()=>{
   await c.call('Mira','select showcase_set_status($1)',['paused']);
   assert.deepEqual(await guest(code),{status:'paused',store:{code,display_name:'اسم جديد'}});
   await c.call('Mira','select showcase_set_status($1)',['active']);
   assert.equal((await guest(code)).status,'open');
   await c.call('Nour','select marketer_save_profit($1,$2)',[ROSE,5]);
   const nour=(await open('Nour')).store.code;
   assert.deepEqual(await guest(nour),{status:'not_found'});
   await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.Mira]);
   assert.deepEqual(await guest(code),{status:'closed'});
   await c.raw("update marketer_memberships set status='approved' where id=$1",[c.members.Mira]);
  });

  await t.test('a supervisor\'s store reads the same way, at the administration price with her profit',async()=>{
   await c.call('sup','select marketer_save_profit($1,$2)',[ROSE,10]);
   await publish('sup');
   const s=await guest((await open('sup')).store.code);
   assert.equal(s.status,'open');
   assert.equal(s.products.find(p=>p.id===ROSE).options.find(o=>o.id===ROSE).price,110);
   assert.deepEqual(PRIVATE.filter(k=>keysOf(s).has(k)),[]);
  });
 }finally{await c.db.close();}
});
