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
    // Model pg_net with a transactional outbox. No real network or credentials.
    await db.exec(`
      create schema vault;
      create table vault.decrypted_secrets(name text,decrypted_secret text);
      insert into vault.decrypted_secrets values
        ('telecom_project_url','https://abcdefghijklmnopqrst.supabase.co'),
        ('telecom_worker_secret',repeat('c',64));
      create table net.telecom_test_calls(endpoint text,payload jsonb);
      create function net.http_post(url text,body jsonb,params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds integer default 0)
        returns bigint language plpgsql as $$
        begin
          if headers->>'x-telecom-key' is distinct from repeat('c',64) then raise exception 'missing key'; end if;
          insert into net.telecom_test_calls values(url,body);
          return 1;
        end $$;
    `);
    const calls=async()=>Number(await one("select count(*) from net.telecom_test_calls"));
    await a.query("begin");
    await a.query("select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3)",[id(822),cash,uid('supervisor')]);
    assert.equal(await calls(),0);
    await a.query("rollback");
    assert.equal(await calls(),0);
    // Device A loses the response and B immediately reopens before A commits.
    // A lookup must not report an absent reservation while its writer still owns the wallet lock.
    const [queued,lookup]=await race(
      ()=>a.query("select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3) receipt",[id(822),cash,uid('supervisor')]),
      ()=>b.query("select telecom_status($1) receipt",[id(822)]));
    assert.equal(lookup.status,'fulfilled',lookup.reason?.message);
    assert.deepEqual(lookup.value.rows,queued.rows);
    await a.query("select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3)",[id(822),cash,uid('supervisor')]);
    assert.equal(await calls(),1);
    assert.equal(await one("select endpoint from net.telecom_test_calls"),"https://abcdefghijklmnopqrst.supabase.co/functions/v1/telecom-worker");
    assert.deepEqual(await one("select payload from net.telecom_test_calls"),{});
    await assert.rejects(a.query("select naturecare_private.telecom_wake()"),/permission denied/);
    await assert.rejects(a.query("select telecom_record_order($1,$2,'EXT-2')",[id(1),id(2)]),/permission denied/);
    const job=(await one("select telecom_claim()")).find(x=>x.service==='syriatel_cash');
    assert.equal(await one("select telecom_begin_send($1,$2)",[job.id,job.lease]),true);
    assert.equal(await one("select telecom_record_order($1,$2,'EXT-2')",[job.id,id(404)]),false);
    assert.equal(await one("select telecom_record_order($1,$2,'EXT-2')",[job.id,job.lease]),true);
    assert.equal(await one("select telecom_record_order($1,$2,'OTHER')",[job.id,job.lease]),false);
    const refresh=c=>c.query("select telecom_refresh_status($1) as receipt",[id(822)]);
    await refresh(a);
    assert.equal(await calls(),1,"a refresh must not steal an active lease");
    await one("select telecom_complete($1,$2,'wait','EXT-2')",[job.id,job.lease]);
    await asUser(b,member);
    assert.equal((await refresh(b)).rows[0].receipt,null);
    assert.equal(await calls(),1);
    await asUser(b,supervisor);
    await Promise.all([refresh(a),refresh(b)]);
    assert.equal(await calls(),2,"simultaneous refreshes wake once");
    const read=(await one("select telecom_claim()")).find(x=>x.id===job.id);
    assert.equal(read.sent,true);
    assert.equal(read.order,"EXT-2");
    job.lease=read.lease;
    await Promise.all([a,b].map(c=>c.query('reset role;set role service_role')));
    const confirm=c=>c.query("select telecom_confirm_cost($1,$2,'EXT-2','00001234','109.14',null)",[job.id,job.lease]);
    const [,duplicate]=await race(()=>confirm(a),()=>confirm(b));
    assert.equal(duplicate.status,'fulfilled',duplicate.reason?.message);
    assert.equal(Number(await one('select naturecare_private.telecom_due($1)',[pid])),109.14);
    assert.equal(Number(await one('select count(*) from naturecare_private.ledger_entries where ref_id=$1',[job.id])),1);
    // Competing rejection deliveries must only free the original hold once.
    await asUser(a,supervisor);
    assert.equal((await refresh(a)).rows[0].receipt.status,'accept');
    assert.equal(await calls(),2);
    await a.query("select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3)",[id(823),cash,uid('supervisor')]);
    const rejected=(await one("select telecom_claim()")).find(x=>x.service==='syriatel_cash');
    assert.equal(await one("select telecom_begin_send($1,$2)",[rejected.id,rejected.lease]),true);
    await a.query('reset role;set role service_role');
    const refuse=c=>c.query("select telecom_complete($1,$2,'reject','EXT-3')",[rejected.id,rejected.lease]);
    const [,replay]=await race(()=>refuse(a),()=>refuse(b));
    assert.equal(replay.status,'rejected');
    assert.equal(Number(await one("select count(*) from naturecare_private.ledger_entries where ref_id=$1 and kind='telecom_release'",[rejected.id])),1);
    assert.equal(Number(await one("select sum(amount) from naturecare_private.ledger_entries where ref_id=$1",[rejected.id])),0);
    // Two devices, two request keys for the same pending service. Only one custody movement is permitted.
    await db.exec(`insert into warehouses(id,name) values('${id(988)}','TC');
      insert into captains(id,name,email,warehouse_id,auth_user_id) values('${id(987)}','Test','tc-ledger-captain@test','${id(988)}','${uid('captain')}');
      update settings set value='ل.س' where key='currency'`);
    await Promise.all([a,b].map(c=>asUser(c,'tc-ledger-captain@test')));
    const charge=(c,n)=>c.query("select captain_telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3) receipt",
      [id(n),cash,uid('captain')]);
    const [added,simultaneous]=await race(()=>charge(a,830),()=>charge(b,831));
    assert.equal(simultaneous.status,'rejected');
    assert.match(simultaneous.reason.message,/مطابق/);
    assert.deepEqual((await charge(b,830)).rows,added.rows);
    const entries=()=>one("select jsonb_agg(amount order by seq) from naturecare_private.custody_entries where captain_id=$1 and kind='telecom'",[id(987)]);
    const cost=added.rows[0].receipt.price;
    assert.deepEqual(await entries(),[cost]);
    const transfer=await one("select id from naturecare_private.telecom_transfers where request_id=$1",[id(830)]);
    await Promise.all([a,b].map(c=>c.query('reset role;set role service_role')));
    const reject=c=>c.query("select telecom_settle($1,$2,'reject','EXT-4',null)",[transfer,pid]);
    await Promise.all([reject(a),reject(b)]);
    assert.deepEqual(await entries(),[cost,-cost]);
    // Two different wallets contend for the last 107 above the shared 100 reserve.
    await asUser(a,'tc-ledger-captain@test');
    await asUser(b,supervisor);
    for(const c of [a,b])await c.query("select set_config('fixture.profile',$1,false)",['{"balance":"207"}']);
    const [,unfunded]=await race(()=>charge(a,832),()=>b.query(
      "select telecom_reserve($1,'syriatel_cash',100,'0999000111',$2,$3)",[id(833),cash,uid('supervisor')]));
    assert.equal(unfunded.status,'rejected');
    assert.match(unfunded.reason.message,/الخدمة غير متاحة حالياً/);
    assert.deepEqual(await entries(),[cost,-cost,cost]);
    assert.equal(Number(await one('select count(*) from naturecare_private.telecom_transfers where request_id=$1',[id(833)])),0);
    assert.equal((await b.query("select telecom_home_v2() h")).rows[0].h.tariffs.some(x=>x.service==='syriatel_cash'),false);
    await asUser(b,'tc-ledger-captain@test');
    await a.query("select set_config('fixture.profile',$1,false)",['{"balance":"9999999"}']);
    const [fresh,reopened]=await race(
      ()=>a.query("select captain_telecom_reserve($1,'syriatel_cash',100,'0999000222',$2,$3) receipt",[id(834),cash,uid('captain')]),
      ()=>b.query("select captain_telecom_status($1) receipt",[id(834)]));
    assert.equal(reopened.status,'fulfilled',reopened.reason?.message);
    assert.deepEqual(reopened.value.rows,fresh.rows);
    assert.deepEqual(await entries(),[cost,-cost,cost,cost]);
    console.log('OK: replay, settlement, overpayment, prepaid contention, concurrent withdrawal and both status recoveries');
  } finally {await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e.message,e.where||'');process.exitCode=1});
