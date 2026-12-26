// Customer chat (docs/customer-chat-contract.md, rule 1), with chat switched ON: a customer session that calls any
// seller_chat_* function, with empty arguments, with her own conversation or with another customer's, gets a refusal
// and nothing of a room: no row, name or text. tests/customer-foundation.test.cjs lists the four as harmless on the
// strength of this test (its sweep runs with chat off, where every chat function answers only {"ok":false,"code":"off"}).
// The customer_* functions on another customer's conversation are refused in tests/customer-chat-access.test.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | a customer is refused by every seller function, chat on, whatever room she names',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const muna=await s.customer('0944500003','منى');
 await s.call(muna,'select customer_link($1,false)',[s.codes.sara]);
 const hers=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9961),'سؤال خاص'])).room.id;
 const other=(await s.call(muna,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9962),'سؤال منى'])).room.id;
 await c.call('Sara','select seller_chat_send($1,$2,$3)',[other,id(9963),'جواب لمنى']);
 const calls=[];
 for(const room of [null,hers,other])calls.push(
  ['seller_chat_inbox',room===null?'select seller_chat_inbox(null,null,null,null,null)':'select seller_chat_inbox()',[]],
  ['seller_chat_room','select seller_chat_room($1,null,null,null)',[room]],
  ['seller_chat_send','select seller_chat_send($1,$2,$3,null,null)',[room,id(9964),room?'من الزبونة':null]],
  ['seller_chat_read','select seller_chat_read($1,$2)',[room,room?99:null]]);
 const before=(await c.raw('select count(*)::int n from naturecare_private.customer_chat_messages'))[0].n;
 const marks=await c.raw('select id,customer_read,seller_read from naturecare_private.customer_chat_rooms order by id');
 for(const [name,sql,params] of calls){
  const out=await s.call(s.layla,sql,params).then(v=>({value:v}),e=>({error:e}));
  await c.db.exec('reset role');
  const text=JSON.stringify(out.value??null);
  assert.ok(out.error?.code==='42501'||(out.value&&out.value.ok===false),name+' answered '+text);
  for(const secret of ['سؤال','جواب','ليلى','منى',hers,other])assert.equal(text.includes(secret),false,name+' told '+secret);
 }
 assert.equal((await c.raw('select count(*)::int n from naturecare_private.customer_chat_messages'))[0].n,before);
 assert.deepEqual(await c.raw('select id,customer_read,seller_read from naturecare_private.customer_chat_rooms order by id'),marks);
});
