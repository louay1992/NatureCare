// «معرض الزبائن», phase 3 (decision ق18): NatureCare's offers appear in every showcase; she may hide one from hers,
// unless the administration marks it «تظهر عند الجميع».
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const OIL=id(4);
const day=86400000, iso=ms=>new Date(Date.now()+ms).toISOString();

test('customer showcase | she hides a NatureCare offer, unless the administration shows it to everyone',async()=>{
 const c=await company('shoh');
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  const offer=(await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم الزيت',description:'',
   kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',discount_value:20,starts_at:iso(-day),ends_at:iso(5*day),active:true})])).id;
  const hide=async hidden=>{const s=await c.call('Mira','select showcase_open()');
   return c.call('Mira','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,hidden_offers:hidden}),s.draft_revision]);};
  let state=await hide([offer]);
  assert.deepEqual(state.draft.hidden_offers,[offer]);
  assert.equal(state.company_offers.find(o=>o.id===offer).hidden,true);
  await assert.rejects(hide([id(999)]),/عرض NatureCare غير موجود/);
  for(const role of ['Mira','sup'])await assert.rejects(c.call(role,'select admin_offer_everywhere($1,true)',[offer]),/للإدارة/);
  assert.equal((await c.call('admin','select admin_offer_everywhere($1,true)',[offer])).everywhere,true);
  state=await hide([offer]);
  assert.deepEqual([state.draft.hidden_offers,state.company_offers.find(o=>o.id===offer).hidden],[[],false]);
 }finally{await c.db.close();}
});
