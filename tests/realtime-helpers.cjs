/* Helpers for the Realtime policy and signal tests (spec 1.6), on a chain built with bootstrap(db,{realtime:true}).
   Every check runs the way Realtime checks a private join: inside a transaction that is rolled back, with the caller's
   claims, `set local role authenticated` (anon without an email) and realtime.topic set to the topic. Never as owner. */
const {claims}=require('./database-fixture.cjs');

async function as(db,email,topic,fn){
 await db.exec('begin');
 try{
  if(email)await db.query("select set_config('request.jwt.claims',$1,true)",[claims(email)]);
  await db.query("select set_config('realtime.topic',$1,true)",[topic??'']);
  await db.exec(`set local role ${email?'authenticated':'anon'}`);
  return await fn();
 }finally{await db.exec('rollback');}
}
// True when the caller sees at least one stored message (any extension) of that topic.
const canReceive=(db,email,topic)=>as(db,email,topic,async()=>(await db.query('select count(*)::int n from realtime.messages where topic=$1',[topic])).rows[0].n>0);
// True when the caller may insert a message of that extension on that topic; a refusal by row-level security is false,
// any other error is returned as its text so a test fails loudly.
const canSend=(db,email,topic,extension='broadcast')=>as(db,email,topic,async()=>{
 try{
  await db.query("insert into realtime.messages(topic,extension,payload,event,private) values($1,$2,'{}','x',true)",[topic,extension]);
  return true;
 }catch(e){return /row-level security/.test(e.message)?false:e.message;}
});
// Runs sql (it opens and commits its own transactions) on a clean message table and returns [topic,payload] in send order.
async function signalled(db,sql){
 await db.exec('delete from realtime.messages;delete from realtime.stub_sends');
 await db.exec(sql);
 return (await db.query('select m.topic,m.payload from realtime.messages m join realtime.stub_sends s on s.message=m.id order by s.n')).rows
  .map(m=>[m.topic,m.payload]);
}
// The largest number of realtime.send() calls any one transaction of sql made.
async function sends(db,sql){
 await db.exec('delete from realtime.messages;delete from realtime.stub_sends');
 await db.exec(sql);
 return (await db.query('select coalesce(max(n),0)::int n from (select count(*) n from realtime.stub_sends group by txid) x')).rows[0].n;
}
const messages=async(db,topic)=>(await db.query('select topic,event,private,extension,payload from realtime.messages where $1::text is null or topic=$1 order by inserted_at',[topic??null])).rows;
const withSignalsOff=async(db,sql)=>db.exec(`begin;set local naturecare.realtime='off';${sql};commit;`);
const explain=(db,email,topic,sql)=>as(db,email,topic,async()=>(await db.query('explain (analyze, format json) '+sql)).rows[0]['QUERY PLAN']);

module.exports={as,canReceive,canSend,signalled,sends,messages,withSignalsOff,explain};
