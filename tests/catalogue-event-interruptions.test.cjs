// The marketer app during a store-wide event that makes its viewers wait, interrupted: the network lost and back (in the
// middle of an answer, and between two), the app left for 5 s, 65 s and 10 minutes, and the app killed and opened again
// from the copy kept on the phone. In each, one change is made while she is cut off: a product hidden, one published for
// the first time, one the team's own margin hides, an option sold out, a limited offer ended by the sale of its last
// piece, a price, the team's margin; once as a new value, once as a value that goes back after she saw the change (what
// she holds, and what the phone kept, is then ahead of the change).
//
// The app is the app's own sync driver, merge, retry chain, connection handling and their wiring in App.tsx and
// Shell.tsx on a virtual clock (tests/support/marketer-app-sim.cjs); the server is the real migration chain on PGlite.
// PGlite has one connection, so «another connection holds every wide slot» is catalogue_wide_slot answering false, as
// its try-lock does then. A marketer of team A and her supervisor (the supervisor app) go through each case together.
//
// In every case, for both:
// - the change is on screen at the first answer asked after the network or the app is back, a wait's included, within
//   RETURN_WITHIN, a hidden product shown again at its right place included (20261222230000_catalogue_wait_cards.sql).
//   One comes with the answer that ends the wait, by design: the margin, a store-wide change for her team;
// - no field of any card, on any screen drawn, takes a value the server had already replaced in what she saw; no card
//   shown twice, and none lost while the server still offered it;
// - from the wait to the answer that ends it, the prices are said to wait for their confirmation, with the time of the
//   last one, whatever failed meanwhile (`unconfirmedAt`, PriceCheckNotice); not after it;
// - never a complete set nor the old full read;
// - the retries go on while the event is pending, stop once it is over, and nothing is asked after that;
// - her catalogue and her availability labels then equal a fresh full read.
//
// EVENT_CASES=<text> runs only the cases whose name contains it; EVENT_SHARD=<k>/<n> every n-th case (CI).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deltaCatalogue}=require('./support/catalogue-delta-fixture.cjs');
const {fullOf}=require('./support/catalogue-sync-client.cjs');
const {createClock,createNetwork,launch}=require('./support/marketer-app-sim.cjs');
const {P,D,id}=require('./support/catalogue-delta-fixture.cjs');
const {flagOpenPrices}=require('../apps/marketer/src/live/storefront/priceGuidance.ts');
const {bootstrap}=require('./database-fixture.cjs');

const O=n=>id(500+n);
/** The longest the first answer may take after a return: the 0-5 s spread of the connection's return, or the 10 s a wait
 *  retry may still have to run, and the calls themselves. */
const RETURN_WITHIN=12_000;
/** How long the event still goes on after the return: at least two retries fall in it (this server's hint is about 1 s). */
const EVENT_GOES_ON=12_000;
const seeded=n=>()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^(n>>>15),1|n);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};

// ---- What she sees, field by field ----

const keyOf=card=>card.family?'f:'+card.family.id:'s:'+card.id;
/** Every field of a card and of its options as `path → value`; an offer's id, its remaining count and the rest apart, as
 *  the lanes move them apart. */
function fieldsOf(card,into=new Map()){
 const one=(at,x)=>{
  for(const [k,v] of Object.entries(x)){
   if(k==='options')continue;
   if(v&&typeof v==='object'&&'remaining' in v&&'id' in v){
    const {remaining,...rest}=v;
    into.set(`${at}.${k}`,JSON.stringify(rest));into.set(`${at}.${k}.${v.id}.remaining`,JSON.stringify(remaining));
   }else into.set(`${at}.${k}`,JSON.stringify(v));
  }
 };
 const key=keyOf(card);
 into.set(key,'shown');
 one(key,card);
 for(const o of card.options||[]){into.set(`${key}/${o.id}`,'shown');one(`${key}/${o.id}`,o);}
 return into;
}
const allFields=(catalog,labels)=>{
 const out=new Map();
 for(const card of catalog.products)fieldsOf(card,out);
 for(const [product,label] of Object.entries(labels?.products??{}))out.set('label '+product,JSON.stringify(label));
 return out;
};

test('catalogue sync | a store-wide event, one change, and the network or the app interrupted',{timeout:3_600_000},async t=>{
 // ---- The server ----
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 // «Every wide slot is held by another connection» for an audience's kind once it took `free` of them.
 await db.exec(`reset role;
  create table naturecare_private.test_wide_hold(kind "char" primary key, free integer not null);
  alter function naturecare_private.catalogue_wide_slot(uuid,"char") rename to catalogue_wide_slot_free;
  create function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
  begin
   if exists(select 1 from naturecare_private.test_wide_hold where kind=p_kind) then
    update naturecare_private.test_wide_hold set free=free-1 where kind=p_kind and free>0;
    if not found then return false; end if;
   end if;
   return naturecare_private.catalogue_wide_slot_free(p_aud,p_kind);
  end $$;`);
 // PGlite has one connection: one request at a time.
 let line=Promise.resolve();
 const alone=work=>{const p=line.then(work);line=p.catch(()=>{});return p;};
 const write=(q,a)=>alone(()=>c.raw(q,a));
 const read=(role,q,a,rpc)=>alone(()=>c.call(role,q,a,rpc));
 const server=role=>(name,args)=>{
  if(name==='marketer_session_check')return Promise.resolve({otp_required:false});
  if(name==='orders')return Promise.resolve([]);
  if(name.endsWith('catalogue_sync'))return read(role,`select ${name}($1,$2)`,[args.p_cursor,args.p_page],name);
  return read(role,`select ${name}()`,[],name);
 };

 // ---- The two phones ----
 const clock=createClock(),net=createNetwork(clock);
 const people=['A1','sup'].map((role,i)=>({role,vault:new Map(),truths:[],seen:new Map(),drawn:null,problems:[],answers:[],waitingAnswer:null,i,launches:0}));
 const labelsOf=async p=>{const {checked_at,...rest}=await read(p.role,'select marketer_availability_catalogue()',[],'marketer_availability_catalogue');return rest;};
 const fresh=async p=>{const catalog=flagOpenPrices(await read(p.role,`select ${fullOf(p.role)}()`,[],fullOf(p.role)));return {catalog,labels:await labelsOf(p)};};
 /** What the server would show each of them from now on. */
 const committed=async(restart=false)=>{
  for(const p of people){
   const now=await fresh(p);
   const fields=allFields(now.catalog,now.labels);
   if(restart){p.truths=[fields];p.seen=new Map();}else p.truths.push(fields);
   p.fresh=now;
  }
 };
 /** One screen drawn: each field moves only forward through what the server showed since the case began. */
 const drawn=p=>(app,catalog,labels)=>{
  if(app!==p.app||!p.truths.length)return;
  if(p.before&&app.log.some(good)){
   // `recomputed`: the one case (below) where the event's own values are back only with a page of it.
   const page=!p.recomputed||p.answers.slice(p.reopened).some(a=>a.mode&&a.mode!=='wait'),wait=new Map();
   for(const [path,at] of p.before){
    if(!page&&p.truths[0].get(path)!==p.truths[1].get(path))wait.set(path,at);
    else p.seen.set(path,Math.max(at,p.seen.get(path)??0));
   }
   p.before=wait.size?wait:null;
  }
  const now=allFields(catalog,labels);
  const keys=catalog.products.map(keyOf);
  if(new Set(keys).size!==keys.length)p.problems.push('a card is shown twice');
  const paths=new Set([...now.keys(),...p.truths.flatMap(x=>[...x.keys()])]);
  for(const path of paths){
   const value=now.get(path),from=p.seen.get(path)??0;
   let at=from;
   while(at<p.truths.length&&p.truths[at].get(path)!==value)at++;
   if(at<p.truths.length){p.seen.set(path,at);continue;}
   const card=path.replace(/[./].*$/,''),lost=value===undefined&&!now.has(card)&&!path.startsWith('label ');
   // A field of a card that is not there: the card's own line says it.
   if(lost&&path!==card)continue;
   if(p.problems.length<40)p.problems.push(`${lost?'lost card':'older or unknown value of'} ${path} at ${clock.now()-p.zero} ms: ${String(value).slice(0,90)}; the server's since then: `
    +p.truths.slice(from).map(x=>String(x.get(path)).slice(0,90)).join(' | '));
  }
 };
 const open=p=>{
  p.launches++;
  p.app=launch({user:'user-'+p.role,supervisor:p.role==='sup',clock,net,vault:p.vault,server:server(p.role),random:seeded(1000*p.launches+p.i),
   watch:{shown:(app,catalog,labels)=>drawn(p)(app,catalog,labels),
    answered:(app,name,args,answer)=>{
     if(!name.endsWith('catalogue_sync'))return;
     p.answers.push({at:clock.now(),page:args.p_page,mode:answer?.mode,complete:!!answer?.complete});
     if(app===p.app&&p.waitingAnswer){const go=p.waitingAnswer;p.waitingAnswer=null;go();}
    }}});
  return p.app;
 };
 const every=(cond,ms,what)=>clock.until(()=>people.every(cond),ms).then(ok=>assert.ok(ok,`within ${ms} ms: ${what} (${people.filter(p=>!cond(p)).map(p=>`${p.role}: ${tail(p)}`).join('; ')})`));
 const tail=p=>p.app.log.slice(-6).map(r=>`${r.started-p.zero}-${r.ended?r.ended-p.zero:'…'} ${r.mode??r.error?.message??'running'}`).join(', ');
 const good=r=>r.ended!==undefined&&!r.error;
 const settled=p=>!p.app.waiting()&&p.app.log.length>0&&good(p.app.log.at(-1))&&p.app.log.at(-1).mode!=='wait';
 const asked=(p,since)=>p.app.log.find(r=>r.started>=since&&good(r));
 const exact=async label=>{
  for(const p of people){
   const now=await fresh(p),{checked_at,...labels}=p.app.held().labels;
   assert.deepEqual(p.app.catalogue(),now.catalog,`${label} · ${p.role}: her catalogue equals a fresh full read`);
   assert.deepEqual(labels,now.labels,`${label} · ${p.role}: her labels equal a fresh read`);
  }
 };

 // ---- The changes ----
 const sold=c.options[1],soldKey='f:'+P(30);
 const left=async()=>Number((await write('select total_limit-naturecare_private.offer_used(id) n from product_offers where id=$1',[O(1)]))[0].n);
 const margin=n=>write('update sales_teams set default_margin=$2 where id=$1',[c.teams.A,n]);
 const price=async n=>write('update products set price=$2 where id=$1',[P(6),n]);
 const prices={is:Number((await write('select price from products where id=$1',[P(6)]))[0].price)};
 let sale=0;
 const blocked=P(9),unseen=P(8);
 await write('update products set app_published=false where id=$1',[unseen]);
 await write('delete from team_product_margins where team_id=$1 and product_id=$2',[c.teams.A,blocked]);
 const changes=[
  {name:'a product hidden',make:()=>write('update products set app_published=false where id=$1',[P(20)]),undo:()=>write('update products set app_published=true where id=$1',[P(20)]),paths:['s:'+P(20)]},
  // Not on sale when the event starts: neither her copy at the cursor nor her screen ever had its card.
  {name:'a product published',first:true,make:()=>write('update products set app_published=true where id=$1',[unseen]),undo:()=>write('update products set app_published=false where id=$1',[unseen]),paths:['s:'+unseen]},
  // Hidden and shown again by a price rule of her team: the change log names it as a price, not as a new content.
  {name:"a product the team's own margin hides",make:()=>write('insert into team_product_margins(team_id,product_id,margin,pin_blocked) values($1,$2,10,true)',[c.teams.A,blocked]),
   undo:()=>write('delete from team_product_margins where team_id=$1 and product_id=$2',[c.teams.A,blocked]),paths:['s:'+blocked]},
  {name:'an option sold out',make:()=>write('update stock set qty=0 where product_id=$1',[sold]),undo:()=>write('update stock set qty=40 where product_id=$1',[sold]),paths:[`${soldKey}/${sold}.available`,'label '+sold]},
  {name:'a limited offer sold to its last piece',make:async()=>{
    const n=await left(),order=D(800+ ++sale);assert.ok(n>0);
    await write(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total) values($1,'Client '||$2,'09330001'||lpad($2,2,'0'),'new',0,0,0)`,[order,String(sale)]);
    await write(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer) values($1,$2,$3,1,1,0,jsonb_build_object('id',$4::text,'role','discounted'))`,[order,P(1),n,O(1)]);
   },undo:()=>write("update orders set status='cancelled' where id=$1",[D(800+sale)]),paths:[`s:${P(1)}.offer`,`s:${P(1)}.price`]},
  {name:'a price changed',make:()=>price(prices.is+37),undo:()=>price(prices.is),paths:[`s:${P(6)}.price`]},
  {name:"the team's margin changed",wide:true,make:()=>margin(13),undo:()=>margin(10),paths:[`s:${P(6)}.price`]},
 ];

 // ---- The interruptions: `cut` starts one, `mend` ends it; the change is made in between ----
 /** The moment the server has answered a call of each of them and the answer is on its way (`mid`), or no call is out. */
 const moment=async mid=>{
  if(!mid)return every(p=>net.out.size===0&&p.app.waiting(),30_000,'a moment between two answers');
  let n=0;
  for(const p of people)p.waitingAnswer=()=>n++;
  const ok=await clock.until(()=>n>0,30_000);
  for(const p of people)p.waitingAnswer=null;
  assert.ok(ok,'an answer under way');
 };
 const away=(ms,mid)=>({mid,cut:()=>people.forEach(p=>p.app.leave()),wait:ms,mend:()=>people.forEach(p=>p.app.back())});
 const interruptions=[
  {name:'the network lost in the middle of an answer',mid:true,cut:()=>net.lose(),wait:8_000,mend:()=>net.back()},
  {name:'the network lost between two answers',mid:false,cut:()=>net.lose(),wait:20_000,mend:()=>net.back()},
  // Longer than a wait's whole budget: the tries that failed without a network must leave the return one of its own.
  {name:'the network lost for 5 minutes',mid:false,cut:()=>net.lose(),wait:300_000,mend:()=>net.back()},
  {name:'away 5 s',...away(5_000,true)},
  {name:'away 65 s',...away(65_000,true)},
  {name:'away 10 minutes',...away(600_000,false)},
  // Opened again, she first sees the copy kept on the phone, which is hers at the cursor while an event waits (workspaceSync.ts
  // copyAtCursor). Until an answer changes the screen the fields may start again from the case's first state; from then
  // on, nothing older than what she had seen before the kill (drawn, `before`). A hide, a price, stock or a sold-out offer
  // is in her first answer (`late`), and so are the store-wide event's own prices of the pages that were ready. In one case
  // those are computed again (`recomputed`, below): until one is ready the kept copy's stay, said to wait for their
  // confirmation (`unconfirmedAt`).
  {name:'killed and opened again',kill:true,mid:true,cut:()=>people.forEach(p=>p.app.kill()),wait:30_000,mend:()=>people.forEach(p=>{p.before=p.seen;p.seen=new Map();p.reopened=p.answers.length;open(p);})},
  // A loss the phone does not report: one wait retry's answer lost, the network still up. The retries go on.
  {name:'one answer lost, unreported',mid:true,cut:()=>net.drop(),wait:0,mend:()=>{}},
 ];

 // ---- The first download, the only complete set ----
 for(const p of people){p.zero=clock.now();open(p);}
 await every(p=>settled(p)&&!!p.vault.get('workspace.user-'+p.role),60_000,'the first download');
 await exact('the first download');
 for(const p of people){assert.deepEqual(p.app.unknown,[]);assert.ok(p.answers.some(a=>a.complete));p.answers=[];}

 let number=0;
 for(const [i,cut] of interruptions.entries())for(const [j,change] of changes.entries())for(const back of [false,true]){
  const name=`${cut.name}: ${change.name}${back?', then back as it was':''}`;
  // The wait is on the first page, or on the second once the first was computed.
  const place=(i+j+back)%2;
  // The one case where the event's own values are back only with a page of it (drawn, `before`): she had seen its first page,
  // the app was killed, and a product published meanwhile makes that page be computed again, with every slot held. Only
  // that product, only the values the event itself changed, and only until a page comes; every other case is strict.
  const recomputed=cut.kill&&change.first&&!back&&place===1;
  const [shard,shards]=(process.env.EVENT_SHARD||'1/1').split('/').map(Number);
  if((number++)%shards!==shard-1)continue;
  if(process.env.EVENT_CASES&&!name.includes(process.env.EVENT_CASES))continue;
  const real=Date.now();
  await t.test(name,async()=>{
   // A minute of quiet first, so no case inherits another's timers.
   await clock.advance(60_000);
   await committed(true);
   for(const p of people){p.zero=clock.now();p.problems=[];p.answers=[];p.before=null;p.app.log.length=0;p.app.fallbacks=0;}
   const wide=change.wide;
   // The event: a store-wide offer, every wide slot held (from the first page, or once one page was computed).
   const started=clock.now();
   await write('insert into naturecare_private.test_wide_hold values($1,$3),($2,$3) on conflict(kind) do update set free=excluded.free',['m','s',place]);
   await write(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
    values($1,'Store-wide event','discount','all','percent',4,99,true,now(),array['customer','personal'])`,[D(990)]);
   await committed();
   people.forEach(p=>p.app.notify());
   await every(p=>p.app.waiting()&&p.app.log.at(-1)?.mode==='wait',30_000,'both are told to wait');
   if(back){
    await change.make();await committed();
    // She sees it by a notification's sync, which also keeps it on the phone.
    people.forEach(p=>p.app.notify());
    await clock.advance(8_000);
   }
   await moment(cut.mid);
   cut.cut();
   await (back?change.undo():change.make());
   await committed();
   if(cut.wait)await clock.advance(cut.wait);
   const mended=clock.now();
   for(const p of people)p.recomputed=recomputed;
   cut.mend();
   // The first answer asked after the return.
   const showing=p=>{
    const catalog=p.app.catalogue();
    const now=catalog?allFields(catalog,p.app.held()?.labels):new Map(),want=p.truths.at(-1);
    return change.paths.filter(path=>now.get(path)!==want.get(path)).map(path=>`${path} is ${String(now.get(path)).slice(0,80)}, the server says ${String(want.get(path)).slice(0,80)}`);
   };
   // A product back on her screen is between the same neighbours as in a full read, of those she holds.
   const placed=(p,path)=>{
    const key=path.split('/')[0],mine=p.app.catalogue().products.map(keyOf),held=new Set(mine),real=p.fresh.catalog.products.map(keyOf).filter(k=>held.has(k));
    const at=mine.indexOf(key);
    if(at<0||mine[at-1]===real[real.indexOf(key)-1])return [];
    return [`${key} comes after ${mine[at-1]}, the server's order has it after ${real[real.indexOf(key)-1]}`];
   };
   for(const p of people)p.late=undefined;
   // Looked at when it lands, before anything later can cover it.
   await clock.until(()=>people.map(p=>{
    if(p.late===undefined&&asked(p,mended)){const wrong=wide?[]:[...showing(p),...change.paths.flatMap(path=>path.includes('/')||path.startsWith('label')||path.includes('.')?[]:placed(p,path))];p.late=wrong.length?`her first answer after the return (${tail(p)}) does not show it: ${wrong.join('; ')}`:null;}
    return p.late!==undefined;
   }).every(Boolean),RETURN_WITHIN);
   for(const p of people)if(p.late===undefined)p.late=`no answer within ${RETURN_WITHIN} ms of the return (${tail(p)}; ${p.app.waiting()?'waiting':'no retry planned'}, ${p.app.offline()?'shown offline':'shown online'})`;
   // The event goes on: the retries too, no faster than their floor.
   const from=clock.now();
   await clock.advance(EVENT_GOES_ON);
   for(const p of people){
    const runs=p.app.log.filter(r=>r.started>=from);
    p.chain=runs.length<2?`${runs.length} retries in ${EVENT_GOES_ON} ms of the event (${tail(p)})`:runs.length>EVENT_GOES_ON/700?`too many retries: ${runs.length} in ${EVENT_GOES_ON} ms`:null;
   }
   for(const p of people)if(!(p.app.state.unconfirmedAt<=started))p.problems.push(`the prices are said confirmed ${p.app.state.unconfirmedAt===undefined?'':(p.app.state.unconfirmedAt-started)+' ms after the event began '}while it waits`);
   // It ends.
   await write('delete from naturecare_private.test_wide_hold');
   const over=await clock.until(()=>people.every(settled),30_000);
   const late=over?[]:people.filter(p=>!settled(p)).map(p=>({p,runs:tail(p)}));
   const stuck=[];
   for(const {p,runs} of late){
    const next=await clock.until(()=>settled(p),1_800_000);
    stuck.push(`${p.role}: not converged 30 s after the event (${runs}); ${next?`her next sync came ${Math.round((clock.now()-mended)/1000)} s after the return`:'nor 30 minutes later'}`);
   }
   const quietFrom=clock.now();
   await clock.advance(90_000);
   for(const p of people){
    // At most the 15-minute safety check falls in it.
    const runs=p.app.log.filter(r=>r.started>quietFrom);
    if(!stuck.length&&runs.length>1)p.problems.push(`${runs.length} syncs in 90 s after the event`);
   }
   const found=[...stuck];
   for(const p of people){
    if(p.late)found.push(`${p.role}: ${p.late}`);
    if(p.chain)found.push(`${p.role}: ${p.chain}`);
    found.push(...p.problems.map(x=>`${p.role}: ${x}`));
    if(!stuck.length&&p.app.state.unconfirmedAt!==undefined)found.push(`${p.role}: the prices still said to wait for a confirmation`);
    if(p.answers.some(a=>a.complete))found.push(`${p.role}: a complete set was sent`);
    if(p.app.fallbacks)found.push(`${p.role}: the old full read was asked`);
    if(p.app.unknown.length)found.push(`${p.role}: ${p.app.unknown[0].message}`);
   }
   if(!stuck.length)await exact(name).catch(e=>found.push(String(e.message).split('\n')[0]));
   // Back to the start for the next case.
   await write('delete from product_offers where id=$1',[D(990)]);
   if(!back)await change.undo();
   people.forEach(p=>{p.truths=[];p.app.notify();});
   await clock.advance(20_000);
   const ready=people.every(settled);
   if(!ready){people.forEach(p=>{p.app.kill();open(p);});await clock.until(()=>people.every(settled),60_000);}
   if(process.env.EVENT_TIMES)console.log(`${Date.now()-real} ms · ${name}: ${people.map(p=>`${p.role} ${p.answers.length} calls, waited on page ${[...new Set(p.answers.filter(a=>a.mode==='wait').map(a=>/^p1\.(\d+)/.exec(a.page??'')?.[1]??0))].join(' and ')}`).join(', ')}`);
   assert.ok(!found.length,`${found.length} defect(s):\n${found.slice(0,12).join('\n')}`);
  });
 }
 await exact('at the end');
});
