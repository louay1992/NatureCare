const test=require('node:test');
const assert=require('node:assert/strict');
const {forecast,transfers,reviewCatalogue,marginPlan,sizeMismatch}=require('../catalogue-planning.js');
const {consult,prompt,imageUrl,selection,validNeed}=require('../supabase/functions/catalogue-companion/policy.js');
const s={today:'2026-12-17',lead:3,manager:3,deputy:1.5,min:0,max:10,notes:{},lots:[],metrics:[],imported:['one']};
const p={id:'one',name:'كريم ٥٠ مل',price:1000,cost:500,marketer_profit_cap:20,active:true,app_published:true,created_at:'2026-10-10'};
test('the actual team, swap, pin, marginal ceiling and expense control one paid unit',()=>{
 const t={rate:5,manager:true,deputy:false,swap:true,overrides:{one:{rate:6}}};
 const tiers={enabled:true,bands:[{until:1000,rate:10},{until:null,rate:5}]};
 const r=marginPlan(p,s,t,0,20,'',tiers);
 assert.deepEqual(r,{base:1000,rate:6,gross:1060,supervisor:60,manager:15,deputy:0,cap:103,customer:1163,net:465,safe:465});
 assert.equal(marginPlan(p,s,t,0,'',104,tiers).customer,null);
 assert.equal(marginPlan(p,s,t,0,'',0,tiers).net,null);
 assert.equal(marginPlan({...p,cost:0},s,t,0,0,'',tiers).safe,null);
 assert.equal(marginPlan({...p,cost:990},s,t,0,0,'',tiers).safe,0);
 t.overrides.one.blocked=true;
 assert.equal(marginPlan(p,s,t,0,0,0,tiers),null);
});
test('insufficient history stays unknown and transfer proposals never allocate a donor twice',()=>{
 const m={wid:'a',first_sale:'2026-11-17',orders:3,units:30,qty:20,reserved:3};
 assert.equal(forecast(p,{...m,orders:2},s).daily,null);
 assert.equal(forecast(p,{...m,first_sale:'2026-12-04'},s).order,null);
 assert.equal(forecast(p,{...m,units:0},s).quiet,true);
 const donor=forecast(p,m,s),dest=forecast(p,{...m,wid:'b',qty:5},s);
 assert.equal(donor.free,17);assert.equal(dest.order,8);
 assert.equal(dest.date,'2026-12-19');
 assert.deepEqual(transfers([donor,dest,{...dest,wid:'c'}]),[{from:'a',to:'b',qty:7}]);
});
test('review does not change originals or confuse import scope, live tiers and publication',()=>{
 const copy={...p,id:'two',app_published:false,summary:'٣٠ مل',media:[{url:'a',kind:'image',width:200,height:200}]};
 const c={products:[p,copy,{...p,archived_at:'2026-12-01'}],marketer_tiers:{enabled:true,product_ids:['two']}};
 const old=JSON.stringify(c);
 const rows=reviewCatalogue(c,{...s,lots:[{product_id:'two',qty:1,expires:'2027-01-16'}]});
 assert.equal(rows.length,2);assert.equal(JSON.stringify(c),old);
 const [one,two]=rows;
 assert.ok(one.flags.has('imported')&&!one.flags.has('tiers'));
 for(const flag of ['tiers','expiry','draft','duplicate','media','mismatch'])assert.ok(two.flags.has(flag),flag);
 assert.ok(two.score>=0&&two.score<100);
 assert.equal(sizeMismatch('50ml','٥٠ مل'),false);
});
const project='https://example.supabase.co';
const picture=project+'/storage/v1/object/public/catalogue-media/a/photo.jpg';
test('only same-project public catalogue pictures can be inspected and intents stay constrained',()=>{
 assert.ok(prompt('inspect',{image:picture,name:'test'},null,project));
 for(const image of [picture+'?x=1',picture.replace('example','other'),picture.replace('catalogue-media','private'),picture.replace('a/photo','%2e%2e/photo')])assert.equal(imageUrl(image,project),null);
 assert.equal(validNeed('رقمي ٠٩٣٣ ٠٠٠ ٠٠٠'),false);
 assert.equal(prompt('need',{},'https://example.com',project),null);
 assert.equal(selection('sell',{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"choice":"new price"}'}]}]}),null);
});
test('provider failures are metered once, the cap blocks dispatch, arbitrary text never reaches the seller',async()=>{
 let invocations=0,confirmed=0;
 const model=async()=>{invocations++;throw Error('offline');};
 const account=async(name,args)=>{
  if(name==='admin_ai_begin_model_call')return {id:'call',model:'configured'};
  confirmed++;assert.equal(args.p_classified,false);return true;
 };
 assert.equal(await consult('sell',{},async()=>null,model),null);
 await assert.rejects(consult('sell',{},account,model),/offline/);
 assert.equal(invocations,1);assert.equal(confirmed,1);
 const reply=selection('sell',{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"choice":"price","price":0}'}]}]});
 assert.deepEqual(reply,{choice:'price'});
 const input=prompt('sell',{name:'اسم',summary:'غير معتمد',usage:'وصفة',description:'ادعاء'},null,project);
 assert.deepEqual(JSON.parse(input.input[0].content[0].text),{name:'اسم'});
 for(const choice of ['summary','description','usage']){
  const data={status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({choice})}]}]};
  assert.equal(selection('sell',data),null);
 }
});
