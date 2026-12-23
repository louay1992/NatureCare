/* T16 of the change-only catalogue (catalogue-delta spec §14, §20.5): the sync under real concurrent transactions on
   PostgreSQL 17. PGlite runs one connection, so the snapshot cases (a writer open during a sync, a writer whose xid
   comes after the reader's snapshot, a long-open transaction, pages read while writes land, pruning and the nightly
   reconciler running beside syncs and writes, limited offers sold out by concurrent orders) are proved here, on real
   connections. After every case each viewer's catalogue, assembled from sync answers only, equals a fresh full read.
   Destructive only to an explicitly supplied EMPTY disposable database:
     bash scripts/ci/postgres-17.sh catalogue_concurrency node tests/catalogue-sync-concurrency.cjs */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap}=require('./database-fixture.cjs');
const {deltaCatalogue,P,D,id}=require('./support/catalogue-delta-fixture.cjs');
const {sync,assemble,assembleLabels,empty,fullOf,applyAnswers,gkey}=require('./support/catalogue-sync-client.cjs');

const VIEWERS=['A1','B1','sup'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wrap=client=>({exec:async q=>{await client.query(q);},query:(q,a)=>client.query(q,a),close:()=>client.end()});

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const conns=Array.from({length:17},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,R,W,L,X,...more]=conns;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  assert.equal(Math.floor(Number((await main.query('show server_version_num')).rows[0].server_version_num)/10000),17,'PostgreSQL 17');
  await Promise.all([R,W,L,X,...more].map(x=>x.connect()));
  for(const x of conns)await x.query("set statement_timeout='30s';set lock_timeout='20s'");
  await bootstrap(wrap(main),{availability:true});
  const c=await deltaCatalogue(wrap(main));
  await c.raw('select naturecare_private.refresh_catalogue_ranks()');

  // The fixture's requests (role, claims, RPC path) on another connection.
  const on=client=>{
   const as=async(role,rpc)=>{
    await client.query('reset role');
    await client.query("select set_config('request.path',$1,false),set_config('request.method','POST',false)",['/rpc/'+rpc]);
    const w=c.who(role);
    await client.query("select set_config('request.jwt.claims',$1,false)",[require('./database-fixture.cjs').claims(w.email,w.uid)]);
    await client.query('set role authenticated');
   };
   const call=async(role,q,a,rpc)=>{
    await as(role,rpc||(q.match(/select\s+([a-z_]+)\(/)||[])[1]||'');
    try{return Object.values((await client.query(q,a)).rows[0])[0];}finally{await client.query('reset role');}
   };
   return {call,as,who:c.who,raw:async(q,a)=>{await client.query('reset role');return (await client.query(q,a)).rows;}};
  };
  const r=on(R),w=on(W);
  const states=Object.fromEntries(VIEWERS.map(v=>[v,empty()]));
  const fresh=(v,via=c)=>via.call(v,`select ${fullOf(v)}()`);
  const syncOne=async(v,via=c)=>{const x=await sync(via,v,states[v]);states[v]=x.state;return x.stats;};
  const exact=async(label,via=c)=>{
   const out={};
   for(const v of VIEWERS){out[v]=await syncOne(v,via);assert.deepEqual(assemble(states[v]),await fresh(v),`${label} · ${v}`);}
   return out;
  };
  const sent=stats=>stats.answers.flatMap(a=>[...(a.cards||[]).map(k=>k.family?'f:'+k.family.id:'s:'+k.id),
   ...(a.patches||[]).flatMap(b=>b.r.map(row=>row[0]))]);
  const quiet=(s,label)=>{for(const [v,x] of Object.entries(s))assert.equal(x.cards+x.patches+x.removed,0,`${label} · ${v}: nothing re-sent`);};
  const price=(db,n,by=1)=>db.query('update products set price=price+$2 where id=$1',[P(n),by]);
  await exact('first download');
  console.log('first download exact for',VIEWERS.join(', '));

  // 1. A writer open during a sync: the sync does not see it, the next sync after its commit delivers it.
  await W.query('begin');await price(W,1,3);
  quiet(await exact('a writer open during the sync'),'writer open');
  await W.query('commit');
  let s=await exact('after the open writer commits');
  for(const v of VIEWERS)assert.ok(sent(s[v]).includes('s:'+P(1))||s[v].cards>0,`${v}: the committed change is delivered`);
  console.log('1. writer open during a sync: delivered by the next sync');

  // 2. A writer whose xid is taken after the reader's snapshot, committed before the reader's sync returns.
  await R.query('begin isolation level repeatable read');await R.query('select 1');
  await price(W,2,5);
  for(const v of VIEWERS)await syncOne(v,r);
  await R.query('commit');
  s=await exact('after a writer later than the reader snapshot');
  for(const v of VIEWERS)assert.ok(sent(s[v]).includes('s:'+P(2)),`${v}: the later writer is delivered`);
  console.log('2. writer after the reader snapshot: delivered by the next sync');

  // 3. A third sync with nothing open sends nothing.
  quiet(await exact('nothing open'),'third sync');
  console.log('3. third sync with nothing open: 0 cards, 0 patches');

  // 4. A long-open idle transaction (holding the xmin back) causes no re-sends.
  await L.query('begin');await L.query('select pg_current_xact_id()');
  await price(W,3,7);
  s=await exact('change under a long-open transaction');
  for(const v of VIEWERS)assert.ok(sent(s[v]).includes('s:'+P(3)),`${v}: delivered`);
  for(let i=0;i<3;i++)quiet(await exact(`idle transaction, sync ${i+1}`),`idle ${i+1}`);
  await L.query('commit');
  quiet(await exact('after the idle transaction ends'),'idle ended');
  console.log('4. long-open idle transaction: no re-sends');

  // 5. Pages read while writes land: a first download and a delta, with a commit after every page.
  let k=0;
  const writes=[()=>price(W,4,1),()=>W.query("update products set description=description||' ·' where id=$1",[P(5)]),
   ()=>W.query('update products set app_published=false where id=$1',[c.bulk[11]]),()=>price(W,6,2),
   ()=>W.query('update stock set qty=qty+1 where product_id=$1',[P(1)]),()=>W.query('update products set app_published=true where id=$1',[c.bulk[11]])];
  const landing={call:async(...a)=>{const x=await r.call(...a);await writes[k++%writes.length]();return x;}};
  states.B1=empty();
  const first=await sync(landing,'B1',states.B1);states.B1=first.state;
  assert.ok(first.stats.pages>=2,`a first download of ${first.stats.pages} pages`);
  for(const v of VIEWERS){const x=await sync(landing,v,states[v]);states[v]=x.state;}
  await exact('after pages read while writes land');
  console.log(`5. ${k} commits landed between pages: nothing lost`);

  // 5b. A first download beside two transactions that started before its first page (acceptance, 22 December 2026): one
  //     commits between the first page and the next, the other after the last. Each re-prices a product of the first page
  //     and one of the last. The cursor is the first page's snapshot, in which both are still open, so it names every
  //     change the pages did not show: the next sync brings them, and only one sync is needed.
  const nb5=Number((await c.raw('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())) n'))[0].n);
  const page5=async b=>(await c.raw('select id from products p where id=any($1::uuid[]) and family_id is null and naturecare_private.catalogue_bucket(id,$2)=$3 order by id limit 2',
   [c.bulk.slice(60,200),nb5,b])).map(x=>x.id);
  const [firstPage,lastPage]=[await page5(0),await page5(nb5-1)];
  assert.ok(nb5>=2&&firstPage.length===2&&lastPage.length===2,`${nb5} pages`);
  for(const v of ['A1','sup']){
   await L.query('begin');await X.query('begin');
   await L.query('update products set price=price+11 where id=any($1::uuid[])',[[firstPage[0],lastPage[0]]]);
   await X.query('update products set price=price+13 where id=any($1::uuid[])',[[firstPage[1],lastPage[1]]]);
   let asked=0;
   const via={call:async(...a)=>{const x=await r.call(...a);if(++asked===1)await L.query('commit');return x;}};
   const got=await sync(via,v,empty());
   await X.query('commit');
   const real=new Map((await fresh(v)).products.map(x=>[x.id,x.price])),shown=new Map(assemble(got.state).products.map(x=>[x.id,x.price]));
   assert.deepEqual([firstPage[0],firstPage[1],lastPage[0],lastPage[1]].map(x=>shown.get(x)===real.get(x)),[false,false,true,false],`${v}: what the pages show`);
   states[v]=got.state;
   const next=await syncOne(v);
   assert.equal(next.complete,false);
   for(const x of [firstPage[0],firstPage[1],lastPage[1]])assert.ok(sent(next).includes('s:'+x),`${v}: the cursor names it`);
   assert.deepEqual(assemble(states[v]),await fresh(v),`${v}: one sync after the pages`);
  }
  await exact('after downloads beside open transactions');
  console.log(`5b. a first download of ${nb5} pages beside two open transactions: the cursor passed neither; one sync brought both`);

  // 6. Pruning beside syncs and writes.
  const [S1,S2,S3]=more;
  const syncs=[on(S1),on(S2),on(S3)];
  let writing=true;
  const writer=(async()=>{for(let i=0;writing;i++){await price(W,1+i%8,1);await sleep(5);}})();
  const pruner=(async()=>{
   for(let i=0;i<4;i++){
    await X.query("update naturecare_private.catalogue_changes set at=at-interval '9 days'");
    await X.query("select naturecare_private.catalogue_prune(interval '7 days')");await sleep(30);
   }
  })();
  const syncing=Promise.all(VIEWERS.map(async(v,i)=>{for(let n=0;n<4;n++)await syncOne(v,syncs[i]);}));
  await Promise.all([pruner,syncing]);writing=false;await writer;
  await exact('after pruning beside syncs and writes');
  quiet(await exact('then quiet'),'after pruning');
  console.log('6. pruning beside syncs and writes: nothing lost');

  // 7. Concurrent order submits on a limited offer: no deadlock, and the sell-out reaches the sync at once.
  const line=JSON.stringify([{product_id:P(1),qty:1,profit:2},{product_id:P(2),qty:1,profit:2}]);
  await c.raw('update stock set qty=qty+100 where product_id = any($1::uuid[])',[[P(1),P(2)]]);
  const buyers=more.slice(3,11).map(on);
  const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
  // As the app does: a submit refused because the price moved (another order took the offer) is quoted again.
  const buy=async(b,i)=>{
   for(let attempt=0;;attempt++){
    const quote=await b.call('A1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,line]);
    try{return await b.call('A1','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
     [D(960+i),quote.revision,c.province,c.area,customer,line]);}
    catch(e){if(attempt<8&&/تغيّر السعر/.test(e.message))continue;throw e;}
   }
  };
  const results=await Promise.allSettled(buyers.map(buy));
  const failed=results.filter(x=>x.status==='rejected').map(x=>x.reason);
  for(const e of failed)assert.ok(!['40P01','57014','55P03'].includes(e.code),`no deadlock or timeout: ${e.code} ${e.message}`);
  const sold=results.length-failed.length;
  assert.ok(sold>=1,`${sold} of ${results.length} orders went through (${failed.map(e=>e.message).join(' | ')})`);
  s=await exact('after concurrent orders on a limited offer');
  console.log(`7. ${results.length} concurrent submits: ${sold} accepted, ${failed.length} refused (${[...new Set(failed.map(e=>e.message))].join(' | ')}), no deadlock; the sync is exact`);

  // 8. The nightly reconciler beside logged writes: no false drift.
  await X.query('call naturecare_private.catalogue_reconcile()');
  const drift=async()=>Number((await c.raw('select count(*) n from naturecare_private.catalogue_drift'))[0].n);
  const base=await drift();
  writing=true;
  const writer2=(async()=>{for(let i=0;writing;i++){
   await price(W,1+i%8,1);
   await W.query('update stock set qty=qty+1 where product_id=$1',[P(1+i%5)]);
   await sleep(3);
  }})();
  await X.query('call naturecare_private.catalogue_reconcile()');
  writing=false;await writer2;
  await X.query('call naturecare_private.catalogue_reconcile()');
  const found=await c.raw('select * from naturecare_private.catalogue_drift');
  assert.equal(found.length,base,`logged writes beside the reconciler are not drift: ${JSON.stringify(found)}`);
  await exact('after the reconciler beside writes');
  console.log('8. reconciler beside writes: no false drift');
  // 9. A wide event (a store-wide offer) while the server's wide slots are taken (step 6 of the gap plan): the sync is
  //    answered at once with `mode: 'wait'` and a retry hint, never queued on a lock; with the slot free again, several
  //    syncs of the same audiences at the same moment all converge, exact, through `wait` answers and retries.
  const crowdConns=more.slice(3,11);
  for(const x of crowdConns)await x.query("set naturecare.catalogue_wide_slots='1'");
  await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
   values(gen_random_uuid(),'Store-wide -2','discount','all','percent',4,91,true,now(),array['customer','personal'])`);
  const slot="hashtextextended('naturecare-catalogue-wide-slot|1',0)";
  await X.query(`select pg_advisory_lock(${slot})`);
  const t9=performance.now();
  const held=await on(crowdConns[0]).call('A1','select catalogue_sync($1,null)',[states.A1.cursor]);
  const heldMs=performance.now()-t9;
  await X.query(`select pg_advisory_unlock(${slot})`);
  assert.equal(held.mode,'wait',`the slot is taken: wait (${JSON.stringify(held).slice(0,200)})`);
  assert.ok(Number.isInteger(held.retry_ms)&&held.retry_ms>=500&&held.retry_ms<=10000,`a retry hint: ${held.retry_ms}`);
  for(const k of ['cursor','page'])assert.ok(!(k in held),`a wait answer carries no ${k}`);
  assert.ok(heldMs<2000,`answered at once (${Math.round(heldMs)} ms), not after a lock`);
  let waits=0;
  const patient=via=>({call:async(...a)=>{
   for(let i=0;;i++){
    const x=await via.call(...a);
    if(!x||x.mode!=='wait')return x;
    assert.ok(i<400,'a wait ends');
    waits++;await sleep(Math.min(x.retry_ms,40));
   }
  }});
  const crowd=crowdConns.map(x=>patient(on(x)));
  const runs=await Promise.all(crowd.map(async(b,i)=>{const v=VIEWERS[i%VIEWERS.length];return {v,x:await sync(b,v,states[v])};}));
  for(const {v,x} of runs){
   assert.equal(x.stats.complete,false,`${v}: a wide event is a delta`);
   assert.equal(x.stats.cards,0,`${v}: no full card`);
   assert.deepEqual(assemble(x.state),await fresh(v),`after the wide event · ${v}`);
   states[v]=x.state;
  }
  await exact('after the wide event');
  console.log(`9. wide event with the slot taken: "wait" in ${Math.round(heldMs)} ms; ${runs.length} concurrent syncs exact (${waits} waits)`);
  // 10. One marketer cannot hold the server's wide slots (review finding security-wide-slot-starvation): A1 keeps wide
  //     calls of two different keys open at once (her cursor, and a page token she forged with an earlier time), as a
  //     loop of parallel calls would; another team's member still gets a slot and her wide page, never `wait`.
  const [Q1,Q2,Q3]=crowdConns;
  for(const x of [Q1,Q2,Q3])await x.query("set naturecare.catalogue_wide_slots='2'");
  const t10=(await c.raw("select (extract(epoch from now())*1000000)::bigint t"))[0].t;
  await sleep(5);
  await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
   values(gen_random_uuid(),'Store-wide -3','discount','all','percent',3,92,true,now(),array['customer','personal'])`);
  const snap10=(await c.raw('select pg_current_snapshot()::text s'))[0].s;
  const nb10=(await c.raw('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())) n'))[0].n;
  const forged=`p1.0.${nb10}.${t10}.${snap10}.-`;
  await Q1.query('begin');await Q2.query('begin');
  try{
   const a1=await on(Q1).call('A1','select catalogue_sync($1,null)',[states.A1.cursor]);
   await on(Q2).call('A1','select catalogue_sync($1,$2)',[states.A1.cursor,forged]);
   assert.notEqual(a1.mode,'wait','the first of her calls computes');
   const b1=await on(Q3).call('B1','select catalogue_sync($1,null)',[states.B1.cursor]);
   assert.notEqual(b1.mode,'wait',`another team progresses while A1 holds her calls open (${JSON.stringify(b1).slice(0,120)})`);
  }finally{await Q1.query('rollback');await Q2.query('rollback');}
  await exact('after one member held the wide slots');
  console.log('10. one member holding wide calls open: another team still gets its wide page');
  // 11. The team's order lock is taken only to compute the order again (review finding wide-geo-memo-3): once A1's
  //     last page has computed the order after a margin change, A2's last page reads it from the memo even while
  //     another call of the team holds the order lock (a narrow sync writing it, or a teammate's last page).
  states.A2=(await sync(c,'A2',empty())).state;
  await c.raw('update sales_teams set default_margin=default_margin+1 where id=$1',[c.teams.A]);
  await syncOne('A1');
  const orderLock=`hashtextextended('naturecare-catalogue-memo|order|${c.teams.A}|m',0)`;
  await X.query(`select pg_advisory_lock(${orderLock})`);
  const a2=[];
  try{
   for(let page=null;;){
    const x=await on(Q1).call('A2','select catalogue_sync($1,$2)',[states.A2.cursor,page]);
    a2.push(x.mode);
    if(x.mode==='wait'||!x.page)break;
    page=x.page;
   }
  }finally{await X.query(`select pg_advisory_unlock(${orderLock})`);}
  assert.ok(!a2.includes('wait'),`A2's pages with the order lock held elsewhere: ${a2.join(', ')}`);
  states.A2=(await sync(c,'A2',states.A2)).state;
  assert.deepEqual(assemble(states.A2),await fresh('A2'),'A2 after the margin change');
  await exact('after the order lock held elsewhere');
  console.log(`11. order lock held elsewhere: A2's ${a2.length} pages answered from the order memo`);
  // 12. A delta's labels lane never runs under a wide slot (review finding wide-geo-memo-8): the lane runs before the
  //     core, which takes the slot. A1's window holds a stock move (her lane reads the label cache) and a store-wide
  //     offer (her core needs a wide slot); B1 got the stock move already, so only her core runs. While A1's lane is
  //     held on the label cache (a session holds the table), A1 holds no wide slot and B1 still gets the only one.
  for(const x of [Q1,Q3])await x.query("set naturecare.catalogue_wide_slots='1'");
  await W.query('update stock set qty=qty+1 where product_id=$1',[c.bulk[30]]);
  await syncOne('B1');
  await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
   values(gen_random_uuid(),'Store-wide -4','discount','all','percent',2,94,true,now(),array['customer','personal'])`);
  const slotHeld=pid=>X.query(`select count(*)::int n from pg_locks where locktype='advisory' and pid=$1 and granted
   and ((classid::bigint<<32)|objid::bigint)=${slot}`,[pid]);
  let b12,laneHeld=false,a1Slot;
  await X.query('begin');
  try{
   await X.query('lock table naturecare_private.catalogue_label_cache in access exclusive mode');
   const pid=(await Q1.query('select pg_backend_pid() p')).rows[0].p;
   const a12=on(Q1).call('A1','select catalogue_sync($1,null)',[states.A1.cursor]).then(x=>x,e=>e);
   for(let i=0;i<200&&!laneHeld;i++){
    laneHeld=(await R.query('select wait_event_type from pg_stat_activity where pid=$1',[pid])).rows[0]?.wait_event_type==='Lock';
    if(!laneHeld)await sleep(25);
   }
   a1Slot=(await slotHeld(pid)).rows[0].n;
   b12=await on(Q3).call('B1','select catalogue_sync($1,null)',[states.B1.cursor]);
   await X.query('rollback');
   const a=await a12;
   if(a instanceof Error)throw a;
  }finally{await X.query('rollback').catch(()=>{});}
  assert.ok(laneHeld,'A1\'s labels lane waits on the label cache');
  assert.equal(a1Slot,0,'A1 holds no wide slot while her labels lane runs');
  assert.notEqual(b12.mode,'wait',`B1 gets the only slot while A1's lane runs (${JSON.stringify(b12).slice(0,120)})`);
  await exact('after the labels lane ran beside a wide page');
  console.log('12. a delta\'s labels lane runs before its wide page: another team still gets the only wide slot');
  // 13. A wide page not ready yet does not hold back the narrow part of the answer (review finding wide-geo-memo-2,
  //     §20.3 "the very next sync"): A1's `wait` answer carries the price patch of the product changed beside the
  //     team's margin change, without a cursor or page token; the patient retry then converges, exact. The catalogue
  //     spans several pages, and the narrow part of every page rides on the first page's wait (verifier, round 2: only
  //     page 0's did): a price on another page, and a product hidden there.
  const nb13=Number((await c.raw('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())) n'))[0].n);
  const [far,farHidden]=(await c.raw(`select p.id from products p where p.id=any($1::uuid[])
   and naturecare_private.catalogue_bucket(coalesce(p.family_id,p.id),$2)<>0 order by p.id limit 2`,[[P(3),...c.bulk.slice(60,120)],nb13])).map(x=>x.id);
  assert.ok(nb13>1&&farHidden,`a catalogue of ${nb13} pages, with products off the first page`);
  await c.raw('update sales_teams set default_margin=default_margin+1 where id=$1',[c.teams.A]);
  await price(W,2,4);
  await W.query('update products set price=price+3 where id=$1',[far]);
  await W.query('update products set app_published=false where id=$1',[farHidden]);
  await X.query(`select pg_advisory_lock(${slot})`);
  let w13;
  try{w13=await on(Q1).call('A1','select catalogue_sync($1,null)',[states.A1.cursor]);}
  finally{await X.query(`select pg_advisory_unlock(${slot})`);}
  assert.equal(w13.mode,'wait',`the wide page waits (${JSON.stringify(w13).slice(0,120)})`);
  for(const k of ['cursor','page'])assert.ok(!(k in w13),`a wait answer carries no ${k}`);
  const narrow13=[...(w13.cards||[]).map(x=>x.family?'f:'+x.family.id:'s:'+x.id),...(w13.patches||[]).flatMap(b=>b.r.map(row=>row[0]))];
  assert.ok(narrow13.includes('s:'+P(2)),`the narrow patch rides on the wait answer: ${narrow13.slice(0,5).join(', ')}`);
  assert.ok(narrow13.includes('s:'+far),`and the price of another page: ${narrow13.slice(0,5).join(', ')}`);
  assert.ok((w13.removed||[]).includes('s:'+farHidden),`and the product hidden on another page: ${JSON.stringify(w13.removed)}`);
  states.A1=(await sync(patient(on(Q1)),'A1',states.A1)).state;
  await exact('after a wait answer with its narrow part');
  await W.query('update products set app_published=true where id=$1',[farHidden]);
  await exact('after the hidden product is back');
  console.log(`13. wide page not ready: the wait answer carries the narrow part (${narrow13.length} keys)`);

  const labelsExact=async label=>{
   for(const v of VIEWERS){
    const now=await c.call(v,'select marketer_availability_catalogue()');
    assert.deepEqual(assembleLabels(states[v]),{products:now.products,multi_provinces:now.multi_provinces},`${label} · ${v}`);
   }
  };

  // 14. A sync never waits on the label cache: 150 labels flipped by a burst of stock moves while another session holds
  //    the cache's lock (as the night does) and a third holds half of their rows (as a sync computing them does). The
  //    load model found 58 of 60 pool connections sleeping in that lock's poll after a burst of orders.
  const burst=c.bulk.slice(40,190),Y=more[11];
  // The labels whose rows were held are named (catalogue_label_requests) and finished by the next writable sync, before
  // its lane, whatever the lap's position or interval: every viewer is exact at its next sync. (No lap interval here.)
  await main.query("select set_config('naturecare.catalogue_label_lap_every','0',false)");
  await W.query('update stock set qty=0 where product_id=any($1::uuid[])',[burst]);
  await X.query('begin');await X.query("select pg_advisory_xact_lock(hashtext('naturecare.catalogue_label_cache'))");
  await Y.query('begin');
  await Y.query('select 1 from naturecare_private.catalogue_label_cache where product_id=any($1::uuid[]) for update',[burst.slice(0,75)]);
  const started=Date.now();
  await syncOne('A1');
  const waited=Date.now()-started;
  await Y.query('commit');await X.query('commit');
  assert.ok(waited<3000,`the sync answered in ${waited} ms beside the held cache lock and rows`);
  await exact('after a burst beside the held cache lock');
  await labelsExact('labels after a burst beside the held cache lock');
  console.log(`14. a burst of 150 flips beside the held cache lock: the sync answered in ${waited} ms; every viewer exact`);

  // 14b. The lost request (acceptance, 23 December 2026; migration 20261223230200): a session takes the named request of
  //     a stale label, computes it and has not committed when the stock runs out. The viewer's sync meanwhile finds the
  //     label stale, its row held and the request still standing to its snapshot; the holder's commit then removes that
  //     request and leaves the label of before. The sync asks again, so the viewer's next one brings the label.
  const lost=c.bulk[22];
  const labelOf=async()=>(await c.call('A1','select marketer_availability_catalogue()')).products[lost];
  await exact('before the lost request');
  assert.equal(states.A1.labels.products[lost].state,'available','the device holds «available»');
  await W.query('update stock set qty=9 where product_id=$1',[lost]);
  await W.query('insert into naturecare_private.catalogue_label_requests(product_id) values($1)',[lost]);
  await Y.query('begin');await Y.query('select naturecare_private.catalogue_label_advance()');
  // The setup is real: the holder took the request and has the label's row, and everyone else still sees the request.
  const requests='select count(*)::int n from naturecare_private.catalogue_label_requests where product_id=$1';
  assert.equal((await Y.query(requests,[lost])).rows[0].n,0,'the holder took the request');
  assert.equal((await c.raw(requests,[lost]))[0].n,1,'which still stands for the others');
  assert.deepEqual(await c.raw('select 1 from naturecare_private.catalogue_label_cache where product_id=$1 for update skip locked',[lost]),[],
   "the holder has the label's row");
  await W.query('update stock set qty=0 where product_id=$1',[lost]);
  await syncOne('A1');
  await Y.query('commit');
  await syncOne('A1');
  const real14b=await labelOf(),held14b=states.A1.labels.products[lost];
  assert.equal(real14b.state,'out','the product has run out');
  assert.deepEqual(held14b,real14b,`14b. the device holds «${held14b.state}» for a product that is «${real14b.state}»`);
  await W.query('update stock set qty=5 where product_id=$1',[lost]);
  await exact('after the lost request');
  await labelsExact('labels after the lost request');
  console.log("14b. a request taken by a call that computed before the stock ran out: asked for again; the device's next sync says «out»");

  // 14c. Repeated requests (review, 23 December 2026; migration 20261223230200): many syncs can each name the same label,
  //     and a step's limit of 200 counts products, not requests. Five products are named 60 times each before the only
  //     request of a sixth: one step, with nothing held, computes all six.
  const six=c.bulk.slice(31,37).sort();
  await W.query('update stock set qty=0 where product_id=any($1::uuid[])',[six]);
  await W.query(`insert into naturecare_private.catalogue_label_requests(product_id)
   select x from unnest($1::uuid[]) with ordinality p(x,n) cross join generate_series(1,60) order by n`,[six.slice(0,5)]);
  await W.query('insert into naturecare_private.catalogue_label_requests(product_id) values($1)',[six[5]]);
  const stale=async()=>(await c.raw('select unnest(naturecare_private.catalogue_label_stale($1::uuid[]))::text id order by 1',[six])).map(x=>x.id);
  assert.deepEqual(await stale(),six,'the six labels are stale');
  await W.query('select naturecare_private.catalogue_label_advance()');
  assert.deepEqual(await stale(),[],'14c. one step leaves none of the six labels stale');
  assert.equal((await c.raw('select count(*)::int n from naturecare_private.catalogue_label_requests where product_id=any($1::uuid[])',[six]))[0].n,0,
   'and none of their requests');
  await W.query('update stock set qty=5 where product_id=any($1::uuid[])',[six]);
  await exact('after the repeated requests');
  await labelsExact('labels after the repeated requests');
  console.log('14c. 300 repeated requests for five products before the only one of a sixth: one step computed the six labels');

  // 15. A label flipped while another session holds the label cache's lock (as the night does), then flipped back: the
  //    viewer that was sent the flip is sent the way back (review finding exactness-labels-unkept-flip-back).
  const flip=c.bulk[20];
  await X.query('begin');await X.query("select pg_advisory_xact_lock(hashtext('naturecare.catalogue_label_cache'))");
  await W.query('update stock set qty=0 where product_id=$1',[flip]);
  await syncOne('A1');
  await X.query('commit');
  await W.query('update stock set qty=5 where product_id=$1',[flip]);
  await syncOne('B1');
  await exact('a label flipped under the cache lock, then back');
  await labelsExact('labels after the flip and back');
  console.log('15. a label flipped under the cache lock and back: every viewer exact');

  // The night in shards (catalogue_jobs_schedule: shard 0 with the ranks, the other shards a minute later). N is the
  // smallest number of shards that leaves audiences in shard 0 and elsewhere (the teams' ids are random).
  const shardsOf=n=>c.raw(`select x.kind::text,x.team::text aud,(hashtext(x.team::text) & 2147483647) % $1 shard from (
    select 'm'::"char" kind,t.id team from sales_teams t where t.active
     and exists (select 1 from marketer_memberships m where m.team_id=t.id and m.status='approved')
    union all select 's',t.id from sales_teams t where t.active and t.supervisor_auth_id is not null) x order by 1,2`,[n]);
  let N=2;
  while(N<8&&new Set((await shardsOf(N)).map(a=>a.shard===0)).size<2)N++;
  const audiences=await shardsOf(N),nightConns=more.slice(0,N);
  const pidOf=async x=>(await x.query('select pg_backend_pid() p')).rows[0].p;
  const waitingOn=async(pid,ev)=>(await R.query('select wait_event_type,wait_event from pg_stat_activity where pid=$1',[pid])).rows[0]?.[ev];
  const driftRows=async()=>(await c.raw('select lane,detail from naturecare_private.catalogue_drift order by id')).map(x=>JSON.stringify(x));

  // 16. The default schedule with a small fleet (review finding of 2026-12-21): shard 0 is done with the ranks and its
  //     few audiences before the other shards' jobs start. It waits for them instead of finding last night's rows,
  //     reporting them missing and ending the night first: no `shard` drift, nothing overdue, and the end of the night
  //     comes after every shard.
  await c.raw(`update naturecare_private.catalogue_reconcile_state set at=at-interval '1 day'`);
  await c.raw(`insert into naturecare_private.catalogue_reconcile_runs(shard,shards,started_at,beat_at,finished_at)
   select i,$1,now()-interval '1 day',now()-interval '1 day',now()-interval '1 day' from generate_series(0,$1-1) i
   on conflict (shard) do update set shards=excluded.shards,started_at=excluded.started_at,beat_at=excluded.beat_at,finished_at=excluded.finished_at`,[N]);
  const drift16=await driftRows();
  const pid16=await pidOf(nightConns[0]);
  let night0Done=false;
  const night0=nightConns[0].query('call naturecare_private.catalogue_nightly($1)',[N]).then(()=>null,e=>e).finally(()=>{night0Done=true;});
  // The other shards start once shard 0 is waiting, or done.
  for(let i=0;i<1200&&!night0Done&&await waitingOn(pid16,'wait_event')!=='PgSleep';i++)await sleep(25);
  const others16=await Promise.all(nightConns.slice(1).map((x,i)=>x.query('call naturecare_private.catalogue_reconcile(null,$1,$2)',[i+1,N]).then(()=>null,e=>e)));
  assert.deepEqual([await night0,...others16],Array(N).fill(null),'every shard ran');
  assert.deepEqual((await driftRows()).slice(drift16.length),[],'no drift: no shard reported missing');
  assert.deepEqual(await c.raw('select * from naturecare_private.catalogue_reconcile_overdue'),[],'nothing overdue');
  const runs16=await c.raw('select shard,finished_at from naturecare_private.catalogue_reconcile_runs order by shard');
  for(const r of runs16.slice(1))assert.ok(runs16[0].finished_at>=r.finished_at,`the night ends after shard ${r.shard}`);
  const tonight=await c.raw(`select count(*)::int n from naturecare_private.catalogue_reconcile_state where kind<>'L' and at>now()-interval '1 hour'`);
  assert.equal(tonight[0].n,audiences.length,'every audience reconciled tonight');
  console.log(`16. the default schedule with a small fleet: shard 0 waited for the ${N-1} later shard(s); no drift, nothing overdue`);

  // 17. A shard that started and never ends (its session held on its audiences' state rows) is waited for at most
  //     naturecare.catalogue_shard_wait (review finding night-perf-4): shard 0 then ends the night and keeps the held
  //     audiences overdue for the next night.
  const stuck=audiences.filter(a=>a.shard!==0),busy=[...new Set(stuck.map(a=>a.shard))];
  await c.raw(`insert into naturecare_private.catalogue_reconcile_state(kind,aud,snap,at)
   select k::"char",a::uuid,pg_current_snapshot(),now()-interval '1 day' from unnest($1::text[],$2::text[]) x(k,a)
   on conflict (kind,aud) do update set at=excluded.at`,
   [stuck.map(a=>a.kind),stuck.map(a=>a.aud)]);
  let ended17,ms17;
  const late=[];
  await X.query('begin');
  try{
   await X.query(`select 1 from naturecare_private.catalogue_reconcile_state s join unnest($1::text[],$2::text[]) x(k,a)
     on s.kind::text=x.k and s.aud::text=x.a for update of s`,[stuck.map(a=>a.kind),stuck.map(a=>a.aud)]);
   const pids=await Promise.all(busy.map(i=>pidOf(nightConns[i])));
   for(let i=1;i<N;i++)late.push(nightConns[i].query('call naturecare_private.catalogue_reconcile(null,$1,$2)',[i,N]).then(()=>null,e=>e));
   for(let i=0;i<400&&!(await Promise.all(pids.map(p=>waitingOn(p,'wait_event_type')))).every(w=>w==='Lock');i++)await sleep(25);
   await nightConns[0].query("set naturecare.catalogue_shard_wait='2 seconds'");
   const t17=Date.now();
   ended17=await nightConns[0].query('call naturecare_private.catalogue_reconcile(null,0,$1)',[N]).then(()=>null,e=>e);
   ms17=Date.now()-t17;
  }finally{await X.query('commit');}
  await Promise.all(late);
  await nightConns[0].query('reset naturecare.catalogue_shard_wait');
  assert.equal(ended17,null,'shard 0 ends the night');
  assert.ok(ms17>=2000&&ms17<15000,`shard 0 waited ${ms17} ms for the held shard(s): the 2 s shard wait, then the night's end (enforced: 2,000 <= ms < 15,000)`);
  assert.deepEqual((await c.raw('select kind::text,aud::text from naturecare_private.catalogue_reconcile_overdue order by 1,2')),
   stuck.map(a=>({kind:a.kind,aud:a.aud})),'the held audiences are kept for the next night');
  console.log(`17. a shard held mid-night: shard 0 waited ${ms17} ms (enforced 2,000 <= ms < 15,000: the 2 s shard wait plus the night's end) and kept ${stuck.length} audience(s) overdue`);

  // 18. The night's labels beside a sync that keeps a flip (review finding of 2026-12-21, server-correctness blocker):
  //     a product sells out, A1's sync computes and keeps «out» (its `L` row) and holds the row until it commits; the
  //     stock comes back meanwhile and the night's catalogue_reconcile_labels starts, waiting on that row. Once both
  //     commit, the label the night keeps («available») replaced the one A1 was sent, so the night logs that flip as an
  //     `L` row: A1's next sync gets it, and every viewer is exact after one sync each (before the fix the night compared
  //     with the label it read before the sync committed, logged nothing, and A1 kept «out» for good).
  await exact('before the night beside a kept flip');
  await labelsExact('labels before the night beside a kept flip');
  const P18=c.bulk[25],V18=more[9],N18=more[10];
  const stock18=(await W.query('select warehouse_id,qty from stock where product_id=$1',[P18])).rows;
  const truth18=async()=>(await c.call('A1','select marketer_availability_catalogue()')).products[P18];
  assert.ok(stock18.some(o=>o.qty>0),'the product is in stock before the case');
  const before18=await truth18();
  await W.query('update stock set qty=0 where product_id=$1',[P18]);
  const out18=await truth18();
  assert.notDeepEqual(out18,before18,'selling out changes the label');
  const lRows18=async()=>Number((await c.raw("select count(*) n from naturecare_private.catalogue_changes where kind='L' and key=$1",[P18]))[0].n);
  const lBefore18=await lRows18();
  await V18.query('begin');
  let night18=null;
  try{
   states.A1=(await sync(on(V18),'A1',states.A1)).state;
   assert.deepEqual(assembleLabels(states.A1).products[P18],out18,'A1 is sent the sold-out label by the open sync');
   for(const o of stock18)await W.query('update stock set qty=$2 where product_id=$1 and warehouse_id=$3',[P18,o.qty,o.warehouse_id]);
   const pid18=await pidOf(N18);
   night18=N18.query('select naturecare_private.catalogue_reconcile_labels() n').then(r=>r.rows[0].n,e=>e);
   let held18=false;
   for(let i=0;i<400&&!(held18=await waitingOn(pid18,'wait_event_type')==='Lock');i++)await sleep(25);
   assert.ok(held18,"the night waits on the open sync's label row");
  }finally{await V18.query('commit');}
  const drift18=await night18;
  if(drift18 instanceof Error)throw drift18;
  assert.deepEqual(await truth18(),before18,'the stock is back: the label is available again');
  await exact('after the night beside a kept flip');
  await labelsExact('labels after the night beside a kept flip, one sync each');
  assert.equal(await lRows18(),lBefore18+2,"the sync's flip and the night's flip back are both logged as `L` rows");
  console.log(`18. the night beside a sync keeping a flip: the night waited on its row, logged the flip back (drift ${drift18}), every viewer exact after one sync`);

  // 19. A wait answer's narrow part is computed once per audience and window (doc §26.6, §27): a store-wide offer starts
  //     while twelve products are re-priced in one statement, with the card memo's cap at 3 families (standing for
  //     300 families against a 400-product re-price). With the wide slot held, A1 and A2 (one audience) and B1 (another
  //     team, its own margins) wait. A1's first wait computes the narrow part; her retry and A2's read it back without
  //     any catalogue layer; B1 computes her own. Every narrow card applied as the app applies it equals the card of a
  //     fresh full read, and a change landing mid-wait (a new price, a hidden product) reaches the next wait answer.
  const LAYERS=['with_options','commerce_catalog_before_club','commerce_catalog_before_rankings','commerce_catalog_before_offers',
   'commerce_catalog_before_options','commerce_catalog_before_free_pieces','commerce_catalog_before_basket'];
  const measured=async(client,role,cursor,page=null)=>{
   const q="select coalesce(jsonb_object_agg(funcname,calls),'{}') x from pg_stat_xact_user_functions";
   await client.query('reset role');await client.query('begin');await client.query("set local track_functions='all'");
   try{
    const a=(await client.query(q)).rows[0].x;
    const x=await on(client).call(role,`select ${role==='sup'?'supervisor_catalogue_sync':'catalogue_sync'}($1,$2)`,[cursor,page]);
    const b=(await client.query(q)).rows[0].x;
    await client.query('commit');
    return {x,layers:LAYERS.reduce((n,f)=>n+Number(b[f]??0)-Number(a[f]??0),0),
     builds:Number(b.catalogue_window_bodies??0)-Number(a.catalogue_window_bodies??0)};
   }catch(e){await client.query('rollback');throw e;}
  };
  const narrowKeys=x=>[...(x.cards||[]).map(gkey),...(x.patches||[]).flatMap(b=>b.r.map(r=>r[0]))];
  // The wait answer applied to the viewer's copy as the app applies a delta: each narrow card equals the fresh read's.
  const narrowExact=async(v,x,label)=>{
   const r=applyAnswers(states[v],[x]);
   assert.deepEqual(r.needCards,[],`${label}: every patch fits the held card`);
   const want=new Map((await fresh(v)).products.map(p=>[gkey(p),p]));
   for(const k of narrowKeys(x))assert.deepEqual(r.state.byKey.get(k),want.get(k),`${label}: ${k}`);
   for(const k of x.removed||[])assert.ok(!want.has(k),`${label}: the removed ${k} is not in the catalogue`);
  };
  states.A2=(await sync(c,'A2',states.A2)).state;
  await exact('before the re-price beside a store-wide offer');
  for(const x of [Q1,Q3])await x.query("set naturecare.catalogue_card_memo_cap='3'");
  const re19=(await c.raw(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null and p.active and p.app_published
   and not p.id in (select x from naturecare_private.catalogue_top_products() x) order by p.id limit 12`,[c.bulk])).map(x=>x.id);
  await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
   values(gen_random_uuid(),'Store-wide -6','discount','all','percent',6,94,true,now(),array['customer','personal'])`);
  await W.query('update products set price=price+3 where id=any($1::uuid[])',[re19]);
  const w19={};
  await X.query(`select pg_advisory_lock(${slot})`);
  try{
   w19.a1=await measured(Q1,'A1',states.A1.cursor);
   w19.a1again=await measured(Q1,'A1',states.A1.cursor);
   w19.a2=await measured(Q3,'A2',states.A2.cursor);
   w19.b1=await measured(Q3,'B1',states.B1.cursor);
   for(const [k,v] of Object.entries(w19))assert.equal(v.x.mode,'wait',`${k} waits (${JSON.stringify(v.x).slice(0,120)})`);
   for(const x of re19)assert.ok(narrowKeys(w19.a1.x).includes('s:'+x),`A1's wait carries the re-priced ${x}`);
   assert.ok(w19.a1.layers>0,"A1's first wait computes the narrow part");
   assert.equal(w19.a1again.layers,0,"A1's retry reads the audience's narrow part back");
   assert.equal(w19.a2.layers,0,"A2 (the same audience) reads it back");
   assert.ok(w19.b1.layers>0,'B1 (another team) computes her own');
   assert.deepEqual(narrowKeys(w19.a2.x).sort(),narrowKeys(w19.a1.x).sort(),'A2 gets the same narrow part');
   await narrowExact('A1',w19.a1again.x,'A1 retry');
   await narrowExact('A2',w19.a2.x,'A2 from the shared narrow part');
   await narrowExact('B1',w19.b1.x,"B1's own narrow part");
   // A change landing mid-wait: a new price and a hidden product of the window.
   await W.query('update products set price=price+5 where id=$1',[re19[0]]);
   await W.query('update products set app_published=false where id=$1',[re19[1]]);
   w19.a2late=await measured(Q3,'A2',states.A2.cursor);
   w19.a1late=await measured(Q1,'A1',states.A1.cursor);
   for(const k of ['a2late','a1late'])assert.equal(w19[k].x.mode,'wait');
   assert.ok((w19.a2late.x.removed||[]).includes('s:'+re19[1]),'the hidden product is removed in the next wait answer');
   assert.ok(narrowKeys(w19.a2late.x).includes('s:'+re19[0]),'and the new price is sent');
   await narrowExact('A2',w19.a2late.x,'A2 after a change mid-wait');
   await narrowExact('A1',w19.a1late.x,'A1 after a change mid-wait');
  }finally{await X.query(`select pg_advisory_unlock(${slot})`);}
  for(const v of ['A1','A2','B1'])states[v]=(await sync(patient(on(Q1)),v,states[v])).state;
  await exact('after the wait with a shared narrow part');
  assert.deepEqual(assemble(states.A2),await fresh('A2'),'A2 after the wait');
  await W.query('update products set app_published=true where id=$1',[re19[1]]);
  for(const x of [Q1,Q3])await x.query('reset naturecare.catalogue_card_memo_cap');
  await exact('after the hidden product is back');
  console.log(`19. a wait's narrow part of ${re19.length} re-priced products: computed once for team A (layers ${w19.a1.layers}, then 0 and 0), exact; a change mid-wait reaches the next wait answer`);

  // 20. A wait that only the order causes carries the narrow part of every page too (review finding, round 4, minor): a
  //     team margin change with a price changed on the first page. A1's pages come back one by one; at the last page the
  //     order must be computed again while another call of the team holds the order lock, so the last page waits. That
  //     wait answer carries the first page's price as every other wait answer does, not the last page's narrow part only.
  const nb20=Number((await c.raw('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())) n'))[0].n);
  const p20=(await c.raw(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null and p.active and p.app_published
   and naturecare_private.catalogue_bucket(p.id,$2)=0 and not p.id in (select x from naturecare_private.catalogue_top_products() x)
   order by p.id limit 1`,[c.bulk,nb20]))[0]?.id;
  assert.ok(nb20>1&&p20,`a catalogue of ${nb20} pages, with a product on the first page`);
  await c.raw('update sales_teams set default_margin=default_margin+1 where id=$1',[c.teams.A]);
  await W.query('update products set price=price+4 where id=$1',[p20]);
  let last20;
  const pages20=[];
  for(let page=null;;){
   const x=await on(Q1).call('A1','select catalogue_sync($1,$2)',[states.A1.cursor,page]);
   pages20.push(x.mode);
   assert.notEqual(x.mode,'wait',`page ${pages20.length} of ${nb20} is answered (${JSON.stringify(x).slice(0,120)})`);
   if(!x.page)throw Error('the last page was reached without the order lock');
   page=x.page;
   if(Number(page.split('.')[1])===nb20-1){
    await X.query(`select pg_advisory_lock(${orderLock})`);
    try{last20=await on(Q1).call('A1','select catalogue_sync($1,$2)',[states.A1.cursor,page]);}
    finally{await X.query(`select pg_advisory_unlock(${orderLock})`);}
    break;
   }
  }
  assert.equal(last20.mode,'wait',`the last page waits for the order (${JSON.stringify(last20).slice(0,160)})`);
  assert.ok(narrowKeys(last20).includes('s:'+p20),`the wait carries the first page's price too: ${narrowKeys(last20).slice(0,5).join(', ')}`);
  await narrowExact('A1',last20,'A1 waiting for the order');
  states.A1=(await sync(patient(on(Q1)),'A1',states.A1)).state;
  await exact('after the order wait');
  console.log(`20. a wait for the order at the last of ${nb20} pages carries every page's narrow part (${narrowKeys(last20).length} keys)`);

  // 21. The window memo's first builds are bounded server-wide (doc §27, measured: fifty teams' first calls building
  //     their window at once all ran into the 8 s timeout, so nothing was kept and the next calls built it again). A
  //     build takes one of naturecare.catalogue_window_slots (default 2) and the audience's window lock. Twelve products
  //     re-priced with the cap at 3 and no wide event: with every window slot held, A1's sync builds nothing and answers
  //     `wait` with a retry hint (its cursor unchanged); with the audience's window lock held by another call, A2's sync
  //     waits likewise instead of building the same families unkept. With a store-wide offer waiting on the wide slot
  //     too, B1's wait builds nothing while the window slots are held, and builds once one is free. Every viewer is exact
  //     once the slots are free.
  for(const v of ['A2','B1'])states[v]=(await sync(patient(on(Q1)),v,states[v])).state;
  await exact('before the window slots case');
  for(const x of [Q1,Q3])await x.query("set naturecare.catalogue_card_memo_cap='3'");
  const re21=(await c.raw(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null and p.active and p.app_published
   and not p.id in (select x from naturecare_private.catalogue_top_products() x) order by p.id desc limit 12`,[c.bulk])).map(x=>x.id);
  await W.query('update products set price=price+7 where id=any($1::uuid[])',[re21]);
  const wslots=[1,2].map(i=>`hashtextextended('naturecare-catalogue-window-slot|${i}',0)`);
  const wlockA=`hashtextextended('naturecare-catalogue-memo|window|${c.teams.A}|m',0)`;
  const w21={};
  for(const k of wslots)await X.query(`select pg_advisory_lock(${k})`);
  try{
   w21.a1=await measured(Q1,'A1',states.A1.cursor);
  }finally{for(const k of wslots)await X.query(`select pg_advisory_unlock(${k})`);}
  assert.equal(w21.a1.x.mode,'wait',`every window slot held: A1 waits (${JSON.stringify(w21.a1.x).slice(0,160)})`);
  assert.ok(Number.isInteger(w21.a1.x.retry_ms)&&w21.a1.x.retry_ms>=500&&w21.a1.x.retry_ms<=10000,`a retry hint: ${w21.a1.x.retry_ms}`);
  for(const k of ['cursor','page'])assert.ok(!(k in w21.a1.x),`the wait carries no ${k}`);
  assert.equal(w21.a1.layers,0,'A1 builds nothing without a window slot');
  assert.equal(w21.a1.builds,0,'no window family either');
  await X.query(`select pg_advisory_lock(${wlockA})`);
  try{
   w21.a2=await measured(Q3,'A2',states.A2.cursor);
  }finally{await X.query(`select pg_advisory_unlock(${wlockA})`);}
  assert.equal(w21.a2.x.mode,'wait',`the audience's window lock held: A2 waits (${JSON.stringify(w21.a2.x).slice(0,160)})`);
  assert.equal(w21.a2.layers,0,'A2 builds nothing while another call of the audience builds the window');
  await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
   values(gen_random_uuid(),'Store-wide -3','discount','all','percent',3,95,true,now(),array['customer','personal'])`);
  await X.query(`select pg_advisory_lock(${slot})`);
  try{
   for(const k of wslots)await X.query(`select pg_advisory_lock(${k})`);
   try{w21.b1=await measured(Q3,'B1',states.B1.cursor);}
   finally{for(const k of wslots)await X.query(`select pg_advisory_unlock(${k})`);}
   w21.b1free=await measured(Q3,'B1',states.B1.cursor);
  }finally{await X.query(`select pg_advisory_unlock(${slot})`);}
  for(const k of ['b1','b1free'])assert.equal(w21[k].x.mode,'wait',`${k} waits for the wide slot`);
  // The top-level keys of B1's first page are computed (the offer is on the top); the window's families are not.
  assert.equal(w21.b1.builds,0,"B1's wait builds no window family while the window slots are held");
  assert.equal(w21.b1free.builds,1,"B1's wait builds the window once a window slot is free");
  assert.ok(w21.b1free.layers>0,"and reads its cards through the catalogue's layers");
  // Each re-priced product reaches B1: its new price, or its removal where team B's price hides it.
  for(const x of re21)assert.ok([...narrowKeys(w21.b1free.x),...(w21.b1free.x.removed||[])].includes('s:'+x),`B1's wait carries the re-priced ${x}`);
  await narrowExact('B1',w21.b1free.x,"B1's window, built once a slot is free");
  for(const v of VIEWERS)states[v]=(await sync(patient(on(Q1)),v,states[v])).state;
  states.A2=(await sync(patient(on(Q1)),'A2',states.A2)).state;
  for(const x of [Q1,Q3])await x.query('reset naturecare.catalogue_card_memo_cap');
  await exact('after the window slots case');
  assert.deepEqual(assemble(states.A2),await fresh('A2'),'A2 after the window slots case');
  console.log(`21. window builds bounded: A1 waits (retry ${w21.a1.x.retry_ms} ms) with no window slot, A2 waits beside the audience's build, B1 builds once a slot is free (layers ${w21.b1free.layers}); exact`);
  console.log('Catalogue sync concurrency verified on PostgreSQL 17.');
 }finally{
  await Promise.allSettled(conns.map(x=>x.end()));
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
