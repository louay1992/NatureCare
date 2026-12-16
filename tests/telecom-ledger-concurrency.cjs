// Dedicated empty disposable PostgreSQL database only. The fixture creates roles and schemas.
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap,claims,id}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');

(async()=>{
  const connectionString=process.env.PG_TEST_URL;
  if(!connectionString)throw new Error('PG_TEST_URL must identify an empty disposable database');
  const clients=Array.from({length:3},()=>new Client({connectionString,statement_timeout:15000}));
  const [main,a,b]=clients;
  try{
    await main.connect();
    const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args)};
    const empty=await main.query("select count(*) as n from pg_tables where schemaname not in ('pg_catalog','information_schema')");
    assert.equal(Number(empty.rows[0].n),0,'Refusing a nonempty database');
    await bootstrap(db);
    const {provider,other,version,one,uid,as,reset}=await seedTelecom(db);
    await as('admin');
    await one("select earnings_save_settings($1::jsonb)",[JSON.stringify({enabled:true,min:5})]);
    await reset();
    await Promise.all([a.connect(),b.connect()]);
    const member='tc-ledger-marketer@test';
    const supervisor='tc-ledger-supervisor@test';
    const asUser=async(c,email)=>{
      await c.query('reset role;set role authenticated');
      await c.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
    };
    await Promise.all([a,b].map(c=>asUser(c,member)));
    const reserve=(c,request,rev=version,role='marketer')=>c.query("select telecom_reserve($1,'mtn',1000,'0999000111',$2,$3) t",
        [request,rev,uid(role)]);
    const race=async (first,second)=>{
      await a.query('begin');
      let firstResult;
      try { firstResult=await first(); }
      catch(error){await a.query('rollback');throw error;}
      const pending=Promise.allSettled([second()]);
      const until=Date.now()+5000;
      while(!await one("select exists(select from pg_stat_activity where pid=$1 and wait_event_type='Lock')",[b.processID])){
        if(Date.now()>until){await a.query('rollback');throw Error('The competing transaction did not wait for the lock');}
        await new Promise(resolve=>setTimeout(resolve,15));
      }
      await a.query('commit');return [firstResult,(await pending)[0]];
    };
    const [first,repeated]=await race(()=>reserve(a,id(800)),()=>reserve(b,id(800)));
    assert.equal(repeated.status,'fulfilled',repeated.reason?.message);
    assert.deepEqual(first.rows,repeated.value.rows);
    assert.equal(Number(await one('select naturecare_private.ledger_balance($1)',[uid('marketer')])),90000);
    const order=await one('select id from naturecare_private.telecom_transfers where request_id=$1',[id(800)]);
    await Promise.all([a,b].map(c=>c.query('reset role;set role service_role')));
    const settle=c=>c.query("select telecom_settle($1,$2,'accept','EXT-1')",[order,provider]);
    const [,settled]=await race(()=>settle(a),()=>settle(b));
    assert.equal(settled.status,'fulfilled',settled.reason?.message);
    assert.equal(Number(await one('select naturecare_private.telecom_due($1)',[provider])),105000);
    await Promise.all([a,b].map(c=>c.query('reset role')));
    const pay=(c,req)=>c.query("select naturecare_private.telecom_payment($1,$2,$3,75000,null)",[provider,uid('admin'),req]);
    const [,over]=await race(()=>pay(a,id(850)),()=>pay(b,id(851)));
    assert.equal(over.status,'rejected');assert.match(over.reason.message,/تتجاوز/);
    assert.equal(Number(await one('select naturecare_private.telecom_due($1)',[provider])),30000);
    await one("select naturecare_private.telecom_reverse($1,$2,false)",[order,uid('admin')]);
    // Two different wallets compete for one prepaid provider slot.
    const rev=await one("update naturecare_private.telecom_tariffs set provider_id=$1 returning version",[other]);
    await asUser(a,member);await asUser(b,supervisor);
    const [,low]=await race(()=>reserve(a,id(802),rev),()=>reserve(b,id(803),rev,'supervisor'));
    assert.equal(low.status,'rejected');assert.match(low.reason.message,/الخدمة غير متاحة/);
    const newRev=await one("update naturecare_private.telecom_tariffs set provider_id=$1 returning version",[provider]);
    await asUser(a,supervisor);
    const [,withdraw]=await race(()=>reserve(a,id(804),newRev,'supervisor'),
      ()=>b.query('select earnings_request_withdrawal($1,150000)',[id(920)]));
    assert.equal(withdraw.status,'rejected');assert.match(withdraw.reason.message,/الرصيد|رصيدك/);
    assert.equal(Number(await one('select naturecare_private.ledger_balance($1)',[uid('supervisor')])),90000);
    // Two workers race to apply one accepted check. The original lease can
    // post a fractional supplier charge exactly once and never charge the wallet again.
    const pid=await one("select provider_id from naturecare_private.telecom_connectors where alias='PRIMARY'");
    await db.exec("update naturecare_private.telecom_connectors set live=true where alias='PRIMARY'");
    await main.query("update naturecare_private.telecom_providers set enabled=true where id=$1",[pid]);
    await main.query("insert into naturecare_private.telecom_units values($1,'syriatel_cash','Cash','SYP',1,'local fixture',now()+interval '1 hour')",[pid]);
    await main.query(`insert into naturecare_private.telecom_rules(provider_id,service,fx,bps,step,quantities,enabled,approved_terms)
      values($1,'syriatel_cash',1,500,1,'{100}',true,naturecare_private.telecom_terms($1,'syriatel_cash','Cash'))`,[pid]);
    await one("select telecom_catalog('PRIMARY',$1)",[JSON.stringify({syriatel_cash:{name:'Cash',price:'1.07',min:10,max:5000}})]);
    const cash=await one("select version from naturecare_private.telecom_tariffs where service='syriatel_cash'");
    await a.query("select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3)",[id(822),cash,uid('supervisor')]);
    const job=(await one("select telecom_claim()")).find(x=>x.service==='syriatel_cash');
    assert.equal(await one("select telecom_begin_send($1,$2)",[job.id,job.lease]),true);
    await Promise.all([a,b].map(c=>c.query('reset role;set role service_role')));
    const confirm=c=>c.query("select telecom_confirm_cost($1,$2,'EXT-2','00001234','109.14',null)",[job.id,job.lease]);
    const [,duplicate]=await race(()=>confirm(a),()=>confirm(b));
    assert.equal(duplicate.status,'fulfilled',duplicate.reason?.message);
    assert.equal(Number(await one('select naturecare_private.telecom_due($1)',[pid])),109.14);
    assert.equal(Number(await one('select count(*) from naturecare_private.ledger_entries where ref_id=$1',[job.id])),1);
    // Competing rejection deliveries must only free the original hold once.
    await asUser(a,supervisor);
    await a.query("select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3)",[id(823),cash,uid('supervisor')]);
    const rejected=(await one("select telecom_claim()")).find(x=>x.service==='syriatel_cash');
    assert.equal(await one("select telecom_begin_send($1,$2)",[rejected.id,rejected.lease]),true);
    await a.query('reset role;set role service_role');
    const refuse=c=>c.query("select telecom_complete($1,$2,'reject','EXT-3')",[rejected.id,rejected.lease]);
    const [,replay]=await race(()=>refuse(a),()=>refuse(b));
    assert.equal(replay.status,'rejected');
    assert.equal(Number(await one("select count(*) from naturecare_private.ledger_entries where ref_id=$1 and kind='telecom_release'",[rejected.id])),1);
    assert.equal(Number(await one("select sum(amount) from naturecare_private.ledger_entries where ref_id=$1",[rejected.id])),0);
    console.log('OK: replay, settlement, overpayment, prepaid contention and concurrent withdrawal');
  } finally {await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e.message,e.where||'');process.exitCode=1});
