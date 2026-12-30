const { test } = require('node:test');
const assert = require('node:assert/strict');
const { company, id } = require('./goals-fixture.cjs');

test('Company goals: accepting a prize and using it are separate operations', async t => {
  const c = await company('tear', undefined, { availability: true });
  t.after(() => c.db.close());
  await c.marketer('m',id(100),id(101),'Mira','0900000401',c.teams.A,'sup');
  const read = role => c.call(role, 'select marketer_programme()');
  const receive = (role,goal,voucher,reward=null) => c.call(role,
    'select marketer_receive_goal_prize($1,$2,$3)',[goal,voucher,reward]);
  const redeem = (role,voucher,order=null) => c.call(role,'select marketer_redeem_goal_voucher($1,$2)',[voucher,order]);
  const find = (doc,goal) => doc.vouchers.find(v => v.goal_id===goal);
  const card = (doc,goal) => doc.goals.find(g => g.id===goal);
  const gift=id(201), cash=id(202), fixed=id(211), percent=id(212), plain=id(213);
  const goal = (key,kind=null,reward=null,cap=null) => c.raw(`insert into marketer_sales_goals(
    id,title,reward,target,starts_at,ends_at,active,metric,voucher_kind,voucher_value,voucher_cap,voucher_days,reward_id,max_winners)
    values ($1,'هدف جديد','20000',1,now()-interval '1 day',now()+interval '1 day',true,'orders',$2,$3,$4,$5,$6,$7)`,
    [key,kind,kind==='fixed'?20000:kind==='percent'?10:null,kind==='percent'?100:null,kind?30:null,reward,cap]);
  await c.raw(`insert into marketer_rewards(id,name,kind,points,quantity,cash,active)
    values($1,'هدية','gift',99,10,0,true),($2,'رصيد','cash',99,10,100,true)`, [gift,cash]);
  await goal(fixed,'fixed',gift,1);
  await goal(percent,'percent');
  await goal(plain);
  const first = await c.sell('m',id(300));
  const initial = await read('m'), v = find(initial,fixed);
  const items = [{product_id:id(1),qty:1,profit:2}];
  const q = await c.call('sup','select supervisor_quote_sale($1,$2,$3)',[c.province,c.area,items]);
  const sale = await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',
    [id(301),q.revision,c.province,c.area,{name:'Lina',phone:'0933123111',address:'Mazza test'},items]);
  await c.deliver(sale);
  const sup = await read('sup'), p = find(sup,percent);

  await t.test('RPC checks identity and the exact issued prize, and does not issue from a numeric label',async()=>{
    assert.equal(v.received_at,null);
    assert.equal(card(initial,fixed).prize_received_at,null);
    assert.equal(card(initial,fixed).prize.available_now,true);
    assert.ok(card(initial,fixed).prize.revision);
    assert.equal(card(sup,fixed).winner_available,false);
    assert.equal(find(sup,fixed),undefined);
    await assert.rejects(receive('sup',fixed,null,gift),/اكتمل عدد/);
    await assert.rejects(receive('m',plain,null,gift),/غير متاحة/);
    await assert.rejects(receive('m',plain,v.id),/غير موجودة/);
    await assert.rejects(receive('m',fixed,null,null),/واحدة/);
    await assert.rejects(receive('m',fixed,v.id,gift),/واحدة/);
    await assert.rejects(receive('m',percent,p.id),/غير موجودة/);
    await assert.rejects(receive('supB',percent,p.id),/غير موجودة/);
    await assert.rejects(receive('sup',fixed,v.id),/غير موجودة/);
    for(const role of ['admin','manager','cap1']) await assert.rejects(receive(role,fixed,v.id),/عضوية/);
    await c.db.exec('reset role;set role anon');
    await assert.rejects(c.one('select marketer_receive_goal_prize($1,$2,null)',[fixed,v.id]),{code:'42501'});
    await assert.rejects(c.call('m','select * from naturecare_private.goal_prize_receipts'),{code:'42501'});
    assert.equal((await read('m')).vouchers.length,2);
  });

  await t.test('Receipt replay preserves one timestamp and creates no ledger credit. Actual use credits once',async()=>{
    const before = await c.balance('m');
    const opened = find(await receive('m',fixed,v.id),fixed);
    assert.ok(opened.received_at);
    assert.equal(opened.status,'active');
    assert.equal(opened.used_at,null);
    assert.equal(find(await receive('m',fixed,v.id),fixed).received_at,opened.received_at);
    assert.equal(find(await read('m'),fixed).received_at,opened.received_at);
    assert.equal(card(await read('m'),fixed).prize_received_at,null);
    assert.equal(await c.balance('m'),before);
    for(let i=0;i<2;i++) assert.equal(find(await redeem('m',v.id),fixed).amount,20000);
    assert.equal(find(await receive('m',fixed,v.id),fixed).status,'used');
    assert.equal(await c.balance('m'),before+20000);
    assert.equal(await c.count('select count(*) n from naturecare_private.ledger_entries where dedupe_key=$1',
      ['goal-voucher:'+v.id]),1);
  });

  await t.test('Supervisor percent receipt survives expiry of a goal, respects the order rules and ownership',async()=>{
    await c.raw("update marketer_sales_goals set ends_at=clock_timestamp() where id=$1",[percent]);
    const before = await c.balance('sup');
    const opened = find(await receive('sup',percent,p.id),percent);
    assert.ok(opened.received_at);
    assert.equal(opened.seller_role,'supervisor');
    assert.equal(find(await read('m'),percent).received_at,null);
    assert.equal(find(await receive('sup',percent,p.id),percent).received_at,opened.received_at);
    await assert.rejects(redeem('sup',p.id),/اختاري الطلب/);
    await assert.rejects(redeem('sup',p.id,first),/غير متاح/);
    assert.equal(await c.balance('sup'),before);
  });

  await t.test('The gift receipt is separate from fulfilment and shares the existing winner slot',async()=>{
    const received = card(await receive('m',fixed,null,gift),fixed);
    assert.ok(received.prize_received_at);
    assert.equal(received.claim_id,null);
    assert.equal(received.prize.quantity,10);
    assert.equal(card(await receive('m',fixed,null,gift),fixed).prize_received_at,received.prize_received_at);
    assert.equal(card(await read('sup'),fixed).prize_received_at,null);
    const recipient={name:'هدى المشرفة',phone:'0933111111',address:'المزة شارع المدارس',expected_revision:received.prize.revision};
    const claim=()=>c.call('m','select marketer_claim_goal($1,$2,$3)',[id(302),fixed,recipient]);
    for(let i=0;i<2;i++) assert.equal(card(await claim(),fixed).claim_id,id(302));
    assert.equal(card(await read('m'),fixed).prize.quantity,9);
    assert.equal(card(await receive('m',fixed,null,gift),fixed).claim_id,id(302));
    const other=id(220);
    await goal(other,null,gift);
    await c.raw("update marketer_sales_goals set ends_at=clock_timestamp() where id=$1",[other]);
    assert.ok(card(await receive('sup',other,null,gift),other).prize_received_at);
    assert.equal(card(await read('m'),other).prize_received_at,null);
    await c.raw('update marketer_rewards set quantity=0 where id=$1',[gift]);
    assert.equal(card(await read('m'),other).prize.available_now,false);
    await assert.rejects(receive('m',other,null,gift),/غير متاحة/);
    await goal(id(221),null,cash);
    await assert.rejects(receive('sup',id(221),null,cash),/غير متاحة/);
  });

  await t.test('A historical restore drops only orphan receipts and retains both present sellers',async()=>{
    await c.db.exec(`reset role;set session_replication_role=replica;
      insert into naturecare_private.goal_prize_receipts(goal_id,reward_id,member_id) values('${fixed}','${gift}','${id(800)}');
      insert into naturecare_private.goal_prize_receipts(goal_id,reward_id,supervisor_auth_id) values('${fixed}','${gift}','${id(801)}');
      set session_replication_role=origin; select naturecare_private.goal_voucher_restore_repair();`);
    assert.equal(await c.count('select count(*) n from naturecare_private.goal_prize_receipts'),2);
    assert.ok(card(await read('m'),fixed).prize_received_at);
    assert.ok(card(await read('sup'),id(220)).prize_received_at);
  });

  await t.test('Two receipts do not reserve the last gift. The other seller sees why it cannot be claimed',async()=>{
    const reward=id(224), key=id(225);
    await c.raw(`insert into marketer_rewards(id,name,kind,points,quantity,cash,active)
      values($1,'هدية الفريق','gift',99,5,0,true)`,[reward]);
    await goal(key,null,reward,1);
    const opened=card(await receive('m',key,null,reward),key);
    const other=card(await receive('sup',key,null,reward),key);
    assert.ok(opened.prize_received_at && other.prize_received_at);
    assert.equal(other.prize.quantity,5);
    assert.equal(other.winner_available,true);
    const recipient={name:'هدى المشرفة',phone:'0933111111',address:'المزة شارع المدارس',expected_revision:other.prize.revision};
    const claim=(role,n)=>c.call(role,'select marketer_claim_goal($1,$2,$3)',[id(n),key,recipient]);
    assert.equal(card(await claim('sup',303),key).claim_id,id(303));
    await assert.rejects(claim('m',304),/اكتمل عدد الفائزات/);
    const blocked=card(await read('m'),key);
    assert.equal(blocked.prize_received_at,opened.prize_received_at);
    assert.equal(blocked.claim_id,null);
    assert.equal(blocked.winner_available,false);
    assert.equal(blocked.prize.available_now,true);
    assert.equal(blocked.prize.quantity,4);
    assert.equal(await c.count('select count(*) n from naturecare_private.marketer_club_goal_awards where goal_id=$1',[key]),1);
  });

  await t.test('A valid old goal voucher survives 100 newer offers; manual offers never enter this path',async()=>{
    const old = find(initial,percent);
    await c.raw(`insert into naturecare_private.marketer_goal_vouchers(code,member_id,title,kind,value,expires_at,source,reason)
      select 'NC-NEW-'||n,$1,'هدية','fixed',5,now()+interval '1 day','manual','هدية الإدارة'
      from generate_series(1,100) n`,[c.members.m]);
    const doc = await read('m');
    assert.equal(doc.vouchers.filter(x=>x.source==='manual').length,100);
    assert.equal(find(doc,percent).id,old.id);
    assert.equal(find(doc,fixed).status,'used');
    await assert.rejects(receive('m',percent,doc.vouchers[0].id),/غير موجودة/);
    assert.ok(find(await receive('m',percent,old.id),percent).received_at);
    assert.equal((await read('sup')).vouchers.some(x=>x.id===old.id),false);
  });

  await t.test('Cancelled, expired and no-longer-supported vouchers cannot confirm a new receipt',async()=>{
    for(const n of [230,231,232]) await goal(id(n),'fixed');
    const doc = await c.call('m','select marketer_club_refresh()');
    const [expired,cancelled,afterReturn] = [230,231,232].map(n=>find(doc,id(n)));
    await c.raw(`update naturecare_private.marketer_goal_vouchers set issued_at=now()-interval '2 days',
      expires_at=now()-interval '1 day' where id=$1`,[expired.id]);
    await c.call('admin',"select admin_club_voucher_action($1,'cancel',null,'انتهاء العرض',$2)",[cancelled.id,id(310)]);
    await assert.rejects(receive('m',expired.goal_id,expired.id),/انتهت/);
    await assert.rejects(receive('m',cancelled.goal_id,cancelled.id),/أُلغيت/);
    await c.giveBack(first);
    await assert.rejects(receive('m',afterReturn.goal_id,afterReturn.id),/لم تكتمل/);
    const result = await read('m');
    for(const n of [230,231,232]) assert.equal(find(result,id(n)).received_at,null);
  });
});
