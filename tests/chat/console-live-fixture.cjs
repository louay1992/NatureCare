/* The company, the signals and the rights that the console's Realtime tests share (live-console*.test.cjs): one small
   company on the real chain with the Realtime stub, plus console staff who hold the grants of `staff`, a customer of
   the store and a telecom agent. Every policy case runs as `set role authenticated` (or anon) with the caller's claims,
   never as the owner. */
const assert=require('node:assert/strict');
const {claims,seedAccount,userId}=require('../database-fixture.cjs');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');

const topic=section=>'console:'+section;

async function consoleCompany(prefix,staff){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 const c=await company(prefix,db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 c.staff={};
 for(const [role,perms] of Object.entries(staff)){
  const email=`${prefix}-${role}@test`;
  await db.exec('reset role');
  await seedAccount(db,email);
  await c.raw('insert into admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),perms]);
  c.staff[role]={email,uid:userId(email)};
 }
 // A customer of the store and a telecom agent: signed in, and never staff.
 for(const role of ['customer','telecom']){
  const email=`${prefix}-${role}@example.test`;
  await seedAccount(db,email);
  c.staff[role]={email,uid:userId(email)};
 }
 await c.raw("insert into customer_accounts(user_id,phone,name) values($1,'0933000099','customer')",[c.staff.customer.uid]);
 await c.raw("insert into naturecare_private.telecom_providers(id,name,mode) values($1,'telecom','credit')",[id(691)]);
 await c.raw(`insert into naturecare_private.telecom_members(provider_id,user_id,email,name,status,invited_by,expires_at)
  values($1,$2,$3,'agent','active',$2,now()+interval '1 day')`,[id(691),c.staff.telecom.uid,c.staff.telecom.email]);
 return c;
}

// A failed script never leaves the shared connection inside an aborted transaction.
const exec=async(c,sql)=>{
 await c.db.exec('reset role');
 try{await c.db.exec(sql);}catch(e){await c.db.exec('rollback').catch(()=>{});await c.db.exec('reset role');throw e;}
};
// Signals sent while fn runs (it commits its own work), as [topic,payload] in send order.
async function signals(c,fn,family='console'){
 await exec(c,'delete from realtime.messages;delete from realtime.stub_sends');
 await fn();
 return (await c.raw(`select m.topic,m.payload from realtime.messages m join realtime.stub_sends s on s.message=m.id
  where $1::text is null or m.topic like $1||':%' order by s.n`,[family])).map(r=>[r.topic,r.payload]);
}
// The ids of one kind that reached a section, with the shape of every payload of the section checked on the way.
const heard=(sent,section,kind)=>sent.filter(([t])=>t===topic(section)).map(([,p])=>{
 assert.deepEqual(Object.keys(p).sort(),['id','kind','revision']);
 assert.equal(typeof p.revision,'number');
 return p;
}).filter(p=>p.kind===kind).map(p=>p.id);

// Runs fn as the person (null: anon) with realtime.topic set, inside a transaction that is rolled back.
async function under(c,person,t,fn){
 const db=c.db;
 await db.exec('reset role');await db.exec('begin');
 try{
  await db.query("select set_config('request.jwt.claims',$1,true),set_config('realtime.topic',$2,true)",[person?claims(person.email,person.uid):'',t]);
  await db.exec(`set local role ${person?'authenticated':'anon'}`);
  return await fn();
 }finally{await db.exec('rollback');}
}
async function rights(c,person,t){
 await exec(c,'delete from realtime.messages');
 for(const e of ['broadcast','presence'])
  await c.raw("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','changed',true)",[t,e]);
 const receive=await under(c,person,t,async()=>(await c.db.query('select count(*)::int n from realtime.messages where topic=$1',[t])).rows[0].n>0);
 const insert=extension=>under(c,person,t,async()=>{
  try{await c.db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','x',true)",[t,extension]);return true;}
  catch(e){return /row-level security/.test(e.message)?false:e.message;}
 });
 return {receive,presence:await insert('presence'),broadcast:await insert('broadcast')};
}
// The sections a person receives, checking on the way that they can send on none.
const receives=async(c,person,sections)=>{
 const got=[];
 for(const s of sections){
  const r=await rights(c,person,topic(s));
  assert.equal(r.presence,false,s+' presence');assert.equal(r.broadcast,false,s+' broadcast');
  if(r.receive)got.push(s);
 }
 return got;
};
module.exports={consoleCompany,exec,signals,heard,rights,receives,topic,id};
