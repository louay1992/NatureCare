// Discard the first reply, reopen on a different connection and count actual effects.
// Only scripts/ci/postgres-17.sh creates this empty database.
const {Client}=require('pg');
const assert=require('node:assert/strict');
const {id,claims}=require('./database-fixture.cjs');
const {investWorld}=require('./invest-fixture.cjs');
const {setTimeout:wait}=require('node:timers/promises');

(async()=>{
 const connectionString=process.env.PG_TEST_URL;
 assert.match(connectionString||'',/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/financial_recovery$/);
 const clients=Array.from({length:4},()=>new Client({connectionString,statement_timeout:20000}));
 const [admin,writer,reader,reopened]=clients;
 const one=async(c,sql,args)=>Object.values((await c.query(sql,args)).rows[0])[0];
 try {
  await Promise.all(clients.map(c=>c.connect()));
  assert.equal(await one(admin,"select count(*)::int from pg_tables where schemaname='public'"),0);
  const w=await investWorld({exec:q=>admin.query(q),query:(...args)=>admin.query(...args)});
  await w.settings({enabled:true,transfers_enabled:true});
  await w.as('admin');await w.one("select earnings_save_settings($1::jsonb)",[JSON.stringify({enabled:true,min:1000,fee:5000})]);
  await w.raw();
  async function as(c,role){
   await c.query('reset role; set role authenticated');
   await c.query("select set_config('request.jwt.claims',$1,false)",[claims(w.emails[role])]);
  }
  await Promise.all([writer,reader,reopened].map(c=>as(c,'m1')));
  async function race(write,read){
   await writer.query('begin');
   try{
    const receipt=await write(writer);
    let finished=false;
    const result=Promise.allSettled([read(reader)]).then(([r])=>{finished=true;return r});
    const deadline=Date.now()+5000;
    while(!await one(admin,"select $1::int=any(pg_blocking_pids($2::int))",[writer.processID,reader.processID])){
     assert.ok(!finished&&Date.now()<deadline,'lookup must wait for the uncommitted operation');await wait(10);
    }
    await writer.query('commit');
    const r=await result;
    if(r.status==='rejected')throw r.reason;
    assert.deepEqual(r.value,receipt);
    assert.deepEqual(await read(reopened),receipt);
    return receipt;
   }catch(e){await writer.query('rollback');throw e;}
  }
  const transfer=(c,amount=20000)=>one(c,"select invest_transfer($1,'to_invest',$2)",[id(888),amount]);
  const receipt=c=>one(c,'select invest_transfer_receipt($1)',[id(888)]);
  await race(transfer,receipt);
  assert.deepEqual(await transfer(reopened),await receipt(reopened));
  await assert.rejects(transfer(reader,20001),/مختلفة/);
  assert.equal(await w.financial('m1'),980000);assert.equal(await w.wallet('m1'),20000);
  assert.equal(await one(admin,"select count(*)::int from naturecare_private.ledger_entries where ref_id=$1",[id(888)]),1);
  await as(reopened,'m2');await assert.rejects(receipt(reopened),/غير موجود/);await as(reopened,'m1');
  console.log('Transfer receipt waits for commit, matches on reopen, rejects altered amount and another account.');
  const p={id:id(890),amount:100000,fee:5000,area:w.area,recipient:{name:'المستلمة',phone:'0933123456',note:'تجربة'}};
  const create=c=>one(c,'select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',[p.id,p.amount,p.area,p.fee,...Object.values(p.recipient)]);
  const lookup=(payload)=>c=>one(c,'select pickup_submission_result($1::jsonb)',[JSON.stringify(payload)]);
  assert.equal(await lookup(p)(reader),null);
  await race(create,lookup(p));
  assert.equal(await w.financial('m1'),880000);
  await assert.rejects(lookup({...p,amount:1})(reader),/تختلف/);
  await assert.rejects(lookup({...p,recipient:{...p.recipient,note:'changed'}})(reader),/تختلف/);
  await as(reader,'m2');await assert.rejects(lookup(p)(reader),/غير موجود/);await as(reader,'m1');
  const patch={...p,amount:110000,edit:{operation:id(891),revision:0}};
  const edit=c=>one(c,'select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',[p.id,patch.edit.operation,0,patch.amount,p.area,p.fee,...Object.values(p.recipient)]);
  await race(edit,lookup(patch));
  await assert.rejects(lookup({...patch,edit:{...patch.edit,revision:1}})(reader),/تختلف/);
  await assert.rejects(lookup({...patch,amount:1})(reader),/تختلف/);
  await assert.rejects(lookup({...p,amount:patch.amount})(reader),/تختلف/);
  assert.equal(await w.financial('m1'),870000);
  const cancel=c=>one(c,'select marketer_cancel_pickup($1,$2,$3)',[p.id,id(892),1]);
  await race(cancel,cancel);
  assert.equal(await w.financial('m1'),980000);
  for(const read of [lookup(p),lookup(patch),create,edit,cancel])assert.equal((await read(reopened)).balance,980000);
  assert.equal(await one(admin,"select count(*)::int from naturecare_private.pickup_operations where withdrawal_id=$1",[p.id]),2);
  assert.equal(await one(admin,"select count(*)::int from naturecare_private.pickup_submissions where id=$1",[p.id]),1);
  assert.equal(await one(admin,"select has_function_privilege('anon','public.pickup_submission_result(jsonb)','execute')"),false);
  console.log('One pickup, one edit, one cancellation. Receipt-only reads and replays preserve the balance.');
  // Reproduce rows from before the immutable submission and edit fingerprints existed.
  const current=await lookup(patch)(reopened);
  const entries=()=>one(admin,'select count(*)::int from naturecare_private.ledger_entries where ref_id=$1',[p.id]);
  const count=await entries();
  await admin.query('update naturecare_private.pickup_operations set request_fingerprint=null where withdrawal_id=$1',[p.id]);
  await admin.query('delete from naturecare_private.pickup_submissions where id=$1',[p.id]);
  for(const [payload,marker] of [[p,{id:p.id,kind:'create'}],[patch,{id:p.id,kind:'edit',operation:patch.edit.operation}]]){
   assert.deepEqual(await lookup(payload)(reopened),{...current,pickup_legacy_review:marker});
   await as(reader,'m2');await assert.rejects(lookup(payload)(reader),/غير موجود/);await as(reader,'m1');
  }
  await assert.rejects(lookup({...patch,id:id(893)})(reader),/غير موجود/);
  await assert.rejects(lookup({...patch,edit:{...patch.edit,operation:id(892)}})(reader),/غير موجود/);
  assert.equal(await lookup({...patch,edit:{...patch.edit,operation:id(894)}})(reader),null);
  await assert.rejects(edit(reopened),/راجعي سجل القبض/);
  assert.equal(await entries(),count);assert.equal(await w.financial('m1'),980000);
  console.log('Pre-fingerprint edits and overwritten originals open review only for their owner, without another posting.');
  await require('./support/transfer-closure.cjs')({admin,writer,reader,reopened,one,id,as,w,race});
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e);process.exitCode=1});
