// «closed» is the customer's phone off: the order is still in the captain's hand and needs a call, like «no_answer».
// The two Nature AI readers of orders treat it so: the owner's shift reading counts it among the captain's open orders,
// and the seller's order review gives it the same reason as «no_answer» instead of reading it as ended. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company}=require('./goals-fixture.cjs');

test('Nature AI reads a phone off as an open order that needs a call, never as an ended one',async t=>{
  const c=await company('aiclosed');
  t.after(()=>c.db.close());
  await c.marketer('seller','00000000-0000-4000-8000-000000000951','00000000-0000-4000-8000-000000000952','بائعة','0900000951',c.teams.A,'sup');
  const item=[{product_id:c.id(1),qty:1,profit:2}];
  const off=await c.place('seller',c.id(961),item),silent=await c.place('seller',c.id(962),item),done=await c.place('seller',c.id(963),item);
  await c.call('cap1','select set_order_status($1,$2,null)',[off,'closed']);
  await c.call('cap1','select set_order_status($1,$2,null)',[silent,'no_answer']);
  await c.deliver(done);
  const number=async o=>Number((await c.raw('select order_no from orders where id=$1',[o]))[0].order_no);
  const [offNo,silentNo]=[await number(off),await number(silent)];

  await t.test('the owner\'s shift reading counts the phone off among the captain\'s open orders',async()=>{
    const rows=(await c.raw("select naturecare_private.nature_ai_owner_rows('shift') r"))[0].r||[];
    const sami=rows.find(r=>r.captain==='Sami');
    assert.ok(sami,'the captain has open orders');
    assert.deepEqual(sami.refs.map(Number).sort(),[offNo,silentNo].sort(),'the phone off and the no answer, not the delivered order');
    assert.equal(Number(sami.open_count),2);
  });

  await t.test('the seller\'s order review gives the phone off the same reason as no answer',async()=>{
    const uid=c.who('seller').uid,granted='2026-12-24T09:00:00Z';
    const scope={role:'marketer',teamId:c.teams.A,storeId:uid,accountId:uid,environment:'lab',mode:'personal'};
    await c.raw(`update naturecare_private.nature_ai_lab set revision=7,paused='{}',
      settings='{"enabled":true,"skills":["sale.prepare"],"accounts":["web-sellers-v1"],"roles":["marketer"]}'`);
    await c.raw(`insert into naturecare_private.nature_ai_permissions(scope,purpose,granted_at,expires_at)
      values($1,'assistant',$2,now()+interval '1 day')`,[scope,granted]);
    await c.raw(`insert into naturecare_private.nature_ai_routes(task) values('orders')
      on conflict (task) do update set policy=jsonb_set(naturecare_private.nature_ai_routes.policy,'{provider}','"local"')`);
    await c.db.exec('reset role;set role service_role');
    const review=await c.one('select nature_ai_order_review($1,$2)',[scope,{days:7,revision:7,granted}]);
    await c.db.exec('reset role');
    const reason=Object.fromEntries(review.highlights.map(h=>[Number(h.order_no),h.reason]));
    assert.equal(reason[silentNo],'contact');
    assert.equal(reason[offNo],'contact','a phone off is a call to make, not an ended order');
    assert.equal(review.counts.closed,1);
  });
});
