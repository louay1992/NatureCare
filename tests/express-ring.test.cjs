// A fast order rings on the captain's phone (owner, 29 December 2026): one full minute, also with the app closed, until he
// accepts or declines. This is the database's part, on the real migration chain: which phones can ring, what send-push is
// told, the answer a ringing phone gives for its captain, and the word to his other phones that it is over.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {express}=require('./express-fixture.cjs');
const {bootstrap,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

const MIGRATION='20261231113000_express_ring.sql';
const SECRET='a'.repeat(64);

/** The world of express-fixture with Rami, who stands in for Sami in the area, and with phones. */
async function world(t){
 const x=await express(t),{db,raw,one,id,area}=x;
 const mail={cap1:'xf-cap1@test',cap2:'xr-cap2@test'},captain={cap1:id(2),cap2:id(6)},bindings={};
 const uid=role=>userId(mail[role]);
 await raw('select 1');await seedAccount(db,mail.cap2);
 await db.exec(`insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values('${id(6)}','Rami','0944000002','${mail.cap2}','${id(3)}','${uid('cap2')}',0);
  update naturecare_private.express_policy set backups='{${id(6)}}',capacity=9 where area='${area}';
  insert into naturecare_private.express_shift(captain,areas,until_at) values('${id(6)}','{${area}}',now()+interval '1 hour');
  insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value;
  delete from net.calls where id is not null;`);
 const as=async(role,session=uid(role))=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(mail[role],uid(role),{session})]);
 };
 const service=async(q,args)=>{
  await db.exec("reset role;select set_config('request.jwt.claims','',false);set role service_role");
  try{return await one(q,args);}finally{await db.exec('reset role');}
 };
 const bind=async(phone,role)=>bindings[phone]=(await service("select native_device_action($1::uuid,'captain',$2,'bind',$3,$4,$5)",
  [phone,SECRET,'fcm-'+phone,uid(role),captain[role]])).binding_id;
 /** The app of `role`, signed in as `session`, says that this phone rings. */
 const enable=async(phone,role,session=uid(role),binding=bindings[phone])=>{await as(role,session);return one('select captain_enable_ring($1,$2)',[phone,binding]);};
 const phone=async(n,role,session=uid(role))=>{if(session!==uid(role)){await db.exec('reset role');await seedSession(db,uid(role),session);}
  await bind(id(n),role);assert.equal(await enable(id(n),role,session),true);return id(n);};
 const reach=(oid,role='cap1')=>service('select express_ring_reach($1,$2)',[oid,captain[role]]);
 const rings=async(oid,role='cap1')=>((await reach(oid,role))?.devices??[]).map(d=>d.installation_id);
 const until=oid=>raw('select floor(extract(epoch from offered_until)*1000)::float8 u from naturecare_private.express_contract where id=$1',[oid]).then(r=>r[0].u);
 const answer=async(from,oid,action,{secret=SECRET,binding=bindings[from],at}={})=>
  service('select express_ring_answer($1,$2,$3,$4,$5,$6)',[from,secret,binding,oid,at??await until(oid),action]);
 const pushes=async kind=>(await raw("select payload from net.calls where payload->>'kind'=$1 order by id",[kind])).map(r=>r.payload);
 const events=async(oid,event)=>raw('select actor,detail from naturecare_private.express_events where sale=$1 and event=$2 order by id',[oid,event]);
 const admin=async(q,args)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims('xf-admin@test')]);return one(q,args);};
 return {...x,uid,captain,bindings,as,admin,service,bind,enable,phone,reach,rings,until,answer,pushes,events};
}

test('ring | only a phone whose own captain says so, for as long as the session that said it lives',async t=>{
 const x=await world(t),{db,id,enable,rings}=x,mine=id(61);
 await x.bind(mine,'cap1');await x.bind(id(62),'cap2');
 const oid=await x.create(601,'customer',7);
 assert.deepEqual(await rings(oid),[],'a phone that never said it (an older build) keeps its ordinary notice');
 await db.exec('reset role;set role anon');
 await assert.rejects(db.query('select captain_enable_ring($1,$2)',[mine,x.bindings[mine]]),/permission denied/);
 assert.equal(await enable(mine,'cap1',undefined,id(99)),false,'another binding');
 assert.equal(await enable(id(62),'cap1'),false,"another captain's phone");
 await db.query("select set_config('request.jwt.claims',$1,false)",[claims('xf-sup@test')]);
 assert.equal(await x.one('select captain_enable_ring($1,$2)',[mine,x.bindings[mine]]),false,'not a captain');
 assert.deepEqual(await rings(oid),[]);

 const on=async()=>{assert.equal(await enable(mine,'cap1'),true);assert.deepEqual(await rings(oid),[mine]);};
 const signIn=async()=>{await db.exec('reset role');await seedSession(db,x.uid('cap1'));await on();};
 await on();
 await x.service("select native_device_action($1::uuid,'captain',$2,'sync',$3)",[mine,SECRET,'fcm-renewed']);
 assert.equal((await x.reach(oid)).devices[0].fcm_token,'fcm-renewed','a renewed token is still his phone');
 await x.raw('update captains set active=false where id=$1',[id(2)]);
 assert.deepEqual(await rings(oid),[],'a stopped captain');
 await x.raw('update captains set active=true where id=$1',[id(2)]);await signIn();
 await x.raw('update owner_private.runtime_state set maintenance=true where id');
 assert.deepEqual(await rings(oid),[],'maintenance');
 await x.raw('update owner_private.runtime_state set maintenance=false,session_cutoff=clock_timestamp() where id');
 assert.deepEqual(await rings(oid),[],'a restored backup');
 await x.raw('update owner_private.runtime_state set session_cutoff=null where id');
 assert.deepEqual(await rings(oid),[mine]);
 await x.raw('delete from auth.sessions where user_id=$1',[x.uid('cap1')]);
 assert.deepEqual(await rings(oid),[],'the session ended elsewhere');
 await signIn();
 await x.raw("update auth.users set banned_until=now()+interval '1 day' where id=$1",[x.uid('cap1')]);
 assert.deepEqual(await rings(oid),[],'a banned account');
 assert.deepEqual([await x.answer(mine,oid,'accept'),(await x.contract(oid)).phase],[{state:'refused'},'offered'],'nor does its phone answer');
 await x.raw("update auth.users set banned_until=now()-interval '1 second' where id=$1",[x.uid('cap1')]);
 assert.deepEqual(await rings(oid),[mine],'the ban is over');
 await x.bind(mine,'cap2');
 assert.deepEqual(await rings(oid),[],'a phone handed to another account');
 await x.bind(mine,'cap1');await on();
 await x.service("select native_device_action($1::uuid,'captain',$2,'unbind')",[mine,SECRET]);
 assert.deepEqual(await rings(oid),[],'signed out');
});

test('ring | a phone he left for another one speaks for him no more, until he opens the app on it again',async t=>{
 const x=await world(t),{id,rings}=x,tablet=id(501);
 const old=await x.phone(61,'cap1'),oid=await x.create(602,'customer',7);
 const opened=(phone,days)=>x.raw('update naturecare_private.ring_devices set said_at=now()-make_interval(days=>$2) where installation_id=$1',[phone,days]);
 await opened(old,90);assert.deepEqual(await rings(oid),[old],'his only phone rings however long ago that was');
 const used=await x.phone(62,'cap1',tablet);await opened(old,6);
 assert.deepEqual(await rings(oid),[old,used],'two phones he uses');
 await opened(old,8);
 assert.deepEqual(await rings(oid),[used],'a week behind the other one');
 assert.deepEqual([await x.answer(old,oid,'accept'),(await x.contract(oid)).phase],[{state:'refused'},'offered'],'whoever holds it answers nothing');
 await x.raw('delete from auth.sessions where id=$1',[tablet]);assert.deepEqual(await rings(oid),[old],'a phone that was signed out takes nothing from it');
 await x.phone(62,'cap1',id(502));assert.deepEqual(await rings(oid),[used]);
 assert.equal(await x.enable(old,'cap1'),true);assert.deepEqual(await rings(oid),[old,used],'he opened the app on it');
});

test('ring | an offer leaves once, by its own name, with the words and the notice of before',async t=>{
 const x=await world(t),{id}=x;
 await x.phone(61,'cap1');
 const oid=await x.create(602,'customer',7),{order_no}=await x.order(oid);
 const title='⚡ Express · طلب مستعجل #'+order_no,body='بانتظار قبولك · أجرتك عند الالتزام '+(await x.raw('select fmt_money(14) money'))[0].money;
 const notices=await x.raw("select id,captain_id,kind,level,title,body from notifications where audience='captain' and order_id=$1",[oid]);
 assert.deepEqual(notices,[{id:notices[0].id,captain_id:id(2),kind:'new_order',level:'info',title,body}]);
 const sent=(await x.raw("select payload from net.calls where payload->>'order_id'=$1 and payload->>'captain_id' is not null",[oid])).map(r=>r.payload);
 assert.deepEqual(sent,[{kind:'express_offer',admins:false,captain_id:id(2),title,body,tag:'notification:'+notices[0].id,order_id:oid,
  url:'/captain.html?order='+oid,icon:'/icons/captain-192.png'}],'a send-push of before still sends the ordinary notice from it');
});

test('ring | without a phone, without the push settings, or with a push that fails, the offer is made all the same',async t=>{
 const x=await world(t);
 const first=await x.create(603,'customer',7);
 assert.equal((await x.contract(first)).phase,'offered');assert.deepEqual(await x.pushes('express_offer'),[]);
 await x.phone(61,'cap1');
 await x.raw("create or replace function net.http_post(url text,body jsonb,headers jsonb) returns bigint language plpgsql as $$begin raise exception 'queue is down';end$$");
 const second=await x.create(604,'customer',7);
 assert.equal((await x.contract(second)).phase,'offered');
 assert.equal((await x.answer(x.id(61),second,'accept')).state,'accepted');
});

test('ring | what a phone is told is counted when the message leaves, and nothing of the customer is in it',async t=>{
 const x=await world(t),{id}=x;
 await x.phone(61,'cap1');
 await x.raw(`insert into delivery_areas(id,name,province_id,delivery_fee) values('${id(70)}','Dummar','${x.province}',9)`);
 // With him: one here, one he accepted here, one elsewhere. Not with him: postponed, delivered, and one that waits for his answer.
 await x.create(603);
 const accepted=await x.create(604,'customer',7);await x.as('cap1');await x.one('select express_captain($1,$2)',['accept',{order:accepted}]);
 const elsewhere=await x.create(605);
 await x.db.exec(`reset role;set session_replication_role=replica;update orders set area_id='${id(70)}' where id='${elsewhere}';set session_replication_role=origin`);
 await x.raw("insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,deliver_from,deliver_to) values($1,$2,'postpone',now()+interval '1 day',now()+interval '1 day',now()+interval '2 days')",[await x.create(606),id(2)]);
 await x.deliver(await x.create(607));
 await x.create(608,'customer',7);
 const oid=await x.create(609,'customer',7),before=Date.now();
 const {devices,now,until,start,number,...facts}=await x.reach(oid);
 assert.deepEqual(facts,{area:'Mazza',base:7,fee:14,factor:2,near:2,active:3});
 assert.equal(number,+(await x.order(oid)).order_no);
 assert.ok(Math.abs(now-before)<5000&&until-now>50000&&until-now<=60000&&start-now>110000&&start-now<=120000,JSON.stringify({now,until,start}));
 assert.deepEqual(devices,[{installation_id:id(61),fcm_token:'fcm-'+id(61),binding_id:x.bindings[id(61)],app_scope:'captain'}]);
 assert.equal(await x.reach(oid,'cap2'),null,'the offer is not his');
 await x.as('cap1');await assert.rejects(x.one('select express_ring_reach($1,$2)',[oid,id(2)]),/permission denied/);
 await x.raw("update naturecare_private.express_contract set offered_until=clock_timestamp()-interval '1 second' where id=$1",[oid]);
 assert.equal(await x.reach(oid),null,'its time is over');
});

test('ring | a phone accepts for its captain, once, and only what is his to accept',async t=>{
 const x=await world(t),{id}=x;
 const mine=await x.phone(61,'cap1'),other=await x.phone(62,'cap2');
 const oid=await x.create(608,'customer',7),at=await x.until(oid);
 for(const [why,from,change] of [['another secret',mine,{secret:'b'.repeat(64)}],['an older binding',mine,{binding:id(99)}],['no such phone',id(63),{binding:x.bindings[mine]}]])
  assert.deepEqual(await x.answer(from,oid,'accept',change),{state:'refused'},why);
 assert.equal((await x.answer(other,oid,'accept')).state,'gone',"another captain's offer");
 assert.equal((await x.answer(mine,oid,'accept',{at:at-1})).state,'gone','another offer of the same order');
 assert.equal((await x.answer(mine,id(999),'accept',{at})).state,'gone','no such order');
 await assert.rejects(x.answer(mine,oid,'arrive'),/ring action/);
 await x.as('cap1');await assert.rejects(x.one('select express_ring_answer($1,$2,$3,$4,$5,$6)',[mine,SECRET,x.bindings[mine],oid,at,'accept']),/permission denied/);
 assert.equal((await x.contract(oid)).phase,'offered');
 const {rows:[held]}=await x.db.query('select xmax from orders where id=$1',[oid]);
 await x.answer(other,oid,'accept');
 assert.deepEqual((await x.db.query('select xmax from orders where id=$1',[oid])).rows[0],held,'and the order of another captain is never held for a phone');

 const open=await x.answer(mine,oid,'ring');
 assert.deepEqual([open.state,open.until,open.number],['open',at,+(await x.order(oid)).order_no]);
 assert.ok(Math.abs(open.now-Date.now())<5000&&Math.abs(open.start-at-60000)<5000,'to leave within two minutes, a minute after the answer');
 assert.equal((await x.answer(mine,oid,'accept')).state,'accepted');
 const {phase,accepted}=await x.contract(oid);assert.ok(phase==='accepted'&&accepted);
 assert.equal((await x.answer(mine,oid,'accept')).state,'accepted','the answer was lost on the way and is sent again');
 assert.equal((await x.answer(mine,oid,'ring')).state,'accepted');
 assert.equal((await x.answer(mine,oid,'decline')).state,'accepted','what he accepted is not declined from a notice');
 assert.equal((await x.events(oid,'accepted')).length,1);
 assert.equal((await x.events(oid,'accepted'))[0].actor,x.uid('cap1'),'the log names him, as when he answers in the app');
 assert.deepEqual(await x.raw('select installation_id,captain_id from naturecare_private.express_rings where sale=$1',[oid]),[{installation_id:mine,captain_id:id(2)}]);
 await x.deliver(oid);
 assert.equal((await x.order(oid)).status,'delivered');assert.equal((await x.answer(mine,oid,'accept')).state,'accepted','also after he left with it');
});

test('ring | a phone declines for its captain, and the order goes on at once',async t=>{
 const x=await world(t);
 const mine=await x.phone(61,'cap1'),next=await x.phone(62,'cap2');
 const oid=await x.create(609,'customer',7),at=await x.until(oid);
 const said=await x.answer(mine,oid,'decline');
 assert.deepEqual([said.state,said.next],['declined','captain']);
 assert.equal((await x.order(oid)).captain_id,x.captain.cap2);
 assert.deepEqual((await x.pushes('express_offer')).map(p=>p.captain_id),[x.captain.cap1,x.captain.cap2]);
 assert.deepEqual(await x.rings(oid,'cap2'),[next]);
 for(const action of ['decline','accept','ring'])assert.deepEqual([(await x.answer(mine,oid,action,{at})).state,(await x.contract(oid)).phase],['declined','offered'],action+' again');
 assert.equal((await x.events(oid,'declined')).length,1);
 const last=await x.answer(next,oid,'decline');
 assert.deepEqual([last.state,last.next],['declined','office'],'nobody is left: the administration decides');
 assert.deepEqual(await x.answer(mine,oid,'decline',{at}).then(({state,next,number})=>[state,next,number]),['declined','captain',undefined],'nothing more about an order that is not his');
 assert.equal((await x.contract(oid)).phase,'review');
});

test('ring | whether he answered from the ring or in the app is known afterwards',async t=>{
 const x=await world(t),phone=await x.phone(61,'cap1');
 const answered=async oid=>(await x.raw('select * from naturecare_private.express_rings where sale=$1',[oid])).map(r=>!!r.answered_at);
 const there=await x.create(650,'customer',7);
 await x.answer(phone,there,'ring');assert.deepEqual(await answered(there),[false],'it rings');
 await x.answer(phone,there,'accept');assert.deepEqual(await answered(there),[true],'whoever held the phone, locked or not');
 const inApp=await x.create(651,'customer',7);await x.answer(phone,inApp,'ring');
 await x.as('cap1');await x.one('select express_captain($1,$2)',['accept',{order:inApp}]);
 await x.answer(phone,inApp,'accept');assert.deepEqual(await answered(inApp),[false],'he had answered in the app before');
});

test('ring | too late, withdrawn and stopped are told apart',async t=>{
 const x=await world(t),mine=await x.phone(61,'cap1');
 const late=async n=>{const oid=await x.create(n,'customer',7);await x.raw("update naturecare_private.express_contract set offered_until=clock_timestamp()-interval '1 second' where id=$1",[oid]);return [oid,await x.until(oid)];};
 const [missed,at]=await late(610);
 assert.equal((await x.answer(mine,missed,'accept')).state,'over');assert.equal((await x.contract(missed)).phase,'offered');
 await x.service("select express_worker('tick')");
 assert.equal((await x.order(missed)).captain_id,x.captain.cap2);
 assert.equal((await x.answer(mine,missed,'accept',{at})).state,'over','and after it went to the next captain');
 const [slow]=await late(611);
 const said=await x.answer(mine,slow,'decline');
 assert.deepEqual([said.state,said.next],['declined','captain'],'a no that arrives late still sends the order on');
 const back=await x.create(612,'customer',7);
 await x.admin('select cancel_order($1,$2)',[back,'طلب الزبون الإلغاء']);
 assert.equal((await x.answer(mine,back,'accept')).state,'gone');
 const stopped=await x.create(613,'customer',7);
 await x.track((await x.contract(stopped)).token,'unknown');
 assert.equal((await x.answer(mine,stopped,'accept')).state,'held');
 assert.equal((await x.contract(stopped)).phase,'offered');
 assert.deepEqual([(await x.answer(mine,stopped,'decline')).state,(await x.contract(stopped)).phase],['declined','review'],'he may still put it down');
});

test('ring | his other phones are told how it ended, never the one that answered',async t=>{
 const x=await world(t),{id}=x,tablet=id(501);
 const phone=await x.phone(61,'cap1'),second=await x.phone(62,'cap1',tablet);
 const told=async()=>{const list=await x.pushes('express_offer_end');await x.raw('delete from net.calls where id is not null');return list;};
 const devices=async(except=null)=>(await x.service('select coalesce(jsonb_agg(d.installation_id order by d.installation_id),$3) from express_ring_devices($1,$2) d',[id(2),except,'[]']));
 assert.deepEqual(await devices(),[phone,second]);assert.deepEqual(await devices(phone),[second]);
 let n=620;const offer=async()=>{const oid=await x.create(n++,'customer',7);await told();return [oid,await x.until(oid)];};

 const [first,firstAt]=await offer();await x.answer(phone,first,'accept');
 assert.deepEqual(await told(),[{kind:'express_offer_end',order_id:first,captain_id:id(2),until:firstAt,why:'accepted',except:phone}]);
 const [inApp,inAppAt]=await offer();await x.as('cap1',tablet);await x.one('select express_captain($1,$2)',['accept',{order:inApp}]);
 assert.deepEqual(await told(),[{kind:'express_offer_end',order_id:inApp,captain_id:id(2),until:inAppAt,why:'accepted',except:second}],'answered inside the app of that phone');
 const [put,putAt]=await offer();await x.as('cap1');await x.one('select express_captain($1,$2)',['decline',{order:put}]);
 assert.deepEqual(await told(),[{kind:'express_offer_end',order_id:put,captain_id:id(2),until:putAt,why:'declined',except:phone}]);
 const [cancelled,cancelledAt]=await offer();
 await x.admin('select cancel_order($1,$2)',[cancelled,'طلب الزبون الإلغاء']);
 assert.deepEqual(await told(),[{kind:'express_offer_end',order_id:cancelled,captain_id:id(2),until:cancelledAt,why:'withdrawn',except:null}]);
 const [denied,deniedAt]=await offer();await x.track((await x.contract(denied)).token,'unknown');
 assert.deepEqual(await told(),[{kind:'express_offer_end',order_id:denied,captain_id:id(2),until:deniedAt,why:'held',except:null}]);
 const [over]=await offer();await x.raw("update naturecare_private.express_contract set offered_until=clock_timestamp()-interval '1 second' where id=$1",[over]);
 await x.service("select express_worker('tick')");
 assert.deepEqual(await told(),[],'a phone knows by itself when the time is over');
 await x.service("select native_device_action($1::uuid,'captain',$2,'unbind')",[second,SECRET]);
 const [alone]=await offer();await x.answer(phone,alone,'accept');
 assert.deepEqual(await told(),[],'his one phone needs no word of its own answer');
});

test('ring | the word of the end never stops what ended the offer',async t=>{
 const x=await world(t);await x.phone(61,'cap1');
 let n=640;const ends=async claims=>{
  const oid=await x.create(n++,'customer',7);
  await x.db.exec('reset role');await x.db.query("select set_config('request.jwt.claims',$1,false)",[claims]);
  await x.db.query("update naturecare_private.express_contract set phase='cancelled' where id=$1",[oid]);
  await x.db.exec("select set_config('request.jwt.claims','',false)");
  return (await x.contract(oid)).phase;
 };
 for(const claims of ['not json','{"sub":"nobody"}','{"sub":"'+x.uid('cap1')+'","session_id":"nothing"}'])assert.equal(await ends(claims),'cancelled',claims);
});

test('ring | everything new is private, and the way back leaves the functions as they were',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();t.after(()=>db.close());
 const rows=async q=>(await db.query(q)).rows;
 const patched="select p.oid::regprocedure::text name,md5(pg_get_functiondef(p.oid)) body,p.proacl::text acl from pg_proc p where p.proname='express_offer'";
 const objects=`select 'f '||p.oid::regprocedure::text o from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private')
  union all select 't '||c.oid::regclass::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','naturecare_private') and c.relkind='r'
  union all select 'g '||tgname from pg_trigger where not tgisinternal order by 1`;
 let before,had;
 // Isolate this rollback test at the exact ring migration. All other tests still load the full chain.
 const migrationFiles=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).sort().filter(file=>file<=MIGRATION);
 assert.equal(migrationFiles.at(-1),MIGRATION);
 await bootstrap(db,{migrationFiles,beforeMigration:async file=>{if(file===MIGRATION){before=await rows(patched);had=(await rows(objects)).map(r=>r.o);}}});
 assert.ok(before,'the migration is in the chain');
 const added=(await rows(objects)).map(r=>r.o).filter(o=>!had.includes(o));
 assert.deepEqual(added,['f captain_enable_ring(uuid,uuid)','f express_ring_answer(uuid,text,uuid,uuid,bigint,text)','f express_ring_devices(uuid,uuid)','f express_ring_reach(uuid,uuid)',
  'f naturecare_private.epoch_ms(timestamp with time zone)','f naturecare_private.express_offer_ended()','f naturecare_private.express_offer_notice(uuid,text,text,uuid)',
  'f naturecare_private.express_offer_state(uuid,bigint,uuid,uuid)','f naturecare_private.queue_push(jsonb)','f naturecare_private.ring_claims(uuid)','f naturecare_private.ring_phones(uuid)',
  'g nc_express_offer_ended','t naturecare_private.express_rings','t naturecare_private.ring_devices'].sort());
 const callers=await rows(`select p.oid::regprocedure::text name,array(select r from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'execute')) who,p.proconfig::text path
  from pg_proc p where p.oid::regprocedure::text=any(array['${added.filter(o=>o[0]==='f').map(o=>o.slice(2)).join("','")}']) order by 1`);
 assert.deepEqual(Object.fromEntries(callers.filter(c=>c.who.length).map(c=>[c.name,c.who.join()])),{'captain_enable_ring(uuid,uuid)':'authenticated','express_ring_answer(uuid,text,uuid,uuid,bigint,text)':'service_role',
  'express_ring_devices(uuid,uuid)':'service_role','express_ring_reach(uuid,uuid)':'service_role'});
 assert.deepEqual(callers.filter(c=>c.path!=='{"search_path=\\"\\""}'),[]);
 for(const table of ['ring_devices','express_rings']){
  assert.equal((await rows(`select relrowsecurity r from pg_class where oid='naturecare_private.${table}'::regclass`))[0].r,true,table);
  assert.deepEqual(await rows(`select r from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,'naturecare_private.${table}','select,insert,update,delete')`),[],table);
 }
 assert.deepEqual((await rows(patched)).map(f=>f.acl),before.map(f=>f.acl));
 const back=fs.readFileSync(path.join(__dirname,'../docs/verification/express-ring-rollback.sql'),'utf8');
 for(const time of ['once','twice']){
  await db.exec(back);
  assert.deepEqual((await rows(objects)).map(r=>r.o),had,time);
  assert.deepEqual(await rows(patched),before,time+': express_offer is back word for word');
 }
});
