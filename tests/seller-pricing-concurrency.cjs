// Two devices, the scheduled job and a large catalogue at once, on a real PostgreSQL (owner's brief, 25 December 2026):
// one operation is done once, a newer price is never written over, and more than 2,000 products are one operation.
// Requires a freshly created, disposable PostgreSQL database:
//   bash scripts/ci/postgres-17.sh seller_pricing node tests/seller-pricing-concurrency.cjs
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {Client}=require('pg');
const {company,id}=require('./goals-fixture.cjs');
const {claims}=require('./database-fixture.cjs');

const LIMITS=[1000,2000,3000,4000,5000], TEN=[10,9,8,7,6,5], TWELVE=[12,11,10,9,8,7], EXTRA=2500;

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL,statement_timeout:30000}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal((await main.query("select count(*)::integer n from pg_tables where schemaname='public'")).rows[0].n,0,'Refuse a nonempty database');
  const c=await company('sprace',{exec:sql=>main.query(sql),query:(sql,args)=>main.query(sql,args)});
  await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  await Promise.all([a.connect(),b.connect()]);
  for(const x of [a,b]){const w=c.who('m1');await x.query('set role authenticated');await x.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);}
  const call=async(x,sql,args=[])=>Object.values((await x.query(sql,args)).rows[0])[0];
  const apply=(x,p)=>call(x,'select seller_apply_plan($1::jsonb)',[JSON.stringify(p)]);
  const desk=()=>call(a,'select seller_pricing_desk()');
  const op=(values,expect,extra={})=>({op:randomUUID(),plan:{limits:LIMITS,values},slot:null,template:null,scope:null,expect,...extra});
  const amounts=async()=>Object.fromEntries(Object.entries((await desk()).prefs).map(([k,v])=>[k,v[0]]));
  // The first call holds its transaction open until the second is seen waiting for it.
  const race=async(first,second)=>{
   await a.query('begin');
   const one=await first(a);
   const two=second(b).then(value=>({value}),error=>({error}));
   let waited=false;
   for(let i=0;i<200&&!waited;i++){waited=(await c.raw('select $1::integer=any(pg_blocking_pids($2::integer)) w',[a.processID,b.processID]))[0].w;if(!waited)await delay(20);}
   await a.query('commit');
   assert.ok(waited,'the second call waited for the first');
   return [one,await two];
  };
  // Lina pays 110 and 55: 10% is 11 and 6, 12% is 13 and 7.
  const first={count:2,products:2,after:17,before:0,high:0}, same=op(TEN,first);
  let [one,two]=await race(x=>apply(x,same),x=>apply(x,same));
  assert.deepEqual([one.status,two.value.status,two.value.replayed,two.value.count],['ok','ok',true,2]);
  assert.equal(await c.count('select count(*) n from naturecare_private.gallery_receipt'),1);
  console.log('ok  the same tap from two devices is one change');

  const move={count:2,products:2,after:20,before:17,high:0};
  [one,two]=await race(x=>apply(x,op(TWELVE,move)),x=>apply(x,op([11,10,9,8,7,6],{...move,after:18})));
  assert.deepEqual([one.status,two.value.status,two.value.reason,await amounts()],['ok','changed','prices',{[id(1)]:13,[id(4)]:7}]);
  console.log('ok  the second of two different plans is told, and writes nothing');

  const {ticket}=one;
  await a.query('begin');await call(a,'select marketer_save_profit($1,3)',[id(1)]);
  const undone=call(b,'select seller_undo_pricing($1,$2)',[ticket,randomUUID()]);
  await delay(150);await a.query('commit');
  const back=await undone;
  assert.deepEqual([back.restored,back.kept,await amounts()],[1,1,{[id(1)]:3,[id(4)]:6}]);
  console.log('ok  an undo keeps the price saved while it ran');

  // A new product: her own price is being saved while the job runs.
  const tid=randomUUID();
  await call(a,'select seller_pricing_template($1::jsonb)',[JSON.stringify({action:'save',id:tid,name:'عشرة',limits:LIMITS,values:TEN})]);
  await call(a,'select seller_auto_pricing_set($1::jsonb)',[JSON.stringify({active:true,template:{id:tid,version:1}})]);
  const [{category_id:category}]=await c.raw('select category_id from products where id=$1',[id(1)]);
  await c.raw("insert into products(id,name,price,cost,marketer_points,category_id,marketer_profit_cap,app_published,active) values($1,'New',200,1,0,$2,20,true,true)",[id(700),category]);
  await c.raw("update naturecare_private.new_products set available_at=now()-interval '11 minutes' where product_id=$1",[id(700)]);
  await c.raw("update naturecare_private.new_products set finished_at=now() where product_id<>$1",[id(700)]);
  await c.raw("update naturecare_private.seller_auto_pricing set activated_at=now()-interval '1 hour';update naturecare_private.seller_auto_plans set from_at=now()-interval '1 hour'");
  await a.query('begin');await call(a,'select marketer_save_profit($1,1)',[id(700)]);
  const tick=main.query('call naturecare_private.seller_auto_tick()');
  await delay(300);await a.query('commit');await tick;
  assert.equal((await amounts())[id(700)],1);
  await main.query('call naturecare_private.seller_auto_tick()');
  assert.deepEqual((await c.raw('select state,reason from naturecare_private.seller_auto_results where product_id=$1',[id(700)]))[0],{state:'skipped',reason:'already'});
  console.log('ok  the pricing of a new product never writes over the price she is saving');

  // She turns it off while the job starts: the job waits for her and prices nothing behind her back.
  await c.raw("insert into products(id,name,price,cost,marketer_points,category_id,marketer_profit_cap,app_published,active) values($1,'New',200,1,0,$2,20,true,true)",[id(701),category]);
  await c.raw("update naturecare_private.new_products set available_at=now()-interval '11 minutes' where product_id=$1",[id(701)]);
  await a.query('begin');await call(a,`select seller_auto_pricing_set('{"active":false}')`);
  const late=main.query('call naturecare_private.seller_auto_tick()');
  await delay(300);await a.query('commit');await late;
  assert.equal((await amounts())[id(701)],undefined);
  assert.deepEqual((await c.raw('select state,reason from naturecare_private.seller_auto_results where product_id=$1',[id(701)]))[0],{state:'skipped',reason:'off'});
  console.log('ok  what she turns off while the job starts is not priced');
  await c.raw('delete from products where id=$1',[id(701)]);

  // A publish comes in the moment between the lock and the write of a store's showcase, and that write then stops an offer.
  // The trigger only holds that moment open: every path takes the store before its showcase, or the two wait in a circle.
  const offer=(o,p,cut)=>({id:o,kind:'discount',product_id:p,discount_type:'amount',discount_value:cut,ends_at:null});
  const profit=amount=>call(a,'select marketer_save_profit($1,$2)',[id(1),amount]);
  const draft=async change=>{const s=await call(a,'select showcase_open()');
   return (await call(a,'select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,...change(s.draft)}),s.draft_revision])).draft_revision;};
  const until=async(sql,args)=>{for(let i=0;i<200;i++){if((await c.raw(sql,args))[0].w)return;await delay(20);}throw Error('nobody waited: '+sql);};
  const during=async(write,revision)=>{
   await c.raw('select pg_advisory_lock(99)');
   const one=write().then(()=>'done',error=>error.message);
   await until("select exists(select 1 from pg_locks where pid=$1 and locktype='advisory' and objid=99 and not granted) w",[a.processID]);
   const two=call(b,'select showcase_publish($1)',[revision]).then(()=>'done',error=>error.message);
   await until('select $1::integer=any(pg_blocking_pids($2::integer)) w',[a.processID,b.processID]);
   await c.raw('select pg_advisory_unlock(99)');
   return Promise.all([one,two]);
  };
  await profit(20);
  await call(a,'select showcase_publish($1)',[await draft(()=>({offers:[offer('rose',id(1),15),offer('oil',id(4),2)]}))]);
  await c.raw(`create function public.hold_showcase() returns trigger language plpgsql as 'begin perform pg_advisory_xact_lock_shared(99);return new;end';
   create trigger hold_showcase before update on seller_showcases for each row execute function public.hold_showcase()`);
  assert.deepEqual(await during(()=>profit(10),await draft(d=>({identity:{...d.identity,welcome:'أهلاً'}}))),['done','done']);
  console.log('ok  a price that stops an offer and a publish never wait for each other in a circle');
  const revision=await draft(d=>({identity:{...d.identity,welcome:'مرحباً'}}));
  await c.raw('delete from naturecare_private.showcase_offer_stops where store_id is not null');
  assert.deepEqual(await during(()=>call(a,"select showcase_offer_action('oil','pause',$1)",[revision]),revision),
   ['done','تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة']);
  console.log('ok  neither do an offer she pauses and a publish');
  await c.raw('drop trigger hold_showcase on seller_showcases;drop function public.hold_showcase()');
  await profit(3);

  await c.raw(`insert into products(id,name,price,cost,marketer_points,category_id,marketer_profit_cap,app_published,active)
   select md5('x'||i)::uuid,'Item '||i,200,1,0,$1,20,true,true from generate_series(1,${EXTRA}) i`,[category]);
  // 220 at 10% is 22 for each new one; the two first are 3 and 6 now, the new product 1.
  const big=await apply(a,op(TEN,{count:EXTRA+2,products:EXTRA+2,after:EXTRA*22+11+22,before:3+1,high:0}));
  assert.deepEqual([big.status,big.count,big.found],['ok',EXTRA+2,undefined]);
  const undo=await call(a,'select seller_undo_pricing($1,$2)',[big.ticket,randomUUID()]);
  assert.deepEqual([undo.status,undo.restored,undo.kept,await amounts()],['ok',EXTRA+2,0,{[id(1)]:3,[id(4)]:6,[id(700)]:1}]);
  console.log(`ok  ${EXTRA+2} products are one operation, and one undo`);
 }finally{await Promise.all(clients.map(x=>x.end().catch(()=>{})));}
})().catch(error=>{console.error(error);process.exit(1);});
