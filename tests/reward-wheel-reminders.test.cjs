const assert = require('node:assert/strict');
const { test } = require('node:test');
const { company,id } = require('./goals-fixture.cjs');
test('wheel reminders respect Damascus quiet hours, never reserve and do not repeat a threshold',async t=>{
 const c=await company('remind');
 t.after(()=>c.db.close());
 const {call,raw}=c;
 await c.marketer('Mira',id(22),id(122),'Mira','0900000301',c.teams.A,'sup');
 await raw('insert into public.subscription_owners(user_id) values ($1)',[c.who('admin').uid]);
 const data={operation:id(7500),title:'زهرة العيد',condition:'orders',threshold:3,spins_per_member:1,
   starts_at:new Date(Date.now()-86400000).toISOString(),ends_at:new Date(Date.now()+86400000*6).toISOString(),
   bloom:{season:'classic',max_spins:3,grace_days:1,guarantee_at:0,early_from:2,early_percent:0,budget:30,overhead:0},
   cash_budget:0,prizes:[{role:'regular',kind:'points',quantity:3,unit_cost:10,points_days:5,value:20,label:'نقاط'}]};
 const campaign=await call('admin','select public.admin_reward_wheel_create($1)',[JSON.stringify(data)]);
 await c.sell('Mira',id(7498));
 const prior=await c.place('Mira',id(7499),[{product_id:id(1),qty:1,profit:2}]);
 await call('admin',"select public.admin_reward_wheel_set_state($1,'active')",[campaign]);
 await c.deliver(prior);
 const tick=async(day,hour=12)=>(await raw(`select naturecare_private.wheel_reminder_tick(
   (date_trunc('day',now() at time zone 'Asia/Damascus')+make_interval(days=>$1,hours=>$2)) at time zone 'Asia/Damascus') n`,[day,hour]))[0].n;
 await assert.rejects(call('Mira','select naturecare_private.wheel_reminder_tick()'));
 assert.equal(await tick(1),0,'no reminder for orders placed before activation, even if delivered later');
 for(const n of [7501,7502])await c.sell('Mira',id(n));
 assert.equal(await tick(1,8),0);
 assert.equal(await tick(1),1);
 assert.equal(await tick(2),0);
 await c.sell('Mira',id(7503));
 assert.equal(await tick(1,18),0);
 assert.equal(await tick(2),1);
 assert.equal((await raw('select reserved_spins from naturecare_private.reward_wheel_campaigns where id=$1',[campaign]))[0].reserved_spins,0);
 const w=await call('Mira','select public.marketer_reward_wheel()');
 assert.equal(w.spins,1);
 assert.equal(await tick(3),0);
 assert.equal(await tick(6,17),1);
 assert.deepEqual((await raw('select reason from naturecare_private.wheel_reminders order by local_day')).map(x=>x.reason),['near','ready','expiry']);
});
