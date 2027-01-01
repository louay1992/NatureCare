// Sales 8.0 on the whole migration chain. All business events use the existing writers.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const arabic=n=>String(n).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);

test('the sales statement reads one spendable ledger for the supervisor and both manager roles',async t=>{
  const c=await company('sl8');
  t.after(()=>c.db.close());
  const read=(role,filter={})=>c.call(role,'select sales_manager_statement($1::jsonb)',[JSON.stringify(filter)]);
  const insights=(role,days=30)=>c.call(role,'select sales_manager_insights($1)',[days]);
  const uid=role=>c.who(role).uid;
  const general=uid('deputy'),line=uid('manager');
  const setup=async()=>{
    // Old deputy and manager seats alone must not grant the new workspace.
    for(const role of ['deputy','manager','admin','cap1'])await assert.rejects(read(role),e=>e.code==='42501');
    await c.raw("update naturecare_private.staff_accounts set role='manager',name='هديل' where user_id=$1",[general]);
    await c.raw("insert into naturecare_private.sales_profiles(user_id,general_id,assigned_by) values($1,null,$3),($2,$1,$3)",[general,line,uid('admin')]);
    await c.raw("update sales_teams set manager_id=$1 where id=$2",[general,c.teams.B]);
    await c.raw("update sales_teams set name='الفريق ألف و أربع مائة و خمس و سبعون' where id=$1",[c.teams.A]);
    await c.marketer('ma',id(61),id(71),'ليلى','0933000071',c.teams.A,'sup');
    await c.marketer('mb',id(62),id(72),'رنا','0933000072',c.teams.B,'supB');
    await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1,enabled:true,fee:1,min:2})]);
    await assert.rejects(read('ma'),e=>e.code==='42501');
    assert.equal(await c.one("select has_function_privilege('anon','public.sales_manager_statement(jsonb)','execute')"),false);
    await c.db.exec('reset role');
    assert.equal(await c.one("select has_function_privilege('authenticated','naturecare_private.sales_statement_search_key(text)','execute')"),false);
    await assert.rejects(read('manager',{userId:general}),/خيارات/);
    await assert.rejects(read('manager',{from:'2026-01-01',to:'2025-01-01'}),/الفترة/);
    assert.equal((await read('deputy')).count,0);
  };
  await setup();
  const order=await c.sell('ma',id(5001),3);
  const direct=await c.sell('mb',id(5002),4);
  const [{order_no:no,team_no:teamNo}]=await c.raw('select o.order_no,t.team_no from orders o join sales_teams t on t.id=o.origin_team_id where o.id=$1',[order]);

  await t.test('snapshotted direct and indirect entitlements, team scopes and Arabic exact search',async()=>{
    const top=await read('deputy'), child=await read('manager'), sup=await read('sup');
    assert.deepEqual(top.sums,[0,0,8,3]);
    assert.deepEqual(child.sums,[0,0,6,0]);
    assert.deepEqual(sup.sums,[0,30,0,0]);
    assert.equal(sup.rows[0].customer,null);
    assert.equal(top.available,await c.balance('deputy'));
    assert.equal(child.available,await c.balance('manager'));
    assert.equal(child.rows[0].route,null);
    assert.equal(top.rows.length,2);
    assert.deepEqual(top.rows.map(x=>[x.orderId,x.source,x.base,x.delta,x.customer]),[[direct,2,400,8,null],[order,3,300,3,null]]);
    assert.equal(top.rows[1].supervisor,'هدى المشرفة');
    assert.equal(top.rows[1].route,'مديرة');
    for(const query of ['طلب رقم '+arabic(no),'رقم الطلب '+arabic(no),'الفريق '+arabic(teamNo),
      'الفريق الف وأربع مائة وخمس وسبعون','هدى المشرفة','مديرة']){
      const filtered=await read('deputy',{query});
      assert.deepEqual(filtered.rows,[top.rows[1]],query);
      assert.deepEqual([filtered.available,filtered.count,filtered.delta],[11,1,3]);
      assert.deepEqual(filtered.period,top.period);
    }
    assert.equal((await read('manager',{teamId:c.teams.B})).count,0);
    assert.equal((await read('supB',{uid:top.rows[1].uid})).count,0);
    assert.equal((await read('manager',{query:'طلب '+arabic(no)+'999'})).count,0);
    const all=await read('deputy',{asc:true,asOf:top.asOf});
    assert.deepEqual(all.rows,top.rows.slice().reverse());
    const page=await read('deputy',{limit:1});
    assert.equal(page.next,'1');
    const older=await read('deputy',{limit:1,before:page.next,asOf:page.asOf});
    assert.deepEqual([...page.rows,...older.rows],top.rows);
    assert.equal(older.next,null);
    await assert.rejects(read('deputy',{before:page.next}),/خيارات/);
    await assert.rejects(read('manager',{before:page.next,asOf:page.asOf}),/تغيّر/);
  });

  await t.test('personal sale is separate from supervising the team',async()=>{
    const list=JSON.stringify([{product_id:id(1),qty:1,profit:10}]);
    const quote=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,list]);
    const own=await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
      [id(5003),quote.revision,c.province,c.area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
    assert.equal((await read('sup')).available,30);
    await c.deliver(own);
    const sup=await read('sup',{source:0});
    assert.deepEqual(sup.sums,[10,30,0,0]);
    assert.deepEqual([sup.available,sup.count,sup.delta,sup.rows[0].customer],[40,1,10,'Adel']);
    assert.equal((await read('deputy',{query:'Adel'})).count,0);
  });

  await t.test('partial return references only the matching historical share, including after a rate change',async()=>{
    const old=await read('deputy',{limit:1});
    await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:7,deputy_rate:4})]);
    const [{item}]=await c.raw('select id item from order_items where order_id=$1',[order]);
    const items=JSON.stringify([{item_id:item,qty:1}]);
    const ctx=await c.call('admin','select order_return_context($1)',[order]);
    await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(5101),order,ctx.revision,items,'مرتجع جزئي']);
    await assert.rejects(read('deputy',{before:old.next,asOf:old.asOf}),/تغيّر/);
    for(const [role,unit] of [['deputy',1],['manager',2],['sup',10]]){
      const pair=await read(role,{query:'طلب '+no});
      assert.equal(pair.count,2);
      const [ret,credit]=pair.rows;
      assert.deepEqual([ret.kind,ret.delta,ret.original,pair.delta],['return',-unit,credit.uid,2*unit]);
      assert.deepEqual((await read(role,{uid:ret.original})).rows,[credit]);
      assert.equal(ret.before-unit,ret.after);
      assert.equal(pair.available,await c.balance(role));
      assert.equal(pair.period.open+pair.period.plus-pair.period.minus,pair.period.close);
    }
  });

  await t.test('posting the hold lowers available only once, even on replay, settlement or release',async()=>{
    const before=await read('deputy');
    const payout=(key,n)=>c.call('deputy','select earnings_request_withdrawal($1,$2,$3)',[id(key),n,c.area]);
    await payout(5201,5);
    await payout(5201,5);
    const held=await read('deputy',{kind:'payout'});
    assert.deepEqual([held.available,held.held,held.book,held.count,held.delta],[before.available-5,5,before.available,1,-5]);
    assert.equal(held.rows[0].fee,1);
    await c.call('admin','select earnings_admin_withdrawal($1,true,$2)',[id(5201),'صُرف']);
    await assert.rejects(read('deputy',{kind:'payout',asOf:held.asOf}),/تغيّر/);
    const paid=await read('deputy',{kind:'payout'});
    assert.deepEqual([paid.available,paid.book,paid.held,paid.count,paid.delta],[held.available,held.available,0,2,-5]);
    const [receipt,reservation]=paid.rows;
    assert.deepEqual([receipt.kind,receipt.face,receipt.delta,receipt.original],['paid',5,0,reservation.uid]);
    assert.equal(receipt.before,receipt.after);
    await payout(5202,3);
    await c.call('admin','select earnings_admin_withdrawal($1,false,$2)',[id(5202),'أعيد']);
    const cancelled=await read('deputy',{kind:'payout',asc:true});
    assert.deepEqual(cancelled.rows.map(x=>[x.kind,x.delta]),[['hold',-5],['paid',0],['hold',-3],['release',3]]);
    assert.equal(cancelled.rows[3].original,cancelled.rows[2].uid);
    assert.deepEqual([cancelled.available,cancelled.held,cancelled.sums],[held.available,0,before.sums]);
    assert.equal(cancelled.available,await c.balance('deputy'));
    const {heldOpen,heldClose,heldIn,heldOut}=cancelled.period;
    assert.deepEqual([heldOpen,heldClose,heldIn,heldOut],[0,0,8,8]);
    assert.equal(cancelled.filtered,true);
    assert.deepEqual(cancelled.period.sums,before.sums);
  });

  await t.test('earnings history, team rankings and batch pending projections follow actual payable snapshot shares',async()=>{
    await assert.rejects(insights('ma'),e=>e.code==='42501');
    await assert.rejects(insights('deputy',60),/اختاري/);
    const awaiting=await c.place('ma',id(6001),[{product_id:id(1),qty:2,profit:2},{product_id:id(4),qty:3,profit:2}]);
    const second=await c.place('mb',id(6002),[{product_id:id(1),qty:1,profit:2}]);
    const cancelled=await c.place('ma',id(6003),[{product_id:id(1),qty:1,profit:1}]);
    await c.call('cap1','select cancel_order($1,$2)',[cancelled,'إلغاء الطلب']);
    const list=JSON.stringify([{product_id:id(1),qty:2,profit:4},{product_id:id(4),qty:3,profit:5}]);
    const quote=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,list]);
    const own=await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
      [id(6004),quote.revision,c.province,c.area,JSON.stringify({name:'Sara',phone:'0933111112',address:'Mazza street 2'}),list]);
    await c.raw(`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,applied,products,required)
      values ($1,$2,'{}','{}','profit',3,380,7,23,'offered',true,'[]',false)
      on conflict(id) do update set extra=3,payer='profit',applied=true`,[own,uid('sup')]);
    // A delivered carrier parcel is still unearned until the company receives payment.
    await c.db.exec(`reset role;set session_replication_role=replica;
      insert into shipping_companies(id,name) values('${id(950)}','Carrier');
      update orders set status='delivered',fulfillment_type='shipping',shipping_company_id='${id(950)}',
        shipping_stage='delivered_by_carrier',cod_state='due_from_carrier',delivered_at=now() where id='${second}';
      set session_replication_role=origin`);
    for (const role of ['deputy','manager','sup']){
      const snap=await insights(role);
      const current=await read(role);
      assert.equal(snap.available,current.available);
      assert.deepEqual(snap.current,current.sums);
      assert.deepEqual(snap.previous,[0,0,0,0]);
      const expected=await c.raw(`select o.id, p.role,p.amount from orders o
        cross join lateral naturecare_private.order_share_participants(o.id) p
        where o.id=any($1::uuid[]) and p.user_id=$2 and p.amount<>0 order by o.order_no desc`,[[awaiting,second,own],uid(role)]);
      assert.deepEqual(snap.pending.map(x=>[x.orderId,x.source,x.amount,x.awaitingCarrier]),
        expected.map(p=>[p.id,{supervisor_sale:0,supervisor:1,manager:2,deputy:3}[p.role],Number(p.amount),p.id===second]));
      assert.equal(snap.pending.some(x=>x.orderId===cancelled),false);
      if(role==='sup'){
        assert.deepEqual(snap.teams,[]);
        assert.equal(snap.pending.find(x=>x.orderId===own).amount,20,'the express supplement is removed only once');
      }
      for(const r of snap.teams){
        const result=await read(role,{teamId:r.teamId,source:r.source});
        assert.equal(r.net,result.delta);
        assert.equal(r.orders,new Set(result.rows.map(x=>x.orderId)).size);
      }
    }
    // A real historical ledger credit belongs to different windows for 7 and 14 days.
    await c.raw(`insert into naturecare_private.ledger_entries(user_id,kind,role,amount,reason,dedupe_key,created_at)
      values($1,'order_profit','manager',42,'سابقة','sl8-week',now()-interval '8 days')`,[general]);
    const week=await insights('deputy',7),fortnight=await insights('deputy',14);
    assert.deepEqual(week.previous,[0,0,42,0]);
    assert.equal(fortnight.current[2],week.current[2]+42);
    assert.deepEqual(fortnight.pending,week.pending);
    await c.deliver(awaiting);
    const earned=await insights('deputy',7);
    assert.equal(earned.pending.some(x=>x.orderId===awaiting),false);
    assert.equal(earned.available,week.available+week.pending.find(x=>x.orderId===awaiting).amount);
  });

  await t.test('the signed opening, closing and source balances survive team transfers and untitled entries',async()=>{
    const prior=await read('manager');
    await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);
    const removed=await read('manager');
    assert.deepEqual([removed.available,removed.sums,removed.count],[prior.available,prior.sums,prior.count]);
    assert.ok(removed.rows.every(x=>x.team===null && x.supervisor===null && x.route===null));
    assert.equal((await read('manager',{teamId:c.teams.A})).count,0);
    await assert.rejects(read('sup'),e=>e.code==='42501');
    // Two historical admin postings at the Damascus midnight boundary.
    await c.raw(`insert into naturecare_private.ledger_entries(user_id,kind,amount,reason,dedupe_key,created_at)
      values($1,'admin_reward',10,'سابقة','sl8-opening',((now() at time zone 'Asia/Damascus')::date-2)::timestamp at time zone 'Asia/Damascus' - interval '1 second'),
        ($1,'admin_deduction',-14,'حسم','sl8-deduct',((now() at time zone 'Asia/Damascus')::date-2)::timestamp at time zone 'Asia/Damascus')`,[line]);
    const [{day}]=await c.raw("select ((now() at time zone 'Asia/Damascus')::date-2)::text as day");
    const period=await read('manager',{from:day,to:day,kind:'deduct'});
    assert.deepEqual(period.period,{from:day,to:day,open:10,close:-4,plus:0,minus:14,
      heldOpen:0,heldClose:0,heldIn:0,heldOut:0,sums:[0,0,0,0]});
    assert.deepEqual([period.count,period.rows[0].before,period.rows[0].after,period.rows[0].source],[1,10,-4,null]);
    assert.equal(period.available,prior.available-4);
    assert.equal(period.available,await c.balance('manager'));
  });
});
