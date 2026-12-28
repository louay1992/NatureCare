// «ساعدني بالتسعير» for her own customers (owner's brief, 25 December 2026), on the real migration chain. She sends the
// rates and what her screen showed; the server prices every piece itself, in one operation with one undo.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

const day=86400000, iso=ms=>new Date(Date.now()+ms).toISOString();
const LIMITS=[1000,2000,3000,4000,5000];
const rates=(...values)=>({limits:LIMITS,values});

// Lina sells for team A (10% above the administration's price); the administration caps every profit at 20%.
async function seller(t,prefix,{who='m1'}={}){
 const c=await company(prefix);
 t.after(()=>c.db.close());
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rima','0933000072',c.teams.A,'sup');
 c.desk=(w=who)=>c.call(w,'select seller_pricing_desk()');
 // What her screen counts from the catalogue it holds: the pieces a plan changes, before she applies it.
 c.expect=async(plan,scope=null,w=who)=>{
  const doc=await c.call(w,w==='sup'?'select supervisor_storefront_catalog()':'select commerce_catalog()'),prefs=(await c.desk(w)).prefs;
  const out={count:0,products:0,after:0,before:0,high:0};
  for(const card of doc.products){
   let any=false;
   for(const sku of card.options??[card]){
    const [now=null,pinned=false,,base=null]=prefs[sku.id]??[];
    // Under a company offer, a profit saved on another price belongs to the regular price: it stays hers.
    if((card.offer||sku.offer)&&prefs[sku.id]&&base!==sku.price)continue;
    if(pinned||!(sku.price>0)||sku.available===false||(scope&&card.category_id!==scope))continue;
    const rate=plan.values[plan.limits.filter(l=>sku.price>l).length];
    let gain=rate?Math.max(Math.round(Math.round(sku.price*100)*(10000+Math.round(rate*100))/1e6)-sku.price,0):0;
    if(gain>sku.max_profit)gain=Number.isInteger(sku.price)?Math.floor(sku.max_profit):sku.max_profit;
    if(gain===now)continue;
    any=true;out.count++;out.after+=gain;out.before+=now??0;
   }
   if(any)out.products++;
  }
  return out;
 };
 c.apply=async(plan,extra={},w=who)=>c.call(w,'select seller_apply_plan($1::jsonb)',[JSON.stringify({op:randomUUID(),plan,slot:null,template:null,scope:null,
  expect:await c.expect(plan,extra.scope??null,w),...extra})]);
 c.undo=(ticket,op=randomUUID(),w=who)=>c.call(w,'select seller_undo_pricing($1,$2)',[ticket,op]);
 // The administration's own offer on some products: 20% off, since yesterday.
 c.offer=products=>c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم الشركة',description:'',kind:'discount',scope:'products',
  product_ids:products,discount_type:'percent',discount_value:20,starts_at:iso(-day),ends_at:iso(5*day),active:true})]);
 c.amounts=async(w=who)=>Object.fromEntries(Object.entries((await c.desk(w)).prefs).map(([k,v])=>[k,v[0]]));
 return c;
}

test('one tap prices every piece at its tier, for a marketer and for a supervisor who sells',async t=>{
 const c=await seller(t,'spa');
 for(const who of ['m1','sup']){
  const done=await c.apply(rates(10,9,8,7,6,5),{},who);
  assert.equal(done.status,'ok');
  // Lina pays 110 and 55 with her team's margin: 10% is 11, and 5.5 is rounded to a whole price, 61. Her supervisor pays
  // the administration's 100 and 50.
  const got=await c.amounts(who);
  assert.deepEqual([got[id(1)],got[id(4)]],who==='m1'?[11,6]:[10,5]);
  assert.equal(done.products,Object.keys(got).length);
 }
 // The two real customer presets previously failed at 50% on the first band.
 await c.raw('update products set marketer_profit_cap=50 where app_published');
 const initial=(await c.call('admin','select admin_catalogue()')).marketer_tiers;
 await c.call('admin','select admin_save_marketer_tiers($1::jsonb)',[JSON.stringify({
  revision:initial.revision,scope:'all',enabled:true,bands:[{until:500,rate:100},{until:1000,rate:50},{until:null,rate:0}]
 })]);
 await c.raw('update products set marketer_profit_cap=null where id=$1',[id(4)]);
 for(const who of ['m1','sup']){
  for(const values of [[60,50,40,35,30,20,15,12],[70,60,50,40,30,20,20,15]]){
   const plan={limits:[500,1000,2000,3000,4000,5000,6000],values};
   let out=await c.apply(plan,{},who);
   // If the warning count changed, confirm the server preview without changing rates.
   if(out.status==='changed'&&out.found)out=await c.apply(plan,{expect:out.found},who);
   assert.equal(out.status,'ok');assert.equal(out.count,2);
   assert.equal((await c.amounts(who))[id(1)],values[0]*(who==='m1'?110:100)/100);
  }
 }
 const quote=profit=>c.call('m1','select commerce_quote_order($1,$2,$3::jsonb)',
  [c.province,c.area,JSON.stringify([{product_id:id(4),qty:1,profit}])]);
 await quote(55);
 await assert.rejects(quote(55.01),/السقف/);
});

test('the same operation sent twice is done once, even after a lost answer',async t=>{
 const c=await seller(t,'spb'), plan=rates(10,9,8,7,6,5), op=randomUUID(), expect=await c.expect(plan);
 const first=await c.apply(plan,{op,expect});
 await c.call('m1','select marketer_save_profit($1,$2)',[id(1),3]);
 const again=await c.apply(plan,{op,expect});
 assert.deepEqual([first.replayed,again.replayed,again.status,again.count],[undefined,true,'ok',first.count]);
 assert.equal((await c.amounts())[id(1)],3,'nothing is written a second time');
 await assert.rejects(c.apply(rates(1,2,3,4,5,6),{op}),/راجعي العملية/);
});

test('a price that moved between her screen and the tap writes nothing, and she is told what moved',async t=>{
 const c=await seller(t,'spc'), plan=rates(10,9,8,7,6,5), expect=await c.expect(plan);
 await c.raw('update products set price=120 where id=$1',[id(1)]);
 const late=await c.apply(plan,{expect});
 assert.deepEqual([late.status,late.reason,late.prefs],['changed','prices',{}]);
 assert.equal((await c.apply(plan)).status,'ok');
});

test('a profit she saved on another device after her screen counted is not written over',async t=>{
 const c=await seller(t,'spd'), plan=rates(10,9,8,7,6,5), expect=await c.expect(plan);
 await c.call('m1','select marketer_save_profit($1,$2)',[id(1),4]);
 assert.deepEqual([(await c.apply(plan,{expect})).status,await c.amounts()],['changed',{[id(1)]:4}]);
});

test('a plan of the administration that changed is not applied under its old name',async t=>{
 const c=await seller(t,'spe'), plan=(await c.desk()).book.percent[1], expect=await c.expect(plan);
 assert.equal((await c.apply(plan,{slot:1,expect})).status,'ok');
 await c.raw("update naturecare_private.gallery_plans set plans=jsonb_set(plans,'{percent,1,values,0}','13')");
 const late=await c.apply(plan,{slot:1});
 assert.deepEqual([late.status,late.reason],['changed','plan']);
});

test('a rate above the administration\'s ceiling names the tier and its limit, and prices nothing',async t=>{
 const c=await seller(t,'spf');
 const over=await c.apply(rates(25,9,8,7,6,5));
 assert.deepEqual([over.status,over.tiers,over.prefs],['limits',[{tier:0,max:20}],{}]);
 assert.equal((await c.apply(rates(20,9,8,7,6,5))).status,'ok');
});

test('pinned prices stay out, under a company offer too: only what can change is counted and changed',async t=>{
 const c=await seller(t,'spg');
 await c.offer([id(4)]);
 for(const [p,amount] of [[id(1),0],[id(4),3]])await c.call('m1','select marketer_save_profit($1,$2)',[p,amount]);
 await c.raw('update naturecare_private.marketer_saved_profits set pinned=true');
 assert.equal((await c.apply(rates(10,9,8,7,6,5))).status,'nothing');
 const {prefs}=await c.desk();
 assert.deepEqual([prefs[id(1)].slice(0,2),prefs[id(4)].slice(0,2)],[[0,true],[3,true]],'a pinned zero stays zero and pinned');
});

test('her desk says on which price each profit was saved, and the installed apps read what they always read',async t=>{
 const c=await seller(t,'spm');
 for(const [who,price] of [['m1',110],['sup',100]]){
  await c.call(who,'select marketer_save_profit($1,$2)',[id(1),7]);
  const [amount,pinned,version]=(await c.call(who,'select seller_pricing_workspace()')).prefs[id(1)];
  assert.deepEqual((await c.desk(who)).prefs,{[id(1)]:[amount,pinned,version,price]});
  assert.deepEqual((await c.call(who,'select seller_pricing_workspace()')).prefs,{[id(1)]:[7,false,version]});
 }
});

test('an unpriced product under a company offer is priced on the offer price',async t=>{
 const c=await seller(t,'spn');
 await c.offer([id(4)]);
 // Lina pays 44 for the oil during the offer, not 55: 10% of it is 4.
 const done=await c.apply(rates(10,9,8,7,6,5),{expect:{count:2,products:2,after:15,before:0,high:0}});
 assert.deepEqual([done.status,await c.amounts()],['ok',{[id(1)]:11,[id(4)]:4}]);
});

test('a profit saved before the company offer stays as it is, and counts nowhere',async t=>{
 const c=await seller(t,'spo');
 await c.call('m1','select marketer_save_profit($1,$2)',[id(4),5]);
 await c.raw(`update naturecare_private.marketer_tier_versions set bands='[{"until":60,"rate":20},{"until":null,"rate":10}]' where revision=1`);
 await c.offer([id(4)]);
 const done=await c.apply(rates(10,9,8,7,6,5),{expect:{count:1,products:1,after:11,before:0,high:0}});
 assert.deepEqual([done.status,done.count,done.prefs[id(4)][0],done.prefs[id(4)][3]],['ok',1,5,55]);
 // The oil still allows 20%, but it is not hers to move now: the tier's limit is that of the other product, 10%.
 const over=await c.apply(rates(15,9,8,7,6,5),{expect:{count:1,products:1,after:16,before:11,high:0}});
 assert.deepEqual([over.status,over.tiers],['limits',[{tier:0,max:10}]]);
 // A profit saved without its price is not known to be the offer's: it stays too.
 await c.raw('update naturecare_private.marketer_saved_profits set saved_base=null where product_id=$1',[id(4)]);
 const next=await c.apply(rates(9,9,8,7,6,5),{expect:{count:1,products:1,after:10,before:11,high:0}});
 assert.deepEqual([next.status,await c.amounts()],['ok',{[id(1)]:10,[id(4)]:5}]);
});

test('the ceiling of a company offer holds, and another plan changes what was priced during it',async t=>{
 const c=await seller(t,'spp');
 await c.offer([id(4)]);
 // The oil sells at 40 instead of 50: Lina pays 44 and may earn 8.80 on it, her supervisor pays 40 and may earn 8.
 for(const [who,price] of [['m1',44],['sup',40]]){
  assert.deepEqual([(await c.apply(rates(10,9,8,7,6,5),{},who)).status,(await c.amounts(who))[id(4)]],['ok',4]);
  // 20% is 9 for Lina, above what the offer lets her earn.
  const again=await c.apply(rates(20,9,8,7,6,5),{},who);
  const [amount,pinned,,base]=again.prefs[id(4)];
  assert.deepEqual([again.status,again.count,amount,pinned,base],['ok',2,8,false,price]);
 }
});

test('a price given during a company offer follows into her store, and its profit stays when the offer ends',async t=>{
 const c=await seller(t,'spq');
 await c.offer([id(4)]);
 await c.apply(rates(10,9,8,7,6,5));
 const open=await c.call('m1','select showcase_open()');
 const {state}=await c.call('m1','select showcase_publish($1)',[open.draft_revision]);
 const store=async()=>{await c.db.exec('reset role;set role anon');
  try{return Object.fromEntries((await c.db.query('select customer_store($1) r',[state.store.code])).rows[0].r.products.map(p=>[p.id,p.price]));}
  finally{await c.db.exec('reset role');}};
 assert.deepEqual(await store(),{[id(1)]:121,[id(4)]:48});
 await c.raw("update product_offers set ends_at=now()-interval '1 minute'");
 assert.deepEqual([await store(),(await c.amounts())[id(4)]],[{[id(1)]:121,[id(4)]:59},4]);
 // Without the offer the oil is priced as any other product, whatever price its profit was saved on.
 const after=await c.apply(rates(10,9,8,7,6,5));
 assert.deepEqual([after.count,after.prefs[id(4)][0],after.prefs[id(4)][3]],[1,6,55]);
});

test('undo during a company offer takes back the price it gave',async t=>{
 const c=await seller(t,'spr');
 await c.call('m1','select marketer_save_profit($1,$2)',[id(1),3]);
 await c.offer([id(4)]);
 const done=await c.apply(rates(10,9,8,7,6,5)), back=await c.undo(done.ticket);
 assert.deepEqual([done.count,back.status,back.restored,back.kept,await c.amounts()],[2,'ok',2,0,{[id(1)]:3}]);
});

test('the options of one family under a company offer: each follows its own saved price',async t=>{
 const c=await seller(t,'sps');
 await c.raw("update products set family_name='Rose',option_name='الحجم',option_value='كبير' where id=$1",[id(1)]);
 await c.raw("update products set family_id=$1,option_value='صغير',option_position=1 where id=$2",[id(1),id(4)]);
 await c.call('m1','select marketer_save_profit($1,$2)',[id(4),5]);
 await c.offer([id(1)]);
 // Both sell at 88 now; the small one was priced on 110.
 const done=await c.apply(rates(10,9,8,7,6,5));
 assert.deepEqual([done.status,done.count,done.products,await c.amounts()],['ok',1,1,{[id(1)]:9,[id(4)]:5}]);
});

test('a scope prices its category alone, and each scope remembers its own last plan',async t=>{
 const c=await seller(t,'sph');
 await c.as('admin');
 const oils=await c.save('category',null,{name:'Oils'});
 await c.save('product',id(4),{category_id:oils,profit_cap:20,published:true,description:'x',media:[]});
 const done=await c.apply(rates(12,9,8,7,6,5),{scope:oils});
 assert.deepEqual([Object.keys(await c.amounts()),done.applied[oils].values[0],done.applied['']],[[id(4)],12,undefined]);
 const all=await c.apply(rates(10,9,8,7,6,5));
 assert.deepEqual([all.applied[''].values[0],all.applied[oils].values[0]],[10,12]);
});

test('undo puts back the whole last batch once, keeps a newer edit, and moves the published store with it',async t=>{
 const c=await seller(t,'spi');
 await c.apply(rates(10,9,8,7,6,5));
 const open=await c.call('m1','select showcase_open()');
 const {state}=await c.call('m1','select showcase_publish($1)',[open.draft_revision]);
 const store=async()=>{await c.db.exec('reset role;set role anon');
  try{return Object.fromEntries((await c.db.query('select customer_store($1) r',[state.store.code])).rows[0].r.products.map(p=>[p.id,p.price]));}
  finally{await c.db.exec('reset role');}};
 assert.deepEqual(await store(),{[id(1)]:121,[id(4)]:61});
 const done=await c.apply(rates(15,9,8,7,6,5));
 assert.deepEqual(await store(),{[id(1)]:127,[id(4)]:63});
 await c.call('m1','select marketer_save_profit($1,$2)',[id(4),2]);
 const op=randomUUID(), undone=await c.undo(done.ticket,op);
 assert.deepEqual([undone.status,undone.restored,undone.kept,undone.undo],['ok',1,1,null]);
 assert.deepEqual(await store(),{[id(1)]:121,[id(4)]:57});
 assert.deepEqual(undone.applied[''].values[0],10,'the plan before it is the last plan again');
 assert.equal((await c.undo(done.ticket,op)).replayed,true);
 assert.equal((await c.undo(done.ticket)).status,'gone');
});

test('undo removes prices that did not exist, and is gone after ten minutes',async t=>{
 const c=await seller(t,'spj');
 let done=await c.apply(rates(10,9,8,7,6,5));
 const undone=await c.undo(done.ticket);
 assert.deepEqual([undone.prefs,undone.applied],[{},{}]);
 done=await c.apply(rates(10,9,8,7,6,5));
 await c.raw("update naturecare_private.gallery_receipt set written_at=now()-interval '11 minutes'");
 assert.equal((await c.undo(done.ticket)).status,'gone');
});

test('an installed app still undoes a batch of the new screen',async t=>{
 const c=await seller(t,'spk'), done=await c.apply(rates(10,9,8,7,6,5));
 const old=await c.call('m1','select seller_commit_pricing($1::jsonb)',[JSON.stringify({op:'undo',ticket:done.undo.ticket})]);
 assert.deepEqual(old.prefs,{});
});

test('one seller\'s operation, receipt and library are never another\'s',async t=>{
 const c=await seller(t,'spl'), plan=rates(10,9,8,7,6,5), tid=randomUUID();
 const done=await c.apply(plan,{save:{id:tid,name:'قالبي'}});
 assert.equal((await c.undo(done.ticket,randomUUID(),'m2')).status,'gone');
 assert.deepEqual([(await c.desk('m2')).templates,(await c.desk('m2')).applied],[[],{}]);
 await assert.rejects(c.call('m2','select seller_pricing_template($1::jsonb)',[JSON.stringify({action:'save',id:tid,name:'لي',...plan,version:1})]),/غير موجود/);
 await assert.rejects(c.call('cap1','select seller_pricing_desk()'));
 await assert.rejects(c.call('m1','select * from naturecare_private.seller_pricing_templates'),/permission denied/);
});

test('pinning a price from its place keeps the last batch undoable, and undo leaves what she pinned',async t=>{
 const c=await seller(t,'spk'), done=await c.apply(rates(10,9,8,7,6,5));
 const pin=(ids,on,w='m1')=>c.call(w,'select seller_pin_prices($1::uuid[],$2)',[ids,on]);
 const held=await pin([id(1)],true);
 assert.deepEqual([held.prefs[id(1)].slice(0,2),held.undo.ticket],[[11,true],done.ticket]);
 assert.deepEqual((await pin([id(1)],true)).prefs[id(1)],held.prefs[id(1)],'pinned twice is pinned once');
 const back=await c.undo(done.ticket);
 assert.deepEqual([back.status,back.kept],['ok',1]);
 assert.deepEqual(await c.amounts(),{[id(1)]:11});
 assert.equal((await pin([id(1)],false)).prefs[id(1)][1],false);
 // A price she never saved has nothing to pin, and another seller's prices stay hers.
 assert.deepEqual((await pin([id(4)],true)).prefs[id(4)],undefined);
 await c.apply(rates(10,9,8,7,6,5),{},'m2');
 await pin([id(1)],true);
 assert.equal((await c.desk('m2')).prefs[id(1)][1],false);
});

test('custom amounts are excluded by default and restored with their source on undo',async t=>{
 const c=await seller(t,'ipb'), plan=rates(10,9,8,7,6,5);
 for(const who of ['m1','sup']){
  const sku=id(1);
  const x=await c.call(who,'select seller_save_item_choice($1::jsonb)',[JSON.stringify({id:sku,base:who==='sup'?100:110,amount:2,op:randomUUID(),source:'custom'})]);
  assert.equal(x.prefs[sku][4],'custom');
  const e=await c.expect(plan,null,who);
  const skip=await c.apply(plan,{expect:{...e,count:e.count-1,products:e.products-1,before:e.before-2,after:e.after-(who==='sup'?10:11)}},who);
  assert.equal(skip.status,'ok');
  assert.equal(skip.prefs[sku][0],2);
  const all=await c.apply(plan,{include_custom:true},who);
  assert.equal(all.count,1);
  assert.notEqual(all.prefs[sku][4],'custom');
  const undo=await c.undo(all.ticket,randomUUID(),who);
  assert.equal(undo.prefs[sku][4],'custom');
  assert.equal(undo.prefs[sku][0],2);
 }
});

test('reviewing pins is atomic, scoped, replayable and reversible for both seller roles',async t=>{
 const c=await seller(t,'rpa');
 for(const who of ['m1','sup']){
  const base=who==='m1'?110:100,plan=rates(10,9,8,7,6,5);
  await c.apply(plan,{},who);
  const a=id(1),b=id(4),pinned=await c.call(who,'select seller_pin_prices($1::uuid[],true)',[[a,b]]);
  const [amount,,version]=pinned.prefs[a];
  const expect={count:1,products:1,before:amount,after:0,high:0};
  const request={op:randomUUID(),expect,release_pins:{[a]:[version,base+amount,base]}};
  const run=extra=>c.apply(rates(0,0,0,0,0,0),{...request,...extra},who);
  for(const bad of [{scope:randomUUID()},{release_pins:{[a]:['stale',base+amount,base]}},{release_pins:{[a]:[version,base+amount,base+1]}},{expect:{...expect,count:0}}]){
   const no=await run(bad);assert.equal(no.status,'changed');assert.deepEqual(no.prefs,pinned.prefs);
  }
  const done=await run({});
  assert.deepEqual([done.status,done.released,done.changed_products,done.prefs[a].slice(0,2),done.prefs[b]],['ok',1,1,[0,false],pinned.prefs[b]]);
  assert.equal((await run({})).replayed,true);
  const back=await c.undo(done.ticket,randomUUID(),who);
  assert.deepEqual(back.prefs[a].slice(0,2),[amount,true]);
  const same=await c.apply(plan,{expect:{...expect,after:amount},release_pins:{[a]:[back.prefs[a][2],base+amount,base+amount]}},who);
  assert.deepEqual([same.status,same.changed_products,same.released,same.prefs[a][1]],['ok',0,1,false]);
 }
});
