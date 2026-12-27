// A postponed order carries its new appointment wherever the console reads the order: the list, the full order and the
// export (20261231031000_console_order_appointment.sql), so the console can say «مؤجل إلى الغد، من 2 إلى 5».
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {consolePeople,at,same,id}=require('./support/console-people.cjs');

test('an order says when its new appointment is',async t=>{
 const {db,raw,call,order,postpone}=await consolePeople();
 const row=async(who,no)=>(await call(who,'admin_order_directory',{p_filters:JSON.stringify({search:String(no)})})).rows.find(r=>r.order_no===no);
 try{
  const first=await order(1),second=await order(2);await order(3);
  const from=at(20),to=at(23),remind=at(19);
  const f=await postpone(first,20,{p_deliver_from:from,p_deliver_to:to,p_remind_at:remind,p_note:'ملاحظة داخلية'});

  await t.test('the list, the full order and the export carry it, for the accounts that read orders',async()=>{
   for(const who of ['full','ordersRead','ordersWrite']){
    const full=await call(who,'admin_order_details',{p_order:first}),exported=(await call(who,'admin_order_export',{p_filters:'{}'})).orders.find(o=>o.order_no===1);
    for(const o of [await row(who,1),full,exported]){
     assert.deepEqual(Object.keys(o.postponed).sort(),['confirmed','deliver_from','deliver_to','id','outcome','postpone_count','reason','remind_at','version'],who);
     assert.ok(same(o.postponed.deliver_from,from)&&same(o.postponed.deliver_to,to)&&same(o.postponed.remind_at,remind));
     assert.deepEqual([o.postponed.id,o.postponed.version,o.postponed.confirmed,o.postponed.reason,o.postponed.postpone_count,o.postponed.outcome],[f.id,1,false,'customer_request',1,null]);
     // The captain's internal note stays in the follow-ups section.
     assert.ok(!JSON.stringify(o).includes('ملاحظة داخلية'));
    }
   }
  });
  await t.test('an order without one says so: never postponed, a call reminder only, or resumed',async()=>{
   await raw("update orders set status='no_answer' where id=$1",[second]);
   await call('captain','captain_set_call_reminder',{p_order:second,p_due:at(2),p_request:randomUUID()});
   assert.equal((await row('full',2)).postponed,null);assert.equal((await row('full',3)).postponed,null);
   await postpone(second,30);assert.equal((await row('full',2)).postponed.postpone_count,1);
   await call('captain','captain_resume_order',{p_order:second});
   assert.equal((await row('full',2)).postponed,null);
   assert.equal((await call('full','admin_order_details',{p_order:second})).postponed,null);
  });
  await t.test('a cancelled order has no appointment left',async()=>{
   await raw("update orders set status='cancelled' where id=$1",[first]);
   assert.equal((await row('full',1)).postponed,null);
  });
  await t.test('the phones of the captain and the marketer are on the order already, for the accounts that read orders',async()=>{
   for(const who of ['full','ordersRead'])for(const o of [await row(who,3),await call(who,'admin_order_details',{p_order:id(103)})])
    assert.deepEqual([o.captain,o.captain_phone,o.marketer,o.marketer_phone],['سامي','0944000001','ربى','0966000001'],who);
   const full=await call('ordersRead','admin_order_details',{p_order:id(103)});
   assert.deepEqual([full.supervisor,full.manager],[{name:'آلاء',phone:'0955000001'},{name:'رشا',phone:'0955000002'}]);
  });
  await t.test('nobody else reads them',async()=>{
   for(const who of ['followupsWrite','catalogue','captain','marketer',null]){
    await assert.rejects(call(who,'admin_order_directory',{p_filters:'{}'}));await assert.rejects(call(who,'admin_order_details',{p_order:first}));
   }
  });
 }finally{await db.close();}
});
