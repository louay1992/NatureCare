// Keep the original routines inside this test database only. Compare old and
// new JSON under the same team, room, claims, data and transaction clock.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');
const {REALTIME_STUB}=require('./realtime-stub.cjs');

test('team showcases and customer chat | batch lookup parity and scope',async t=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const db=new PGlite();
  let stubbed=false;
  const oldNames=['supervisor_team_showcases','team_showcase_numbers','showcase_changes','showcase_offer_checks',
    'customer_chat_list','customer_chat_message_json'];
  const s=await shop(t,db,{beforeMigration:async name=>{
    if(!stubbed){await db.exec(REALTIME_STUB);stubbed=true;}
    if(!name.endsWith('_showcase_chat_batches.sql'))return;
    await db.exec('create schema previous_lists; grant usage on schema previous_lists to authenticated');
    const old=(await db.query(`select pg_get_functiondef(oid) ddl from pg_proc where proname=any($1)
      and pronamespace in ('public'::regnamespace,'naturecare_private'::regnamespace)`,[oldNames])).rows;
    assert.equal(old.length,oldNames.length);
    for(const {ddl} of old){
      await db.exec(ddl.replace(new RegExp('(?:naturecare_private|public)\\.('+oldNames.join('|')+')\\(','g'),'previous_lists.$1('));
    }
  }});
  const {c}=s;
  await c.marketer('Nour',id(21),id(121),'Nour','0900000802',c.teams.A,'sup');
  await c.marketer('Nada',id(22),id(122),'Nada','0900000803',c.teams.A,'sup');
  await c.marketer('Lina',id(23),id(123),'Lina','0900000804',c.teams.B,'supB');
  await c.call('Nour','select marketer_save_profit($1,$2)',[id(1),15]);
  await c.call('Nour','select marketer_save_profit($1,$2)',[id(4),5]);
  const draft=await c.call('Nour','select showcase_open()');
  await c.call('Nour','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,offers:[
    {id:'rose-gift',kind:'gift',product_id:id(1),buy_qty:2,gift_product_id:id(4),ends_at:null},
  ]}),draft.draft_revision]);
  const layla=await s.customer('0944500001','ليلى');
  await s.call(layla,'select customer_link($1,false)',[s.codes.sara]);
  await c.raw('update naturecare_private.customer_chat_settings set enabled=true');
  await t.test('approved members, independent profits, gifts and one member without a store',async()=>{
    await db.exec("reset role;begin;set local track_functions='all'");
    try{
      const counts=async()=>Object.fromEntries((await c.raw(`select funcname,sum(calls)::int n from pg_stat_xact_user_functions
        where funcname in ('member_profits','showcase_gift_in_stock','showcase_gift_map') group by funcname`)).map(x=>[x.funcname,x.n]));
      const a=await counts();
      const before=await c.call('sup','select previous_lists.supervisor_team_showcases($1)',[c.teams.A]);
      const b=await counts();
      const after=await c.call('sup','select supervisor_team_showcases($1)',[c.teams.A]);
      const d=await counts();
      assert.deepEqual(after,before);
      assert.deepEqual(after.members.map(m=>m.name),['Nada','Nour','Sara']);
      assert.equal(after.members[2].customers,1);
      assert.equal(b.member_profits-(a.member_profits||0),2);
      assert.equal(d.member_profits-b.member_profits,0);
      assert.equal(b.showcase_gift_in_stock-(a.showcase_gift_in_stock||0),1);
      assert.equal(d.showcase_gift_in_stock-b.showcase_gift_in_stock,0);
      assert.equal(d.showcase_gift_map-(b.showcase_gift_map||0),1);
      await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.Nour]);
      const suspended=await c.call('sup','select supervisor_team_showcases($1)',[c.teams.A]);
      assert.deepEqual(suspended,await c.call('sup','select previous_lists.supervisor_team_showcases($1)',[c.teams.A]));
      assert.equal(suspended.members[1].counts,null);
    }finally{await db.exec('rollback');}
    await assert.rejects(c.call('supB','select supervisor_team_showcases($1)',[c.teams.A]),/غير مسموح/);
  });
  await t.test('replies can point outside the page, never outside the room',async()=>{
    const first=await s.call(layla,'select customer_chat_send($1,$2,$3,$4)',
      [s.codes.sara,id(9001),'هل يتوفر هذا المنتج؟',JSON.stringify({product_id:id(1)})]);
    const room=first.room.id;
    for(let i=1;i<=5;i++)await c.call('Sara','select seller_chat_send($1,$2,$3,null,$4)',[room,id(9100+i),'جواب '+i,first.message.id]);
    const read=async(ns,side,after,before,limit)=>(await c.raw(`select ${ns}.customer_chat_list(r,$2,$3,$4,$5) answer
      from naturecare_private.customer_chat_rooms r where r.id=$1`,[room,side,after,before,limit]))[0].answer;
    for(const side of ['customer','seller']){
      for(const args of [[null,null,3],[null,5,2],[1,null,40],[6,null,40]]){
        const old=await read('previous_lists',side,...args);
        const now=await read('naturecare_private',side,...args);
        assert.deepEqual(now,old);
        if(args[0]===1){
          assert.equal(now.messages.length,5);
          assert.ok(now.messages.every(m=>m.reply.id===first.message.id && m.reply.mine===(side==='customer')));
        }
      }
    }
    const wrongRoom=await c.raw(`select naturecare_private.customer_chat_message_with_reply(
      x,'seller',null,jsonb_populate_record(r,jsonb_build_object('room_id',$2::uuid)))->'reply' reply
      from naturecare_private.customer_chat_messages x join naturecare_private.customer_chat_messages r on r.id=x.reply_to
      where x.room_id=$1 limit 1`,[room,id(888)]);
    assert.deepEqual(wrongRoom,[{reply:null}]);
  });
});
