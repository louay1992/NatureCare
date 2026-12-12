const assert = require('node:assert/strict');
const { test } = require('node:test');
const { seedAccount } = require('./database-fixture.cjs');
const { company, id } = require('./goals-fixture.cjs');

test('monthly activity protects mission gates, delivery evidence, and the points ledger', async (t) => {
  const c = await company('monthproof');
  const { call, raw, count, who } = c;
  const base = {
    operation: id(810),
    title: 'حملة الشهر',
    description: 'نتائج الطلبات المسلّمة',
    starts_at: new Date(Date.now() - 3600_000).toISOString(),
    ends_at: new Date(Date.now() + 86400_000).toISOString(),
    claim_until: new Date(Date.now() + 2 * 86400_000).toISOString(),
    reward_points: 36,
    reward_label: '٦ وثلاثون نقطة',
    reward_days: 30,
    capacity: 1,
    steps: [
      { title: 'بيع قطعتين', metric: 'product', product_id: id(1), target: 2 },
      { title: 'سلّمي طلباً', metric: 'orders', target: 1 },
    ],
  };
  const list = (actor = 'admin') => call(actor, 'select public.admin_monthly_activities()');
  const save = (config, actor = 'admin') => call(actor, 'select public.admin_monthly_activity_save($1::jsonb)', [JSON.stringify(config)]);
  const setState = (campaign, state) => call('admin', 'select public.admin_monthly_activity_set_state($1,$2)', [campaign,state]);
  const activity = (actor, action = 'view', campaign = null, step = null) => call(actor,
    'select public.marketer_monthly_activity($1,$2,$3)', [action,campaign,step]);
  const view = (actor = 'Mira') => activity(actor);
  const start = (campaign, actor = 'Mira') => activity(actor,'start',campaign);
  const reveal = (campaign, step = 2) => activity('Mira','reveal',campaign,step);
  const claim = (campaign) => activity('Mira','claim',campaign);
  let campaign;
  try {
    await c.marketer('Mira', id(800), id(801), 'Mira', '0900000401', c.teams.A, 'sup');
    await c.marketer('Lina', id(802), id(803), 'Lina', '0900000402', c.teams.A, 'sup');
    await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
    c.emails.rewards = 'monthly-proof-rewards@test';
    await seedAccount(c.db, who('rewards').email, who('rewards').uid);
    await raw('insert into public.admins(email,auth_user_id,perms) values($1,$2,array[$3])',
      [who('rewards').email,who('rewards').uid,'console:rewards:read']);

    await t.test('only published campaigns reach the app and a stale draft cannot overwrite an update', async () => {
      await assert.rejects(list('Mira'), {code:'42501'});
      await assert.rejects(save(base,'rewards'), {code:'42501'});
      await assert.rejects(view('cap1'), {code:'42501'});
      await assert.rejects(call('Mira','select * from naturecare_private.monthly_activity_members'), /permission denied/);
      const [grants] = await raw(`select
        has_function_privilege('anon','public.marketer_monthly_activity(text,uuid,integer)','execute') as marketer,
        has_function_privilege('anon','public.admin_monthly_activity_save(jsonb)','execute') as save`);
      assert.deepEqual(grants,{marketer:false,save:false});

      campaign = await save(base);
      assert.equal(await save(base),campaign);
      assert.equal((await view()).status,'none');
      const [draft] = await list('rewards');
      assert.equal(draft.state,'draft');
      assert.equal(draft.steps[0].product_name,'Rose');
      const update = {...base,id:campaign,revision:1,operation:id(811),title:'حملة الشهر · تحديث'};
      assert.equal(await save(update),campaign);
      assert.equal(await save(update),campaign);
      await assert.rejects(save({...update,operation:id(812)}), {code:'PT409'});
      await raw("update auth.sessions set aal='aal1' where id=$1",[who('admin').uid]);
      await assert.rejects(setState(campaign,'active'), {code:'PT403',detail:'OWNER_MFA_REQUIRED'});
      await raw("update auth.sessions set aal='aal2' where id=$1",[who('admin').uid]);
      await setState(campaign,'active');
      assert.equal(await save(update),campaign,'a lost response is safely replayed after publishing');
      assert.equal((await view()).status,'ready');
      await assert.rejects(save({...update,operation:id(813),revision:2}),{code:'PT409'});
    });

    await t.test('start reserves exactly one place and genuine delivery is needed for progressive exposure', async () => {
      await c.sell('Mira',id(820),2);
      assert.equal((await start(campaign)).task.confirmed,0,'pre-activation delivery does not count');
      assert.equal((await start(campaign)).status,'active');
      assert.equal((await start(campaign,'Lina')).status,'full');
      const early = await reveal(campaign);
      assert.deepEqual([early.status,early.next,early.completion_id],['active',null,null]);

      await c.sell('Lina',id(821),2);
      await c.sell('Mira',id(822),2,id(4));
      const order = await c.place('Mira',id(823),[{product_id:id(1),qty:2,profit:2}]);
      const waiting = await view();
      assert.deepEqual([waiting.task.confirmed,waiting.task.pending,waiting.next],[0,2,null]);
      await c.deliver(order);
      const scratch = await view();
      assert.equal(scratch.status,'scratch');
      assert.equal(scratch.task.confirmed,2);
      assert.equal(scratch.next.position,2);
      assert.match(scratch.completion_id,/^[0-9a-f-]{36}$/i);
      assert.equal((await view()).completion_id,scratch.completion_id);
      assert.equal((await activity('Lina','reveal',campaign,2)).completion_id,null);

      const opened = await reveal(campaign);
      assert.deepEqual([opened.status,opened.task.position,opened.task.confirmed],['active',2,0]);
      assert.equal((await reveal(campaign)).task.position,2,'a retry does not open any other task');
      await c.giveBack(order);

      const repair = await view();
      assert.deepEqual([repair.status,repair.task.position,repair.completed_count],['active',1,0]);
      await c.sell('Mira',id(824),2);
      assert.deepEqual([(await view()).task.position,(await view()).task.confirmed],[2,0],
        'the replacement order restores the first task and cannot also qualify for the second');
      await c.sell('Mira',id(825));
      assert.equal((await view()).status,'reward');
    });

    await t.test('claim after closure has one audited points write and a stable receipt', async () => {
      await raw("update auth.sessions set aal='aal1' where id=$1",[who('admin').uid]);
      await assert.rejects(setState(campaign,'closed'), {code:'PT403',detail:'OWNER_MFA_REQUIRED'});
      assert.equal((await list()).find(a=>a.id===campaign).state,'active');
      await raw("update auth.sessions set aal='aal2' where id=$1",[who('admin').uid]);
      await setState(campaign,'closed');
      const successor = await save({...base,operation:id(890),title:'حملة الشهر التالي'});
      await setState(successor,'active');
      const historical = await view();
      assert.equal(historical.status,'reward');
      assert.equal(historical.campaign.id,campaign,'an earned prize is still reachable after the next campaign opens');
      assert.equal(historical.current_campaign_id,successor);
      assert.equal((await activity('Mira','view',successor)).status,'ready');
      const original = await claim(campaign);
      assert.equal(original.status,'claimed');
      assert.equal(original.reward.points,36);
      assert.equal((await claim(campaign)).reward.id,original.reward.id);
      assert.equal((await claim(campaign)).reward.claimed_at,original.reward.claimed_at);
      assert.equal((await activity('Lina','claim',campaign)).status,'none');
      assert.equal(await count(`select count(*) n from naturecare_private.marketer_point_adjustments
        where member_id=$1 and operation_id=$2 and points=36`, [c.members.Mira,original.reward.id]),1);
      const [evidence] = await raw('select claim_proof from naturecare_private.monthly_activity_members where id=$1',[original.reward.id]);
      assert.deepEqual(evidence.claim_proof.map(s=>s.complete),[true,true]);
      const proofOrders = evidence.claim_proof.flatMap(s=>s.orders);
      assert.equal(new Set(proofOrders).size,proofOrders.length);
      assert.equal((await list()).find(a=>a.id===campaign).claimed,1);
      assert.equal((await view()).campaign.id,successor);
    });
  } finally {
    await c.db.close();
  }
});

test('monthly offer missions follow retained free-delivery offer snapshots', async (t) => {
  const c = await company('monthoffers');
  const { call, raw, who } = c;
  const when = (days) => new Date(Date.now() + days * 86400_000).toISOString();
  const saveOffer = (data) => call('admin', 'select public.admin_save_offer(null,$1::jsonb)', [JSON.stringify({
    channels: ['customer'], starts_at: when(-1), ends_at: when(3), active: true, ...data,
  })]);
  const activity = (action, campaign, step = null) => call('Mira', 'select public.marketer_monthly_activity($1,$2,$3)', [action,campaign,step]);
  const setState = (campaign, state) => call('admin', 'select public.admin_monthly_activity_set_state($1,$2)', [campaign,state]);
  const lines = [{product_id:id(1),qty:1,profit:2,offer:false},{product_id:id(4),qty:1,profit:2,offer:false}];
  let delivery, alternate, current;
  const start = async (operation, steps = [
    {title:'سلّمي من أحد عرضين',metric:'offers',target:1,offer_ids:[delivery.id,alternate.id]},
  ]) => {
    if (current) await setState(current,'closed');
    current = await call('admin', 'select public.admin_monthly_activity_save($1::jsonb)', [JSON.stringify({
      operation:id(operation), title:'مهمة العرض المحتفظ به', description:'عرض موثق في الطلب',
      starts_at:when(-1), ends_at:when(1), claim_until:when(2),
      reward_points:10, reward_label:'نقاط النشاط', reward_days:30, capacity:2,
      steps,
    })]);
    await setState(current,'active');
    await activity('start',current);
    return current;
  };
  const returnOil = async (order, operation) => {
    const context = await call('admin', 'select public.order_return_context($1)', [order]);
    const oil = context.items.find((item) => item.product_id === id(4));
    await call('admin', 'select public.order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
      [id(operation),order,context.revision,JSON.stringify([{item_id:oil.item_id,qty:1}]),'مرتجع تحقق معزول']);
  };
  try {
    await c.marketer('Mira',id(850),id(851),'Mira','0900000411',c.teams.A,'sup');
    await raw('insert into public.subscription_owners(user_id) values($1)', [who('admin').uid]);
    delivery = await saveOffer({title:'توصيل مجاني مع الزيت',kind:'delivery',scope:'products',product_ids:[id(4)]});
    alternate = await saveOffer({title:'عرض ماء الورد',kind:'discount',scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:10});

    await t.test('returning the entire covered product removes the qualification', async () => {
      const campaign = await start(852);
      const order = await c.place('Mira',id(853),lines);
      await c.deliver(order);
      assert.equal((await activity('view',campaign)).status,'reward');
      await returnOil(order,854);
      assert.equal((await activity('view',campaign)).status,'active',
        'an unrelated retained product cannot preserve the returned product free-delivery offer');
      await setState(campaign,'closed');
    });

    await t.test('a delivery offer attached to an order tier counts while its product is retained', async () => {
      const tier = await saveOffer({title:'خصم طلب بقيمة محددة',kind:'basket',scope:'all',min_total:100,
        discount_type:'percent',discount_value:5});
      const campaign = await start(855);
      const order = await c.place('Mira',id(856),lines);
      await c.deliver(order);
      const [{offer}] = await raw('select offer from public.orders where id=$1',[order]);
      assert.equal(offer.id,tier.id);
      assert.equal(offer.delivery_offer.id,delivery.id);
      assert.equal((await activity('view',campaign)).status,'reward',
        'the selected product delivery offer is carried inside the order tier snapshot');
      await returnOil(order,857);
      assert.equal((await activity('view',campaign)).status,'active');
    });

    await t.test('single-order value and exact province/product conditions remain distinct', async () => {
      const localProvince = c.province;
      const localArea = c.area;
      await c.as('admin');
      const otherProvince = await c.save('province',null,{name:'حلب'});
      const otherArea = await c.save('area',null,{name:'الجميلية',province_id:otherProvince,delivery_fee:7});
      await c.one('select public.save_captain_areas($1,$2,$3)',[id(2),[otherArea],[]]);
      const sellAway = async (operation, product) => {
        c.province = otherProvince;
        c.area = otherArea;
        try { return await c.sell('Mira',id(operation),1,product); }
        finally { c.province = localProvince; c.area = localArea; }
      };
      const campaign = await start(858,[
        {title:'طلب واحد بالقيمة المطلوبة',metric:'value',target:200},
        {title:'طلب في دمشق',metric:'province',target:1,province_id:localProvince},
        {title:'زيت في دمشق',metric:'product_province',target:1,province_id:localProvince,product_id:id(4)},
      ]);
      await c.sell('Mira',id(859));
      await c.sell('Mira',id(860));
      assert.equal((await activity('view',campaign)).status,'active','separate small orders cannot form the value of one order');
      await c.sell('Mira',id(861),2);
      assert.equal((await activity('view',campaign)).status,'scratch');
      await activity('reveal',campaign,2);
      await sellAway(862,id(1));
      assert.equal((await activity('view',campaign)).status,'active');
      await c.sell('Mira',id(863));
      await activity('reveal',campaign,3);
      await sellAway(864,id(4));
      await c.sell('Mira',id(865));
      assert.equal((await activity('view',campaign)).status,'active','both the retained product and province must match');
      await c.sell('Mira',id(866),1,id(4));
      assert.equal((await activity('view',campaign)).status,'reward');
    });
  } finally {
    await c.db.close();
  }
});

test('monthly flower choices stay bound to the member, order evidence and single prize', async (t) => {
  const c = await company('monthchoice');
  const { call, raw, count, who } = c;
  const when = days => new Date(Date.now() + days * 86400_000).toISOString();
  const offer = fields => call('admin','select public.admin_save_offer(null,$1::jsonb)',[JSON.stringify({
    channels:['customer'],starts_at:when(-1),ends_at:when(3),active:true,scope:'products',...fields,
  })]);
  const save = (config, contract = 2, role = 'admin') => call(role,
    'select public.admin_monthly_activity_save($1::jsonb,$2)',[JSON.stringify(config),contract]);
  const list = () => call('admin','select public.admin_monthly_activities()');
  let campaign;
  const publish = () => call('admin',"select public.admin_monthly_activity_set_state($1,'active')",[campaign]);
  const act = (action = 'view',step = null,role = 'Mira') => call(role,
    'select public.marketer_monthly_activity_prizes($1,$2,$3)',[action,campaign,step]);
  const oilStock = qty => raw('update public.stock set qty=$1 where product_id=$2 and warehouse_id=$3',[qty,id(4),id(3)]);
  try {
    await c.marketer('Mira',id(910),id(911),'Mira','0900000421',c.teams.A,'sup');
    await c.marketer('Lina',id(912),id(913),'Lina','0900000422',c.teams.A,'sup');
    await c.marketer('Amal',id(914),id(915),'Amal','0900000423',c.teams.A,'sup');
    await raw('insert into public.subscription_owners(user_id) values($1)',[who('admin').uid]);
    const delivery = await offer({title:'توصيل مع الورد',kind:'delivery',product_ids:[id(1)]});
    const discount = await offer({title:'حسم على الورد',kind:'discount',product_ids:[id(1)],discount_type:'percent',discount_value:10});
    const first = {title:'طلب واحد',metric:'orders',target:1};
    const primary = {title:'زيت',metric:'product',target:2,product_id:id(4)};
    const alternative = {title:'عرض الورد',metric:'offers',target:1,offer_ids:[delivery.id,discount.id]};
    const config = {
      operation:id(916),title:'اختيار زهرة الشهر',starts_at:when(-1),ends_at:when(1),claim_until:when(2),
      reward_points:15,reward_label:'نقاط الشهر',capacity:3,steps:[first,{...primary,alternative}],
    };

    await t.test('both clients fail closed on unsupported edits and validate both branches', async () => {
      await assert.rejects(save(config,2,'Mira'),{code:'42501'});
      await assert.rejects(save(config,1),{code:'22023'});
      await assert.rejects(save({...config,steps:[{...first,alternative},primary]}),{code:'22023'});
      for (const bad of [false,{...alternative,alternative:first},{...primary,title:'الشرط ذاته'},
        {...alternative,offer_ids:[delivery.id,delivery.id]},{...alternative,target:1.123}]) {
        await assert.rejects(save({...config,steps:[first,{...primary,alternative:bad}]}),{code:'22023'});
      }
      await assert.rejects(save({...config,steps:[first,{...alternative,alternative:{
        ...alternative,offer_ids:[discount.id,delivery.id],
      }}]}),{code:'22023'});
      assert.deepEqual(await list(),[],'an invalid alternative cannot leave a partial draft');
      campaign = await save(config);
      assert.equal(await save(config),campaign);
      const [row] = await list();
      assert.equal(row.choice_contract,2);
      assert.equal(row.steps[0].alternative,null);
      assert.deepEqual(row.steps[1].alternative.offer_ids,alternative.offer_ids);
      assert.equal(row.steps[1].alternative.offer_labels[discount.id],'حسم على الورد');
      const edit = {...config,operation:id(917),id:campaign,revision:row.revision,steps:[first,primary]};
      await assert.rejects(save(edit,1),{code:'PT409'});
      await assert.rejects(call('admin','select public.admin_monthly_activity_save($1::jsonb)',[JSON.stringify(edit)]),{code:'PT409'});
      await save(edit);
      assert.equal((await list())[0].steps[1].alternative,null,'explicit removal is possible');
      assert.equal(await save(config),campaign);
      assert.equal((await list())[0].steps[1].alternative,null,'a delayed retry cannot restore a previous draft');
      await save({...config,operation:id(918),id:campaign,revision:row.revision+1});
      await raw('update public.product_offers set active=false where id=$1',[discount.id]);
      await assert.rejects(publish(),{code:'22023'});
      await raw('update public.product_offers set active=true where id=$1',[discount.id]);
      await publish();
      assert.equal(await save(config),campaign);
      await assert.rejects(call('Mira','select * from naturecare_private.monthly_activity_alternatives'),/permission denied/);
      const [privileges] = await raw(`select
        has_table_privilege('authenticated','naturecare_private.monthly_activity_alternatives','select') as read,
        has_function_privilege('anon','public.admin_monthly_activity_save(jsonb,integer)','execute') as save,
        has_function_privilege('authenticated','naturecare_private.monthly_activity_selected(uuid,integer,text)','execute') as decide`);
      assert.deepEqual(privileges,{read:false,save:false,decide:false});
    });

    await t.test('a locked choice never leaks, auto-selects or backdates a delivery', async () => {
      const ready = await act();
      assert.equal(ready.next,null);
      assert.equal(ready.steps[1].title,null);
      assert.equal((await act('choose_alternative',2)).status,'ready');
      await act('start');
      const early = await act('choose_alternative',2);
      assert.deepEqual([early.status,early.next,early.steps[1].title],['active',null,null]);
      await c.sell('Mira',id(919));
      const scratch = await act();
      assert.equal(scratch.next.title,primary.title);
      assert.equal(scratch.next.alternative.title,alternative.title);
      await assert.rejects(act('reveal',2),{code:'PT409'});
      await assert.rejects(call('Mira',"select public.marketer_monthly_activity('reveal',$1,2)",[campaign]),{code:'PT409'});
      assert.equal((await act()).status,'scratch');
      await c.sell('Mira',id(920));
      const chosen = await act('choose_alternative',2);
      assert.deepEqual([chosen.task.choice,chosen.task.confirmed,chosen.steps[1].title],['alternative',0,alternative.title]);
      assert.ok(Number.isFinite(Date.parse(chosen.task.opened_at)));
      for (const action of ['choose_alternative','choose_primary','reveal','rescue']) {
        assert.deepEqual((await act(action,2)).task,chosen.task,'retry or conflict returns the durable selection');
      }
      assert.equal((await act('view',null,'Lina')).steps[1].title,null);
      await c.sell('Mira',id(921),2,id(4));
      assert.equal((await act()).status,'active','the unused path cannot finish the choice');
      const order = await c.sell('Mira',id(922));
      const reward = await act();
      assert.equal(reward.status,'reward');
      assert.equal(reward.task.choice,'alternative');
      const claimed = await act('claim');
      assert.equal(claimed.steps[1].title,alternative.title);
      assert.equal((await act('claim')).reward.id,claimed.reward.id);
      const [{claim_proof:proof}] = await raw('select claim_proof from naturecare_private.monthly_activity_members where id=$1',[claimed.reward.id]);
      assert.deepEqual(proof[1].orders,[order]);
      assert.equal(proof[1].choice,'alternative');
      assert.equal(proof[1].opened_at,chosen.task.opened_at);
      assert.equal(new Set(proof.flatMap(x=>x.orders)).size,2);
    });

    await t.test('stock rescue must be offered, rechecked and confirmed exactly once', async () => {
      const lina = (action,step) => act(action,step,'Lina');
      await lina('start');
      await c.sell('Lina',id(923));
      const picked = await lina('choose_primary',2);
      assert.equal(picked.task.choice,'primary');
      assert.equal(picked.task.rescue,null);
      assert.equal((await lina('rescue',2)).task.choice,'primary');
      await c.sell('Lina',id(924));
      await oilStock(0);
      assert.equal((await lina()).task.rescue.title,alternative.title);
      await oilStock(1);
      assert.equal((await lina('rescue',2)).task.choice,'primary','a restock invalidates the displayed switch');
      await oilStock(0);
      const switched = await lina('rescue',2);
      assert.equal(switched.task.choice,'alternative');
      assert.equal(switched.task.confirmed,0,'a prior delivery does not count towards the replacement');
      assert.notEqual(switched.task.opened_at,picked.task.opened_at);
      assert.deepEqual((await lina('rescue',2)).task,switched.task);
      assert.deepEqual((await lina('choose_primary',2)).task,switched.task);
      assert.equal(await count(`select count(*) n from naturecare_private.monthly_activity_open_steps o
        join naturecare_private.monthly_activity_members e on e.id=o.entry_id
        where e.member_id=$1 and o.rescue_id is not null and o.original_opened_at < o.opened_at
          and o.original_choice='primary' and o.choice='alternative'`,[c.members.Lina]),1);
      await c.sell('Lina',id(925));
      assert.equal((await lina('claim')).status,'claimed');
    });

    await t.test('an outstanding or partially delivered task never loses progress to a stock switch', async () => {
      await oilStock(1);
      const amal = (action,step) => act(action,step,'Amal');
      await amal('start');
      await c.sell('Amal',id(926));
      const chosen = await amal('choose_primary',2);
      const oil = await c.place('Amal',id(927),[{product_id:id(4),qty:1,profit:2}]);
      const pending = await amal('rescue',2);
      assert.equal(pending.task.pending,1);
      assert.ok(!pending.task.rescue);
      assert.equal(pending.task.choice,'primary');
      await c.deliver(oil);
      const partial = await amal('rescue',2);
      assert.deepEqual([partial.task.confirmed,partial.task.choice,partial.task.opened_at],[1,'primary',chosen.task.opened_at]);
      assert.ok(!partial.task.rescue);
      assert.equal((await amal('claim')).status,'active');
    });
  } finally {
    await c.db.close();
  }
});
