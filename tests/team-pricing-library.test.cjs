// «فريقي ← تسعير المنتجات» (owner's brief, 25 December 2026): a supervisor's rates for one team, applied and saved in one
// operation, with that team's own library. Two teams of one supervisor never meet.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

async function desk(t,prefix){
 const c=await company(prefix);
 t.after(()=>c.db.close());
 await c.as('admin');
 c.teams.C=await c.save('team',null,{name:'Team C',join_code:prefix.toUpperCase()+'C2026',supervisor_email:c.emails.sup,default_margin:7});
 c.desk=(team='A',who='sup')=>c.call(who,'select supervisor_pricing_desk($1)',[c.teams[team]]);
 c.apply=async(rule,extra={},team='A')=>c.call('sup','select supervisor_apply_rates($1,$2::jsonb)',[c.teams[team],JSON.stringify({op:randomUUID(),rule,category:null,
  revision:(await c.desk(team)).revision,count:2,...extra})]);
 c.lib=(p,team='A',who='sup')=>c.call(who,'select supervisor_pricing_template($1,$2::jsonb)',[c.teams[team],JSON.stringify(p)]);
 c.prices=async(team='A')=>(await c.desk(team)).products.map(p=>p.before).sort((a,b)=>a-b);
 return c;
}
const bands=(...rates)=>({kind:'bands',preset:'custom',rates});

test('one tap prices one team; her other team keeps its own prices and its own library',async t=>{
 const c=await desk(t,'tla');
 assert.deepEqual([await c.prices('A'),await c.prices('C')],[[55,110],[54,107]]);
 const done=await c.apply(bands(12,11,10,9,8,7),{save:{id:randomUUID(),name:'صيفي'}});
 assert.deepEqual([done.status,done.count,done.saved,done.team],['ok',2,true,'Team A']);
 assert.deepEqual([await c.prices('A'),await c.prices('C')],[[56,112],[54,107]]);
 assert.deepEqual([done.library.map(x=>x.name),(await c.desk('C')).library],[['صيفي'],[]]);
 assert.deepEqual([done.applied[''].rule.rates[0],done.applied[''].template.name,(await c.desk('C')).applied],[12,'صيفي',{}]);
 assert.ok(done.library[0].last_used_at);
});

test('the same tap twice is one change, and a stale screen changes nothing',async t=>{
 const c=await desk(t,'tlb'), revision=(await c.desk()).revision, op=randomUUID();
 const first=await c.apply(bands(12,11,10,9,8,7),{op,revision});
 const again=await c.apply(bands(12,11,10,9,8,7),{op,revision});
 assert.deepEqual([first.status,again.status,again.replayed,again.count],['ok','ok',true,2]);
 const late=await c.apply(bands(9,9,9,9,9,8),{revision});
 assert.deepEqual([late.status,late.reason,await c.prices()],['changed','prices',[56,112]]);
});

test('rates outside the administration\'s limits name the tier; a template saved before the limits moved is refused the same way',async t=>{
 const c=await desk(t,'tlc'), tid=randomUUID();
 const over=await c.apply(bands(20,11,10,9,8,2));
 assert.deepEqual([over.status,over.tiers],['limits',[{tier:0,min:5,max:15},{tier:5,min:5,max:15}]]);
 await c.lib({action:'save',id:tid,category:null,name:'قديم',rule:bands(14,11,10,9,8,7)});
 await c.as('admin');await c.save('limits',null,{min:5,max:12});
 const [old]=(await c.desk()).library;
 const blocked=await c.apply(old.rule,{template:{id:tid,version:old.version}});
 assert.deepEqual([blocked.status,blocked.tiers],['limits',[{tier:0,min:5,max:12}]]);
 assert.equal((await c.lib({action:'save',id:tid,category:null,name:'اسم آخر',rule:old.rule,version:old.version})).status,'ok','a name is not a price');
});

test('her pinned products stay, and saving alone works when nothing can change',async t=>{
 const c=await desk(t,'tld');
 for(const p of [id(1),id(4)]){const d=await c.desk();
  await c.call('sup','select supervisor_pricing_preference($1,$2::jsonb,$3)',[c.teams.A,JSON.stringify({kind:'product',id:p,locked:true}),d.revision]);}
 assert.equal((await c.apply(bands(12,11,10,9,8,7),{count:0})).status,'nothing');
 const saved=await c.apply(bands(12,11,10,9,8,7),{count:0,save:{id:randomUUID(),name:'لاحقاً'}});
 assert.deepEqual([saved.status,saved.count,saved.library.length,await c.prices()],['ok',0,1,[55,110]]);
});

test('the team library: a name asks before it replaces, an old edit is refused, and no price moves',async t=>{
 const c=await desk(t,'tle'), a=randomUUID(), b=randomUUID();
 const save=p=>c.lib({action:'save',category:null,rule:bands(12,11,10,9,8,7),...p});
 await save({id:a,name:'واحد'});
 const asked=await save({id:b,name:'واحد',rule:bands(10,10,10,9,8,7)});
 assert.deepEqual([asked.status,asked.template.id],['name_taken',a]);
 const [x]=(await save({id:b,name:'واحد',rule:bands(10,10,10,9,8,7),replace:a})).library;
 assert.deepEqual([x.id,x.version,x.rule.rates[0]],[a,2,10]);
 assert.equal((await save({id:a,name:'واحد',version:1})).status,'template_changed');
 assert.equal((await c.lib({action:'delete',id:a,version:1})).status,'template_changed');
 assert.deepEqual((await c.lib({action:'delete',id:a,version:2})).library,[]);
 assert.deepEqual(await c.prices(),[55,110]);
 await assert.rejects(c.lib({action:'save',category:null,id:a,name:'',rule:bands(12,11,10,9,8,7)}),/اكتبي اسم القالب/);
});

test('an installed app still reads and replaces the same templates',async t=>{
 const c=await desk(t,'tlf');
 const d=await c.desk();
 const old=await c.call('sup','select supervisor_pricing_preference($1,$2::jsonb,$3)',[c.teams.A,JSON.stringify({kind:'save',category:null,name:'قديم',rule:{kind:'percent',rate:9}}),d.revision]);
 assert.equal((await c.desk()).library[0].version,1);
 await c.call('sup','select supervisor_pricing_preference($1,$2::jsonb,$3)',[c.teams.A,JSON.stringify({kind:'save',category:null,name:'قديم',rule:{kind:'percent',rate:8}}),old.revision]);
 const [x]=(await c.desk()).library;
 assert.deepEqual([x.version,x.rule.rate],[2,8]);
 assert.equal((await c.apply(x.rule,{template:{id:x.id,version:2}})).status,'ok');
});

test('only the supervisor of the team opens it',async t=>{
 const c=await desk(t,'tlg');
 await assert.rejects(c.desk('A','supB'));await assert.rejects(c.lib({action:'delete',id:randomUUID(),version:1},'A','supB'));
 await assert.rejects(c.desk('A','cap1'));
});

test('reviewing pins releases just the confirmed product in this team with the quoted revision',async t=>{
 const c=await desk(t,'rpt');
 for(const p of [id(1),id(4)])await c.call('sup','select supervisor_pricing_preference($1,$2::jsonb,$3)',[c.teams.A,JSON.stringify({kind:'product',id:p,locked:true}),(await c.desk()).revision]);
 const first=(await c.desk()).products.find(x=>x.id===id(1));
 const plan=bands(12,11,10,9,8,7),apply=(next,count=1)=>c.apply(plan,{count,release_pins:{[first.id]:[first.before,next]}});
 assert.equal((await apply(111)).status,'changed');assert.equal((await apply(112,0)).status,'changed');
 assert.ok((await c.desk()).products.every(r=>r.locked));
 const result=await apply(112);
 assert.deepEqual([result.status,result.released,result.changed_products],['ok',1,1]);
 assert.equal(result.products.find(x=>x.id===id(4)).locked,true);
 assert.equal(result.products.find(x=>x.id===id(1)).locked,false);
 assert.equal((await c.desk('C')).products.some(x=>x.locked),false);
});
