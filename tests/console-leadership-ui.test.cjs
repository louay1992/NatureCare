// The console's leadership section on the home page (console-model.js attention, console-home.js): what waits for the
// administration from the supervisor app appears in «يحتاج تدخلك» and opens the same records with the same filter.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const summary=(over={})=>({applications:0,applications_changed:0,team_requests:0,escalations:0,oldest_escalation:null,assignments:1,capacity:100,warn:95,full_teams:0,near_teams:0,...over});

test('home attention: pending supervisor applications open «طلبات المشرفات», urgent when a leadership changed',async()=>{
 const {blankData,attention}=await import('../console-model.js');
 const d=blankData();d.settings={supervisor_min:5,supervisor_max:15};d.provinces=[{id:'p',active:true}];
 d.leadership=summary({applications:2,applications_changed:1});
 const x=attention(d).find(i=>i.id==='supervisor-applications');
 assert.deepEqual([x?.route,x?.filter,x?.tone],['leadership','applications','red']);
});

test('home attention: escalations, additional teams and full teams stay beside the server list and open their filter',async()=>{
 const {blankData}=await import('../console-model.js');
 const {attentionItems}=await import('../console-home.js');
 const d=blankData();d.settings={supervisor_min:5,supervisor_max:15};d.provinces=[{id:'p',active:true}];
 d.leadership=summary({applications:1,escalations:2,team_requests:3,full_teams:1,near_teams:2});
 const shown=attentionItems({data:d,attention:{items:[{id:'waiting',count:1,tone:'amber'}]}});
 assert.deepEqual(shown.map(x=>[x.id,x.route,x.filter]),[['waiting',undefined,undefined],['supervisor-escalations','leadership','escalations'],['supervisor-applications','leadership','applications'],['team-requests','teams','requests'],['full-teams','teams','full']]);
 assert.match(shown.at(-1).description,/فريقان قرب الاكتمال \(95 فأكثر\)/);
 d.leadership=summary({near_teams:1});
 assert.deepEqual(attentionItems({data:d,attention:{items:[]}}).map(x=>[x.id,x.filter,x.tone]),[['full-teams','near','amber']]);
});

test('the console load reads the leadership summary with the rest; a summary it cannot read hides only its own rows',async()=>{
 const {ConsoleBackend}=await import('../console-data.js');
 const make=fail=>({rpc:async name=>name==='admin_leadership_summary'?(fail?{data:null,error:{message:'not yet'}}:{data:summary({escalations:1}),error:null}):{data:name==='commerce_admin_data'?{}:[],error:null},from:()=>{
  const q={select:()=>q,eq:()=>q,order:()=>q,range:async()=>({data:[],error:null}),limit:async()=>({data:[],error:null}),then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};return q;}});
 assert.equal((await new ConsoleBackend(make(false)).load()).leadership?.escalations,1);
 assert.equal((await new ConsoleBackend(make(true)).load()).leadership,null);
});
