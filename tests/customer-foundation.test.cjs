// Customer app, phase 0 (docs/customer-app-plan.ar.md, sections 4.2 and 7): a customer account is a separate identity
// that never acts as a seller, administrator, captain or owner, reaches only the customer_* API, and signs in with a
// one-time code for the purpose 'customer'.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,userId}=require('./database-fixture.cjs');

const client='customer-test-client-0001';
const ticketFor=async(value,phone)=>{
 const started=await value('select customer_otp_start($1,$2)',[phone,client]);
 return (await value('select marketer_otp_verify($1,$2,null,null)',[started.challenge,started.code])).ticket;
};

async function database(t){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 await bootstrap(db);
 const value=async(sql,params)=>Object.values((await db.query(sql,params)).rows[0])[0];
 const as=async(email,uid=userId(email))=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid)]);
 };
 const service=()=>db.exec("reset role;set role service_role;select set_config('request.jwt.claims','',false)");
 return {db,value,as,service};
}

test('a customer code is for the purpose customer and checks the phone',async t=>{
 const {value,service}=await database(t);
 await service();
 const bad=await value('select customer_otp_start($1,$2)',['12345',client]);
 assert.equal(bad.ok,false);
 assert.equal(bad.code,'invalid');
 const started=await value('select customer_otp_start($1,$2)',['0944200001',client]);
 assert.equal(started.ok,true);
 assert.equal(started.purpose,'customer');
 assert.equal(started.to,'0944200001');
 const wrong=await value('select marketer_otp_verify($1,$2,null,null)',[started.challenge,started.code==='000000'?'111111':'000000']);
 assert.equal(wrong.code,'mismatch');
 assert.match((await value('select marketer_otp_verify($1,$2,null,null)',[started.challenge,started.code])).ticket,/^[0-9a-f]{64}$/);
});

test('a new phone needs a name before its ticket opens a sign-up',async t=>{
 const {value,service}=await database(t);
 await service();
 const ticket=await ticketFor(value,'0944200002');
 assert.equal((await value('select customer_otp_session($1,$2)',[ticket,null])).code,'name');
});

test('Auth turns a customer sign-up into a customer account',async t=>{
 const {db,value,service}=await database(t);
 const user='00000000-0000-4000-8000-000000007103';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0955200002'),'  زبون   ثانٍ ']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [user,opened.email,opened.signup]);
 assert.equal((await db.query('select name from customer_accounts where user_id=$1',[user])).rows[0]?.name,'زبون ثانٍ');
});

test('a customer session is no business identity, while an ordinary account stays one',async t=>{
 const {db,value,as,service}=await database(t);
 const customer='0933100001@customer.naturecare.local', plain='plain-account@example.test';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0933100001'),'أحمد']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 await db.query('insert into auth.users(id,email) values($1,$2)',[userId(plain),plain]);
 for(const email of [customer,plain])await db.query('insert into auth.sessions(id,user_id) values($1,$1)',[userId(email)]);
 await as(plain);
 assert.equal(await value('select current_business_auth_id()'),userId(plain));
 await as(customer);
 assert.equal(await value('select current_business_auth_id()'),null);
});

test('the API gate refuses a customer outside the customer_* functions',async t=>{
 const {db,value,as,service}=await database(t);
 const customer='0933100005@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0933100005'),'زبون البوابة']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 await as(customer);
 await db.query("select set_config('request.path','/rpc/marketer_account',false)");
 await assert.rejects(db.query('select enforce_subscription_request()'),/CUSTOMER_SCOPE/);
});

test('a customer account never becomes an administrator, captain, staff, owner or team member',async t=>{
 const {db,value,service}=await database(t);
 const customer='0933100006@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0933100006'),'زبون']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 const uid=userId(customer);
 await assert.rejects(db.query('insert into admins(email,auth_user_id) values($1,$2)',['staff@example.test',uid]),/CUSTOMER_IDENTITY/);
 await assert.rejects(db.query("insert into captains(id,name,email,auth_user_id) values('00000000-0000-4000-8000-000000007002','c','c@example.test',$1)",[uid]),/CUSTOMER_IDENTITY/);
 await assert.rejects(db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,'00000000-0000-4000-8000-000000007001',$1,'marketer','x','0933100009')",[uid]),/CUSTOMER_IDENTITY/);
 await assert.rejects(db.query('insert into subscription_owners(user_id) values($1)',[uid]),/CUSTOMER_IDENTITY/);
 await assert.rejects(db.query("insert into marketer_memberships(name,phone,auth_user_id) values('x','0933100008',$1)",[uid]),/CUSTOMER_IDENTITY|null value|violates/);
});

test('a business account never becomes a customer account',async t=>{
 const {db}=await database(t);
 const admin='admin-not-customer@example.test';
 await db.query('insert into auth.users(id,email) values($1,$2)',[userId(admin),admin]);
 await db.query('insert into admins(email,auth_user_id) values($1,$2)',[admin,userId(admin)]);
 await assert.rejects(db.query("insert into customer_accounts(user_id,phone,name) values($1,'0933100002','زبون')",[userId(admin)]),/CUSTOMER_IDENTITY/);
});

test('a customer reads her own profile from a live session',async t=>{
 const {db,value,as,service}=await database(t);
 const customer='0933100007@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0933100007'),'ريم']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 await db.query('insert into auth.sessions(id,user_id) values($1,$1)',[userId(customer)]);
 await as(customer);
 const me=await value('select customer_me()');
 assert.equal(me?.name,'ريم');
 assert.equal(me?.phone,'0933100007');
});

test('a known phone signs in without a name, and a suspended one cannot',async t=>{
 const {db,value,service}=await database(t);
 const customer='0966200004@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0966200004'),'زبونة']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 await service();
 const again=await value('select customer_otp_session($1,null)',[await ticketFor(value,'0966200004')]);
 assert.deepEqual({ok:again.ok,created:again.created,email:again.email,user_id:again.user_id},
  {ok:true,created:false,email:customer,user_id:userId(customer)});
 await db.exec('reset role');
 await db.query("update customer_accounts set status='suspended' where user_id=$1",[userId(customer)]);
 await service();
 const ticket=await ticketFor(value,'0966200004');
 assert.equal((await value('select customer_otp_session($1,null)',[ticket])).code,'suspended');
 assert.equal((await value('select customer_otp_session($1,null)',[ticket])).code,'suspended','the ticket stays unspent');
});

test('a customer saves her own name and province',async t=>{
 const {db,value,as,service}=await database(t);
 const customer='0988200005@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0988200005'),'قبل']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 await db.query('insert into auth.sessions(id,user_id) values($1,$1)',[userId(customer)]);
 const province=await value("insert into delivery_provinces(name) values('دمشق') returning id");
 await as(customer);
 const saved=await value('select customer_save_profile($1,$2)',['  بعد   التعديل ',province]);
 assert.equal(saved.name,'بعد التعديل');
 assert.equal(saved.province_id,province);
});

test('a captain cannot own a store',async t=>{
 const {db}=await database(t);
 const captain='store-captain@example.test';
 await db.query('insert into auth.users(id,email) values($1,$2)',[userId(captain),captain]);
 await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,'00000000-0000-4000-8000-000000007302',$1,'captain','كابتن','0933300004')",[userId(captain)]);
 await assert.rejects(db.query("insert into seller_stores(seller_auth_id,code,display_name) values($1,'NC7K2Q','متجر')",[userId(captain)]),/STORE_SELLER/);
});

test('a seller is never linked to her own store as a customer',async t=>{
 const {db,value,service}=await database(t);
 const seller='store-seller@example.test', customer='0933300003@customer.naturecare.local';
 await db.query('insert into auth.users(id,email) values($1,$2)',[userId(seller),seller]);
 await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,'00000000-0000-4000-8000-000000007301',$1,'marketer','بائعة','0933300003')",[userId(seller)]);
 const store=await value("insert into seller_stores(seller_auth_id,code,display_name) values($1,'NC7K2Q','متجر البائعة') returning id",[userId(seller)]);
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0933300003'),'البائعة نفسها']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 const account=await value('select id from customer_accounts where user_id=$1',[userId(customer)]);
 await assert.rejects(db.query('insert into customer_links(customer_id,store_id) values($1,$2)',[account,store]),/STORE_SELF/);
});

// A console restore keeps the customer tables current while it rewinds provinces; the repair drops a reference the
// restored snapshot no longer has.
test('a restore clears a customer province the snapshot lacks',async t=>{
 const {db,value,service}=await database(t);
 const customer='0988200009@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0988200009'),'زبون الاستعادة']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 const gone=await value("insert into delivery_provinces(name) values('حمص') returning id");
 await db.query('update customer_accounts set province_id=$1 where user_id=$2',[gone,userId(customer)]);
 await db.exec("set session_replication_role='replica'");
 await db.query('delete from delivery_provinces where id=$1',[gone]);
 await db.query('select naturecare_private.customer_restore_repair()');
 await db.exec("set session_replication_role='origin'");
 assert.equal(await value('select province_id from customer_accounts where user_id=$1',[userId(customer)]),null);
});

test('a restore drops customer address references the snapshot lacks',async t=>{
 const {db,value,service}=await database(t);
 const customer='0988200010@customer.naturecare.local';
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0988200010'),'زبونة العناوين']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 const account=await value('select id from customer_accounts where user_id=$1',[userId(customer)]);
 const kept=await value("insert into delivery_provinces(name) values('حلب') returning id");
 const gone=await value("insert into delivery_provinces(name) values('حمص') returning id");
 const goneArea=await value("insert into delivery_areas(province_id,name,delivery_fee) values($1,'الشهباء',5) returning id",[kept]);
 await db.query("insert into customer_addresses(customer_id,province_id,area_id,address,is_default) values($1,$2,$3,'شارع أول',true),($1,$4,null,'شارع ثان',false)",
  [account,kept,goneArea,gone]);
 await db.exec("set session_replication_role='replica'");
 await db.query('delete from delivery_areas where id=$1',[goneArea]);
 await db.query('delete from delivery_provinces where id=$1',[gone]);
 await db.query('select naturecare_private.customer_restore_repair()');
 await db.exec("set session_replication_role='origin'");
 assert.deepEqual((await db.query('select address,area_id from customer_addresses where customer_id=$1',[account])).rows,
  [{address:'شارع أول',area_id:null}]);
});

test('every new customer table has row security on',async t=>{
 const {db}=await database(t);
 const tables=(await db.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r'
   and relname in ('customer_accounts','seller_stores','customer_links','customer_addresses') and not relrowsecurity order by 1`)).rows;
 assert.deepEqual(tables.map(row=>row.relname),[]);
});

// Characterization and regression guard for every later migration: each public function a signed-in browser may
// call is called by a customer with empty arguments, and must refuse or return nothing, except the listed harmless
// ones. A new seller, administrator or captain function that answers customers fails here.
test('no function open to signed-in accounts answers a customer, except the listed harmless ones',async t=>{
 const {db,value,as,service}=await database(t);
 const customer='0933100010@customer.naturecare.local';
 const harmless=new Set([
  'customer_me()', // her own profile
  'is_customer_session()', // whether she herself is a customer
  'marketer_otp_session()', // her own user and session ids, for the Edge Functions
  'my_access()', // answers role none
  'supervisor_session()', // answers none
  'marketer_ambience()', // the shared seasonal scene, no account data
  'marketer_google_signup_status()', // two company flags
  'owner_runtime_available()','subscription_has_started()','subscription_is_current()', // company state used by every policy
  'owner_storage_file_available(text,text)', // whether a named file is pending deletion
  'syrian_mobile_result(text,boolean,boolean)', // phone validation
  'customer_store(text)', // a seller's published showcase, for anyone with its link; empty code: not found
  'customer_store_sync(text,text)', // the same showcase, or «same» for a device that holds it; empty code: not found
  'customer_session(text)', // her own profile, link, cart and points
  'customer_link(text,boolean)', // empty code: not found
  'customer_notices(text)', // her own notifications: an empty list for a new customer
  'customer_store_light(text,text)', // the same showcase, lighter; empty code: not found
  'customer_product(text,uuid)', // one product of that showcase; empty code: not found
  // The customer chat: off here ({"ok":false,"code":"off"}); on, her own conversations only, and another customer's
  // is refused (tests/customer-chat-access.test.cjs).
  'customer_chat_sync(text,bigint,uuid,bigint)','customer_chat_page(uuid,bigint,integer)',
  'customer_chat_send(text,uuid,text,jsonb,uuid)','customer_chat_read(uuid,bigint)',
  // The seller's side: off here; on, a customer is refused by each of them, whatever room she names, and is told no
  // row, name or text (tests/customer-chat-customer-as-seller.test.cjs).
  'seller_chat_inbox(bigint,text,boolean,timestamp with time zone,integer)','seller_chat_room(uuid,bigint,bigint,integer)',
  'seller_chat_send(uuid,uuid,text,jsonb,uuid)','seller_chat_read(uuid,bigint)',
  'service_health()', // the public status page's four words (health.html): no account, figure or name
 ]);
 await service();
 const opened=await value('select customer_otp_session($1,$2)',[await ticketFor(value,'0933100010'),'زبون المسح']);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",
  [userId(customer),customer,opened.signup]);
 await db.query('insert into auth.sessions(id,user_id) values($1,$1)',[userId(customer)]);
 await db.query('insert into naturecare_private.otp_verified_sessions(session_id,user_id) values($1,$1)',[userId(customer)]);
 const functions=(await db.query(`select p.oid::regprocedure::text sig, p.proname name, p.prorettype='void'::regtype is_void,
   coalesce((select string_agg('null::'||format_type(a.t,null),',' order by a.o) from unnest(p.proargtypes) with ordinality a(t,o)),'') args
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prokind='f' and has_function_privilege('authenticated',p.oid,'execute')
    and p.prorettype not in ('trigger'::regtype,'event_trigger'::regtype) order by 1`)).rows;
 assert.ok(functions.length>500,'the sweep reaches the whole API');
 const empty=v=>v===null||v===false||v===0||v===''||(Array.isArray(v)?v.every(empty):typeof v==='object'&&Object.values(v).every(empty));
 const answered=[];
 await as(customer);
 assert.equal(await value('select captain_reference_settings(null)'),null);
 await db.exec('begin');
 for(const f of functions){
  await db.exec('savepoint probe');
  try{
   const call=`public.${f.name}(${f.args})`;
   const result=(await db.query(f.is_void?`select ${call} is null as v`:`select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) as v from ${call} r`)).rows[0].v;
   const values=f.is_void?null:result.map(row=>row&&typeof row==='object'&&Object.keys(row).length===1?Object.values(row)[0]:row);
   if(!empty(values)&&!harmless.has(f.sig))answered.push(f.sig+' -> '+JSON.stringify(values).slice(0,160));
  }catch{}
  await db.exec('rollback to savepoint probe');
 }
 await db.exec('rollback');
 assert.deepEqual(answered,[]);
});
