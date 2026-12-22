// Two at once on PostgreSQL 17, for the three functions of 20261222140000_safeupdate_three_functions.sql.
// Run via bash scripts/ci/postgres-17.sh safeupdate_race node tests/safeupdate-three-concurrency.cjs
// SAFEUPDATE_LIBRARY=<name> loads a real refusing library on every racing connection (a local build of pg-safeupdate or
// its stand-in); without it the refusal is the fixture's trigger, as in the PGlite suite.
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap,id,claims,userId}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');
const f=require('./safeupdate-fixture.cjs');

(async()=>{
  const connectionString=process.env.PG_TEST_URL,library=process.env.SAFEUPDATE_LIBRARY;
  if(!connectionString)throw new Error('PG_TEST_URL must identify an empty disposable database');
  const clients=Array.from({length:7},()=>new Client({connectionString,statement_timeout:20000}));
  const [main,a,b,...more]=clients;
  try{
    await main.connect();
    const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args)};
    const empty=await main.query("select count(*) as n from pg_tables where schemaname not in ('pg_catalog','information_schema')");
    assert.equal(Number(empty.rows[0].n),0,'Refusing a nonempty database');
    await bootstrap(db);
    await main.query("update settings set value='ل.س' where key='currency'");
    await f.seed(db);
    await f.seedCustodyWriters(db,await seedTelecom(db));
    if(!library)await main.query(f.refuseUnguarded);
    await Promise.all(clients.slice(1).map(c=>c.connect()));
    if(library)for(const c of clients.slice(1)){
      await c.query(`load '${library.replace(/[^\w]/g,'')}'`);
      await assert.rejects(c.query('delete from naturecare_private.express_pause'),/DELETE requires a WHERE clause/,'the library refuses');
    }
    const one=async(q,args)=>Object.values((await main.query(q,args)).rows[0])[0];
    const failures=[];
    const check=async(name,fn)=>{
      try{await fn();console.log('ok   '+name);}
      catch(e){failures.push(name);console.log('FAIL '+name+': '+e.message.split('\n').slice(0,6).join(' '));}
      finally{for(const c of [a,b])await c.query('rollback;reset role;reset lock_timeout');}
    };
    // Held up: PostgreSQL makes it wait for a lock, or a rebuild that found one taken sleeps before it asks again.
    const heldUp=()=>one("select exists(select from pg_stat_activity where pid=$1 and state='active' and (wait_event_type='Lock' or wait_event='PgSleep'))",[b.processID]);
    // The first runs in an open transaction, the second starts and must wait for it, then the first commits.
    const race=async(first,second,{waits=true}={})=>{
      await a.query('begin');
      const one1=await first();
      const pending=Promise.allSettled([second()]);
      if(waits){
        const until=Date.now()+5000;
        while(!await heldUp()){
          if(Date.now()>until){await a.query('rollback');await pending;throw Error('the second did not wait for the first');}
          await new Promise(r=>setTimeout(r,15));
        }
      }
      await a.query('commit');
      const [two]=await pending;
      if(two.status==='rejected')throw Error(two.reason.message+' '+(two.reason.detail??''));
      return [one1,two.value];
    };
    const as=async(role,claim)=>{for(const c of [a,b]){await c.query('reset role');await c.query("select set_config('request.jwt.claims',$1,false)",[claim??'']);await c.query('set role '+role);}};
    const value=async(c,q,args)=>Object.values((await c.query(q,args)).rows[0])[0];

    // Express: one pause record, two administrators.
    const express=(c,action)=>value(c,'select express_admin($1,$2)',[action,{}]);
    const paused=()=>one('select count(*)::int from naturecare_private.express_pause');
    await check('two resumes at once: both are answered and Express is on',async()=>{
      await as('authenticated',f.adminClaims());await express(a,'pause');
      const [x,y]=await race(()=>express(a,'resume'),()=>express(b,'resume'));
      assert.deepEqual([x.paused,y.paused,await paused()],[false,false,0]);
    });
    await check('a pause that waits for a resume wins, and is reported',async()=>{
      await as('authenticated',f.adminClaims());await express(a,'pause');
      const [x,y]=await race(()=>express(a,'resume'),()=>express(b,'pause'));
      assert.deepEqual([x.paused,y.paused,await paused()],[false,true,1]);
    });

    // NatureCare AI: one lab record, a safety stop against a panel that has not seen it.
    const ai=(c,action,data={})=>value(c,'select nature_ai_control($1,$2,$3)',[action,f.lab(),data]);
    const revision=async()=>Number(await one('select revision from naturecare_private.nature_ai_lab'));
    const config={enabled:true,providerEnabled:false,imagesEnabled:false,skills:['lab.simulate']};
    await check('a stop and a stale panel at once: the stop stays',async()=>{
      await as('service_role');
      assert.equal((await ai(a,'configure',{revision:await revision(),config})).ok,true);
      const seen=await revision();
      const [x,y]=await race(()=>ai(a,'stop'),()=>ai(b,'configure',{revision:seen,config}));
      assert.deepEqual([x,y],[{ok:true,revision:seen+1},{ok:false,code:'stale_revision'}]);
      assert.equal(await one("select settings->>'enabled' from naturecare_private.nature_ai_lab"),'false');
    });
    await check('two stops at once: two revisions, two log lines, one record',async()=>{
      await as('service_role');
      const seen=await revision();
      const [x,y]=await race(()=>ai(a,'stop'),()=>ai(b,'stop'));
      assert.deepEqual([x.revision,y.revision,await revision()],[seen+1,seen+2,seen+2]);
      assert.equal(await one('select count(*)::int from naturecare_private.nature_ai_changes where revision>$1',[seen]),2);
      assert.equal(await one('select count(*)::int from naturecare_private.nature_ai_lab'),1);
    });

    // Custody: the ledger always says what the orders and the payments say.
    const rebuild=c=>value(c,'select naturecare_private.rebuild_custody()');
    const agrees=async()=>assert.deepEqual((await main.query(`select c.captain_id,c.balance::float owed,coalesce((select sum(amount)
      from naturecare_private.custody_entries e where e.captain_id=c.captain_id),0)::float ledger from captain_balances c order by 1`))
      .rows.filter(r=>r.owed!==r.ledger),[],'custody against orders and payments');
    await check('two rebuilds at once: one ledger, not two copies of it',async()=>{
      const [x,y]=await race(()=>rebuild(a),()=>rebuild(b));
      assert.equal(x,y);
      assert.equal(await one('select count(*)::int from naturecare_private.custody_entries'),x);
      assert.equal(await one("select count(*)::int from naturecare_private.custody_entries where kind='collection'"),2);
      await agrees();
    });
    const deliver=c=>c.query(`update public.orders set status='delivered',owed_amount=70,delivered_at=now() where id='${id(604)}'`);
    const undo=c=>c.query(`update public.orders set status='in_delivery',owed_amount=null,delivered_at=null where id='${id(604)}'`);
    await check('a delivery during a rebuild waits, then is collected once',async()=>{
      await race(()=>rebuild(a),()=>deliver(b));
      assert.equal(await one("select sum(amount)::float from naturecare_private.custody_entries where order_id=$1",[id(604)]),70);
      await agrees();await undo(main);
    });
    await check('a rebuild during a delivery waits, then holds it once',async()=>{
      await race(()=>deliver(a),()=>rebuild(b));
      assert.equal(await one("select count(*)::int from naturecare_private.custody_entries where order_id=$1",[id(604)]),1);
      await agrees();await undo(main);
    });
    await check('the ledger stays readable during a rebuild',async()=>{
      await a.query('begin');await rebuild(a);
      const until=await main.query("set statement_timeout='2s';select count(*)::int n from naturecare_private.custody_entries;reset statement_timeout");
      assert.ok(until[1].rows[0].n>=3);
    });
    // The writers of the ledger take their locks in three different orders, and each one below stops half way with the
    // locks its first statement takes, lets a rebuild start, then goes on. Nobody may be refused, and the money must
    // agree. `lock` is the function's own first locking statement; `write` is the function itself.
    const totals=async()=>(await main.query(`select captain_id,sum(amount)::float total from naturecare_private.custody_entries group by 1 having sum(amount)<>0 order by 1`)).rows;
    // The ledger against orders and payments, then against what a quiet rebuild makes of them.
    const sound=async()=>{await agrees();const live=await totals();await rebuild(main);assert.deepEqual(await totals(),live,'a quiet rebuild changes no balance');};
    const during=async(lock,write)=>{
      await a.query('begin');
      for(const [q,args] of lock)await a.query(q,args);
      const pending=Promise.allSettled([rebuild(b)]);
      const until=Date.now()+5000;
      while(!await heldUp()&&Date.now()<until)await new Promise(r=>setTimeout(r,15));
      await new Promise(r=>setTimeout(r,120));
      let refused;
      try{await write();await a.query('commit');}catch(e){refused=e;await a.query('rollback;reset role');}
      const [two]=await pending;
      assert.ok(!refused,'the writer was refused: '+refused?.message+' '+(refused?.detail??''));
      if(two.status==='rejected')throw Error('the rebuild was refused: '+two.reason.message+' '+(two.reason.detail??''));
      await a.query('reset role');
      await sound();
    };
    const act=async(role,email)=>{await a.query("select set_config('request.jwt.claims',$1,true)",[email?claims(email,userId(email)):'']);await a.query('set local role '+role);};
    const captainRow=cap=>['select 1 from public.captains where id=$1 for update',[cap]];
    let n=700;const next=()=>id(++n);
    // Its own note each time: the same payment twice in 15 seconds is refused as a double tap.
    const pay=(c,cap,amount=5)=>{const key=next();return c.query('insert into public.captain_payments(id,captain_id,amount,note) values($1,$2,$3,$4)',[key,cap,amount,'race '+n]);};
    const D=f.documents;

    await check('a payment that holds its captain when a rebuild starts',()=>during([captainRow(f.cap1)],()=>pay(a,f.cap1)));
    await check('an office receipt through its own function',()=>during([captainRow(f.cap2)],async()=>{
      await act('authenticated',f.emails.admin);
      await a.query('select receive_captain_payment($1,$2,$3,$4)',[next(),f.cap2,20,'race']);
    }));
    await check('a payment withdrawn: the entry is written before its captain is locked',async()=>{
      const mine=next();await main.query('insert into captain_payments(id,captain_id,amount) values($1,$2,7)',[mine,f.cap1]);
      await during([['select 1 from public.captain_payments where id=$1 for update',[mine]],['update public.orders set owed_amount=owed_amount+1 where id=$1',[id(603)]]],
        ()=>a.query('delete from public.captain_payments where id=$1',[mine]));
    });
    await check('two orders of two captains in one transaction, the later captain first',()=>during(
      [['update public.orders set owed_amount=owed_amount+1 where id=$1',[id(603)]]],
      ()=>a.query('update public.orders set owed_amount=owed_amount+1 where id=$1',[id(601)])));
    await check('two captains locked against their order',()=>during([captainRow(f.cap2)],async()=>{await a.query(...captainRow(f.cap1));await pay(a,f.cap1);await pay(a,f.cap2);}));
    await check('a transfer between two captains taken back',()=>during(
      [['select 1 from public.captains where id in($1,$2) order by id for update',[f.cap1,f.cap2]],['select 1 from naturecare_private.peer_transfers where id=$1 for update',[D.peer]]],
      async()=>{await act('authenticated',f.emails.admin);await a.query('select peer_transfer_action($1,$2,2,$3,$4)',[D.peer,next(),'reverse',{returned:true,note:'race'}]);}));
    await check('an investor deposit corrected: its own row is locked first, no captain',()=>during(
      [['select 1 from naturecare_private.invest_deposits where id=$1 for update',[D.deposit]]],
      async()=>{await act('authenticated',f.emails.admin);await a.query('select invest_admin_cash_deposit($1,$2,2,$3,$4)',[D.deposit,next(),'reverse',{reason:'race'}]);}));
    await check('an investor deposit confirmed by the captain',()=>during(
      [['select 1 from naturecare_private.invest_deposits where id=$1 for update',[D.pending]]],
      async()=>{await act('authenticated',f.emails.cap1);await a.query('select captain_confirm_invest_deposit($1,1,30,null)',[D.pending]);}));
    await check('a telecom service refunded: its own row is locked first, no captain',()=>during(
      [['select 1 from naturecare_private.telecom_transfers where id=$1 for update',[D.telecom]]],
      ()=>a.query('select naturecare_private.telecom_reverse($1,$2,false)',[D.telecom,userId(f.emails.admin)])));
    // Every table a ledger entry refers to: the rebuild writes entries that need each of those rows too.
    for(const [table,key] of Object.entries(f.referenced))await check('a transaction that holds a row of '+table+' and then posts',()=>during(
      [[`select 1 from ${table} where ${key.column}=$1 for update`,[key.value]]],()=>pay(a,f.cap1)));
    await check('a payment of another captain already in the ledger, not yet committed',()=>during(
      [['insert into public.captain_payments(captain_id,amount) values($1,3)',[f.cap2]]],()=>pay(a,f.cap1)));

    await check('a payment, its withdrawal and a refund during a rebuild wait, then are posted once',async()=>{
      const mine=next();
      await race(()=>rebuild(a),()=>b.query('insert into public.captain_payments(id,captain_id,amount) values($1,$2,9)',[mine,f.cap1]));await sound();
      await race(()=>rebuild(a),()=>b.query('delete from public.captain_payments where id=$1',[mine]));await sound();
      await race(()=>rebuild(a),()=>b.query('select naturecare_private.telecom_reverse($1,$2,false)',[D.telecom2,userId(f.emails.admin)]));await sound();
    });
    const hire=(c,k)=>c.query(`insert into public.captains(id,name,phone,email,warehouse_id,delivery_fee) values($1,$2,$3,$4,$5,1000)`,[k,'New','09440001'+k.slice(-2),k.slice(-3)+'@new.test',id(3)]);
    await check('a captain added while a rebuild runs is added at once, and his first payment waits for it',async()=>{
      const k=next();
      await race(()=>rebuild(a),async()=>{
        await hire(main,k);
        return b.query('insert into public.captain_payments(captain_id,amount) values($1,11)',[k]);
      });
      await sound();
      assert.equal((await totals()).find(x=>x.captain_id===k)?.total,-11);
    });
    await check('a captain added and paid while a rebuild waits for its locks is in the new ledger once',async()=>{
      const k=next();
      await during([captainRow(f.cap1)],async()=>{await hire(main,k);await pay(main,k,13);await a.query('select 1 from public.captains where id=$1 for update',[k]);await pay(a,k,17);await pay(a,f.cap1);});
      assert.equal((await totals()).find(x=>x.captain_id===k)?.total,-30);
    });
    await check('a rebuild gives up when a lock stays taken past the caller\'s own limit, and changes nothing',async()=>{
      const before=await totals();
      await a.query('begin');await a.query(...captainRow(f.cap1));
      const started=Date.now();
      await b.query("set lock_timeout='1500ms'");
      await assert.rejects(rebuild(b),{code:'55P03'});
      const took=Date.now()-started;await b.query('reset lock_timeout');
      assert.ok(took>=1400&&took<4000,took+' ms');
      await a.query('rollback');
      assert.deepEqual(await totals(),before);
    });
    await check('the caller\'s own lock limit is as it was after a rebuild',async()=>{
      await b.query("begin;set local lock_timeout='7s'");await rebuild(b);
      assert.equal(await value(b,"select current_setting('lock_timeout')"),'7s');
    });
    // The restore: one transaction locks every business table first, then rebuilds. A payment that already holds its
    // captain waits for the restore's table; it is the payment that must give way (the API's own statement limit).
    await check('a rebuild inside a transaction that locked the business tables outlasts a payment stuck behind it',async()=>{
      await a.query("begin;set local statement_timeout='2500ms'");await a.query(...captainRow(f.cap1));
      await b.query("begin;set local lock_timeout='60s'");
      for(const t of ['captain_payments','captains','orders'])await b.query(`lock table public.${t} in share row exclusive mode`);
      const stuck=pay(a,f.cap1).then(()=>null,e=>e);
      await new Promise(r=>setTimeout(r,100));
      const rows=await rebuild(b);await b.query('commit');
      assert.equal((await stuck)?.code,'57014','the payment ran into its own limit');
      assert.ok(rows>0);await a.query('rollback');await sound();
    });

    // Load. Plain statements, each its own transaction, as many at once as there are connections.
    const load=async(name,jobs)=>check(name,async()=>{
      const errors={};let writing=0;const count={};
      const note=(kind,e)=>{const k=kind+' '+(e.code??e.message);errors[k]=(errors[k]??0)+1;};
      const started=Date.now();
      await Promise.all(jobs.filter(j=>j.times).map(async j=>{
        writing++;
        for(let i=0;i<j.times;i++)try{await j.run(i);count[j.kind]=(count[j.kind]??0)+1;}catch(e){note(j.kind,e);}
        writing--;
      }).concat(jobs.filter(j=>!j.times).map(async j=>{
        let i=0;
        do{try{await j.run(i++);count[j.kind]=(count[j.kind]??0)+1;}catch(e){note(j.kind,e);}}while(writing||i<(j.least??1));
      })));
      console.log('     '+JSON.stringify(count)+' in '+(Date.now()-started)+' ms, refused '+JSON.stringify(errors));
      assert.deepEqual(errors,{});await sound();
    });
    await load('200 payments against 40 rebuilds',[
      {kind:'payment',times:200,run:i=>pay(a,i%2?f.cap1:f.cap2,1)},
      {kind:'rebuild',times:40,run:()=>rebuild(b)}]);
    const owed=(c,o,i)=>c.query('update public.orders set owed_amount=$2 where id=$1',[o,400+i%50]);
    const status=(c,o,i)=>c.query(i%2?`update public.orders set status='in_delivery',owed_amount=null,delivered_at=null where id='${o}'`
      :`update public.orders set status='delivered',owed_amount=70,delivered_at=now() where id='${o}'`);
    for(let round=1;round<=4;round++)await load(`six connections, round ${round}: two rebuild, one pays, one changes what is owed, two change a status`,[
      {kind:'rebuild',run:()=>rebuild(a)},{kind:'rebuild',run:()=>rebuild(b)},
      {kind:'payment',times:80,run:i=>pay(more[0],i%2?f.cap1:f.cap2,1)},
      {kind:'owed',times:80,run:i=>owed(more[1],id(601),i)},
      {kind:'status',times:80,run:i=>status(more[2],id(604),i)},
      {kind:'status',times:80,run:i=>status(more[3],id(605),i)}]);
    if(failures.length)throw Error(failures.length+' of the races failed: '+failures.join('; '));
    console.log('OK: the refusal by '+(library||'the fixture trigger')+', two resumes, two stops, and custody rebuilds against every writer of the ledger');
  }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e.message,e.where||'');process.exitCode=1;});
