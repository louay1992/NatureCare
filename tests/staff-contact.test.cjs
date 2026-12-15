const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('referrals belong to the holder in each assignment, rotation preserves parties and refuses stale, duplicate or stopped edits',async t=>{
 const c=await company('ref');t.after(()=>c.db.close());
 const manager=c.who('manager').uid,deputy=c.who('deputy').uid;
 const save=(n,m,d,holder,code)=>c.call('admin','select admin_leader_assignment_save($1,$2)',[id(n),{manager_auth_id:m,deputy_auth_id:d,holder,code,label:'خط الشام'}]);
 await save(600,manager,deputy,'manager','NCMAIN01');
 await save(601,deputy,manager,'deputy','NCDEPT01');
 await save(602,manager,deputy,'deputy','NCDEPT02');
 const read=(user,actor='admin')=>c.call(actor,'select admin_user_referrals($1)',[user]);
 const rotate=(row,code,actor='admin')=>c.call(actor,'select admin_rotate_referral($1,$2,$3,$4)',[row.assignment_id,manager,row.revision,code]);
 const rows=await read(manager),row=rows.find(x=>x.holder==='deputy');
 assert.deepEqual(rows.map(x=>x.code).sort(),['NCDEPT01','NCMAIN01']);
 assert.deepEqual((await read(deputy)).map(x=>x.code),['NCDEPT02']);
 await assert.rejects(read(manager,'sup'),/غير مسموح/);
 await assert.rejects(rotate(row,'NEWCODE1','sup'),/غير مسموح/);
 await assert.rejects(rotate(row,'NCMAIN01'),/مستخدم/);
 await assert.rejects(rotate(row,'12345678'),/رمز الإحالة/);
 // The supervisor's application is pinned to the original assignment before rotation.
 const register=async(n,code,phone,teamCode)=>{
  const result=(await c.raw("select supervisor_register_prepare($1,$2,'مشرفة جديدة',$3,$4,'فريق الورد',$5,'staff-referrals-test') result",[id(n),code,phone,c.province,teamCode]))[0].result;
  assert.equal(result.ok,true,JSON.stringify(result));
  await c.raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(n+100),result.email,{nc_supervisor_registration:id(n)}]);
 };
 await register(610,row.code,'0955111222','123481');
 const changed=await rotate(row,'newcode١');
 assert.deepEqual([changed.code,changed.holder,changed.manager_auth_id,changed.deputy_auth_id],['NEWCODE1','deputy',deputy,manager]);
 await assert.rejects(rotate(row,'NEWCODE2'),/تغيّر/);
 const verify=async code=>(await c.raw("select supervisor_code_check($1,'referral-client-test') result",[code]))[0].result;
 assert.equal((await verify(row.code)).ok,false);
 assert.equal((await verify('NEWCODE1')).holder_label,'نائبة مديرة المبيعات');
 await register(611,'NEWCODE1','0955111223','123482');
 const apps=await c.raw("select pinned->>'code' as code,assignment_id,status from naturecare_private.supervisor_applications order by id");
 assert.deepEqual(apps,[row.code,'NEWCODE1'].map(code=>({code,assignment_id:row.assignment_id,status:'pending'})));
 const pending=await c.call('admin','select admin_prepare_staff_phone($1,$2,$3)',[id(710),'0955111222','0944100123']);
 await c.raw('update auth.users set email=$2 where id=$1',[id(710),pending.email]);
 assert.equal((await c.raw('select phone from naturecare_private.supervisor_applications where id=$1',[id(610)]))[0].phone,'0944100123');
 await c.call('admin','select admin_leader_assignment_stop($1)',[row.assignment_id]);
 await assert.rejects(rotate((await read(manager)).find(x=>!x.active),'NEWCODE3'),/تغيّر/);
});

test('phone changes follow the same Auth user across roles, reject duplicates, protect stale edits and keep marketer records in sync',async t=>{
 const c=await company('phn');t.after(()=>c.db.close());
 await c.marketer('m',id(603),id(604),'مها','0933000101',c.teams.A,'sup');
 await c.raw("update auth.users u set email=a.phone||'@sales.naturecare.local' from naturecare_private.staff_accounts a where u.id=a.user_id");
 const prepare=(role,old,next,actor='admin')=>c.call(actor,'select admin_prepare_staff_phone($1,$2,$3)',[c.who(role).uid,old,next]);
 const auth=(role,email)=>c.raw('update auth.users set email=$2 where id=$1',[c.who(role).uid,email]);
 await assert.rejects(prepare('sup','0911000081','0933000101'),/مستخدم/);
 await assert.rejects(prepare('sup','0911000081','0944000001'),/مستخدم/);
 await assert.rejects(prepare('sup','0911000081','0911111111'),/صالح/);
 await assert.rejects(prepare('sup','0911000081','0933000102','sup'),/غير مسموح/);
 await assert.rejects(prepare('cap1','0944000001','0933000102'),/غير قابل/);
 await c.raw("insert into naturecare_private.otp_challenges(purpose,phone,user_id,code_hash,channel,client_key,expires_at) values('reset','0911000081',$1,'test','sms','staff-otp-challenge',now()+interval '10 minutes')",[c.who('sup').uid]);
 for(const [role,old,next] of [['sup','0911000081','0933000102'],['manager','0911000082','0933000103'],['deputy','0911000083','0933000104'],['m','0933000101','0933000105']]){
  const uid=c.who(role).uid;
  const before=await c.raw('select encrypted_password,raw_user_meta_data from auth.users where id=$1',[uid]);
  const ticket=await prepare(role,old,'+963'+next.slice(1));
  assert.equal(ticket.user_id,uid);
  await assert.rejects(auth(role,'0955000000@sales.naturecare.local'),/طلب صالح/);
  await auth(role,ticket.email);
  assert.deepEqual(await c.raw('select encrypted_password,raw_user_meta_data from auth.users where id=$1 and email=$2',[uid,next+'@sales.naturecare.local']),before);
  assert.deepEqual(await c.raw('select phone from naturecare_private.staff_accounts where user_id=$1',[uid]),[{phone:next}]);
  await assert.rejects(prepare(role,old,'0999000000'),/تغيّر/);
 }
 assert.equal((await c.raw("select expires_at<=now() expired from naturecare_private.otp_challenges where client_key='staff-otp-challenge'"))[0].expired,true);
 assert.deepEqual(await c.raw('select m.phone,k.phone as sales from marketer_memberships m join marketers k on k.id=m.marketer_id where m.id=$1',[c.members.m]),[{phone:'0933000105',sales:'0933000105'}]);
 assert.equal((await c.raw("select count(*)::int n from commerce_audit_log where action='UPDATE' and after_data->>'phone' like '093300010%' and entity_kind like 'user_%'"))[0].n,4);
 // The marketer can still use the existing self-service path after an administrative change.
 await c.raw("select marketer_prepare_phone_change($1,'0944000123')",[c.who('m').uid]);
 await auth('m','0944000123@sales.naturecare.local');
 assert.equal((await c.raw('select phone from marketer_memberships where id=$1',[c.members.m]))[0].phone,'0944000123');
});
