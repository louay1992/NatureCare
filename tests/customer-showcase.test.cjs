// «معرض الزبائن» (customer showcase) on the real migration chain. A seller (marketer or supervisor) edits a draft of
// her showcase, prices products as the customer will see them, and publishes. Only products with a profit inside the
// current ceiling reach customers; publishing freezes the profit, and saving a new profit changes only the draft.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const ROSE=id(1), OIL=id(4);

async function setup(prefix){
 const c=await company(prefix);
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 const [{category_id}]=await c.raw('select category_id from products where id=$1',[ROSE]);
 c.category=category_id;
 await c.as('admin');
 await c.save('product',ROSE,{category_id,profit_cap:20,published:true,...card('rose')});
 await c.save('product',OIL,{category_id,profit_cap:20,published:true,...card('oil')});
 c.open=role=>c.call(role,'select showcase_open()');
 c.saveDraft=(role,draft,revision)=>c.call(role,'select showcase_save($1::jsonb,$2)',[JSON.stringify(draft),revision]);
 c.publish=(role,revision)=>c.call(role,'select showcase_publish($1)',[revision]);
 c.status=(role,status)=>c.call(role,'select showcase_set_status($1)',[status]);
 c.profit=(role,product,amount)=>c.call(role,'select marketer_save_profit($1,$2)',[product,amount]);
 c.line=(state,product)=>state.products.find(p=>p.id===product);
 return c;
}
const card=name=>({description:name,media:[{kind:'image',url:'https://images.example/'+name+'.png',alt:name}]});
const identity=(name='معرض ميرا')=>({display_name:name,bio:'منتجات طبيعية للعناية',welcome:'أهلاً بكِ',cover:'rose',
 reply_hours:{from:'09:00',to:'21:00'}});

test('customer showcase | draft, pricing, publishing and access',async t=>{
 const c=await setup('shwc');
 try{
  await t.test('opening creates one private draft store per seller with a stable public code',async()=>{
   const first=await c.open('Mira');
   assert.match(first.store.code,/^[A-HJ-NP-Z2-9]{6}$/);
   assert.match(first.store.code,/[A-Z]/);
   assert.equal(first.store.status,'draft');
   assert.equal(first.store.published_revision,0);
   assert.equal(first.store.link,'https://shop.nature-care.net/s/'+first.store.code);
   assert.equal(first.draft.identity.display_name,'Mira');
   assert.equal(first.draft_revision,0);
   // «روتيني» (20261216010000) sits right after her picks.
   assert.deepEqual(first.draft.sections,['picks','routines','collections','offers','categories']);
   const again=await c.open('Mira');
   assert.equal(again.store.code,first.store.code);
   assert.equal(await c.count('select count(*) n from seller_stores'),1);
   const rose=c.line(first,ROSE);
   assert.deepEqual([rose.status,rose.live,rose.price,rose.max_profit,rose.profit,rose.customer_price],['no_profit',false,110,22,null,null]);
   assert.deepEqual(first.counts,{live:0,ready:0,partial:0,no_profit:2,over_ceiling:0,hidden:0});
   const sup=await c.open('sup');
   assert.notEqual(sup.store.code,first.store.code);
   assert.deepEqual([c.line(sup,ROSE).price,c.line(sup,ROSE).max_profit],[100,20]);
  });

  await t.test('only sellers open a showcase and the tables stay closed to browsers',async()=>{
   for(const role of ['admin','manager','deputy','cap1'])await assert.rejects(c.open(role),/للمسوّقة والمشرفة/);
   await assert.rejects(c.call('Mira','select * from seller_showcases'),/permission denied/);
   await assert.rejects(c.call('Mira','select * from showcase_publications'),/permission denied/);
   await c.db.exec('reset role; set role anon');
   await assert.rejects(c.one('select showcase_open()'),/permission denied/);
  });

  await t.test('the draft is validated and guarded by its revision',async()=>{
   const base={identity:identity(),picks:[ROSE],hidden:[],collections:[{id:'dry-skin',name:'روتين البشرة الجافة',product_ids:[ROSE,OIL]}],
    category_order:[c.category],sections:['collections','picks','categories','offers']};
   await assert.rejects(c.saveDraft('Mira',{...base,identity:identity('م')},0),/اسم المعرض/);
   await assert.rejects(c.saveDraft('Mira',{...base,picks:[id(999)]},0),/مختاراتي/);
   await assert.rejects(c.saveDraft('Mira',{...base,picks:['not-a-uuid']},0),/مختاراتي/);
   await assert.rejects(c.saveDraft('Mira',{...base,collections:[{id:'x',name:'أ',product_ids:[ROSE]}]},0),/اسم المجموعة/);
   await assert.rejects(c.saveDraft('Mira',{...base,collections:[{id:'x',name:'فارغة',product_ids:[]}]},0),/منتجاً واحداً/);
   await assert.rejects(c.saveDraft('Mira',{...base,identity:{...identity(),cover:'neon'}},0),/غلاف/);
   await assert.rejects(c.saveDraft('Mira',{...base,identity:{...identity(),reply_hours:{from:'25:00',to:'21:00'}}},0),/ساعات الرد/);
   await assert.rejects(c.saveDraft('Mira',{...base,sections:['picks','picks']},0),/الأقسام/);
   const saved=await c.saveDraft('Mira',{...base,picks:[ROSE,ROSE],identity:{...identity(),display_name:'  معرض ميرا  '}},0);
   assert.equal(saved.draft_revision,1);
   assert.deepEqual(saved.draft.picks,[ROSE]);
   assert.equal(saved.draft.identity.display_name,'معرض ميرا');
   assert.deepEqual(saved.draft.sections,['collections','picks','routines','categories','offers']);
   await assert.rejects(c.saveDraft('Mira',base,0),/تغيّر المعرض/);
   const [{display_name,status}]=await c.raw('select display_name,status from seller_stores where seller_auth_id=$1',[c.who('Mira').uid]);
   assert.deepEqual([display_name,status],['Mira','draft']);
  });

  await t.test('a product reaches customers only with a profit inside its ceiling',async()=>{
   await c.profit('Mira',ROSE,10);
   await c.profit('Mira',OIL,0);
   const state=await c.open('Mira');
   const rose=c.line(state,ROSE), oil=c.line(state,OIL);
   assert.deepEqual([rose.status,rose.profit,rose.customer_price,rose.live],['ready',10,120,false]);
   assert.deepEqual([oil.status,oil.customer_price],['no_profit',null]);
   assert.deepEqual(state.changes.published.map(x=>[x.id,x.price]),[[ROSE,120]]);
   assert.equal(state.changes.unpublished,1);
   assert.equal(state.changes.identity.includes('display_name'),true);
  });

  await t.test('publishing freezes the profits, copies the identity and tells her what is missing',async()=>{
   const before=await c.open('Mira');
   await assert.rejects(c.publish('Mira',before.draft_revision-1),/تغيّر المعرض/);
   const {state,summary}=await c.publish('Mira',before.draft_revision);
   assert.equal(summary.revision,1);
   assert.deepEqual(summary.published.map(x=>[x.id,x.price]),[[ROSE,120]]);
   assert.equal(summary.unpublished,1);
   assert.deepEqual([state.store.status,state.store.published_revision],['active',1]);
   assert.deepEqual([c.line(state,ROSE).live,c.line(state,ROSE).live_price,c.line(state,OIL).live],[true,120,false]);
   assert.equal(state.changes.count,0);
   const [store]=await c.raw('select display_name,bio,welcome,cover,reply_hours,status from seller_stores where seller_auth_id=$1',[c.who('Mira').uid]);
   assert.deepEqual(store,{display_name:'معرض ميرا',bio:'منتجات طبيعية للعناية',welcome:'أهلاً بكِ',cover:'rose',
    reply_hours:{from:'09:00',to:'21:00'},status:'active'});
   const notes=await c.raw("select title,body,target from naturecare_private.marketer_notices where member_id=$1 and target='showcase'",[c.members.Mira]);
   assert.equal(notes.length,1);
   assert.match(notes[0].body,/1 منتج/);
   assert.match(notes[0].body,/سعّريه من «أسعار زبائني»/);
   await assert.rejects(c.publish('Mira',state.draft_revision),/لا تغييرات/);
   assert.equal(await c.count('select count(*) n from showcase_publications'),1);
  });

  // The owner's brief, 25 December 2026: the price saved in the product gallery is the store's price at once.
  await t.test('a new profit is her store\'s price at once, with nothing left to publish',async()=>{
   await c.profit('Mira',ROSE,15);
   const state=await c.open('Mira');
   const rose=c.line(state,ROSE);
   assert.deepEqual([rose.published_profit,rose.live_price,rose.customer_price],[15,125,125]);
   assert.deepEqual([state.changes.prices,state.changes.count,state.store.published_revision],[[],0,1]);
  });

  await t.test('a lower ceiling withdraws the product until she reprices it',async()=>{
   await c.as('admin');
   await c.raw(`update naturecare_private.marketer_tier_versions set bands='[{"until":null,"rate":5}]' where revision=1`);
   const state=await c.open('Mira');
   const rose=c.line(state,ROSE);
   assert.deepEqual([rose.status,rose.live,rose.max_profit,rose.live_price],['over_ceiling',false,5.5,null]);
   assert.equal(state.counts.over_ceiling,1);
   assert.equal(state.counts.live,0);
  });

  await t.test('hiding a priced product keeps it from customers',async()=>{
   await c.as('admin');
   await c.raw(`update naturecare_private.marketer_tier_versions set bands='[{"until":null,"rate":20}]' where revision=1`);
   await c.profit('Mira',OIL,5);
   let state=await c.open('Mira');
   state=await c.saveDraft('Mira',{...state.draft,hidden:[OIL]},state.draft_revision);
   assert.equal(c.line(state,OIL).status,'hidden');
   assert.deepEqual(state.changes.published,[]);
   const {state:after}=await c.publish('Mira',state.draft_revision);
   assert.deepEqual([c.line(after,OIL).live,c.line(after,ROSE).live],[false,true]);
   assert.deepEqual(after.published.hidden,[OIL]);
  });

  await t.test('she can pause and resume a published showcase',async()=>{
   await assert.rejects(c.status('sup','paused'),/انشري معرضكِ أولاً/);
   assert.equal((await c.status('Mira','paused')).store.status,'paused');
   await assert.rejects(c.status('Mira','draft'),/الحالة/);
   assert.equal((await c.status('Mira','active')).store.status,'active');
  });

  await t.test('a supervisor publishes at the administration price with her own profit',async()=>{
   await c.profit('sup',ROSE,10);
   const state=await c.open('sup');
   const {summary}=await c.publish('sup',state.draft_revision);
   assert.deepEqual(summary.published.map(x=>[x.id,x.price]),[[ROSE,110]]);
   const notes=await c.raw("select title from naturecare_private.leader_notices where user_id=$1 and kind='showcase'",[c.who('sup').uid]);
   assert.equal(notes.length,1);
  });

  await t.test('a showcase starts with no pinned products and no photos of her own',async()=>{
   const state=await c.open('Mira');
   assert.deepEqual(state.draft.pins??null,[]);
   assert.deepEqual([state.draft.identity.photo,state.draft.identity.cover_photo,state.store.photo,state.store.cover_photo],[null,null,null,null]);
  });

  await t.test('she pins at most four catalogue products, each with a short line of her own',async()=>{
   const state=await c.open('Mira');
   const save=pins=>c.saveDraft('Mira',{...state.draft,pins},state.draft_revision);
   await assert.rejects(save([{id:id(999),note:''}]),/المنتجات المثبّتة/);
   await assert.rejects(save([{id:ROSE,note:5}]),/المنتجات المثبّتة/);
   await assert.rejects(save({id:ROSE}),/المنتجات المثبّتة/);
   await assert.rejects(save([{id:ROSE,note:'x'.repeat(81)}]),/80 حرفاً/);
   const many=[ROSE,OIL,id(2),id(3),id(5)].map(p=>({id:p,note:''}));
   await assert.rejects(save(many),/أربعة|المنتجات المثبّتة/);
   const saved=await save([{id:OIL,note:'  أستعمله كل صباح  '},{id:ROSE},{id:OIL,note:'مكرر'}]);
   assert.deepEqual(saved.draft.pins,[{id:OIL,note:'أستعمله كل صباح'},{id:ROSE,note:''}]);
   assert.equal(saved.changes.arrangement,true);
  });

  await t.test('her notice about unpublished products opens the showcase from the bell',async()=>{
   const sup=(await c.call('sup','select marketer_activity()')).notices.find(n=>n.title==='منتجات لم تُنشر في معرضكِ');
   assert.equal(sup?.target,'showcase');
   const mira=(await c.call('Mira','select marketer_activity()')).notices.find(n=>n.title==='منتجات لم تُنشر في معرضكِ');
   assert.equal(mira?.target,'showcase');
  });
 }finally{await c.db.close();}
});
