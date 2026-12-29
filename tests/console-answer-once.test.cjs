// One review of a round, and no reply over another one unseen (20261231101000_answer_and_review_once.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {id}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');

test('a round is reviewed once',async t=>{
 const {db,raw,call}=await orderWorld();t.after(()=>db.close());
 await db.exec('set session_replication_role=replica');
 await raw(`insert into naturecare_private.captain_rounds(id,captain_id,round_no,period_from,period_to,snapshot,status)
  values($1,$2,1,now()-interval '2 days',now()-interval '1 day','{}','submitted')`,[id(901),id(21)]);
 await db.exec('set session_replication_role=origin');
 await call('full','admin_ack_round',{p_id:id(901),p_note:'وصل'});
 await assert.rejects(call('full','admin_ack_round',{p_id:id(901),p_note:'غير ذلك'}),{code:'PT409',message:'سبقت مراجعة هذه الجولة'});
});

test('a second reply is taken only after the one it names',async t=>{
 const {db,raw,call,order}=await orderWorld();t.after(()=>db.close());
 const o=await order(1);
 await raw("insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note,request_id) values($1,$2,$3,'price','x',$4)",[id(902),o,id(21),id(903)]);
 const {answered_at:p_seen}=await call('full','admin_answer_decision',{p_id:id(902),p_answer:'نعم',p_close:true});
 await assert.rejects(call('full','admin_answer_decision',{p_id:id(902),p_answer:'لا',p_close:true}),{code:'PT409'});
 assert.equal((await call('full','admin_answer_decision',{p_id:id(902),p_answer:'تصحيح: لا',p_close:true,p_seen})).answer,'تصحيح: لا');
 await assert.rejects(call('full','admin_answer_decision',{p_id:id(902),p_answer:'بل نعم',p_close:true,p_seen}),{code:'PT409'},'another reply came since');
});
