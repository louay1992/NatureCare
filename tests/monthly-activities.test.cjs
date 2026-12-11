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
