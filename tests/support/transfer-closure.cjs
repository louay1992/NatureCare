// Use the financial recovery fixture's four independent connections.
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
module.exports=async function checkTransferClosure({admin,writer,reader,reopened,one,id,as,w,race}){
 const transfer=(c,n)=>one(c,"select invest_transfer($1,'to_invest',1000)",[id(n)]);
 const close=(c,n,amount=1000,direction='to_invest')=>one(c,'select invest_close_transfer_attempt($1,$2,$3)',[id(n),direction,amount]);
 assert.equal(await one(admin,"select has_function_privilege('anon','public.invest_close_transfer_attempt(uuid,text,numeric)','execute')"),false);
 assert.equal(await one(admin,"select has_table_privilege('authenticated','naturecare_private.invest_transfer_attempts','select')"),false);
 const before=await w.financial('m1'),invested=await w.wallet('m1');
 // If a send got there first, even a close must return that actual receipt.
 const receipt=await race(c=>transfer(c,910),c=>close(c,910));
 assert.equal(receipt.status,'completed');
 await assert.rejects(close(reader,910,999),/مختلفة/);
 await assert.rejects(close(reader,910,1000,'to_wallet'),/مختلفة/);
 assert.deepEqual(await transfer(reopened,910),receipt);
 await as(reader,'m2');
 const scoped=await close(reader,910);
 assert.equal(scoped.closed,true);assert.equal(scoped.reference,undefined);
 await as(reader,'m1');
 assert.deepEqual(await close(reader,910),receipt);
 // If the close wins, every delayed writer must fail, even if the first
 // close acknowledgement disappeared. No second balance entry may exist.
 await writer.query('begin');
 try{
  const result=await close(writer,911);
  assert.deepEqual(result,{closed:true,id:id(911),direction:'to_invest',amount:1000});
  const late=assert.rejects(transfer(reader,911),/أُغلقت/);
  const deadline=Date.now()+6000;
  while(!await one(admin,"select $1::int=any(pg_blocking_pids($2::int))",[writer.processID,reader.processID])){
   assert.ok(Date.now()<deadline,'send must wait for the close');await wait(10);
  }
  await writer.query('commit');await late;
  assert.deepEqual(await close(reopened,911),result);
 }catch(e){await writer.query('rollback');throw e;}
 await assert.rejects(close(reader,911,1001),/تعذّر/);
 await assert.rejects(close(reader,911,1000,'to_wallet'),/تعذّر/);
 await assert.rejects(transfer(reopened,911),/أُغلقت/);
 assert.equal(await one(admin,'select count(*)::int from naturecare_private.invest_transfers where id=$1',[id(911)]),0);
 assert.equal(await one(admin,'select count(*)::int from naturecare_private.ledger_entries where ref_id=$1',[id(911)]),0);
 assert.equal(await w.financial('m1'),before-1000);assert.equal(await w.wallet('m1'),invested+1000);
 console.log('Transfer closure: committed payment returns its receipt; close first prevents late debits and survives reopening.');
};
