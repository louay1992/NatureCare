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

  await t.test('before a new margin, she sees what her members\' customers will pay and which products leave their showcases',async()=>{
   // Rose sells to the team at 110 (10% on 100); a member's ceiling is 20% of that, 22. Mira keeps 5, Nour the full 22.
   await c.raw('update naturecare_private.marketer_saved_profits set amount=22 where membership_id=$1 and product_id=$2',[c.members.Nour,ROSE]);
   const impact=async rate=>{
    const book=await c.call('sup','select supervisor_pricing_book($1)',[c.teams.A]);
    return c.call('sup','select supervisor_price_impact($1,$2,$3)',[c.teams.A,JSON.stringify({kind:'percent',rate,category:null}),book.revision]);
   };
   const up=await impact(15), rose=up.products.find(p=>p.id===ROSE);
   assert.equal(up.warn,10);
   assert.equal(rose.members,2);
   assert.deepEqual([rose.before,rose.after],[110,115]);
   assert.deepEqual(rose.customer_before,{min:115,max:132});
   assert.deepEqual(rose.customer_after,{min:120,max:137});
   assert.equal(rose.withdrawn,0);
   assert.equal(rose.rise,4.35);
   assert.equal(rose.warn,false);
   // Oil carries Mira's profit too (saved earlier), so two products reach her customers.
   assert.deepEqual(up.summary,{products:2,members:2,rising:0,withdrawn:0,withdrawn_members:0});
   // A lower margin lowers the ceiling to 21: Nour's 22 leaves her showcase until she reprices it.
   const down=await impact(5), lower=down.products.find(p=>p.id===ROSE);
   assert.equal(lower.withdrawn,1);
   assert.deepEqual(lower.customer_after,{min:110,max:110});
   assert.equal(down.summary.withdrawn_members,1);
   // The administration sets the warning: a rise above it is flagged.
   await c.as('admin');await c.save('limits',null,{min:5,max:15,customer_rise_warn:3});
   const flagged=await impact(15);
   assert.equal(flagged.warn,3);
   assert.equal(flagged.products.find(p=>p.id===ROSE).warn,true);
   assert.equal(flagged.summary.rising,2);
   await c.as('admin');await assert.rejects(c.save('limits',null,{min:5,max:15,customer_rise_warn:101}),/التنبيه/);
   await assert.rejects(c.call('supB','select supervisor_price_impact($1,$2,$3)',[c.teams.A,JSON.stringify({kind:'percent',rate:15,category:null}),'x']));
  });
 }finally{await c.db.close();}
});
