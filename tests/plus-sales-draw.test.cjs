// Real sale, award, inbox, wallet and fulfilment RPCs on the complete migration chain.
// Only the clock boundaries are moved by the fixture. No payment or push providers.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {company,id} = require('./goals-fixture.cjs');

test('Plus sales draw on the shared seller and supervisor backend',async t=>{
  // CI uses PGlite. For the race case, supply PG_TEST_URL pointing only at
  // a fresh, disposable PostgreSQL 17 test cluster, then run
  // node --test tests/plus-sales-draw.test.cjs
  const url=process.env.PG_TEST_URL;
  let database;
  if(url){
    const client=new (require('pg').Client)({connectionString:url});
    await client.connect();
    t.after(()=>client.end());
    const populated=await client.query("select count(*)::int n from pg_tables where schemaname='public'");
    assert.equal(populated.rows[0].n,0,'refuse any nonempty test database');
    database={exec:sql=>client.query(sql),query:(sql,args)=>client.query(sql,args)};
  }
  const c=await company('draw',database,{availability:true});
  if(!database)t.after(()=>c.db.close());
  await c.marketer('Mira',id(10001),id(10002),'ميرا أحمد عباس','0900000109',c.teams.A,'sup');
  const {call,raw,count,who}=c;
  let seq=20000;
  const key=()=>id(seq++),when=h=>new Date(Date.now()+h*3600000).toISOString();
  const actor=(role='Mira',action='view',campaign=null,data={})=>call(role,'select marketer_plus_draw($1,$2,$3)',[action,campaign,JSON.stringify(data)]);
  const admin=(action='view',campaign=null,data={})=>call('admin','select admin_plus_draw($1,$2,$3)',[action,campaign,JSON.stringify(data)]);
  const config=(prize,extras={})=>({name:'جوائز البيع',start:when(0),end:when(1),close:when(2),draw:when(3),show:when(4),rule:'order',min:100,repeat:'none',double:false,doubleProduct:'',reminder:true,prizes:[{type:'cash',name:'رصيد مالي',amount:125,count:1,cost:125,grand:true,image:'',...prize}],...extras});
  const begin=async (prize={},extras={})=>{
    const data={request:key(),cfg:config(prize,extras)};
    if(data.cfg.double)data.cfg.doubleStart=data.cfg.start;
    const saved=await admin('create',null,data);
    assert.equal((await admin('create',null,data)).id,saved.id);
    assert.equal((await admin('publish',saved.id)).phase,'open');
    return saved.id;
  };
  const freeze=campaign=>raw(`update naturecare_private.plus_draws set
    ends_at=statement_timestamp(),closes_at=statement_timestamp(),draws_at=statement_timestamp() where id=$1`,[campaign]);
  const show=async campaign=>{
    await raw("update naturecare_private.plus_draws set shows_at=clock_timestamp() where id=$1",[campaign]);
    return actor('Mira','view',campaign);
  };
  const tick=()=>raw('select naturecare_private.plus_draw_tick()');
  const buyer={name:'مستلمة الجائزة',phone:'0933111111',address:'المزة شارع الاختبار'};
  await raw('insert into public.subscription_owners(user_id) values($1)',[who('admin').uid]);
  const sellSup=async()=>{
    const items=JSON.stringify([{product_id:id(1),qty:1,profit:2}]);
    const q=await call('sup','select supervisor_quote_sale($1,$2,$3)',[c.province,c.area,items]);
    const order=await call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',
      [key(),q.revision,c.province,c.area,JSON.stringify(buyer),items]);
    await c.deliver(order);
  };
  const notices=async(role,campaign)=>(await call(role,'select marketer_activity()')).notices.filter(n=>n.plus_campaign===campaign);
  const close=async d=>{await freeze(d);return show(d)};
  await t.test('permissions, private tables, configuration validation and no implicit launch',async()=>{
    for(const role of ['cap1','manager','admin','deputy'])await assert.rejects(actor(role),{code:'42501'});
    for(const role of ['Mira','sup','cap1'])await assert.rejects(call(role,'select admin_plus_draw()'),{code:'42501'});
    await assert.rejects(call('Mira','select * from naturecare_private.plus_draw_winners'),{code:'42501'});
    await assert.rejects(call('Mira','select naturecare_private.plus_draw_tick()'),{code:'42501'});
    const empty=await actor();
    assert.deepEqual([empty.id,empty.phase,empty.active,empty.cfg,empty.tickets,empty.result,empty.rounds],
      [null,null,false,null,[],[],[]]);
    assert.deepEqual([empty.waiting,empty.count,empty.played,empty.watchAt],[0,0,false,0]);
    assert.deepEqual([empty.activities.month,empty.activities.wheel],[null,null]);
    assert.ok(Number.isFinite(Date.parse(empty.now)));
    assert.deepEqual((await admin()).rounds,[]);
    const rows=await raw(`select p.proname, n.nspname,
      has_function_privilege('anon',p.oid,'execute') anon_allowed,
      has_function_privilege('authenticated',p.oid,'execute') signed_in
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where (n.nspname='public' and p.proname in ('admin_plus_draw','marketer_plus_draw'))
        or (n.nspname='naturecare_private' and p.proname like 'plus_draw_%')`);
    assert.equal(rows.filter(row=>row.nspname==='public').length,2);
    for(const row of rows){
      assert.equal(row.anon_allowed,false,row.proname);
      assert.equal(row.signed_in,row.nspname==='public',row.proname);
    }
    for(const cfg of [config({count:2}),config({type:'points',amount:3.5}),config({},{min:0}),
      config({},{show:when(1)}),config({type:'product',productId:key()}),config({image:'javascript:evil()'})]){
      await assert.rejects(admin('create',null,{request:key(),cfg}));
    }
    const request=key();
    const draft=await admin('create',null,{request,cfg:config()});
    assert.equal(draft.phase,'draft');
    await raw("update auth.sessions set aal='aal1' where user_id=$1",[who('admin').uid]);
    try { await assert.rejects(admin('publish',draft.id),{code:'PT403'}); }
    finally { await raw("update auth.sessions set aal='aal2' where user_id=$1",[who('admin').uid]); }
    await assert.rejects(admin('create',null,{request,cfg:config({amount:1})}));
    assert.equal((await actor()).id,null);
    await assert.rejects(actor('Mira','view',draft.id));
    await tick();
    assert.equal((await notices('Mira',draft.id)).length,0);
  });
  await t.test('manual deposit, multiplier, returns, frozen result, replay, deduplicated notices and cash',async()=>{
    const d=await begin({},{double:true,doubleProduct:id(1),doubleName:'Rose',doubleEnd:when(.5)});
    await tick();await tick();
    for(const role of ['Mira','sup']){
      const rows=await notices(role,d);
      assert.equal(rows.filter(n=>n.plus_activity==='draw'&&n.title.includes('انطلقت')).length,1);
    }
    const overlapping=await admin('create',null,{request:key(),cfg:config()});
    await assert.rejects(admin('publish',overlapping.id),/تتداخل/);
    const old=await c.sell('Mira',key());
    let page=await actor();
    assert.deepEqual([page.waiting,page.count,page.eligibleSales,page.weightedSales],[2,0,100,200]);
    assert.equal(page.cfg.prizes[0].cost,undefined);
    assert.equal((await actor('sup')).waiting,0);
    const uid=page.tickets[0].uid;
    await assert.rejects(actor('sup','deposit',d,{uid}));
    await admin('pause',d);assert.equal((await actor()).active,false);
    await assert.rejects(actor('Mira','deposit',d,{uid}));
    await admin('resume',d);await tick();
    assert.equal((await notices('Mira',d)).filter(n=>n.title.includes('انطلقت')).length,1);
    for(let i=0;i<2;i++)assert.equal((await actor('Mira','deposit',d,{uid})).count,1);
    await c.giveBack(old);
    page=await actor();
    assert.deepEqual([page.excluded,page.waiting,page.count],[2,0,0]);
    await c.sell('Mira',key());
    for(let i=0;i<2;i++)assert.equal((await actor('Mira','deposit',d,{all:true})).count,2);
    await freeze(d);
    page=await actor();
    assert.equal(page.phase,'held');assert.deepEqual(page.result,[]);
    assert.deepEqual((await admin('view',d)).result,[]);
    await assert.rejects(actor('Mira','claim',d));
    page=await show(d);
    assert.equal(page.result.length,1);
    assert.equal(page.result[0].fullName,'ميرا أحمد عباس');
    assert.equal(page.result[0].mine,true);
    await tick();
    assert.equal((await notices('Mira',d)).filter(n=>n.title.includes('فوزك')).length,1);
    assert.equal((await notices('sup',d)).filter(n=>n.title.includes('فوزك')).length,0);
    assert.equal((await actor('sup','view',d)).result[0].uid,undefined);
    assert.equal((await actor('Mira','replay',d,{watchAt:1,played:true})).played,true);
    assert.equal((await actor('Mira','replay',d,{watchAt:0,played:false})).watchAt,1);
    await assert.rejects(actor('sup','claim',d),{code:'42501'});
    const before=await c.balance('Mira');
    const first=(await actor('Mira','claim',d)).result[0];
    assert.deepEqual((await actor('Mira','claim',d)).result[0],first);
    assert.deepEqual([first.receipt.before,first.receipt.after],[before,before+125]);
    assert.equal(await c.balance('Mira'),before+125);
    assert.equal((await actor('sup','view',d)).result[0].receipt,undefined);
    assert.equal((await admin('view',d)).events.filter(e=>e.action==='deposit').length,3);
  });
  await t.test('a saved batch cannot include later coupons, even after a second device opens the draw',async()=>{
    const d=await begin({},{rule:'sum',min:50});
    await c.sell('Mira',key());
    const page=await actor();
    const batch={all:true,uids:page.tickets.map(t=>t.uid)};
    assert.equal(batch.uids.length,2);
    await c.sell('Mira',key());
    const deposited=await actor('Mira','deposit',d,batch);
    assert.deepEqual([deposited.count,deposited.waiting],[2,2]);
    await actor('Mira','view',d); // Reopen before replaying a lost response.
    const again=await actor('Mira','deposit',d,batch);
    assert.deepEqual(again.tickets,deposited.tickets);
    assert.equal((await admin('view',d)).events.filter(e=>e.action==='deposit').length,2);
    const another=again.tickets.find(t=>!t.deposited).uid;
    for(const uids of [[],null,'*',[another,another],[another,key()],[another,null]])
      await assert.rejects(actor('Mira','deposit',d,{all:true,uids}));
    await assert.rejects(actor('sup','deposit',d,batch));
    await assert.rejects(actor('Mira','deposit',d,{uid:another,uids:batch.uids}));
    assert.equal((await actor()).count,2,'invalid batches roll back completely');
    assert.equal((await actor('Mira','deposit',d,{all:true})).count,4);
    await c.sell('Mira',key());
    const old=await actor('Mira','deposit',d,{all:true});
    assert.deepEqual([old.count,old.waiting],[4,2],'legacy retry must not consume a new ticket');
    await actor('Mira','view',d);
    assert.equal((await actor('Mira','deposit',d,{all:true})).count,6);
    await close(d);
    assert.equal((await actor('Mira','deposit',d,batch)).count,6);
  });
  await t.test('aggregate thresholds, personal supervisor sales, one prize per person and point credits',async()=>{
    const d=await begin({type:'points',name:'نقاط',count:3,grand:false,amount:37},{rule:'sum',min:75});
    await c.sell('Mira',key());
    await c.sell('Mira',key());
    await sellSup();
    for(const [role,n] of [['sup',1],['Mira',2]]){
      const page=await actor(role,'deposit',d,{all:true});
      assert.equal(page.count,n);
      assert.equal(page.tickets[0].id,null);
    }
    await freeze(d);
    await raw("update naturecare_private.plus_draws set shows_at=clock_timestamp() where id=$1",[d]);
    await assert.rejects(actor('Mira','claim',d));
    assert.equal(await count('select count(*) n from naturecare_private.plus_draw_winners where campaign_id=$1',[d]),0);
    await tick();
    const winners=(await actor('Mira','view',d)).result;
    assert.equal(winners.length,2);
    assert.deepEqual(winners.map(w=>w.fullName).sort(),['هدى المشرفة','ميرا أحمد عباس'].sort());
    for(const role of ['Mira','sup']){
      const claim=async()=>(await actor(role,'claim',d)).result.find(w=>w.mine);
      const award=await claim();assert.deepEqual(await claim(),award);
      assert.equal(award.receipt.after-award.receipt.before,37);
      assert.equal(award.receipt.type,'points');
    }
  });
  await t.test('private gift address and ordered, repeat-safe fulfilment',async()=>{
    const d=await begin({type:'gift',name:'هدية عينية'});
    await c.sell('Mira',key());
    await actor('Mira','deposit',d,{all:true});await close(d);
    await assert.rejects(actor('Mira','claim',d,{}));
    const {uid}= (await actor('Mira','claim',d,buyer)).result[0];
    await assert.rejects(actor('Mira','claim',d,{...buyer,phone:'0933111119'}),{code:'22023'});
    assert.deepEqual((await admin('view',d)).result[0].address,buyer);
    assert.equal((await actor('sup','view',d)).result[0].address,undefined);
    await assert.rejects(admin('deliver',d,{uid}));
    assert.equal((await admin('ship',d,{uid})).result[0].stage,'shipped');
    assert.equal((await admin('deliver',d,{uid})).result[0].stage,'delivered');
    assert.equal((await actor('Mira','claim',d,buyer)).result[0].stage,'delivered');
  });
  await t.test('draw voucher applies to paid units and free delivery only in personal checkout',async()=>{
    await raw('update commerce_settings set personal_orders_enabled=true where id');
    const d=await begin({type:'voucher',name:'قسيمة',amount:250});
    await c.sell('Mira',key());await actor('Mira','deposit',d,{all:true});await close(d);
    const {uid}= (await actor('Mira','claim',d)).result[0];
    assert.equal((await actor('Mira','claim',d)).result[0].uid,uid);
    const packet=JSON.stringify([{product_id:id(1),qty:2},{product_id:id(4),qty:1},{reward_voucher:uid}]);
    const quote=()=>call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,packet]);
    const q=await quote();
    assert.equal(Number(q.discount),250);
    assert.equal(Number(q.delivery_discount),7);
    assert.equal(Number(q.total),25);
    const before=await c.balance('Mira');
    const order=await call('Mira','select personal_order_submit($1,$2,$3,$4,$5,$6)',[key(),q.revision,c.teams.A,c.area,JSON.stringify(buyer),packet]);
    assert.equal(await c.balance('Mira'),before-25);
    await assert.rejects(quote());
    await c.deliver(order);
    const ctx=await call('admin','select personal_return_context($1)',[order]);
    const result=await call('admin','select personal_return_submit($1,$2,$3,$4,$5,$6)',[key(),order,ctx.revision,
      JSON.stringify(ctx.items.map(i=>({item_id:i.item_id,qty:i.qty}))),'مرتجع المنتجات',true]);
    assert.equal(Number(result.amount),25);
    assert.equal(await c.balance('Mira'),before);
  });
  await t.test('closing rechecks a return even if the participant never opens the app again',async()=>{
    const d=await begin();
    const sale=await c.sell('Mira',key());
    assert.equal((await actor('Mira','deposit',d,{all:true})).count,1);
    await c.giveBack(sale);
    const shown=await close(d);
    assert.equal(shown.excluded,1);assert.deepEqual(shown.result,[]);
    assert.equal(shown.active,false);
    await assert.rejects(actor('Mira','deposit',d,{all:true}));
  });
  await t.test('independent product award uses the standard free product claim',async()=>{
    const d=await begin({type:'product',name:'زيت',productId:id(4)});
    await sellSup();await actor('sup','deposit',d,{all:true});await close(d);
    const {uid}= (await actor('sup','claim',d)).result[0];
    const v=(await call('sup','select marketer_reward_vouchers()')).find(x=>x.id===uid);
    assert.equal(v.kind,'product_delivery');assert.equal(v.terms.product_id,id(4));
    assert.equal(v.terms.units,1);
    const claim=()=>call('sup','select marketer_reward_product_claim($1,$2)',[uid,{...buyer,province_id:c.province,area_id:c.area}]);
    const accepted=await claim();
    assert.deepEqual(accepted,await claim());
    const request={...buyer,province_id:c.province,area_id:c.area,claim_turn:v.claim_turn};
    assert.equal(v.claim_turn,uid);
    for(const changed of [{name:'مستلمة أخرى'},{phone:'0933111114'},{address:'عنوان مختلف'},
      {area_id:key()},{province_id:key()},{note:'ملاحظة'},{claim_turn:key()}])
      await assert.rejects(call('sup','select marketer_reward_product_claim($1,$2)',[uid,{...request,...changed}]),{code:'22023'});
    await call('admin',"select club_reward_action($1,$2,'returned',null,'أعيد المنتج')",[accepted.claim_id,accepted.revision]);
    await assert.rejects(call('sup','select marketer_reward_product_claim($1,$2)',[uid,request]),{code:'22023'});
    const fresh=(await call('sup','select marketer_reward_vouchers()')).find(x=>x.id===uid);
    assert.notEqual(fresh.claim_turn,v.claim_turn);
    const renewed=await call('sup','select marketer_reward_product_claim($1,$2)',[uid,{...request,claim_turn:fresh.claim_turn}]);
    assert.notEqual(renewed.claim_id,accepted.claim_id);
    await assert.rejects(call('sup','select marketer_reward_product_claim($1,$2)',[uid,request]),{code:'22023'});
    assert.equal(await count('select count(*) n from stock_reservations where club_claim_id in ($1,$2)',[accepted.claim_id,renewed.claim_id]),1);
  });

  await t.test('activity starts, independent shortcuts and non-mutating monthly preview',async()=>{
    const month=await call('admin','select admin_monthly_activity_save($1,2)',[JSON.stringify({
      operation:key(),title:'نشاط الشهر',description:'',starts_at:when(-1),ends_at:when(24),claim_until:when(48),
      reward_label:'جائزة الشهر',reward_kind:'cash',reward_value:40,reward_days:30,capacity:3,
      steps:[{title:'طلب واحد',metric:'orders',target:1}]})]);
    const wheel=await call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({
      operation:key(),title:'قرص العناية',starts_at:when(-1),ends_at:when(24),condition:'orders',threshold:1,spins_per_member:1,
      prizes:[{kind:'points',value:30,label:'ثلاثون نقطة',quantity:1,points_days:13,unit_cost:10}]})]);
    assert.equal((await actor()).activities.month,null);
    await call('admin',"select admin_monthly_activity_set_state($1,'active')",[month]);
    await call('admin',"select admin_reward_wheel_set_state($1,'active')",[wheel]);
    const summary=(await actor()).activities;
    assert.deepEqual([summary.month,summary.wheel,summary.monthDone,summary.monthTotal],[month,wheel,0,1]);
    assert.equal(await count('select count(*) n from naturecare_private.monthly_activity_members'),0);
    assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_grants'),0);
    await admin('visibility',month,{activity:'month',visible:false});
    assert.equal((await actor()).activities.month,null);
    assert.equal((await actor()).activities.wheel,wheel);
    assert.equal((await admin()).activities.monthVisible,false);
    await tick();
    assert.equal((await notices('Mira',month)).length,0);
    await admin('visibility',month,{activity:'month',visible:true});
    await tick();
    for(const campaign of [month,wheel]){
      for(const role of ['Mira','sup'])assert.equal((await notices(role,campaign)).length,1);
    }
    await call('Mira',"select marketer_monthly_activity_prizes('start',$1,null)",[month]);
    await c.sell('Mira',key());
    assert.equal((await actor()).activities.monthDone,1);
    assert.equal((await actor('sup')).activities.monthDone,0);
    await admin('visibility',wheel,{activity:'wheel',visible:false});
    assert.equal((await actor('sup')).activities.wheel,null);
    await admin('visibility',wheel,{activity:'wheel',visible:true});
    await tick();
    assert.equal((await notices('Mira',wheel)).length,1);
  });
  if(url)await t.test('independent device deposits, result reveal, claim and resume concurrent races',async()=>{
    const d=await begin({},{rule:'sum',min:50});
    await c.sell('Mira',key(),3);
    const clients=Array.from({length:5},()=>new (require('pg').Client)({connectionString:url}));
    const {claims}=require('./database-fixture.cjs');
    try{
      const {email,uid}=who('Mira');
      await Promise.all(clients.map(async a=>{
        await a.connect();await a.query('set role authenticated');
        await a.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid)]);
      }));
      const base=(client,action,data={})=>client.query('select marketer_plus_draw($1,$2,$3) result',[action,d,JSON.stringify(data)]).then(x=>x.rows[0].result);
      const snapshot={all:true,uids:(await actor()).tickets.map(t=>t.uid)};
      const deposits=await Promise.all(clients.map(a=>base(a,'deposit',snapshot)));
      assert.ok(deposits.every(x=>x.count===6));
      const events=await admin('view',d);assert.equal(events.events.filter(e=>e.action==='deposit').length,6);
      await freeze(d);
      await raw('update naturecare_private.plus_draws set shows_at=clock_timestamp() where id=$1',[d]);
      const revealed=await Promise.all(clients.map(a=>base(a,'view')));
      assert.equal(revealed[0].result.length,1);
      assert.equal(new Set(revealed.map(r=>r.result[0].code)).size,1);
      const cash=await c.balance('Mira');
      const claimsMade=await Promise.all(clients.map(a=>base(a,'claim')));
      assert.equal(new Set(claimsMade.map(r=>r.result[0].receipt.id)).size,1);
      assert.equal(await c.balance('Mira'),cash+125);
      await Promise.all(clients.map((a,i)=>base(a,'replay',{played:i===3,watchAt:i*50})));
      const viewed=await actor();assert.equal(viewed.watchAt,200);assert.equal(viewed.played,true);
      const log=await admin('view',d);
      for(const action of ['freeze','announce','claim'])assert.equal(log.events.filter(e=>e.action===action).length,1);
      for(const type of ['points','voucher','gift','product']){
        const campaign=await begin({type,productId:type==='product'?id(4):undefined});
        await c.sell('Mira',key());
        await actor('Mira','deposit',campaign,{all:true});
        await close(campaign);
        const data=type==='gift'?buyer:{};
        const awards=await Promise.all(clients.map(a=>a.query(
          "select marketer_plus_draw('claim',$1,$2) page",[campaign,data]).then(x=>x.rows[0].page.result[0])));
        const original=(await actor('Mira','view',campaign)).result[0];
        for(const award of awards)assert.deepEqual(award,original);
        assert.equal(original.receipt.type,type);
        assert.equal((await admin('view',campaign)).events.filter(e=>e.action==='claim').length,1);
        if(type==='points')assert.equal(await count(
          'select count(*) n from naturecare_private.marketer_point_adjustments where operation_id=$1',[original.uid]),1);
        if(type==='gift')assert.deepEqual((await admin('view',campaign)).result[0].address,buyer);
        if(type==='product'||type==='voucher')assert.equal(await count(
          'select count(*) n from naturecare_private.reward_vouchers where sales_draw_ticket=$1',[original.uid]),1);
        if(type==='product'){
          const recipient={...buyer,province_id:c.province,area_id:c.area,claim_turn:original.uid};
          const deliveries=await Promise.all(clients.map(a=>a.query(
            'select marketer_reward_product_claim($1,$2) receipt',[original.uid,recipient]).then(x=>x.rows[0].receipt)));
          const recovered=await call('Mira','select marketer_reward_product_claim($1,$2)',[original.uid,{}]);
          for(const delivery of deliveries)assert.deepEqual(delivery,recovered);
          assert.equal(await count('select count(*) n from stock_reservations where club_claim_id=$1',[recovered.claim_id]),1);
        }
      }
    }finally{
      await Promise.all(clients.map(a=>a.end()));
    }
  });
});
