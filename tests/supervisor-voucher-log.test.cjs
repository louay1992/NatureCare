// «قسائمي للفريق»: each receipt adds up, and the log pages to the oldest voucher (review NC355-20, NC355-21), on the real
// migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const n=(x)=>Number(x??0);

test('a piece returned after the voucher ended shows on its own line, so the receipt adds up to the voucher (NC355-20)', async()=>{
 const c=await company('svl');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.sell('m1',id(5001),2);
 await c.call('sup','select supervisor_voucher_send($1,$2,19.99,7,null,null)',[id(901),c.members.m1]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:2},{supervisor_voucher:id(901)}]);
 const q=await c.call('m1','select commerce_quote_order($1,$2,$3)',[c.province,c.area,items]);
 const o=await c.call('m1','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[id(902),q.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),items]);
 await c.deliver(o);
 const giveBack=async(key)=>{
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',[key,o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'رد قطعة',true]);
 };
 await giveBack(id(903));
 await c.raw("update naturecare_private.supervisor_vouchers set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[id(901)]);
 await c.raw('select naturecare_private.supervisor_vouchers_release()');
 await giveBack(id(904));
 const r=await c.call('sup','select supervisor_voucher_receipt($1)',[id(901)]);
 const [back]=await c.raw("select coalesce(sum(amount),0) n from naturecare_private.ledger_entries where kind='supervisor_voucher_release' and order_id=$1",[o]);
 assert.ok(n(back.n)>0,'the second piece came back to her after the end');
 assert.equal(n(r.returned_after_end),n(back.n));
 assert.equal(Math.round((n(r.used)+n(r.remaining)+n(r.released_amount)+n(r.returned_after_end))*100),1999);
 const log=await c.call('sup','select supervisor_voucher_log($1)',[c.teams.A]);
 assert.equal(n(log.rows[0].returned_after_end),n(back.n));
 const history=await c.call('sup',"select supervisor_reward_history($1,'','returned')",[c.teams.A]);
 assert.equal(history.count,1);
 assert.equal(history.recovered,19.99);
 assert.equal(history.used,0);
 assert.equal(history.active,0);
});

test('her log pages on (time, id) to the oldest of 103 vouchers, each once, with the totals of all of them (NC355-21)', async()=>{
 const c=await company('svp');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const sup=(await c.raw('select supervisor_auth_id u from public.sales_teams where id=$1',[c.teams.A]))[0].u;
 await c.raw(`select naturecare_private.ledger_add($1,'supervisor','admin_reward',1000,null,null,'fixture',null,'svp-seed')`,[sup]);
 const sent=[];
 for(let i=0;i<103;i++){ sent.push(id(20000+i)); await c.call('sup','select supervisor_voucher_send($1,$2,1,7,null,null)',[id(20000+i),c.members.m1]); }
 const receipts=[];
 let cursor;
 for(let page=0;page<5;page++){
  const log=await c.call('sup',"select supervisor_reward_history($1,'','voucher',0,$2,$3,$4)",
    [c.teams.A,cursor?.at??null,cursor?.id??null,cursor?.kind??null]);
  assert.equal(log.count,103);
  assert.equal(log.value,103);
  receipts.push(...log.rows.map(r=>r.id));
  cursor=log.rows.at(-1);
 }
 assert.deepEqual(receipts.sort(),[...sent].sort());
 const seen=[]; let after=null;
 for(let page=0;page<10;page++){
  const log=await c.call('sup','select supervisor_voucher_log($1,$2,$3,30)',[c.teams.A,after?.at??null,after?.id??null]);
  assert.equal(Number(log.count),103);
  seen.push(...log.rows);
  if(log.rows.length<30) break;
  after=log.rows[log.rows.length-1];
 }
 assert.equal(new Set(seen.map((r)=>r.id)).size,103);
 assert.deepEqual([...seen.map((r)=>r.id)].sort(),[...sent].sort());
 for(let i=1;i<seen.length;i++){
  const [a,b]=[seen[i-1],seen[i]];
  assert.ok(a.at>b.at||(a.at===b.at&&a.id>b.id),'newest first, on (time, id)');
 }
});
