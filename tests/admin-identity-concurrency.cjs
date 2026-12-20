// Dedicated empty disposable PostgreSQL database only. The fixture creates roles and schemas.
// Real concurrent transactions around console accounts: a password reset and a competing identity link, a captain's
// login moving while its password is reset, the owner changing a pending invitation's scope while it is activated, and
// the owner moving an invitation to a new address while the old address is activated. Every case runs in both orders.
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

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
    await Promise.all([a.connect(),b.connect()]);
    const one=async(sql,args,c=main)=>Object.values((await c.query(sql,args)).rows[0]||{})[0];
    const email=n=>'race'+n+'@example.test';
    const owner=961,full=962,driver=963,mover=964,customer=965,scoped=966,scopedNew=967,early=968,earlyNew=969,late=970,lateNew=971,
      linked=972,unbound=973;
    for(const n of [owner,full,driver,mover,customer,scoped,scopedNew,early,earlyNew,late,lateNew,linked,unbound])await seedAccount(db,email(n),id(n));
    await main.query('insert into public.subscription_owners(user_id) values($1)',[id(owner)]);
    await main.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,null,$3)',[email(full),'Full',id(full)]);
    await main.query(`insert into public.captains(id,name,phone,email,auth_user_id) values
      ($1,'كابتن أ','0991000021',$2,$1),($3,'كابتن ب','0991000022',$4,$3),($5,'كابتن ج','0991000023',$6,null)`,
      [id(driver),email(driver),id(mover),email(mover),id(unbound),email(unbound)]);
    const as=async(c,n,options={})=>{
      await c.query('reset role;set role authenticated');
      await c.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','',false),set_config('request.method','',false)",
        [claims(email(n),id(n),options)]);
    };
    const service=c=>c.query('reset role;set role service_role');
    const race=async(first,second)=>{
      await a.query('begin');
      let firstResult;
      try{firstResult=await first();}
      catch(error){await a.query('rollback');throw error;}
      const pending=Promise.allSettled([second()]);
      const until=Date.now()+5000;
      while(!await one("select exists(select from pg_stat_activity where pid=$1 and wait_event_type='Lock')",[b.processID])){
        if(Date.now()>until){await a.query('rollback');throw Error('The competing transaction did not wait for the lock');}
        await new Promise(resolve=>setTimeout(resolve,15));
      }
      await a.query('commit');return [firstResult,(await pending)[0]];
    };
    const busy=(settled,pattern,message)=>{
      assert.equal(settled.status,'rejected',message);
      assert.equal(settled.reason.code,'PT409',message);
      assert.match(settled.reason.message,pattern,message);
    };
    const begin=(c,actor,identity,captain,address=null)=>one('select password_reset_begin($1,$2,$3,$4)',[id(actor),id(identity),captain&&id(captain),address],c);
    const finish=(c,correlation,ok=true)=>one('select password_reset_finish($1,$2)',[correlation,ok],c);
    const leases=()=>one('select count(*)::int from naturecare_private.identity_password_resets');
    const passwords=()=>main.query('select id,encrypted_password from auth.users order by id').then(r=>r.rows);
    const before=await passwords();

    // 1. A reservation made first keeps a competing link away until the reset ends.
    await service(a);
    const [reserved,link]=await race(()=>begin(a,full,driver,driver),
      ()=>b.query("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000031','زبون منافس')",[id(driver)]));
    busy(link,/قيد تعيين كلمة المرور/,'a link waits for the reservation and is then refused');
    assert.equal(await finish(a,reserved),true);
    assert.equal(await one('select count(*)::int from public.customer_accounts where user_id=$1',[id(driver)]),0);

    // 2. A link made first wins, and the reset then refuses the identity without reserving it.
    await a.query('reset role');await service(b);
    const [,taken]=await race(()=>a.query("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000032','زبون سابق')",[id(unbound)]),
      ()=>begin(b,full,unbound,unbound));
    busy(taken,/حساب من نوع آخر/,'a reset after a committed link refuses the identity');
    assert.equal(await one('select auth_user_id from public.captains where id=$1',[id(unbound)]),null,'the captain stays unlinked');
    assert.equal(await leases(),0,'a refused reset reserves nothing');

    // 3. A captain's login moving away while its password is reset: whichever commits first decides, and the reset
    // never reaches an identity that no longer belongs to the captain.
    await a.query('reset role');
    const [,moved]=await race(()=>a.query('update public.captains set email=$2,auth_user_id=null where id=$1',[id(mover),'moved@example.test']),
      ()=>begin(b,full,mover,mover));
    busy(moved,/لا تطابق/,'the moved captain no longer owns the identity');
    await service(a);await b.query('reset role');
    const [kept,unlink]=await race(()=>begin(a,full,driver,driver),
      ()=>b.query('update public.captains set auth_user_id=null where id=$1',[id(driver)]));
    assert.equal(unlink.status,'fulfilled',unlink.reason?.message);
    assert.equal(await finish(a,kept),true,'the reset finishes for the captain that still has the address');
    assert.equal(await one('select auth_user_id from public.captains where id=$1',[id(driver)]),id(driver));
    assert.equal(await leases(),0);

    // 4. The owner changes a moved invitation's scope while the new address activates it.
    const send=async n=>{
      await main.query("update public.subscription_admin_invites set send_requested_at=now()-interval '2 minutes' where email=$1",[email(n)]);
      await service(main);
      const sent=await one('select reserve_subscription_admin_invite($1,$2,$3)',[id(owner),email(n),'Race']);
      await one('select finish_subscription_admin_invite($1,$2,true,$3)',[sent.email,sent.send_token,id(n)]);
      await main.query('reset role');
    };
    const invite=async n=>{
      await service(main);
      await one('select reserve_console_admin_invite($1,$2,$3,$4,$5)',[id(owner),email(n),'Race','custom',['console:orders:read']]);
      await main.query('reset role');
      await send(n);
    };
    const prepare=async(c,n)=>{
      await as(c,n,{method:'otp'});
      assert.equal((await one('select admin_setup_access()',[],c)).allowed,true);
      await c.query('reset role');
      await c.query('update auth.users set encrypted_password=$2 where id=$1',[id(n),'changed-'+n]);
      await as(c,n,{method:'otp'});
    };
    const activate=c=>one('select complete_admin_setup()',[],c);
    const perms=address=>one('select perms from public.admins where email=$1',[address]);
    const move=(c,from,to)=>one('select owner_begin_admin_email_change($1,$2,$3)',[email(from),email(to),'Race'],c);
    const save=(c,n,next,previous)=>one('select owner_save_console_permissions($1,$2,$3,$4)',[email(n),'custom',next,previous],c);
    await invite(scoped);
    await as(main,owner);await move(main,scoped,scopedNew);await main.query('reset role');await send(scopedNew);
    await as(a,owner);await prepare(b,scopedNew);
    const [,activated]=await race(()=>save(a,scoped,['console:orders:write'],['console:orders:read']),()=>activate(b));
    assert.equal(activated.status,'fulfilled',activated.reason?.message);
    assert.deepEqual(await perms(email(scopedNew)),['console:orders:write'],'activation waits and takes the scope saved first');
    await invite(linked);
    await as(main,owner);await move(main,linked,lateNew);await main.query('reset role');await send(lateNew);
    await prepare(a,lateNew);await as(b,owner);
    const [,lateSave]=await race(()=>activate(a),()=>save(b,linked,['console:orders:write'],['console:orders:read']));
    assert.equal(lateSave.status,'rejected','a scope saved after activation finds no pending invitation to change');
    assert.deepEqual(await perms(email(lateNew)),['console:orders:read'],'the account keeps the scope approved before activation');

    // 5. The owner moves an invitation while its old address activates: exactly one account results, never both.
    await invite(early);
    await prepare(a,early);await as(b,owner);
    const [,afterActivation]=await race(()=>activate(a),()=>move(b,early,earlyNew));
    assert.equal(afterActivation.status,'fulfilled',afterActivation.reason?.message);
    await send(earlyNew);await prepare(main,earlyNew);await activate(main);await main.query('reset role');
    assert.equal(await one('select count(*)::int from public.admins where email in ($1,$2)',[email(early),email(earlyNew)]),1);
    assert.deepEqual(await perms(email(earlyNew)),['console:orders:read'],'the moved account keeps its scope');
    await invite(late);
    await prepare(b,late);await as(a,owner);
    const [,oldAddress]=await race(()=>move(a,late,lateNew+100),()=>activate(b));
    assert.equal(oldAddress.status,'rejected','the old address waits for the move and is then refused');
    assert.match(oldAddress.reason.message,/قيد التغيير|الدعوة/);
    await main.query('reset role');
    assert.equal(await one('select count(*)::int from public.admins where email=$1',[email(late)]),0);

    // No password other than the ones these cases changed on purpose moved, and no reservation is left behind.
    const after=new Map((await passwords()).map(r=>[r.id,r.encrypted_password]));
    const changed=new Set([scopedNew,lateNew,early,earlyNew,late].map(id));
    for(const row of before)if(!changed.has(row.id))assert.equal(after.get(row.id),row.encrypted_password,row.id);
    assert.equal(await leases(),0);
    console.log('OK: reservation and link in both orders, a moving captain login, scope against activation, and a moving invitation');
  }finally{
    await Promise.allSettled(clients.map(c=>c.end()));
  }
})().catch(error=>{console.error(error);process.exit(1);});
