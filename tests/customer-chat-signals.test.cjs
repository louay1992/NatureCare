// Customer chat (docs/customer-chat-contract.md, rule 5 and "Channel"): a send queues its signal in its own
// transaction, {kind, id, revision} and nothing else, on both inboxes, with the inbox's own sequence as the revision; a
// read tells both; a send that rolls back sends nothing; with the family switched off nothing goes out.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | signals: exactly kind, id and revision, in order, and none for a rolled-back send',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const heard=async fn=>{
  await c.raw('delete from realtime.messages');
  await fn();
  return (await c.raw("select topic,payload from realtime.messages where topic like 'chat:%' order by inserted_at")).map(m=>[m.topic,m.payload]);
 };
 const first=await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9951),'مرحبا']);
 const room=first.room.id;
 const her=(await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara])).topic;
 const sara=(await c.call('Sara','select seller_chat_inbox()')).topic;
 const sent=await heard(()=>c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9952),'أهلاً']));
 assert.deepEqual(sent.map(([t])=>t).sort(),[her,sara].sort());
 for(const [,p] of sent){
  assert.deepEqual(Object.keys(p).sort(),['id','kind','revision']);
  assert.deepEqual([p.kind,p.id],['message',room]);
 }
 // The revision is each inbox's own sequence, as its sync reports it.
 const herSeq=(await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara])).seq;
 const saraSeq=(await c.call('Sara','select seller_chat_inbox()')).seq;
 assert.equal(sent.find(([t])=>t===her)[1].revision,herSeq);
 assert.equal(sent.find(([t])=>t===sara)[1].revision,saraSeq);
 const read=await heard(()=>s.call(s.layla,'select customer_chat_read($1,$2)',[room,2]));
 assert.deepEqual(read.map(([t,p])=>[t,p.kind,p.id,p.revision]).sort(),[[her,'read',room,herSeq+1],[sara,'read',room,saraSeq+1]].sort());
 // A send that rolls back sends nothing and leaves nothing behind.
 const rolled=await heard(async()=>{
  await c.db.exec('reset role');
  await c.db.exec('begin');
  await c.db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:c.who('Sara').uid,email:c.who('Sara').email,role:'authenticated',session_id:c.who('Sara').uid})]);
  await c.db.exec('set local role authenticated');
  await c.db.query('select seller_chat_send($1,$2,$3)',[room,id(9953),'لن تصل']);
  await c.db.exec('rollback');
 });
 assert.deepEqual(rolled,[]);
 assert.equal((await c.raw('select count(*)::int n from naturecare_private.customer_chat_messages where key=$1',[id(9953)]))[0].n,0);
 // The family switched off: the write goes on, no signal goes out, and both answers say live:false.
 await c.raw('update naturecare_private.live_switches set chat=false');
 assert.deepEqual(await heard(()=>c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9954),'بلا إشارة'])),[]);
 assert.equal((await c.call('Sara','select seller_chat_inbox()')).live,false);
});
