// Two at once on PostgreSQL 17, for the three functions of 20261222140000_safeupdate_three_functions.sql.
// Run via bash scripts/ci/postgres-17.sh safeupdate_race node tests/safeupdate-three-concurrency.cjs
// SAFEUPDATE_LIBRARY=<name> loads a real refusing library on every racing connection (a local build of pg-safeupdate or
// its stand-in); without it the refusal is the fixture's trigger, as in the PGlite suite.
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap,id}=require('./database-fixture.cjs');
const f=require('./safeupdate-fixture.cjs');

(async()=>{
  const connectionString=process.env.PG_TEST_URL,library=process.env.SAFEUPDATE_LIBRARY;
  if(!connectionString)throw new Error('PG_TEST_URL must identify an empty disposable database');
  const clients=Array.from({length:3},()=>new Client({connectionString,statement_timeout:15000}));
  const [main,a,b]=clients;
  try{
    await main.connect();
    const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args)};
    const empty=await main.query("select count(*) as n from pg_tables where schemaname not in ('pg_catalog','information_schema')");
    assert.equal(Number(empty.rows[0].n),0,'Refusing a nonempty database');
    await bootstrap(db);await f.seed(db);
    if(!library)await main.query(f.refuseUnguarded);
    await Promise.all([a.connect(),b.connect()]);
    if(library)for(const c of [a,b]){
      await c.query(`load '${library.replace(/[^\w]/g,'')}'`);
      await assert.rejects(c.query('delete from naturecare_private.express_pause'),/DELETE requires a WHERE clause/,'the library refuses');
    }
    const one=async(q,args)=>Object.values((await main.query(q,args)).rows[0])[0];
    const failures=[];
    const check=async(name,fn)=>{
      try{await fn();console.log('ok   '+name);}
      catch(e){failures.push(name);console.log('FAIL '+name+': '+e.message.split('\n').slice(0,6).join(' '));}
      finally{for(const c of [a,b])await c.query('rollback;reset role');}
    };
    // The first runs in an open transaction, the second starts and must wait for it, then the first commits.
    const race=async(first,second,{waits=true}={})=>{
      await a.query('begin');
      const one1=await first();
      const pending=Promise.allSettled([second()]);
      if(waits){
        const until=Date.now()+5000;
        while(!await one("select exists(select from pg_stat_activity where pid=$1 and wait_event_type='Lock')",[b.processID])){
          if(Date.now()>until){await a.query('rollback');await pending;throw Error('the second did not wait for the first');}
          await new Promise(r=>setTimeout(r,15));
        }
      }
      await a.query('commit');
      const [two]=await pending;
      if(two.status==='rejected')throw two.reason;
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
      assert.deepEqual([x,y],[3,3]);
      assert.equal(await one('select count(*)::int from naturecare_private.custody_entries'),3);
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
    if(failures.length)throw Error(failures.length+' of the races failed: '+failures.join('; '));
    console.log('OK: the refusal by '+(library||'the fixture trigger')+', two resumes, two stops, two rebuilds and a delivery between them');
  }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e.message,e.where||'');process.exitCode=1;});
