// «معرض الزبائن», phase 3 of its rebuild (docs/customer-app-plan.ar.md §5.2.1, decisions ق16–ق20): her own offers and
// NatureCare's offers in her showcase, on the real migration chain.
// - NatureCare's offers appear in every showcase with their products; she may hide one, unless the administration marks
//   it «تظهر عند الجميع» (ق18).
// - Her offers come out of her profit only: a discount never takes the price below her own price (the company price after
//   NatureCare's offer), and a free piece (1+1, 2+1, a gift) costs her its company price out of her profit in the same order
//   (ق16, ق20). She sees what each offer leaves her before she publishes it.
// - Only an offer that holds when she publishes reaches her customers; the review tells her which ones will not, and why.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);
const day=86400000, iso=ms=>new Date(Date.now()+ms).toISOString();

async function setup(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.open=role=>c.call(role,'select showcase_open()');
 c.saveDraft=(role,draft,revision)=>c.call(role,'select showcase_save($1::jsonb,$2)',[JSON.stringify(draft),revision]);
 c.publish=(role,revision)=>c.call(role,'select showcase_publish($1)',[revision]);
 c.profit=(role,product,amount)=>c.call(role,'select marketer_save_profit($1,$2)',[product,amount]);
 c.saveOffer=data=>c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify(data)]);
 c.everywhere=(role,offer,on)=>c.call(role,'select admin_offer_everywhere($1,$2)',[offer,on]);
 // Saves her draft with these offers (and NatureCare offers she hides), from the state she has now.
 c.offers=async(role,offers,hidden)=>{const s=await c.open(role);
  return c.saveDraft(role,{...s.draft,offers,...(hidden?{hidden_offers:hidden}:{})},s.draft_revision);};
 c.check=(state,offer)=>state.offer_checks.find(x=>x.id===offer);
 return c;
}
// NatureCare's 20% off the oil: the administration price of 50 becomes 40, and 44 for Mira after her supervisor's 10%.
const companyOffer={title:'خصم الزيت',description:'',kind:'discount',scope:'products',product_ids:[OIL],discount_type:'percent',
 discount_value:20,starts_at:iso(-day),ends_at:iso(5*day),active:true};

test('customer showcase | her offers and NatureCare offers',async t=>{
 const c=await setup('shof');
 let natureCare;
 try{
  await t.test('a showcase starts with no offers of hers and shows NatureCare offers with their products',async()=>{
   natureCare=(await c.saveOffer(companyOffer)).id;
   const state=await c.open('Mira');
   assert.deepEqual([state.draft.offers,state.draft.hidden_offers,state.offer_checks],[[],[],[]]);
   const shown=state.company_offers.find(o=>o.id===natureCare);
   assert.deepEqual([shown.title,shown.kind,shown.product_ids,shown.everywhere,shown.hidden],['خصم الزيت','discount',[OIL],false,false]);
  });

  await t.test('publishing carries only her offers that hold',async()=>{
   await c.profit('Mira',ROSE,10);
   const saved=await c.offers('Mira',[
    {id:'rose-off',kind:'discount',product_id:ROSE,discount_type:'amount',discount_value:5,ends_at:null},
    {id:'oil-off',kind:'discount',product_id:OIL,discount_type:'amount',discount_value:5,ends_at:null}]);
   const {state}=await c.publish('Mira',saved.draft_revision);
   assert.deepEqual(state.published.offers.map(o=>o.id),['rose-off']);
  });

  await t.test('an offer kept back is not a change to publish',async()=>{
   assert.equal((await c.open('Mira')).changes.arrangement,false);
  });

  await t.test('the review names each offer kept back and why',async()=>{
   assert.deepEqual((await c.open('Mira')).changes.offers_blocked,[{id:'oil-off',status:'not_visible'}]);
  });
 }finally{await c.db.close();}
});
