// Customer chat (docs/customer-chat-contract.md, "Seller"): a seller whose phone was away when access changed asks with the
// last sequence she has (`p_after`). A customer who linked again, one who was blocked and a store closed or opened again
// are not messages, so her list is answered in full, not as an empty delta that would keep the old one.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | a list asked for from before an access change is answered in full',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const ahmad=await s.customer('0944500002','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9961),'مرحبا']);
 await s.call(ahmad,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9962),'أهلاً']);
 const list=async after=>{const r=await c.call('Sara','select seller_chat_inbox($1)',[after]);return {delta:r.delta,seq:r.seq,rooms:r.rooms.map(x=>[x.name,x.can_send]).sort()};};
 const start=await list(null);
 assert.deepEqual(start.rooms,[['أحمد',true],['ليلى',true]]);
 assert.deepEqual(await list(start.seq),{delta:true,seq:start.seq,rooms:[]},'nothing happened: nothing is sent');

 // Blocked: she is gone from the list.
 await c.raw("update customer_accounts set status='suspended' where phone='0944500002'");
 const blocked=await list(start.seq);
 assert.deepEqual([blocked.delta,blocked.rooms],[false,[['ليلى',true]]]);
 assert.equal((await list(blocked.seq)).delta,true,'what was read since is brought up to date by a delta');

 // The store closed, then opened again.
 await c.raw("update seller_stores set status='paused' where code=$1",[s.codes.sara]);
 const closed=await list(blocked.seq);
 assert.deepEqual([closed.delta,closed.rooms],[false,[['ليلى',false]]]);
 await c.raw("update seller_stores set status='active' where code=$1",[s.codes.sara]);
 const open=await list(closed.seq);
 assert.deepEqual([open.delta,open.rooms],[false,[['ليلى',true]]]);

 // A message after that is a delta again.
 await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9963),'هل متوفر؟']);
 const later=await list(open.seq);
 assert.deepEqual([later.delta,later.rooms],[true,[['ليلى',true]]]);
});
