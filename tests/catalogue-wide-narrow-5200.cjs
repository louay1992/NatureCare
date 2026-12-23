/* Phase B acceptance (catalogue-delta doc §19.2, §22.4–§22.5): a wide event at 5,200 SKUs does not hold back the narrow
   changes. On PostgreSQL 17, with the synthetic 5,200-SKU catalogue (scripts/perf/catalogue-seed.sql), six viewers of two
   teams (three marketers of team 2, two of team 3, and team 2's supervisor on her shared storefront) sync through the
   marketer app's own driver and merge (apps/marketer/src/live/catalogueSync/sync.ts, merge.ts) and App's wait plan
   (nextWaitPlan: the event's sync, then wait retries run light from the state held, within WAIT.budget).
   1. Each viewer downloads the catalogue once; it equals a fresh full read.
   2. A wide event starts: a store-wide offer AND team 2's default margin, while both of the server's wide slots
      (naturecare.catalogue_wide_slots, default 2) are held by another session, so every answer is `mode: 'wait'`.
   3. During the event one product is hidden, another's price changes and a third's stock goes to zero, then back; then
      the hidden product is shown again at another price, and is back at its place (20261223230000).
      Each change must reach every viewer's merged catalogue on her first wait retry that starts after it was
      committed, within the wait budget, while the wide event is still waiting; nothing else may be lost, duplicated or
      changed meanwhile.
   4. The slots are released: every viewer converges by a delta (never a complete set, never the old full read), and
      her catalogue (and a marketer's availability labels) equals a fresh full read.
   5. The same with the first pages ready and a later one waiting (doc §28.5): every narrow change, whatever page it is on,
      reaches her at her next sync, which asks two pages; the end is exact.
   Bytes and RPC calls are printed per viewer and phase (and written to $WIDE_NARROW_OUT as JSON when set).
   Destructive only to an explicitly supplied EMPTY disposable database:
     bash scripts/ci/postgres-17.sh catalogue_wide_narrow node tests/catalogue-wide-narrow-5200.cjs */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const {Client}=require('pg');
const {bootstrap}=require('./database-fixture.cjs');
const drv=require('../apps/marketer/src/live/catalogueSync/sync.ts');
const {emptyState}=require('../apps/marketer/src/live/catalogueSync/merge.ts');
const {flagOpenPrices}=require('../apps/marketer/src/live/storefront/priceGuidance.ts');

const SKUS=5200;
const root=path.join(__dirname,'..');
// App's waits in real time (WAIT_SCALE=1); a smaller scale only shortens the sleeps, the planned budget is App's own.
const SCALE=Number(process.env.WAIT_SCALE||1);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const u=t=>crypto.createHash('md5').update(t).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-');
const gzip=s=>zlib.gzipSync(s).length;
// Seed marketer mu<i> is in team 1+i%200; supu<i> supervises team i.
const VIEWERS=[
 {name:'m1',team:2,uid:u('mu1'),email:'m1@load.test'},
 {name:'m201',team:2,uid:u('mu201'),email:'m201@load.test'},
 {name:'m401',team:2,uid:u('mu401'),email:'m401@load.test'},
 {name:'m2',team:3,uid:u('mu2'),email:'m2@load.test'},
 {name:'m202',team:3,uid:u('mu202'),email:'m202@load.test'},
 {name:'sup2',team:2,uid:u('supu2'),email:'sup2@load.test',supervisor:true},
];
const SLOTS=[1,2].map(i=>`hashtextextended('naturecare-catalogue-wide-slot|${i}',0)`);
const claims=v=>{
 const at=Math.floor(Date.now()/1000)-60;
 return JSON.stringify({email:v.email,sub:v.uid,role:'authenticated',aal:'aal2',iat:at,session_id:v.uid,amr:[{method:'password',timestamp:at}]});
};
// One RPC as PostgREST runs it: a transaction, the role, the production statement timeout, the claims, the call.
async function rpc(client,v,sql,args=[]){
 await client.query("begin; set local role authenticated; set local statement_timeout = '8s'");
 try{
  await client.query("select set_config('request.jwt.claims',$1,true)",[claims(v)]);
  const r=Object.values((await client.query(sql,args)).rows[0])[0];
  await client.query('commit');
  return r;
 }catch(e){await client.query('rollback').catch(()=>{});throw e;}
}
const fullOf=v=>v.supervisor?'supervisor_storefront_catalog':'commerce_catalog';
const assemble=st=>({...st.top,products:st.order.map(k=>st.byKey.get(k))});
// The stock lane's part of a card (its and its options' `available`), and the card without it.
const lanesOf=c=>({available:c.available,options:(c.options||[]).map(o=>[o.id,o.available])});
const withoutLanes=c=>{const {available,...rest}=c;return {...rest,options:rest.options&&rest.options.map(({available:_,...o})=>o)};};
const withoutChecked=l=>{if(!l)return l;const {checked_at,...rest}=l;return rest;};

(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const conn=()=>new Client({connectionString:process.env.PG_TEST_URL});
 const main=conn(),X=conn(),F=conn();
 const clients=[main,X,F];
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  assert.equal(Math.floor(Number((await main.query('show server_version_num')).rows[0].server_version_num)/10000),17,'PostgreSQL 17');
  let t=Date.now();
  await bootstrap({exec:async q=>{await main.query(q);},query:(q,a)=>main.query(q,a)},{availability:true});
  console.log(`chain applied in ${Date.now()-t} ms`);
  t=Date.now();
  const seed=fs.readFileSync(path.join(root,'scripts/perf/catalogue-seed.sql'),'utf8').split('\n')
   .filter(l=>!l.startsWith('\\')).join('\n').replace(/(?<![:\w]):n\b/g,String(SKUS));
  await main.query(seed);
  // Sessions for the viewers the seed has none for (it opens mu1..50 and supu1..20).
  for(const i of [201,401,202]){
   await main.query('insert into auth.sessions(id,user_id) values($1,$1)',[u('mu'+i)]);
   await main.query('insert into naturecare_private.otp_verified_sessions(session_id,user_id) values($1,$1)',[u('mu'+i)]);
  }
  await main.query('select naturecare_private.refresh_catalogue_ranks()');
  await main.query('analyze');
  const n=(await main.query('select count(*)::int n from public.products')).rows[0].n;
  assert.equal(n,SKUS,`${SKUS} SKUs seeded`);
  console.log(`seed of ${n} SKUs, sessions and ranks in ${Date.now()-t} ms`);
  await X.connect();await F.connect();

  // Each viewer: her own connection (as her own PostgREST request), App's driver, and her counters by phase.
  let phase='first';
  for(const v of VIEWERS){
   v.client=conn();clients.push(v.client);await v.client.connect();
   v.state=emptyState();v.runs=[];v.fallbacks=0;v.busy=0;v.complete=[];v.modes=[];
   v.by={};
   const count=(a)=>{
    const s=JSON.stringify(a);
    const p=v.by[phase]||(v.by[phase]={rpc:0,bytes:0,gzip:0,waits:0,runs:0});
    p.rpc++;p.bytes+=Buffer.byteLength(s);p.gzip+=gzip(s);if(a&&a.mode==='wait')p.waits++;
   };
   v.driver=drv.createCatalogueSync({
    call:async(name,args)=>{
     assert.equal(name,v.supervisor?'supervisor_catalogue_sync':'catalogue_sync',`${v.name}: the sync RPC of her role`);
     const a=await rpc(v.client,v,`select ${name}($1,$2)`,[args.p_cursor,args.p_page]);
     // The page asked for, without what a wait gives back after it (20261223230000: `|<since>`).
     const page=args.p_page?.split('|')[0]||null;
     (v.asked||(v.asked=[])).push(page===null?0:/^p1\.\d+\./.test(page)?Number(page.split('.')[1]):page);
     count(a);
     if(a&&a.complete)v.complete.push(phase);
     return a;
    },
    fallback:async()=>{v.fallbacks++;throw Error(`${v.name}: the old full read was asked`);},
    sleep:ms=>{v.busy++;return sleep(ms);},
    random:Math.random,
    digest:async text=>crypto.createHash('sha256').update(text,'utf8').digest('hex'),
   });
  }
  const fresh=async v=>{const c=await rpc(F,v,`select ${fullOf(v)}()`);return c&&c.products?flagOpenPrices(c):c;};
  const freshLabels=async v=>v.supervisor?null:withoutChecked(await rpc(F,v,'select marketer_availability_catalogue()'));
  // One event as App runs it: the sync, then on a wide event's wait the light retries App's wait plan allows; the
  // observer sees her state after every run.
  const appSync=async(v,observe=()=>{})=>{
   let plan=null,retry=false;
   for(;;){
    const started=performance.now();
    const out=await v.driver.run(v.state,{supervisorSale:!!v.supervisor,light:retry});
    v.state=out.state;
    const run={phase,started,ended:performance.now(),mode:out.mode,retry,waited:plan?plan.waited:0};
    v.runs.push(run);v.modes.push(out.mode);
    (v.by[phase]||(v.by[phase]={rpc:0,bytes:0,gzip:0,waits:0,runs:0})).runs++;
    observe(v,run);
    plan=drv.nextWaitPlan(plan,out,retry,Math.random);
    if(out.mode!=='wait')return out;
    if(!plan)throw Error(`${v.name}: the wait did not end within WAIT.budget (${drv.WAIT.budget} ms planned)`);
    retry=true;
    await sleep(Math.max(1,Math.round(plan.delay*SCALE)));
   }
  };
  const exact=async(label)=>{
   for(const v of VIEWERS){
    const want=await fresh(v);
    assert.deepEqual(assemble(v.state),want,`${label} · ${v.name}: her catalogue equals a fresh full read`);
    assert.deepEqual(v.state.catalog,want,`${label} · ${v.name}: the catalogue App shows equals a fresh full read`);
    if(!v.supervisor)assert.deepEqual(withoutChecked(v.state.labels),await freshLabels(v),`${label} · ${v.name}: her labels equal a fresh read`);
   }
  };

  // 1. The first download.
  t=Date.now();
  for(const v of VIEWERS){const out=await appSync(v);assert.equal(out.mode,'full',`${v.name}: the first download is a complete set`);}
  await exact('first download');
  console.log(`1. first download of ${VIEWERS.length} viewers exact in ${Date.now()-t} ms (${VIEWERS[0].state.order.length} cards for ${VIEWERS[0].name})`);
  phase='quiet';
  for(const v of VIEWERS){const out=await appSync(v);assert.equal(out.mode,'delta',`${v.name}: a sync with nothing changed is a delta`);assert.equal(out.changed,false,`${v.name}: nothing changed`);}

  // The three products, on every viewer's catalogue and far apart: H and Q single cards, S an option of a family (its
  // availability rides on the stock lane as the option's `available`, and on a marketer's labels), in stock everywhere.
  const keys=VIEWERS[0].state.order;
  const everywhere=k=>VIEWERS.every(v=>v.state.byKey.has(k));
  const singles=keys.filter(k=>k.startsWith('s:')&&everywhere(k));
  const H=singles[200].slice(2);
  const Q=singles[2600].slice(2);
  const inStock=new Set((await main.query(`select product_id::text id from public.stock group by product_id having min(qty)>5`)).rows.map(r=>r.id));
  const kS=keys.filter(k=>k.startsWith('f:')&&everywhere(k)).slice(100).find(k=>VIEWERS[0].state.byKey.get(k).options
   .some(o=>inStock.has(o.id)&&VIEWERS.every(v=>v.state.byKey.get(k).options.find(x=>x.id===o.id).available===true)));
  assert.ok(H&&Q&&kS,`three products chosen: ${H} ${Q} ${kS}`);
  const S=VIEWERS[0].state.byKey.get(kS).options.find(o=>inStock.has(o.id)&&VIEWERS.every(v=>v.state.byKey.get(kS).options.find(x=>x.id===o.id).available===true)).id;
  const [kH,kQ]=[H,Q].map(id=>'s:'+id);
  const optionOf=(card,id)=>card&&(card.options||[]).find(o=>o.id===id);
  console.log(`products: hidden ${H} (place ${keys.indexOf(kH)}), price ${Q} (place ${keys.indexOf(kQ)}), stock ${S} in ${kS} (place ${keys.indexOf(kS)}) of ${keys.length}`);
  const stockS=(await main.query('select warehouse_id,qty from public.stock where product_id=$1 order by warehouse_id',[S])).rows;
  // Her catalogue before the event, by object.
  for(const v of VIEWERS){v.changed=new Set();v.before=new Map(v.state.byKey);v.beforeJson=new Map();v.beforeOrder=[...v.state.order];v.beforeCursor=v.state.cursor;}

  // 2. The wide event, with both of the server's wide slots held elsewhere: every page answers `wait`.
  for(const s of SLOTS)await X.query(`select pg_advisory_lock(${s})`);
  let held=true;
  phase='event';
  await main.query(`begin;
   insert into public.product_offers(id,title,kind,scope,discount_type,discount_value,starts_at,active,position,channels)
    values(gen_random_uuid(),'Store-wide acceptance','discount','all','percent',4,now(),true,990,array['customer','personal']);
   update public.sales_teams set default_margin=default_margin+1 where id=$$${u('team2')}$$::uuid;
   commit;`);
  const T0=performance.now();
  // Invariants after every run while the slots are held: a wait answer each time, her cursor kept, her keys those she
  // held less the hidden product once it went, no key twice, her order unmoved, and the cards that changed recorded.
  const violations=[];
  const watch=(v,run)=>{
   const st=v.state;
   const bad=m=>violations.push(`${v.name} run ${v.runs.length}: ${m}`);
   if(!held)return;
   if(run.mode!=='wait')bad(`answered ${run.mode} while the wide slots are held`);
   if(st.cursor!==v.beforeCursor)bad('her cursor moved during the wait');
   if(new Set(st.order).size!==st.order.length)bad('a key twice in her order');
   if(st.order.length!==st.byKey.size||st.order.some(k=>!st.byKey.has(k)))bad('her order and her cards differ');
   if(st.catalog.products.length!==st.order.length)bad('the catalogue App shows lost or doubled a card');
   // A family card's id is one of its options': each product once per card, and on one card only.
   const ids=st.catalog.products.flatMap(p=>[...new Set([p.id,...(p.options||[]).map(o=>o.id)])]);
   if(new Set(ids).size!==ids.length)bad('a product shows twice');
   const gone=new Set(v.beforeOrder.filter(k=>!st.byKey.has(k)));
   for(const k of gone)if(k!==kH)bad(`lost ${k}`);
   for(const k of st.order)if(!v.before.has(k))bad(`a new key ${k} during the wait`);
   if(st.order.filter(k=>k!==kH).join()!==v.beforeOrder.filter(k=>k!==kH).join())bad('her order moved during the wait');
   // A card that changed must be one the changes touch (Q's, S's family, a card listing the hidden product among its
   // related ones); each step checks it, in full, against the fresh read below.
   for(const [k,card] of st.byKey){
    if(card===v.before.get(k))continue;
    if(!v.beforeJson.has(k))v.beforeJson.set(k,JSON.stringify(v.before.get(k)));
    if(JSON.stringify(card)!==v.beforeJson.get(k))v.changed.add(k);
   }
  };
  // After every run, what her merged catalogue shows of the three products (the catalogue App shows, and her labels).
  const snap=v=>{
   const st=v.state,q=st.byKey.get(kQ),o=optionOf(st.byKey.get(kS),S);
   return {H:st.byKey.has(kH)||st.order.includes(kH)||st.catalog.products.some(p=>p.id===H),
    Q:q?[q.price,q.regular_price]:null,S:o?o.available:null,labelS:JSON.stringify(st.labels&&st.labels.products[S])};
  };
  const observe=(v,run)=>{watch(v,run);if(held)run.snap=snap(v);};
  const loops=VIEWERS.map(v=>appSync(v,observe).then(out=>({v,out}),e=>({v,e})));
  const until=async(cond,label,ms=120000)=>{
   const end=Date.now()+ms;
   while(!cond()){if(Date.now()>end)throw Error('timed out: '+label);await sleep(50);}
  };
  await until(()=>VIEWERS.every(v=>v.runs.some(r=>r.phase==='event'&&r.mode==='wait')),'every viewer is told to wait');
  console.log(`2. wide event (store-wide offer + team 2's margin) with both wide slots held: every viewer answered 'wait'`);

  // 3. Three changes during the event, each in its own transaction. A change is delivered when the first wait retry
  //    that starts after its commit shows it, for every viewer; the fresh reads it is checked against are taken after
  //    that run (nothing changes in between).
  const deliveries=[];
  const step=async(name,sqls,hidden)=>{
   for(const [q,a] of sqls)await main.query(q,a);
   const at=performance.now();
   await until(()=>VIEWERS.every(v=>v.runs.some(r=>r.started>=at&&r.snap)),`a run after ${name} for every viewer`);
   const e={};
   for(const v of VIEWERS){
    const c=await fresh(v);
    const pick=id=>c.products.find(p=>p.id===id);
    const card=c.products.find(p=>p.family&&'f:'+p.family.id===kS);
    assert.equal(!!pick(H),!hidden,`${name}: the fresh read ${hidden?'lacks':'has'} the hidden product (${v.name})`);
    const labels=await freshLabels(v);
    const x={Q:pick(Q),S:optionOf(card,S),labelS:labels?labels.products[S]:undefined};
    assert.ok(x.Q&&x.S,`${name}: the fresh read has Q and S (${v.name})`);
    e[v.name]=x;
    const run=v.runs.find(r=>r.started>=at&&r.snap),i=v.runs.indexOf(run);
    const okH=run.snap.H===!hidden,okQ=JSON.stringify(run.snap.Q)===JSON.stringify([x.Q.price,x.Q.regular_price]);
    const okS=run.snap.S===x.S.available;
    // A marketer's availability label of S: a label row another sync of the same moment holds is answered with its
    // saved label and reaches her on the next sync (doc §20.1), so it may take the second wait retry, never more.
    const labelRun=v.supervisor?0:v.runs.slice(i).findIndex(r=>r.snap&&r.snap.labelS===JSON.stringify(x.labelS));
    const labelOk=v.supervisor||(labelRun>=0&&labelRun<=1&&v.runs[i+labelRun].mode==='wait');
    const wantSnap=JSON.stringify({H:!hidden,Q:[x.Q.price,x.Q.regular_price],S:x.S.available,labelS:v.supervisor?undefined:JSON.stringify(x.labelS)});
    const later=v.runs.slice(i).filter(r=>r.snap).map(r=>JSON.stringify({...r.snap,labelS:v.supervisor?undefined:r.snap.labelS}));
    deliveries.push({step:name,v:v.name,okH,okQ,okS,first:okH&&okQ&&okS,labelRun:v.supervisor?null:labelRun+1,labelOk,mode:run.mode,ms:Math.round(run.ended-at),
     want:wantSnap,seen:later,
     waitedPlanned:run.waited,sinceEventMs:Math.round(run.ended-T0),
     waitRunsBefore:v.runs.slice(0,i).filter(r=>r.phase==='event').length});
    // Every card that changed during the wait is the fresh read's card in full, or a lane-only change: changed by the
    // steps, nothing else.
    const want=new Map(c.products.map(p=>[p.family?'f:'+p.family.id:'s:'+p.id,p]));
    const what=[];
    for(const k of v.changed){
     const got=v.state.byKey.get(k),w=want.get(k),old=v.before.get(k);
     const diff=w?Object.keys({...got,...w}).filter(f=>JSON.stringify(got[f])!==JSON.stringify(w[f])):['(not in the fresh read)'];
     // Or a lane-only change (§19.2: the stock lane rides on the wait): only availability moved, as the fresh read has
     // it, and the rest of the card waits for the wide event as it was.
     const laneOnly=w&&JSON.stringify(withoutLanes(got))===JSON.stringify(withoutLanes(old))&&JSON.stringify(lanesOf(got))===JSON.stringify(lanesOf(w));
     if(diff.length&&!laneOnly)violations.push(`${name} · ${v.name}: card ${k} changed during the wait but differs from the fresh read in ${diff.join(', ')}`);
     what.push(`${k} [${diff.length?(laneOnly?'lane only':'DIFFERS'):'= fresh'}] (${Object.keys({...got,...old}).filter(f=>JSON.stringify(got[f])!==JSON.stringify(old[f])).join(', ')})`);
    }
    console.log(`${name} · ${v.name}: ${v.changed.size} card(s) changed during the wait, checked against the fresh read: ${what.join(' ')}`);
   }
   return e;
  };
  const e1=await step('hide+price+stock0',[
   ['update public.products set app_published=false where id=$1',[H]],
   ['update public.products set price=price+3000 where id=$1',[Q]],
   ['update public.stock set qty=0 where product_id=$1',[S]],
  ],true);
  for(const v of VIEWERS){
   assert.equal(e1[v.name].S.available,false,`${v.name}: S is unavailable in the fresh read once out of stock`);
   assert.notEqual(e1[v.name].Q.price,v.before.get(kQ).price,`${v.name}: Q's price moved in the fresh read`);
  }
  const e2=await step('stock back',stockS.map(r=>['update public.stock set qty=$3 where product_id=$1 and warehouse_id=$2',[S,r.warehouse_id,r.qty]]),true);
  for(const v of VIEWERS)assert.equal(e2[v.name].S.available,true,`${v.name}: S is available again in the fresh read`);
  // Shown again, at another price: back with the same answer as any narrow change, at the place it had.
  await step('shown again',[['update public.products set app_published=true,price=price+2000 where id=$1',[H]]],false);
  for(const v of VIEWERS){
   assert.deepEqual(v.state.order,v.beforeOrder,`${v.name}: the product shown again is at its place`);
   assert.ok(v.state.byKey.get(kH).price>v.before.get(kH).price,`${v.name}: at its new price`);
  }
  // The wide event is still waiting: the slots are held, so no viewer has had a page of it.
  for(const v of VIEWERS)assert.ok(v.runs.filter(r=>r.phase==='event').every(r=>r.mode==='wait'),`${v.name}: only wait answers so far`);
  assert.deepEqual(violations,[],'nothing else lost, doubled or changed during the wait');
  for(const d of deliveries){
   assert.ok(d.first,`${d.step} · ${d.v}: delivered by her first wait retry after the change (H ${d.okH}, Q ${d.okQ}, S ${d.okS}); want ${d.want}, her runs from then: ${d.seen.join(' | ')}`);
   assert.ok(d.labelOk,`${d.step} · ${d.v}: S's label by her second wait retry, still waiting (run ${d.labelRun}); want ${d.want}, her runs from then: ${d.seen.join(' | ')}`);
   assert.ok(d.waitedPlanned<drv.WAIT.budget,`${d.step} · ${d.v}: within the wait budget (${d.waitedPlanned} ms planned)`);
  }
  for(const d of deliveries)console.log(`3. ${d.step} · ${d.v}: in her merged catalogue ${d.ms} ms after the commit, on her first run after it `+
   `(a ${d.mode}; ${d.waitRunsBefore} wait run(s) of the event before it; S's label on run ${d.labelRun??'-'}), ${d.waitedPlanned} ms of App's ${drv.WAIT.budget} ms wait budget planned, ${d.sinceEventMs} ms into the event`);

  // 4. The slots free: every viewer converges by a delta, exact.
  for(const s of SLOTS)await X.query(`select pg_advisory_unlock(${s})`);
  held=false;
  const T3=performance.now();
  phase='converge';
  const done=await Promise.all(loops);
  for(const {v,out,e} of done){
   if(e)throw e;
   assert.equal(out.mode,'delta',`${v.name}: the wide event ends in a delta`);
  }
  console.log(`4. every viewer converged ${Math.round(performance.now()-T3)} ms after the slots were freed`);
  await exact('after the wide event');
  phase='after';
  for(const v of VIEWERS){const out=await appSync(v);assert.equal(out.mode,'delta',`${v.name}: the next sync is a delta`);}
  await exact('the sync after');

  // 5. The wait on a later page (doc §28.5): team 2's margin moves again; a member's calls compute pages 0 to 2, then the
  //    wide slots are held, so the others are answered three pages and wait on page 3. Hides and price changes on ready
  //    pages, on the waiting page and past it, and a sold-out option, all reach her at her very next sync, which asks two
  //    pages; the sync that ends the wait asks every page once and is exact.
  phase='later page';
  await main.query('update public.sales_teams set default_margin=default_margin+1 where id=$1',[u('team2')]);
  let token=null,pages=0;
  for(let b=0;b<3;b++){
   const a=await rpc(F,VIEWERS[2],'select catalogue_sync($1,$2)',[VIEWERS[2].state.cursor,token]);
   assert.equal(a.mode,'delta',`page ${b} is computed`);
   token=a.page;pages=Number(token.split('.')[2]);
  }
  assert.ok(pages>=8,`${pages} pages`);
  for(const s of SLOTS)await X.query(`select pg_advisory_lock(${s})`);
  const pair=VIEWERS.slice(0,2);
  for(const v of pair){
   v.asked=[];
   const out=await v.driver.run(v.state,{supervisorSale:false});
   assert.equal(out.mode,'wait');
   assert.deepEqual(v.asked,[0,1,2,3],`${v.name}: three pages, and the fourth waits`);
   v.state=out.state;
  }
  const bucketOf=new Map((await main.query('select id::text,naturecare_private.catalogue_bucket(coalesce(family_id,id),$1) b from public.products',[pages])).rows.map(r=>[r.id,r.b]));
  const free=singles.map(k=>k.slice(2)).filter(id=>id!==H&&id!==Q);
  const picks=[0,1,2,3,pages-2,pages-1].map(b=>{const [hide,price]=free.filter(id=>bucketOf.get(id)===b);assert.ok(hide&&price,`two products on page ${b}`);return {b,hide,price};});
  const next=async(v,what)=>{
   v.asked=[];
   const out=await v.driver.run(v.state,{supervisorSale:false,light:true});
   v.state=out.state;
   assert.equal(out.mode,'wait',`${v.name}: the wide event is still waiting (${what})`);
   return new Map((await fresh(v)).products.map(p=>[p.id,p]));
  };
  for(const p of picks)await main.query('update public.products set price=price+5000 where id=$1',[p.price]);
  for(const v of pair){
   const want=await next(v,'prices');
   for(const {b,price} of picks)assert.equal(v.state.byKey.get('s:'+price).price,want.get(price).price,`${v.name}: the price changed on page ${b} is hers at her next sync`);
   assert.deepEqual(v.asked,[0,3],`${v.name}: the first page afresh, then the page that waits`);
  }
  for(const p of picks)await main.query('update public.products set app_published=false where id=$1',[p.hide]);
  await main.query('update public.stock set qty=0 where product_id=$1',[S]);
  for(const v of pair){
   const want=await next(v,'hides');
   for(const {b,hide,price} of picks){
    assert.equal(v.state.byKey.has('s:'+hide),false,`${v.name}: the product hidden on page ${b} is gone at her next sync`);
    assert.equal(v.state.byKey.get('s:'+price).price,want.get(price).price,`${v.name}: the price changed on page ${b} stays hers`);
   }
   assert.equal(optionOf(v.state.byKey.get(kS),S).available,false,`${v.name}: the sold-out option at her next sync`);
   assert.deepEqual(v.state.labels.products[S],(await freshLabels(v)).products[S],`${v.name}: its availability label at her next sync`);
   // The first page needs the order for the card hidden on it, which waits for a wide slot too: its wait carries it all.
   assert.deepEqual(v.asked,v.asked.length===1?[0]:[0,3],`${v.name}: the first page, then at most the page that waits`);
  }
  for(const s of SLOTS)await X.query(`select pg_advisory_unlock(${s})`);
  for(const v of pair){
   v.asked=[];
   const out=await appSync(v);
   assert.equal(out.mode,'delta');
   const last=v.asked.slice(v.asked.lastIndexOf(0)).filter(p=>typeof p==='number');
   assert.deepEqual([...last].sort((a,b)=>a-b),Array.from({length:pages},(_,i)=>i),`${v.name}: every page once (${last.join(',')})`);
  }
  for(const v of VIEWERS)if(!pair.includes(v))await appSync(v);
  await exact('after a wait on a later page');
  console.log(`5. a wait on page 3 of ${pages}: hides and prices on pages ${picks.map(p=>p.b).join(', ')} and a sold-out option reached ${pair.map(v=>v.name).join(' and ')} at the next sync, in at most two calls; exact after it`);
  for(const v of VIEWERS){
   assert.equal(v.fallbacks,0,`${v.name}: never the old full read`);
   assert.ok(v.complete.length&&v.complete.every(p=>p==='first'),`${v.name}: a complete set only on the first download (${v.complete.join(',')})`);
   assert.ok(v.modes.slice(1).every(m=>m==='delta'||m==='wait'),`${v.name}: only deltas and waits after the first download (${v.modes.join(',')})`);
  }

  // Bytes and RPC calls per viewer and phase.
  const report={skus:SKUS,scale:SCALE,deliveries,viewers:{}};
  console.log('viewer   phase     runs  rpc  waits      bytes       gzip');
  for(const v of VIEWERS){
   report.viewers[v.name]={team:v.team,supervisor:!!v.supervisor,busy_retries:v.busy,phases:v.by};
   for(const [p,x] of Object.entries(v.by))console.log(`${v.name.padEnd(8)} ${p.padEnd(9)} ${String(x.runs).padStart(4)} ${String(x.rpc).padStart(4)} ${String(x.waits).padStart(6)} ${String(x.bytes).padStart(10)} ${String(x.gzip).padStart(10)}`);
  }
  if(process.env.WIDE_NARROW_OUT)fs.writeFileSync(process.env.WIDE_NARROW_OUT,JSON.stringify(report,null,1));
  console.log(`wide event at ${SKUS} SKUs: the three narrow changes reached all ${VIEWERS.length} viewers during the wait; every viewer exact after it; verified on PostgreSQL 17`);
 }finally{
  for(const c of clients)await c.end().catch(()=>{});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
