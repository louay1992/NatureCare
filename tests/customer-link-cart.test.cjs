// The customer's link to one seller's store and her cart on the server (docs/customer-app-plan.ar.md, phase 3).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {userId}=require('./database-fixture.cjs');

// A company with Sara's published store, and a way to sign customers up and act as them.
async function shop(t){
 const c=await company('clink');
 t.after(()=>c.db.close());
 await c.marketer('Sara',id(20),id(120),'Sara','0900000801',c.teams.A,'sup');
 const publish=async(name,display)=>{
  await c.call(name,'select marketer_save_profit($1,$2)',[id(1),5]);
  const draft=await c.call(name,'select showcase_open()');
  await c.call(name,'select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,identity:{...draft.draft.identity,display_name:display}}),draft.draft_revision]);
  await c.call(name,'select showcase_publish($1)',[(await c.call(name,'select showcase_open()')).draft_revision]);
  return (await c.call(name,'select showcase_open()')).store.code;
 };
 const codes={sara:await publish('Sara','معرض سارة')};
 const customer=async(phone,name)=>{
  await c.db.exec("reset role;set role service_role;select set_config('request.jwt.claims','',false)");
  const started=(await c.db.query('select customer_otp_start($1,$2) r',[phone,'customer-link-client-01'])).rows[0].r;
  const ticket=(await c.db.query('select marketer_otp_verify($1,$2,null,null) r',[started.challenge,started.code])).rows[0].r.ticket;
  const opened=(await c.db.query('select customer_otp_session($1,$2) r',[ticket,name])).rows[0].r;
  const email=phone+'@customer.naturecare.local', uid=userId(email);
  await c.db.exec('reset role');
  await c.db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",[uid,email,opened.signup]);
  await c.db.query('insert into auth.sessions(id,user_id) values($1,$1)',[uid]);
  return email;
 };
 const call=async(email,sql,params)=>{
  await c.db.exec('reset role;set role authenticated');
  await c.db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:userId(email),email,role:'authenticated',session_id:userId(email)})]);
  return Object.values((await c.db.query(sql,params)).rows[0])[0];
 };
 return {c,codes,publish,customer,call};
}

test('customer link | before linking she sees the store and its seller by name, and no link',async t=>{
 const {codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 const s=await call(ahmad,'select customer_session($1)',[codes.sara]);
 assert.equal(s.me.name,'أحمد');
 assert.equal(s.link,null);
 assert.equal(s.relation,'none');
 assert.deepEqual(s.requested,{code:codes.sara,display_name:'معرض سارة',status:'open'});
 assert.deepEqual(s.cart,{items:[],revision:0});
});

test('customer link | linking is explicit and idempotent, and her first link welcomes her once',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.raw('update customer_app_settings set welcome_points=50, test_values=true');
 const ahmad=await customer('0944300001','أحمد');
 const first=await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 assert.deepEqual(first,{ok:true,link:{code:codes.sara,display_name:'معرض سارة',status:'open'}});
 assert.deepEqual(await call(ahmad,'select customer_link($1,false)',[codes.sara]),first);
 const s=await call(ahmad,'select customer_session($1)',[codes.sara]);
 assert.equal(s.relation,'linked');
 assert.deepEqual(s.link,first.link);
 assert.equal(s.points.balance,50);
 assert.deepEqual(s.points.entries.map(e=>[e.kind,e.points,e.test]),[['welcome',50,true]]);
 assert.equal(await c.count('select count(*) n from customer_links where ended_at is null'),1);
});

test('customer link | her cart lives on the server for her store, on the revision she read',async t=>{
 const {codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 const save=(items,revision)=>call(ahmad,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,JSON.stringify(items),revision]);
 await assert.rejects(save([{product_id:id(1),qty:1}],0),/NOT_LINKED/);
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 assert.equal((await save([{product_id:id(1),option_id:null,qty:2,price:105}],0)).revision,1);
 await assert.rejects(save([{product_id:id(4),qty:1}],0),/CART_REVISION/);
 for(const bad of [[{product_id:'x',qty:1}],[{product_id:id(1),qty:0}],[{product_id:id(1),qty:100}],[{product_id:id(1),qty:1.5}],
  [{product_id:id(1),qty:1},{product_id:id(1),qty:2}],[{product_id:id(1),qty:1,price:-1}],{a:1}])
  await assert.rejects(save(bad,1),/CART_ITEMS/);
 const s=await call(ahmad,'select customer_session($1)',[codes.sara]);
 assert.deepEqual(s.cart,{items:[{product_id:id(1),qty:2,price:105}],revision:1});
 assert.equal((await save([],1)).revision,2);
});

test('customer link | another seller\'s link never moves her link or her cart on its own, an explicit switch does',async t=>{
 const {c,codes,publish,customer,call}=await shop(t);
 await c.raw('update customer_app_settings set welcome_points=50');
 await c.marketer('Lina',id(21),id(121),'Lina','0900000802',c.teams.B,'supB');
 const lina=await publish('Lina','معرض لينا');
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 await call(ahmad,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,JSON.stringify([{product_id:id(1),qty:2}]),0]);
 const refused=await call(ahmad,'select customer_link($1,false)',[lina]);
 assert.deepEqual(refused,{ok:false,code:'linked_elsewhere',current:{code:codes.sara,display_name:'معرض سارة',status:'open'}});
 const there=await call(ahmad,'select customer_session($1)',[lina]);
 assert.equal(there.relation,'other');
 assert.equal(there.link.code,codes.sara);
 assert.equal(there.requested.code,lina);
 assert.deepEqual(there.cart,{items:[],revision:0});
 await assert.rejects(call(ahmad,'select customer_cart_save($1,$2::jsonb,$3)',[lina,JSON.stringify([{product_id:id(1),qty:1}]),0]),/NOT_LINKED/);
 const moved=await call(ahmad,'select customer_link($1,true)',[lina]);
 assert.equal(moved.link.code,lina);
 assert.deepEqual((await c.raw('select end_reason from customer_links where ended_at is not null')).map(r=>r.end_reason),['customer_request']);
 const now=await call(ahmad,'select customer_session($1)',[lina]);
 assert.equal(now.relation,'linked');
 assert.deepEqual(now.cart,{items:[],revision:0});
 assert.equal(now.points.entries.length,1);
 // Her cart at Sara's waits there, unchanged, if she ever switches back.
 await call(ahmad,'select customer_link($1,true)',[codes.sara]);
 assert.deepEqual((await call(ahmad,'select customer_session($1)',[codes.sara])).cart,{items:[{product_id:id(1),qty:2}],revision:1});
});

test('customer link | an old invoice on her phone, a seller who stops or moves team, and a suspended account',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.place('Sara','00000000-0000-4000-8000-0000000c0001',[{product_id:id(1),qty:1,profit:2}]);
 await c.raw("update orders set customer_phone='0944300002'");
 const reem=await customer('0944300002','ريم');
 await call(reem,'select customer_link($1,false)',[codes.sara]);
 const s=await call(reem,'select customer_session($1)',[codes.sara]);
 // No order reaches her because a phone matches, and no welcome while the setting gives none.
 assert.equal(/order/.test(JSON.stringify(s)),false);
 assert.deepEqual(s.points,{balance:0,entries:[]});
 await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.Sara]);
 const stopped=await call(reem,'select customer_session($1)',[codes.sara]);
 assert.equal(stopped.relation,'linked');
 assert.equal(stopped.link.status,'closed');
 await assert.rejects(call(reem,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,'[]',0]),/STORE_CLOSED/);
 await c.raw("update marketer_memberships set status='approved', team_id=$2 where id=$1",[c.members.Sara,c.teams.B]);
 assert.equal((await call(reem,'select customer_session($1)',[codes.sara])).link.status,'open');
 await c.raw("update customer_accounts set status='suspended' where phone='0944300002'");
 await assert.rejects(call(reem,'select customer_session($1)',[codes.sara]),/CUSTOMER_REQUIRED/);
 await assert.rejects(call(reem,'select customer_link($1,false)',[codes.sara]),/CUSTOMER_REQUIRED/);
 await assert.rejects(call(reem,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,'[]',0]),/CUSTOMER_REQUIRED/);
});

test('customer link | a seller, a guest or a wrong code reach nothing, and a shared device shows each account its own',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.raw('update customer_app_settings set welcome_points=50');
 await assert.rejects(c.call('Sara','select customer_session($1)',[codes.sara]),/CUSTOMER_REQUIRED/);
 await assert.rejects(c.call('Sara','select customer_link($1,false)',[codes.sara]),/CUSTOMER_REQUIRED/);
 assert.equal((await c.call('Sara','select showcase_open()')).store.code,codes.sara);
 await c.db.exec('reset role');
 await c.db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
 await c.db.exec('set role anon');
 await assert.rejects(c.db.query('select customer_session($1)',[codes.sara]),/permission denied/);
 const first=await customer('0944300004','نور'), second=await customer('0944300005','هبة');
 for(const bad of ['ZZZZZ9','abc',"' or 1=1 --",null]){
  assert.equal((await call(first,'select customer_session($1)',[bad])).requested,null);
  assert.deepEqual(await call(first,'select customer_link($1,false)',[bad]),{ok:false,code:'not_found'});
 }
 await call(first,'select customer_link($1,false)',[codes.sara]);
 await call(first,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,JSON.stringify([{product_id:id(4),qty:3}]),0]);
 const s=await call(second,'select customer_session($1)',[codes.sara]);
 assert.deepEqual([s.me.name,s.link,s.relation,s.cart,s.points],['هبة',null,'none',{items:[],revision:0},{balance:0,entries:[]}]);
});
