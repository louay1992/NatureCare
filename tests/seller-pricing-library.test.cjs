// «قوالبي» of her own customers (owner's brief, 25 December 2026): one library on her account for the app and the web.
// Saving, editing or deleting a template never changes a price.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

const LIMITS=[1000,2000,3000,4000,5000], A=[10,9,8,7,6,5], B=[12,11,10,9,8,7];

async function library(t,prefix){
 const c=await company(prefix);
 t.after(()=>c.db.close());
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 c.do=(p,who='m1')=>c.call(who,'select seller_pricing_template($1::jsonb)',[JSON.stringify(p)]);
 c.save=(p,who)=>c.do({action:'save',limits:LIMITS,values:A,...p},who);
 c.names=async(who='m1')=>(await c.call(who,'select seller_pricing_desk()')).templates.map(x=>x.name).sort();
 return c;
}

test('a template saved on one device is on the other, and no price moves',async t=>{
 const c=await library(t,'lba'), tid=randomUUID();
 const first=await c.save({id:tid,name:' ربح الصيف '});
 assert.deepEqual([first.status,first.templates[0].name,first.templates[0].version,first.prefs],['ok','ربح الصيف',1,{}]);
 assert.equal((await c.save({id:tid,name:' ربح الصيف '})).templates.length,1,'a double tap saves it once');
});

test('the same name asks before it replaces, and replacing keeps one template with the new rates',async t=>{
 const c=await library(t,'lbb'), tid=randomUUID(), other=randomUUID();
 await c.save({id:tid,name:'ثابت'});
 const asked=await c.save({id:other,name:'ثابت',values:B});
 assert.deepEqual([asked.status,asked.template.id,asked.templates[0].values],['name_taken',tid,A]);
 const done=await c.save({id:other,name:'ثابت',values:B,replace:tid});
 assert.deepEqual([done.status,done.templates.map(x=>[x.id,x.values,x.version])],['ok',[[tid,B,2]]]);
});

test('an edit from a device that missed a newer one is shown the newer one',async t=>{
 const c=await library(t,'lbc'), tid=randomUUID();
 await c.save({id:tid,name:'واحد'});
 assert.equal((await c.save({id:tid,name:'واحد',values:B,version:1})).templates[0].version,2);
 const late=await c.save({id:tid,name:'واحد',values:[1,2,3,4,5,6],version:1});
 assert.deepEqual([late.status,late.template.values,late.templates[0].values],['template_changed',B,B]);
 assert.equal((await c.do({action:'delete',id:tid,version:1})).status,'template_changed');
 assert.deepEqual((await c.do({action:'delete',id:tid,version:2})).templates,[]);
 assert.equal((await c.save({id:tid,name:'واحد',version:2})).status,'template_gone');
});

test('renaming keeps the rates and their version, so what was applied with it stays described',async t=>{
 const c=await library(t,'lbd'), tid=randomUUID();
 await c.save({id:tid,name:'واحد'});
 const [x]=(await c.save({id:tid,name:'اثنان',version:1})).templates;
 assert.deepEqual([x.name,x.version],['اثنان',1]);
});

test('a name or rates that cannot be kept are refused',async t=>{
 const c=await library(t,'lbe');
 for(const bad of [{name:'  '},{name:'س'.repeat(41)},{name:'س',values:[1,2]},{name:'س',limits:[5,4,3,2,1]},{name:'س',values:[-1,2,3,4,5,6]},{name:'س',values:[1.234,2,3,4,5,6]}])
  await assert.rejects(c.save({id:randomUUID(),...bad}),/اكتبي اسم القالب|راجعي نسب الشرائح/);
});

test('old templates of a device come in once; cash ones are kept apart and never offered',async t=>{
 const c=await library(t,'lbf');
 await c.save({id:randomUUID(),name:'صيفي'});
 const items=[{source:'dev1:a',name:'شتوي',limits:LIMITS,values:A},{source:'dev1:b',name:'صيفي',limits:LIMITS,values:B},
  {source:'dev1:c',name:'صيفي',limits:LIMITS,values:A},{source:'dev1:d',kind:'amount',name:'مبلغ',limits:LIMITS,values:[60,100,130,160,190,230]},
  {source:'dev1:e',name:'تالف',limits:[],values:[]}];
 await c.do({action:'import',items});
 assert.deepEqual(await c.names(),['شتوي','صيفي','صيفي 2']);
 const gone=(await c.call('m1','select seller_pricing_desk()')).templates.find(x=>x.name==='شتوي');
 await c.do({action:'delete',id:gone.id,version:gone.version});
 await c.do({action:'import',items});
 assert.deepEqual(await c.names(),['صيفي','صيفي 2'],'what she deleted does not come back');
 assert.equal(await c.count("select count(*) n from naturecare_private.seller_pricing_templates where kind='amount'"),1);
 assert.deepEqual(await c.names('sup'),[],'and only on her account');
});

test('saving with the prices does both or neither, and marks when it was last used',async t=>{
 const c=await library(t,'lbg'), tid=randomUUID();
 await c.save({id:tid,name:'صيفي'});
 const apply=(save,expect)=>c.call('m1','select seller_apply_plan($1::jsonb)',[JSON.stringify({op:randomUUID(),plan:{limits:LIMITS,values:B},slot:null,template:null,scope:null,
  expect,save})]);
 // Lina: 110 and 55 at 12% are 13 and 7.
 const expect={count:2,products:2,after:20,before:0,high:0};
 const taken=await apply({id:randomUUID(),name:'صيفي'},expect);
 assert.deepEqual([taken.status,taken.prefs],['name_taken',{}]);
 const done=await apply({id:randomUUID(),name:'شتوي'},expect);
 assert.deepEqual([done.status,done.saved,done.count],['ok',true,2]);
 assert.deepEqual([done.templates[0].name,!!done.templates[0].last_used_at,done.applied[''].template.name],['شتوي',true,'شتوي']);
 // Nothing to change: the template alone is still worth saving.
 const alone=await apply({id:randomUUID(),name:'ثالث'},{count:0,products:0,after:0,before:0,high:0});
 assert.deepEqual([alone.status,alone.count,alone.saved,alone.ticket],['ok',0,true,null]);
});
