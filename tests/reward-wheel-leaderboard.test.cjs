const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('wheel standings, confirmed prizes and private names across campaigns', async t=>{
  const c=await company('leaderboard');
  t.after(()=>c.db.close());
  const {call,raw,who}=c;
  let seq=8600;
  const key=()=>id(seq++);
  for (const [role,name,phone] of [['Mira','ميرا زهران','0900000921'],['Rana','رنا أحمد','0900000922'],['Nour','نور خليل','0900000923']])
    await c.marketer(role,key(),key(),name,phone,c.teams.A,'sup');
  await raw('insert into public.subscription_owners(user_id) values ($1)',[who('admin').uid]);
  const start=async (prize,bloom=null)=>{
    const campaign=await call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({
      operation:key(),title:'سباق الزهرات',starts_at:new Date(Date.now()-3600000).toISOString(),
      ends_at:new Date(Date.now()+86400000).toISOString(),condition:'orders',threshold:1,spins_per_member:1,
      cash_budget:prize.kind==='cash'?prize.value*prize.quantity:0,prizes:[prize],bloom})]);
    await call('admin',"select admin_reward_wheel_set_state($1,'active')",[campaign]);
    return campaign;
  };
  const stop=campaign=>call('admin',"select admin_reward_wheel_set_state($1,'closed')",[campaign]);
  const board=(role='Mira',offset=0)=>call(role,'select marketer_wheel_leaderboard($1,$2)',[campaign,offset]);
  const admin=(role='admin')=>call(role,'select admin_wheel_leaderboard($1,0)',[campaign]);
  const show=b=>call('Mira','select marketer_wheel_visibility($1)',[b]);
  const open=role=>call(role,'select marketer_reward_wheel()');
  const spin=async role=>call(role,'select marketer_spin_reward_wheel($1,$2)',[campaign,(await open(role)).next_request]);
  let campaign=await start({kind:'points',label:'ورود',value:25,quantity:30,unit_cost:10,points_days:30},
    {season:'classic',max_spins:5,grace_days:2,budget:300});
  await t.test('no access outside role and no identity data in the result',async()=>{
    await assert.rejects(admin('Mira'));
    await assert.rejects(board('cap1'));
    await assert.rejects(call('cap1','select marketer_wheel_visibility(false)'));
    await assert.rejects(call('Mira','select * from naturecare_private.wheel_visibility'));
    await assert.rejects(show(null));
    assert.deepEqual((await board()).rows,[]);
    assert.equal((await open('Mira')).share_first_name,true);
    await c.sell('Mira',key());await open('Mira');
    assert.equal((await board()).total,0,'reservations alone do not publish identities');
  });
  await t.test('ranking uses earned opportunities instead of spins, with equal scores sharing place',async()=>{
    await c.sell('Mira',key());await c.sell('Mira',key());await spin('Mira');
    for(const role of ['Rana','Nour']){
      await c.sell(role,key());await c.sell(role,key());await spin(role);await spin(role);
    }
    const b=await board();
    assert.equal(b.total,3);assert.deepEqual(b.podium,b.rows);
    assert.deepEqual(b.rows.map(r=>[r.rank,r.grade,r.opportunities,r.spins,r.paid]),[[1,300,3,1,1],[2,200,2,2,2],[2,200,2,2,2]]);
    assert.equal(b.me.name,'ميرا');assert.equal(b.me.mine,true);
    assert.deepEqual(b.me.awards,[{label:'ورود',count:1}]);
    assert.doesNotMatch(JSON.stringify(b),/زهران|خليل|أحمد|090000|member_id|auth_user|prize_id/);
    assert.deepEqual((await board('Nour',2)).rows,b.rows.slice(2).map(r=>({...r,mine:r.name==='نور'})));
    assert.equal((await board('Mira',20)).me.rank,1);
    assert.equal((await admin()).me,null);
  });
  await t.test('opt-out removes only the name everywhere including previously issued results',async()=>{
    assert.equal(await show(false),false);
    assert.equal((await open('Mira')).share_first_name,false);
    for(const b of [await board(),await board('Nour'),await admin()]){
      assert.doesNotMatch(JSON.stringify(b),/ميرا|زهران/);
      assert.equal(b.podium[0].name,null);assert.equal(b.rows[0].grade,300);
    }
    await show(true);assert.equal((await board('Rana')).rows[0].name,'ميرا');
    await show(false);
    await spin('Mira');await spin('Mira');
    await stop(campaign);
    await assert.rejects(board());
    assert.equal((await admin()).rows[0].name,null);
  });
  await t.test('cash matches the ledger, unredeemed vouchers are excluded until actual delivery',async()=>{
    campaign=await start({kind:'cash',value:75,label:'رصيد',quantity:2});
    await c.sell('Mira',key());await spin('Mira');
    assert.equal((await board()).me.paid,1);assert.equal((await board()).me.name,null);
    await stop(campaign);
    campaign=await start({kind:'delivery_min',label:'توصيل مجاني',quantity:2,value:1,
      terms:{min_products:100,valid_days:7,channels:['customer'],provinces:[c.province]}});
    await c.sell('Mira',key());const win=await spin('Mira');
    assert.equal((await board()).me.paid,0);
    const payload=JSON.stringify([{product_id:id(1),qty:1,profit:2},{reward_voucher:win.draw.id}]);
    const q=await call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,payload]);
    const o=await call('Mira','select commerce_submit_order($1,$2,$3,$4,$5,$6)',
      [key(),q.revision,c.province,c.area,JSON.stringify({name:'طلب جائزة',phone:'0933111111',address:'المزة شارع الاختبار'}),payload]);
    assert.equal((await board()).me.paid,0);
    await c.deliver(o.id||o);
    assert.deepEqual((await board()).me.awards,[{label:'توصيل مجاني',count:1}]);
  });
});
