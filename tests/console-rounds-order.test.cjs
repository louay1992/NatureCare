// The closed rounds that wait for a review come oldest first; the reviewed ones and the whole history newest first
// (20261231090500_rounds_oldest_first.sql). Rights, the count and the fifty rows of a page are those of before.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {id}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');

test('what waits comes from the oldest, what was reviewed from the newest, and a page repeats no row',async t=>{
 const {db,raw,call}=await orderWorld();t.after(()=>db.close());
 await db.exec('set session_replication_role=replica');
 // Sixty that wait, two by two at one moment, and three that were reviewed.
 await raw(`insert into naturecare_private.captain_rounds(id,captain_id,round_no,period_from,period_to,snapshot,status,created_at)
  select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,$1,n,now()-interval '9 days',now()-interval '8 days','{}',case when n>60 then 'acknowledged' else 'submitted' end,
   '2026-12-01T00:00:00Z'::timestamptz+((n-1)/2)*interval '1 hour' from generate_series(1,63) n`,[id(21)]);
 await db.exec('set session_replication_role=origin');
 const read=(status,offset=0,who='full')=>call(who,'admin_rounds',{p_captain:null,p_status:status,p_offset:offset}),numbers=r=>r.rows.map(x=>x.round_no);
 const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
 const first=await read('submitted'),second=await read('submitted',50);
 assert.deepEqual(numbers(first),range(1,50));assert.deepEqual(numbers(second),range(51,60));assert.equal(first.oldest_first,true);assert.equal(first.open,60);
 const reviewed=await read('acknowledged');assert.deepEqual(numbers(reviewed),[63,61,62]);assert.equal(reviewed.oldest_first,false);
 const all=await read('all');assert.equal(all.oldest_first,false);assert.equal(all.rows.length,50);assert.equal(all.rows[0].round_no,63);assert.equal('request_id' in all.rows[0],false);
 await assert.rejects(read('submitted',0,'marketer'),/غير مسموح/);
});
