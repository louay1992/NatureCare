// No reply over another one unseen (20261231112000_decision_answer_once.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {id}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');

test('a second reply is taken only after the one it names',async t=>{
 const {db,raw,call,order}=await orderWorld();t.after(()=>db.close());
 const o=await order(1);
 await raw("insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note,request_id) values($1,$2,$3,'price','x',$4)",[id(902),o,id(21),id(903)]);
 const {answered_at:p_seen}=await call('full','admin_answer_decision',{p_id:id(902),p_answer:'نعم',p_close:true});
 await assert.rejects(call('full','admin_answer_decision',{p_id:id(902),p_answer:'لا',p_close:true}),{code:'PT409'});
 assert.equal((await call('full','admin_answer_decision',{p_id:id(902),p_answer:'تصحيح: لا',p_close:true,p_seen})).answer,'تصحيح: لا');
 await assert.rejects(call('full','admin_answer_decision',{p_id:id(902),p_answer:'بل نعم',p_close:true,p_seen}),{code:'PT409'},'another reply came since');
});

// The way back brings the server from before this argument again, and it answers PGRST202 for a function it does not have.
test('a server without the argument still takes a corrected reply, and a refusal is not sent twice',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const sent=[],backend=Object.create(ConsoleBackend.prototype);let code='PGRST202';
 backend.rpc=async(name,args)=>{sent.push([name,args]);if('p_seen' in args)throw Object.assign(Error(code),{code});return 'taken';};
 assert.equal(await backend.answerDecision('d','تصحيح: لا',true,'2026-12-30T10:00:00.123456+00:00'),'taken');
 const args={p_id:'d',p_answer:'تصحيح: لا',p_close:true};
 assert.deepEqual(sent,[['admin_answer_decision',{...args,p_seen:'2026-12-30T10:00:00.123456+00:00'}],['admin_answer_decision',args]]);
 sent.length=0;code='PT409';
 await assert.rejects(backend.answerDecision('d','لا',true,'x'),{code:'PT409'});assert.equal(sent.length,1);
});
