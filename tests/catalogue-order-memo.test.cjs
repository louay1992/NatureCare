// The per-audience order memo of the change-only catalogue (gap plan step 5). A change that may move a card (a rename,
// a publication) makes every syncing viewer of an audience compute the whole card order; it is the same for all of
// them, so the first one keeps it in naturecare_private.catalogue_order_memo with the snapshot and the clock it was read
// under, and a later one reuses it while nothing that may move a card (catalogue_changed's `ordish`) separates that
// snapshot from her own. Every answer stays deep-equal to a fresh full read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync}=require('./support/catalogue-sync-client.cjs');

// The function calls of one sync call of `role` from `cursor`, in a transaction that is rolled back (it writes nothing).
async function callsOf(c,role,cursor){
 const rpc=role.startsWith('sup')?'supervisor_catalogue_sync':'catalogue_sync';
 const stats="select coalesce(jsonb_object_agg(funcname,calls),'{}') x from pg_stat_xact_user_functions";
 await c.db.exec("set track_functions='all'");
 await c.db.exec('begin');
 try{
  const a=(await c.db.query(stats)).rows[0].x;
  await c.as(role,rpc);
  const answer=(await c.db.query(`select ${rpc}($1,null) r`,[cursor])).rows[0].r;
  await c.db.exec('reset role');
  const b=(await c.db.query(stats)).rows[0].x;
  const calls=Object.fromEntries(Object.entries(b).map(([f,n])=>[f,Number(n)-Number(a[f]??0)]).filter(([,n])=>n>0));
  return {calls,answer};
 }finally{await c.db.exec('rollback;reset role');}
}

test('catalogue order memo | members of one audience share the card order after a rename',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','A2']});
 await check('first download');
 const x=await c.one(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null order by p.id limit 1`,[c.bulk]);
 await c.raw("update products set name='Aaa renamed first' where id=$1",[x]);
 const r=await sync(c,'A1',states.A1);states.A1=r.state;
 const first=r.stats.answers.at(-1);
 assert.ok(first.order_hash,'precondition: the rename sends the order hash');
 const second=await callsOf(c,'A2',states.A2.cursor);
 assert.equal(second.calls.catalogue_card_order??0,0,`A2 computes no card order (${JSON.stringify(second.calls)})`);
 assert.equal(second.answer.order_hash,first.order_hash);
 assert.deepEqual(second.answer.after,first.after);
 await check('after the memo hit');
});

// Review finding wide-geo-memo-9: one row per audience of about 373 kB at 5,200 SKUs, never bounded. It keeps at most
// naturecare.catalogue_order_memo_total rows (default 200), the oldest evicted; an evicted order is only computed again.
test('catalogue order memo | the memo keeps at most its total of audiences, every viewer exact',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1','B1','sup']});
 await c.db.exec("set naturecare.catalogue_order_memo_total = '2'");
 await check('first download');
 const x=await c.one(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null order by p.id limit 1`,[c.bulk]);
 await c.raw("update products set name='Aaa renamed for the cap' where id=$1",[x]);
 await check('after the rename');
 assert.ok(Number(await c.one('select count(*) from naturecare_private.catalogue_order_memo'))<=2);
});
