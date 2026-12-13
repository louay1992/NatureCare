// The console's relink of a supervisor application (supabase/migrations/20261214002200_leadership_relink_review.sql):
// the administration approves a relink only against the replacement parties it reviewed, compared under the lock; a
// change since leaves the application pending. The dual role follows the line she is relinked to.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {claims,seedSession}=require('./database-fixture.cjs');

const client=n=>'relink-test-client-'+String(n).padStart(4,'0');
async function setup(prefix){
 const c=await company(prefix);
 c.manager=c.who('manager');c.deputy=c.who('deputy');
 c.assign=(key,data)=>c.call('admin','select admin_leader_assignment_save($1,$2::jsonb)',[key,JSON.stringify(data)]);
 c.register=async(n,code,teamCode)=>{
  const ticket=(await c.raw('select supervisor_register_prepare($1,$2,$3,$4,$5,$6,$7,$8) r',
   [id(9000+n),code,'مشرفة '+n,'09550001'+String(n).padStart(2,'0'),c.province,'فريق '+n,teamCode,client(n)]))[0].r;
  assert.equal(ticket.ok,true,JSON.stringify(ticket));
  await c.raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(9500+n),ticket.email,{nc_supervisor_registration:id(9000+n)}]);
  await seedSession(c.db,id(9500+n));
 };
 c.callUser=async(user,q,a)=>{
  await c.db.exec('reset role;set role authenticated');
  await c.db.query("select set_config('request.jwt.claims',$1,false)",[claims(user.email,user.uid)]);
  return c.one(q,a);
 };
 c.decide=(app,key,data)=>c.call('admin','select admin_supervisor_application_decide($1,$2,true,$3::jsonb)',[app,key,JSON.stringify(data)]);
 c.line=async assignment=>(await c.call('admin','select admin_leader_assignments()')).assignments.find(a=>a.assignment_id===assignment);
 return c;
}
const parties=a=>({manager_auth_id:a.manager_auth_id,deputy_auth_id:a.deputy_auth_id,holder:a.holder});

test('a relink is approved only against the replacement parties the administration reviewed; a change since leaves it pending', async()=>{
 const c=await setup('lrr');
 await c.assign(id(700),{manager_auth_id:c.manager.uid,holder:'manager',code:'NCMGR001'});
 const line={manager_auth_id:c.manager.uid,deputy_auth_id:c.deputy.uid,holder:'deputy',code:'NCDEP001'};
 await c.assign(id(701),line);
 await c.register(1,'NCMGR001','111111');
 await c.call('admin','select admin_leader_assignment_stop($1)',[id(700)]);
 const reviewed=parties(await c.line(id(701)));
 await assert.rejects(c.decide(id(9001),id(821),{relink_assignment_id:id(701),confirm_relink:true}),/أطراف التعيين البديل/);
 await c.assign(id(701),{...line,holder:'manager'});
 await assert.rejects(c.decide(id(9001),id(821),{relink_assignment_id:id(701),confirm_relink:true,relink_parties:reviewed}),/تغيّرت أطراف التعيين البديل/);
 const app=(await c.raw('select status,assignment_id,history from naturecare_private.supervisor_applications where id=$1',[id(9001)]))[0];
 assert.deepEqual([app.status,app.assignment_id,app.history.map(h=>h.event)],['pending',id(700),['submitted']],'nothing was relinked');
 const fresh=parties(await c.line(id(701)));
 const ok=await c.decide(id(9001),id(821),{relink_assignment_id:id(701),confirm_relink:true,relink_parties:fresh});
 assert.equal(ok.status,'approved');
 const team=(await c.raw('select manager_id m,deputy_id d,leader_shares_swapped s from sales_teams where id=$1',[ok.team_id]))[0];
 assert.deepEqual([team.m,team.d,team.s],[c.manager.uid,c.deputy.uid,false],'the team follows the parties confirmed');
 assert.equal((await c.decide(id(9001),id(821),{relink_assignment_id:id(701),confirm_relink:true,relink_parties:reviewed})).status,'approved','a lost reply is answered');
});

test('the dual role follows the line the application is relinked to, in both directions', async()=>{
 // She has no role on the line she registered with, and is the deputy of the replacement: the dual role is required.
 const c=await setup('lrs');
 await c.assign(id(700),{manager_auth_id:c.manager.uid,holder:'manager',code:'NCMGR001'});
 await c.assign(id(701),{manager_auth_id:c.manager.uid,deputy_auth_id:c.deputy.uid,holder:'manager',code:'NCDEP001'});
 await c.callUser(c.deputy,'select supervisor_apply($1,$2,$3,$4)',[id(830),'NCMGR001','فريق النائبة','333333']);
 const queued=(await c.call('admin',"select admin_supervisor_applications('pending')")).find(a=>a.id===id(830));
 assert.deepEqual([queued.user_id,queued.dual_role],[c.deputy.uid,false]);
 await c.call('admin','select admin_leader_assignment_stop($1)',[id(700)]);
 const relink={relink_assignment_id:id(701),confirm_relink:true,relink_parties:parties(await c.line(id(701)))};
 await assert.rejects(c.decide(id(830),id(831),relink),/تعيين إداري صريح/);
 const dual=await c.decide(id(830),id(831),{...relink,allow_dual_role:true});
 assert.equal((await c.raw('select dual_leadership d from sales_teams where id=$1',[dual.team_id]))[0].d,true);
 // She is the deputy of the line she registered with, and has no role on the replacement: no dual role.
 const d=await setup('lrt');
 const own={manager_auth_id:d.manager.uid,deputy_auth_id:d.deputy.uid,holder:'deputy',code:'NCDEP001'};
 await d.assign(id(701),own);
 await d.callUser(d.deputy,'select supervisor_apply($1,$2,$3,$4)',[id(830),'NCDEP001','فريق النائبة','333333']);
 assert.equal((await d.call('admin',"select admin_supervisor_applications('pending')")).find(a=>a.id===id(830)).dual_role,true);
 await d.assign(id(701),{...own,deputy_auth_id:null,holder:'manager'});
 await d.assign(id(702),{manager_auth_id:d.manager.uid,holder:'manager',code:'NCMGR002'});
 const single=await d.decide(id(830),id(832),{relink_assignment_id:id(702),confirm_relink:true,relink_parties:parties(await d.line(id(702)))});
 assert.equal((await d.raw('select dual_leadership d from sales_teams where id=$1',[single.team_id]))[0].d,false);
});

test('a decision sent again after a lost reply answers with what was saved, never with the edited draft (NC355-80)', async()=>{
 const c=await setup('lru');
 await c.assign(id(700),{manager_auth_id:c.manager.uid,holder:'manager',code:'NCMGR001'});
 await c.assign(id(701),{manager_auth_id:c.manager.uid,holder:'manager',code:'NCMGR002'});
 await c.assign(id(702),{manager_auth_id:c.manager.uid,deputy_auth_id:c.deputy.uid,holder:'deputy',code:'NCDEP002'});
 await c.register(1,'NCMGR001','111111');
 await c.call('admin','select admin_leader_assignment_stop($1)',[id(700)]);
 const toA={team_name:'فريق النور',team_code:'111111',relink_assignment_id:id(701),confirm_relink:true,relink_parties:parties(await c.line(id(701)))};
 const first=await c.decide(id(9001),id(841),toA);
 assert.equal(first.status,'approved');
 // The reply was lost; the draft is edited to another line and another name, and sent again under the same key.
 const toB={team_name:'فريق الأمل',team_code:'222222',relink_assignment_id:id(702),confirm_relink:true,relink_parties:parties(await c.line(id(702)))};
 const saved=await c.decide(id(9001),id(841),toB);
 const line=saved.line||{};
 assert.deepEqual([saved.status,saved.team_id,saved.team_name,saved.team_code,saved.assignment_id],['approved',first.team_id,'فريق النور','111111',id(701)],'the decision saved, not the edit');
 assert.deepEqual([line.manager_auth_id,line.deputy_auth_id,line.holder,line.code],[c.manager.uid,null,'manager','NCMGR002']);
 assert.equal(typeof line.manager_name,'string');
 assert.deepEqual(await c.decide(id(9001),id(841),toA),saved,'the same decision again answers the same');
 assert.equal(await c.count('select count(*) n from sales_teams where supervisor_auth_id=$1',[id(9501)]),1,'one team');
 // A rejection sent again answers with the reason saved.
 await c.register(2,'NCMGR002','333333');
 const reject=(key,reason)=>c.call('admin','select admin_supervisor_application_decide($1,$2,false,$3::jsonb)',[id(9002),key,JSON.stringify({reason})]);
 await reject(id(842),'الكود غير صحيح');
 assert.deepEqual(await reject(id(842),'سبب آخر'),{status:'rejected',reason:'الكود غير صحيح'});
});
