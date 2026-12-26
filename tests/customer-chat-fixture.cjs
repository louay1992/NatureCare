/* The customer chat tests (docs/customer-chat-contract.md): the customer store of tests/customer-fixture.cjs on the real
   chain with the Realtime stub, chat switched on (unless `on:false`), and Layla, a customer linked to Sara's store.
   `topic(who,t)` answers whether that account (a customer's email or a company role) may join topic t, the way Realtime
   asks: in a rolled-back transaction, as `authenticated` with the caller's claims and realtime.topic set. */
const {shop,id}=require('./customer-fixture.cjs');
const {REALTIME_STUB}=require('./realtime-stub.cjs');
const {claims,userId}=require('./database-fixture.cjs');

async function chatShop(t,{on=true,existing}={}){
 const db=existing||new (await import('@electric-sql/pglite')).PGlite();
 let stubbed=false;
 const s=await shop(t,db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 const {c}=s;
 s.layla=await s.customer('0944500001','ليلى');
 await s.call(s.layla,'select customer_link($1,false)',[s.codes.sara]);
 s.switch=(enabled,notify=false)=>c.raw('update naturecare_private.customer_chat_settings set enabled=$1,notify=$2',[enabled,notify]);
 if(on)await s.switch(true);
 const claimsOf=who=>who.includes('@customer.')
  ?JSON.stringify({sub:userId(who),email:who,role:'authenticated',session_id:userId(who)})
  :claims(c.who(who).email,c.who(who).uid);
 s.topic=async(who,topic)=>{
  await c.db.exec('reset role');
  await c.db.exec('begin');
  try{
   await c.db.query("select set_config('request.jwt.claims',$1,true)",[claimsOf(who)]);
   await c.db.query("select set_config('realtime.topic',$1,true)",[topic]);
   await c.db.exec('set local role authenticated');
   return (await c.db.query('select public.live_topic_allowed() ok')).rows[0].ok;
  }finally{await c.db.exec('rollback');}
 };
 return s;
}
module.exports={chatShop,id};
