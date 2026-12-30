// The statements of the rounds that captains closed, as the console reads them (20261231105000_captain_closes_his_round.sql):
// the newest first, fifty on a page, and none that waits for anybody.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {id}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');

test('the statements come from the newest, a page repeats no row, and none of them waits',async t=>{
 const {db,raw,call}=await orderWorld();t.after(()=>db.close());
 await db.exec('set session_replication_role=replica');
 // Sixty closed, two by two at one moment, and three from the days when the administration reviewed them.
 await raw(`insert into naturecare_private.captain_rounds(id,captain_id,round_no,period_from,period_to,snapshot,status,created_at)
  select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,$1,n,now()-interval '9 days',now()-interval '8 days','{}',case when n<4 then 'acknowledged' else 'closed' end,
   '2026-12-01T00:00:00Z'::timestamptz+((n-1)/2)*interval '1 hour' from generate_series(1,63) n`,[id(21)]);
 await db.exec('set session_replication_role=origin');
 const read=(status,offset=0,who='full')=>call(who,'admin_rounds',{p_captain:null,p_status:status,p_offset:offset}),numbers=r=>r.rows.map(x=>x.round_no);
 // The two of one moment in the order of their ids.
 const newest=[63,...Array.from({length:62},(_,i)=>62-i+(i%2?1:-1))];
 const first=await read('all'),second=await read('all',50);
 assert.deepEqual([...numbers(first),...numbers(second)],newest);assert.equal(first.rows.length,50);
 assert.deepEqual([first.oldest_first,first.open,'request_id' in first.rows[0]],[false,0,false]);
 assert.deepEqual(numbers(await read('acknowledged')),[3,1,2]);
 assert.deepEqual(numbers(await read('submitted')),[],'a console from before asks for those that wait: there are none');
 await assert.rejects(read('all',0,'marketer'),/غير مسموح/);
});
