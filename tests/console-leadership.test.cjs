// The console's «طلبات المشرفات والتعيينات» section (supabase/migrations/20261214022000_console_leadership.sql): its own
// grant for supervisor applications, escalations and leadership assignments; «فرق قيد المراجعة» stays with the teams
// section; the teams directory counts active marketers against the capacity; «N فرق» on a leader's row.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {claims,seedAccount,userId}=require('./database-fixture.cjs');

// A console account with only the given section grants, calling an RPC the way PostgREST does (/rpc/<name>).
async function staff(c,name,perms){
 const email=name+'@example.test';await seedAccount(c.db,email);
 await c.raw('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),perms]);
 return {email,uid:userId(email)};
}
async function rpc(c,user,name,sql,args){
 await c.db.exec('reset role;set role authenticated');
 await c.db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",
  [claims(user.email,user.uid),'/rpc/'+name]);
 try{return await c.one(sql,args);}finally{await c.db.exec("reset role;select set_config('request.path','',false)");}
}

test('the leadership grant reads applications and assignments, writes only with its write grant, and team requests stay with the teams grant', async()=>{
 const c=await company('cla');
 const reader=await staff(c,'cla-reader',['console:leadership:read']);
 const writer=await staff(c,'cla-writer',['console:leadership:write']);
 const teams=await staff(c,'cla-teams',['console:teams:write']);
 const line={manager_auth_id:c.who('manager').uid,holder:'manager',code:'NCMGR001'};
 assert.deepEqual(await rpc(c,reader,'admin_supervisor_applications',"select admin_supervisor_applications('pending')"),[]);
 assert.deepEqual((await rpc(c,reader,'admin_leader_assignments','select admin_leader_assignments()')).assignments,[]);
 await assert.rejects(rpc(c,reader,'admin_leader_assignment_save','select admin_leader_assignment_save($1,$2::jsonb)',[id(700),JSON.stringify(line)]),/غير مسموح/);
 assert.equal((await rpc(c,writer,'admin_leader_assignment_save','select admin_leader_assignment_save($1,$2::jsonb)',[id(700),JSON.stringify(line)])).code,'NCMGR001');
 await assert.rejects(rpc(c,reader,'admin_team_requests',"select admin_team_requests('pending')"),/غير مسموح/);
 assert.deepEqual(await rpc(c,teams,'admin_team_requests',"select admin_team_requests('pending')"),[]);
 await assert.rejects(rpc(c,teams,'admin_supervisor_applications',"select admin_supervisor_applications('pending')"),/غير مسموح/);
 await assert.rejects(rpc(c,writer,'admin_team_directory',"select admin_team_directory('{}',50,0)"),/الإدارة/);
});

test('the teams directory counts only active marketers against the capacity and filters full and nearly full teams', async()=>{
 const c=await company('clb');
 const teams=await staff(c,'clb-teams',['console:teams:read']);
 for(const [n,team,sup] of [[1,'A','sup'],[2,'A','sup'],[3,'A','sup'],[4,'A','sup'],[5,'B','supB'],[6,'B','supB']])
  await c.marketer('m'+n,id(300+n),id(400+n),'مسوّقة '+n,'09330001'+String(n).padStart(2,'0'),c.teams[team],sup);
 // A membership waiting for its supervisor never counts; the capacity and its warning are settings.
 await c.raw("update marketer_memberships set status='pending' where id=$1",[c.members.m4]);
 await c.raw('update commerce_settings set team_capacity=3,team_capacity_warn=2 where id');
 const dir=status=>rpc(c,teams,'admin_team_directory','select admin_team_directory($1::jsonb,50,0)',[JSON.stringify({status})]);
 const full=await dir('full');
 assert.deepEqual(full.rows.map(r=>[r.name,r.marketers,r.pending,r.capacity,r.full]),[['Team A',3,1,3,true]]);
 assert.deepEqual((await dir('near')).rows.map(r=>[r.name,r.marketers,r.warn,r.near]),[['Team B',2,2,true]]);
 assert.deepEqual([full.summary.full,full.summary.near,full.summary.capacity,full.summary.warn],[1,1,3,2]);
 await assert.rejects(dir('crowded'),/حالة غير معروفة/);
});

test('a leader row of the users directory carries the number of active teams she leads', async()=>{
 const c=await company('clc');
 const users=await staff(c,'clc-users',['console:staff:read']);
 await c.call('sup','select supervisor_team_request($1,$2,$3,$4)',[id(600),'Team A2','246810',10]);
 await c.call('admin','select admin_team_request_decide($1,$2,true,null)',[id(600),id(601)]);
 const directory=role=>rpc(c,users,'admin_user_directory','select admin_user_directory($1,null,50,0)',[role]);
 assert.deepEqual((await directory('supervisor')).rows.map(r=>[r.name,r.team_count]).sort(),[['سلمى المشرفة',1],['هدى المشرفة',2]]);
 assert.deepEqual((await directory('manager')).rows.map(r=>r.team_count),[2]);
 assert.equal((await directory('marketer')).rows.every(r=>!('team_count' in r)),true);
});

test('a supervisor escalates a late order of her team with a note; the administration answers and she reads the answer on the item', async()=>{
 const c=await company('cld');
 const lead=await staff(c,'cld-lead',['console:leadership:write']);
 await c.marketer('m1',id(301),id(401),'مسوّقة 1','0933000101',c.teams.A,'sup');
 const o=await c.place('m1',id(500),[{product_id:id(1),qty:1,profit:2}]);
 await c.raw("update orders set created_at=now()-interval '3 days' where id=$1",[o]);
 const home=()=>c.call('sup','select supervisor_home($1,30)',[c.teams.A]);
 const late=(await home()).inbox.find(i=>i.kind==='late_order');
 assert.deepEqual([late.order_id,late.escalation],[o,null]);
 const escalate=(key,note,{role='sup',team=c.teams.A,kind='late_order'}={})=>c.call(role,'select supervisor_escalate($1,$2,$3,$4,$5)',[key,team,kind,o,note]);
 await assert.rejects(escalate(id(901),'لا'),/ملاحظة التصعيد/);
 await assert.rejects(escalate(id(901),'العميل ينتظر',{kind:'join_request'}),/قرارُكِ/);
 await assert.rejects(escalate(id(901),'العميل ينتظر',{role:'supB'}),/غير مسموح/);
 await assert.rejects(escalate(id(901),'العميل ينتظر',{role:'supB',team:c.teams.B}),/لم يعد ينتظر/);
 const first=await escalate(id(901),'  العميل ينتظر   منذ ثلاثة أيام ');
 assert.equal(first.note,'العميل ينتظر منذ ثلاثة أيام');
 assert.deepEqual(await escalate(id(901),'العميل ينتظر منذ ثلاثة أيام'),first,'the same escalation sent again');
 await assert.rejects(escalate(id(902),'مرة أخرى'),/سبق تصعيد/);
 assert.equal((await home()).inbox.find(i=>i.kind==='late_order').escalation.id,id(901));
 const open=await rpc(c,lead,'admin_supervisor_escalations',"select admin_supervisor_escalations('open')");
 assert.deepEqual(open.map(e=>[e.id,e.kind,e.supervisor,e.team,e.marketer,e.still_waiting]),[[id(901),'late_order','هدى المشرفة','Team A','مسوّقة 1',true]]);
 assert.equal((await rpc(c,lead,'admin_leadership_summary','select admin_leadership_summary()')).escalations,1);
 const reply='تواصلنا مع الكابتن، التسليم اليوم';
 await rpc(c,lead,'admin_supervisor_escalation_close','select admin_supervisor_escalation_close($1,$2)',[id(901),reply]);
 await assert.rejects(rpc(c,lead,'admin_supervisor_escalation_close','select admin_supervisor_escalation_close($1,$2)',[id(901),'رد آخر']),/سبق الرد/);
 assert.deepEqual(await rpc(c,lead,'admin_supervisor_escalations',"select admin_supervisor_escalations('open')"),[]);
 assert.equal((await home()).inbox.find(i=>i.kind==='late_order').escalation.close_note,reply);
 assert.equal(await c.count("select count(*) n from naturecare_private.leader_notices where kind='escalation_reply' and user_id=$1",[c.who('sup').uid]),1);
});

test('a typed code is checked with a free one suggested, and the summary counts what waits in the section', async()=>{
 const c=await company('cle');
 const lead=await staff(c,'cle-lead',['console:leadership:read']);
 await c.call('admin','select admin_leader_assignment_save($1,$2::jsonb)',[id(700),JSON.stringify({manager_auth_id:c.who('manager').uid,holder:'manager',code:'NCMGR001'})]);
 const check=(kind,code,ref=null)=>rpc(c,lead,'admin_leadership_code_check','select admin_leadership_code_check($1,$2,$3)',[kind,code,ref]);
 assert.deepEqual(await check('team','١٢٣٤٥٦'),{code:'123456',ok:true,problem:null,suggestion:null});
 const short=await check('team','12345');
 assert.deepEqual([short.ok,short.problem],[false,'كود الفريق 6 أرقام بالضبط']);
 assert.match(short.suggestion,/^[0-9]{6}$/);
 const taken=await check('assignment',' ncmgr001 ');
 assert.deepEqual([taken.code,taken.ok,taken.problem],['NCMGR001',false,'كود التعيين مستخدم؛ اختاري كوداً آخر']);
 assert.match(taken.suggestion,/^[A-Z][A-Z0-9]{7}$/);
 assert.equal((await check('assignment','NCMGR001',id(700))).ok,true,'an assignment keeps its own code');
 await assert.rejects(check('captain','1'),/نوع الكود/);
 const summary=await rpc(c,lead,'admin_leadership_summary','select admin_leadership_summary()');
 assert.deepEqual([summary.applications,summary.team_requests,summary.escalations,summary.assignments,summary.capacity,summary.full_teams],[0,0,0,1,100,0]);
});
