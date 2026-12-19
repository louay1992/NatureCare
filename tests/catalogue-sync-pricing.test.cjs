// T7 of the change-only catalogue (catalogue-delta spec §6, §14, owner's correction §20.1), part 2: margins, settings,
// tiers, guidance and provinces. Every step is followed by one sync per viewer; the assembled catalogue must equal a
// fresh full read. Price-only changes travel as field patches with zero full cards, even when they touch every card of
// a team (its default margin) or every product (a wide tier revision); a team's wide patch is computed once and kept
// for its other members (§20.1). Another team's change sends a viewer nothing.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');
const {P}=require('./support/catalogue-delta-fixture.cjs');

const VIEWERS=['A1','A2','B1','sup','supB'];
const total=(stats,key,who=Object.keys(stats))=>who.reduce((n,v)=>n+stats[v][key],0);
const none=(stats,who)=>{for(const v of who)assert.equal(stats[v].cards+stats[v].patches+stats[v].removed,0,`${v} gets nothing`);};

test('catalogue sync | margins, settings, tiers, guidance and provinces as field patches',async t=>{
 const {c,check,states}=await syncFixture(t,{viewers:VIEWERS});
 await check('first download');
 const step=async(label,write)=>{await write();return check(label);};

 await t.test('a team pin patches that team only; out of range removes the card',async()=>{
  let s=await step('pin',()=>c.raw('insert into team_product_margins(team_id,product_id,margin) values($1,$2,7)',[c.teams.A,P(9)]));
  assert.equal(total(s,'cards'),0);assert.ok(s.A1.patches>=1);none(s,['B1','sup','supB']);
  s=await step('pin out of range',()=>c.raw('update team_product_margins set margin=99 where team_id=$1 and product_id=$2',[c.teams.A,P(9)]));
  assert.equal(total(s,'cards'),0);assert.ok(s.A1.removed>=1);none(s,['B1','sup','supB']);
  s=await step('pin blocked',()=>c.raw('update team_product_margins set margin=7,pin_blocked=true where team_id=$1 and product_id=$2',[c.teams.A,P(9)]));
  none(s,['B1','sup','supB']);
  s=await step('pin removed',()=>c.raw('delete from team_product_margins where team_id=$1 and product_id=$2',[c.teams.A,P(9)]));
  none(s,['B1','sup','supB']);
 });

 await t.test('the supervisor range flips only the pairs it moves',async()=>{
  let s=await step('range',()=>c.raw('update commerce_settings set supervisor_max=14'));
  none(s,['sup','supB']);
  s=await step('range back',()=>c.raw('update commerce_settings set supervisor_max=15'));
  none(s,['sup','supB']);
 });

 await t.test("a team's default margin: zero full cards, one computation for the team",async()=>{
  const before=Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches'));
  const s=await step('default margin',()=>c.raw('update sales_teams set default_margin=13 where id=$1',[c.teams.A]));
  assert.equal(total(s,'cards'),0,'no full card');
  assert.equal(total(s,'repairCards'),0,'no repair');
  const cards=states.A1.order.length;
  assert.ok(s.A1.patches>=cards,`A1: ${s.A1.patches} patches for ${cards} cards`);
  assert.equal(s.A2.patches,s.A1.patches);
  none(s,['B1','sup','supB']);
  const after=Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches'));
  assert.equal(after-before,s.A1.pages,'one memo row per page for team A, shared by A1 and A2');
  assert.equal(Number(await c.one('select count(distinct aud) from naturecare_private.catalogue_team_patches')),1,'team A only');
  const full=Buffer.byteLength(JSON.stringify(await c.call('A1','select commerce_catalog()')));
  assert.ok(s.A1.bytes<full/3,`patches ${s.A1.bytes} bytes against a full read of ${full}`);
  t.diagnostic(`default margin: ${s.A1.patches} patches, ${s.A1.bytes} bytes (full read ${full} bytes)`);
 });

 await t.test('another team changes: this viewer gets nothing',async()=>{
  const s=await step('team C margin',()=>c.raw('update sales_teams set default_margin=12 where id=$1',[c.teams.C]));
  none(s,VIEWERS);
 });

 await t.test('a wide tier revision, an open margin, guidance and a province rename',async()=>{
  let s=await step('tier revision',async()=>{
   await c.raw(`insert into naturecare_private.marketer_tier_versions(revision,enabled,bands)
    values(2,true,'[{"until":100,"rate":40},{"until":null,"rate":20}]')`);
   await c.raw('insert into naturecare_private.marketer_tier_products(revision,product_id) select 2,id from products');
  });
  assert.equal(total(s,'cards'),0,'a tier revision sends no full card');
  s=await step('open margin',()=>c.raw('insert into naturecare_private.open_seller_margins(product_id) values($1)',[P(4)]));
  assert.equal(total(s,'cards'),0);
  s=await step('guidance',()=>c.raw(`insert into naturecare_private.seller_guidance(revision,settings)
   select revision+1,settings||'{"enabled":false}' from naturecare_private.seller_guidance order by revision desc limit 1`));
  assert.equal(total(s,'cards'),0);
  for(const v of ['A1','B1'])assert.ok(s[v].answers[0].top,`${v} gets the new top-level keys`);
  s=await step('province rename',()=>c.raw("update delivery_provinces set name='Aleppo city' where id=$1",[c.provinceB]));
  assert.equal(total(s,'cards'),0,'the clearance cards are patched');
 });
});
