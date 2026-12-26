// «معارض الفريق» (docs/customer-app-plan.ar.md §5.3): a supervisor follows her team's showcases without editing them,
// with the numbers of each one as its marketer sees them, on the real migration chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);

test('supervisor | team showcases',async t=>{
 const c=await company('tshow');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000501',c.teams.A,'sup');
  await c.marketer('Nour',id(21),id(121),'Nour','0900000502',c.teams.A,'sup');
  await c.marketer('Lina',id(22),id(122),'Lina','0900000503',c.teams.B,'supB');
  await c.call('Mira','select marketer_save_profit($1,$2)',[ROSE,5]);
  const opened=await c.call('Mira','select showcase_open()');
  await c.call('Mira','select showcase_publish($1)',[opened.draft_revision]);

  await t.test('she sees each member of her team with the numbers of her showcase, and a member who never opened one',async()=>{
   const own=await c.call('Mira','select showcase_open()');
   const page=await c.call('sup','select supervisor_team_showcases($1)',[c.teams.A]);
   const mira=page.members.find(m=>m.id===c.members.Mira), nour=page.members.find(m=>m.id===c.members.Nour);
   assert.equal(page.members.length,2);
   assert.equal(mira.name,'Mira');
   assert.equal(mira.store.code,own.store.code);
   assert.equal(mira.store.published_revision,1);
   assert.deepEqual(mira.counts,own.counts);
   assert.equal(mira.changes,own.changes.count);
   assert.equal(mira.customers,0);
   assert.equal(nour.store,null);
  });

  await t.test('she opens a member\'s showcase as her customers see it: what she published, not her later draft',async()=>{
   await c.call('Mira','select marketer_save_profit($1,$2)',[OIL,3]);
   const before=await c.call('Mira','select showcase_open()');
   await c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...before.draft,picks:[ROSE]}),before.draft_revision]);
   const own=await c.call('Mira','select showcase_open()');
   const seen=await c.call('sup','select supervisor_team_showcase($1,$2)',[c.teams.A,c.members.Mira]);
   const line=(s,p)=>s.products.find(l=>l.id===p);
   assert.equal(seen.published,true);
   assert.equal(seen.member.name,'Mira');
   assert.deepEqual(seen.state.draft.picks,[]);
   assert.equal(seen.state.draft.identity.display_name,own.store.display_name);
   assert.equal(line(seen.state,ROSE).customer_price,line(own,ROSE).live_price);
   assert.equal(line(seen.state,OIL).customer_price,null);
   assert.deepEqual(seen.state.counts,own.counts);
   assert.equal((await c.call('sup','select supervisor_team_showcase($1,$2)',[c.teams.A,c.members.Nour])).state,null);
  });

  await t.test('only her own team: another supervisor and a marketer are refused, and her session stays hers',async()=>{
   await assert.rejects(c.call('supB','select supervisor_team_showcases($1)',[c.teams.A]),/غير مسموح/);
   await assert.rejects(c.call('supB','select supervisor_team_showcase($1,$2)',[c.teams.B,c.members.Mira]),/ليست في فريقكِ/);
   await assert.rejects(c.call('Mira','select supervisor_team_showcases($1)',[c.teams.A]),/غير مسموح/);
   assert.deepEqual((await c.call('supB','select supervisor_team_showcases($1)',[c.teams.B])).members.map(m=>m.name),['Lina']);
   // Within the same transaction, her own profits are still hers (none), never her member's.
   await c.as('sup');await c.db.query('begin');
   try{
    await c.one('select supervisor_team_showcase($1,$2)',[c.teams.A,c.members.Mira]);
    assert.deepEqual(await c.one('select marketer_profit_preferences()'),{});
   }finally{await c.db.query('rollback');}
  });

  await t.test('each member\'s numbers are her own, read from her team\'s one catalogue',async()=>{
   await c.call('Nour','select marketer_save_profit($1,$2)',[ROSE,7]);
   await c.call('Nour','select showcase_open()');
   await c.raw('update naturecare_private.marketer_saved_profits set amount=30 where membership_id=$1',[c.members.Nour]);
   const own=await c.call('Nour','select showcase_open()');
   const nour=(await c.call('sup','select supervisor_team_showcases($1)',[c.teams.A])).members.find(m=>m.id===c.members.Nour);
   assert.equal(own.counts.over_ceiling,1);
   assert.deepEqual(nour.counts,own.counts);
   assert.equal(nour.changes,own.changes.count);
   assert.equal(nour.store.published_revision,0);
  });

 }finally{await c.db.close();}
});

// «أثر تسعيري على الزبون» counts only what customers see now: the published version of an active showcase, its visible
// products and options, at her saved profits and today's prices. What each draft would add or hide is shown apart.
test('supervisor | price impact on the published showcases of her team',async t=>{
 const c=await company('tprice');
 try{
  const family=await c.call('admin','select admin_save_product_options($1,$2::jsonb)',[ROSE,
   JSON.stringify({option_name:'اللون',options:[{id:ROSE,value:'أحمر'},{value:'وردي'}]})]);
  const PINK=family.options[1].id;
  const member=async(name,n,phone)=>c.marketer(name,id(n),id(n+100),name,phone,c.teams.A,'sup');
  const publish=async(name,change=d=>d)=>{
   const open=await c.call(name,'select showcase_open()');
   const saved=await c.call(name,'select showcase_save($1::jsonb,$2)',[JSON.stringify(change(open.draft)),open.draft_revision]);
   return c.call(name,'select showcase_publish($1)',[saved.draft_revision]);
  };
  const profits=async(name,list)=>{for(const [p,v] of list)await c.call(name,'select marketer_save_profit($1,$2)',[p,v]);};
  const store=async name=>(await c.call(name,'select showcase_open()')).store.id;
  await member('Mira',30,'0900000601');await member('Sara',31,'0900000602');
  await member('Nour',32,'0900000603');await member('Rana',33,'0900000604');
  // Mira: Rose at 5 and its pink option at the full ceiling (22 of 110), Oil at 3. All published.
  await profits('Mira',[[ROSE,5],[PINK,22],[OIL,3]]);await publish('Mira');
  // Sara: Rose and pink at 22; her pink was frozen above today's ceiling, so her customers do not see it.
  await profits('Sara',[[ROSE,22],[PINK,22]]);await publish('Sara');
  await c.raw("update seller_showcases set prices=jsonb_set(prices,array[$2::text],'30') where store_id=$1",[await store('Sara'),PINK]);
  // Nour saved a profit and opened her showcase, but never published it.
  await profits('Nour',[[ROSE,22]]);await c.call('Nour','select showcase_open()');
  // Rana published, then stopped her showcase.
  await profits('Rana',[[ROSE,10]]);await publish('Rana');await c.call('Rana','select showcase_set_status($1)',['paused']);
  // After publishing, Mira saves a new Rose profit, which her customers pay at once, and hides Oil in her draft only.
  await profits('Mira',[[ROSE,8]]);
  const draft=await c.call('Mira','select showcase_open()');
  await c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,hidden:[OIL]}),draft.draft_revision]);

  const impact=async rate=>{
   const book=await c.call('sup','select supervisor_pricing_book($1)',[c.teams.A]);
   return c.call('sup','select supervisor_price_impact($1,$2,$3)',[c.teams.A,JSON.stringify({kind:'percent',rate,category:null}),book.revision]);
  };
  const row=(list,p)=>list.find(r=>r.id===p);

  await t.test('only published, active showcases count: never published and stopped ones stay out, at the prices customers pay now',async()=>{
   const up=await impact(15), rose=row(up.products,ROSE), oil=row(up.products,OIL);
   assert.equal(up.warn,10);
   // Mira (Rose 118 and pink 132) and Sara (Rose 132; her pink is above its ceiling). Not Nour, not Rana.
   assert.equal(rose.members,2);
   assert.deepEqual([rose.before,rose.after],[110,115]);
   assert.deepEqual(rose.customer_before,{min:118,max:132});
   assert.deepEqual(rose.customer_after,{min:123,max:137});
   assert.deepEqual([rose.withdrawn,rose.partial,rose.rise,rose.warn],[0,0,4.24,false]);
   // Oil is still on Mira's published showcase (she hid it only in her draft): 55 and 3, then 58 (whole liras) and 3.
   assert.equal(oil.members,1);
   assert.deepEqual([oil.customer_before,oil.customer_after,oil.rise],[{min:58,max:58},{min:61,max:61},5.17]);
   assert.deepEqual(up.summary,{products:2,members:2,rising:0,withdrawn:0,withdrawn_members:0,partial:0});
  });

  await t.test('profits saved for the next publish are shown apart, from each draft that can still be published',async()=>{
   const up=(await impact(15)).draft, rose=row(up.products,ROSE);
   // Mira at 8 and 22, Sara at 22 and 22, Nour at 22. Rana's showcase is stopped; Mira hid Oil in her draft.
   assert.equal(rose.members,3);
   assert.deepEqual(rose.customer_before,{min:118,max:132});
   assert.deepEqual(rose.customer_after,{min:123,max:137});
   assert.equal(rose.rise,4.24);
   assert.equal(row(up.products,OIL),undefined);
   assert.deepEqual(up.summary,{products:1,members:3,rising:0,withdrawn:0,withdrawn_members:0,partial:0});
  });

  await t.test('a lower margin withdraws what no longer fits its ceiling: a whole product, or one option of it',async()=>{
   const down=await impact(5), rose=row(down.products,ROSE);
   // The ceiling falls to 21: Sara's Rose (22) leaves her showcase, and Mira's pink (22) leaves while her red stays.
   assert.deepEqual([rose.members,rose.withdrawn,rose.partial],[2,1,1]);
   assert.deepEqual(rose.customer_after,{min:113,max:113});
   assert.equal(rose.rise,-4.24);
   assert.deepEqual([down.summary.withdrawn,down.summary.withdrawn_members,down.summary.partial],[1,1,1]);
   const later=row(down.draft.products,ROSE);
   assert.deepEqual([later.members,later.withdrawn,later.partial],[3,2,1]);
  });

  await t.test('the warning is for a rise above the administration\'s limit: at the limit no warning, above it a warning',async()=>{
   // Oil's customers pay 5.17% more, Rose's 4.24% at most.
   await c.as('admin');await c.save('limits',null,{min:5,max:15,customer_rise_warn:5.17});
   const at=await impact(15);
   assert.deepEqual([row(at.products,OIL).warn,row(at.products,ROSE).warn,at.summary.rising],[false,false,0]);
   await c.as('admin');await c.save('limits',null,{min:5,max:15,customer_rise_warn:5.16});
   const above=await impact(15);
   assert.deepEqual([above.warn,row(above.products,OIL).warn,row(above.products,ROSE).warn,above.summary.rising],[5.16,true,false,1]);
   await c.as('admin');await assert.rejects(c.save('limits',null,{min:5,max:15,customer_rise_warn:101}),/التنبيه/);
  });

  await t.test('the review changes nothing, and stays hers alone',async()=>{
   const before=await c.call('sup','select supervisor_pricing_book($1)',[c.teams.A]);
   await impact(15);
   const after=await c.call('sup','select supervisor_pricing_book($1)',[c.teams.A]);
   assert.equal(after.revision,before.revision);
   assert.equal(Number((await c.raw('select default_margin from sales_teams where id=$1',[c.teams.A]))[0].default_margin),10);
   await assert.rejects(c.call('supB','select supervisor_price_impact($1,$2,$3)',[c.teams.A,JSON.stringify({kind:'percent',rate:15,category:null}),before.revision]));
   await assert.rejects(c.call('Mira','select supervisor_price_impact($1,$2,$3)',[c.teams.A,JSON.stringify({kind:'percent',rate:15,category:null}),before.revision]));
  });
 }finally{await c.db.close();}
});
