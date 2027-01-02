import {randomUUID,randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {localPhone} from '../../mobile-number.js';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const digest=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const roles=['marketer','supervisor','manager','deputy','captain','admin'];
const fields='id,name,role,phone,approved,active,supervisor,captain';
const uuid=value=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value || '');
const mobile=value=>/^09[0-9]{8}$/.test(value);
const legacyPhone=value=>/^000[0-9]{7}$/.test(value);
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
async function hash(password,salt){return (await derive(password,salt,32)).toString('hex');}
async function issue(db,id){
 const challenge=token();
 await db.query("insert into practice_challenges(digest,account_id,expires_at) values($1,$2,now()+interval '5 minutes')",[digest(challenge),id]);
 return {challenge,expiresIn:300};
}
export async function handlePractice(db,a,{admin=false}={}) {
 const query=async(sql,params=[]) => (await db.query(sql,params)).rows;
 const one=async(sql,params)=>(await query(sql,params))[0];
 if(['team-directory','save-team'].includes(a.action)){
  if(!admin)fail('يلزم حساب الإدارة الكامل.',403);
  if(a.action==='team-directory'){
   const accounts=await query("select id,name,role from practice_accounts where active and role in ('supervisor','manager','deputy','captain') order by name,id");
   const teams=await query('select * from practice_teams order by name,id');
   return {accounts,teams};
  }
  const code=String(a.join_code||'').trim().toUpperCase(),name=String(a.name||'').trim();
  if(!uuid(a.id)||!name||name.length>120||!/^[A-Z0-9]{6,24}$/.test(code))fail('أدخل اسم الفريق وكوداً من 6 إلى 24 حرفاً إنكليزياً أو رقماً.');
  const members=[a.supervisor_id,a.manager_id,a.deputy_id||null];
  if(!uuid(members[0])||!uuid(members[1])||(members[2]&&!uuid(members[2])))fail('الحساب المحدد غير متاح لهذا الدور.');
  const assigned=await query(`select id from practice_accounts where active and
    ((id=$1 and role='supervisor') or (id=$2 and role='manager') or (id=$3 and role='deputy'))
    order by id for share`,members);
  if(assigned.length!==(members[2]?3:2))fail('الحساب المحدد غير متاح لهذا الدور.');
  try {
   await db.query(`insert into practice_teams(id,name,join_code,supervisor_id,manager_id,deputy_id,active)
    values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set name=excluded.name,join_code=excluded.join_code,
    supervisor_id=excluded.supervisor_id,manager_id=excluded.manager_id,deputy_id=excluded.deputy_id,active=excluded.active`,
    [a.id,name,code,a.supervisor_id,a.manager_id||null,a.deputy_id||null,a.active!==false]);
  }catch(e){if(e.code==='23505')fail('كود الانضمام مستخدم لفريق آخر.',409);throw e;}
  await db.query('update practice_accounts set supervisor=$2 where team_id=$1 and supervisor is distinct from $2',[a.id,a.supervisor_id]);
  return {id:a.id};
 }
 if(a.action==='users'||a.action==='create'||a.action==='toggle'){
  if(!admin)fail('يلزم حساب الإدارة الكامل.',403);
  if(a.action==='users')return {users:await query('select '+fields+' from practice_accounts order by created_at desc')};
  if(a.action==='toggle'){
   if(!uuid(a.id)||typeof a.active!=='boolean')fail('راجع الحساب المحدد.');
   const row=await one('update practice_accounts set active=$2 where id=$1 returning id',[a.id,a.active]);
   if(!row)fail('الحساب غير موجود.',404);
   await db.query('delete from practice_challenges where account_id=$1',[a.id]);
   await db.query('delete from practice_sessions where account_id=$1',[a.id]);
   return {ok:true};
  }
  const number=localPhone(a.phone||'');
  if(!roles.includes(a.role)||!mobile(number)||typeof a.name!=='string'||!a.name.trim()||a.name.length>80||
    typeof a.password!=='string'||a.password.length<8||a.password.length>128)fail('أدخل رقم موبايل سوري يبدأ بـ09 من عشر خانات وكلمة مرور من 8 خانات على الأقل.');
  let team=null;
  if(a.team_id!==undefined){
   if(!['supervisor','marketer'].includes(a.role)||!uuid(a.team_id)||(typeof a.province_name!=='string'||!a.province_name.trim()||a.province_name.length>100)||!uuid(a.request_id))fail('راجع الفريق والمحافظة المحددين.');
   team=await one('select * from practice_teams where id=$1 and active for update',[a.team_id]);
   if(!team)fail('فريق التدريب غير متاح. حدّث القائمة.',409);
   const existing=await one('select '+fields+',team_id from practice_accounts where id=$1',[a.request_id]);
   if(existing){
    if(existing.phone===number&&existing.role===a.role&&(a.role==='supervisor'?team.supervisor_id===existing.id:existing.team_id===team.id))return {account:existing};
    fail('طلب إنشاء الحساب مستخدم مسبقاً.',409);
   }
   if(a.role==='supervisor'){
    if(a.previous_supervisor!==team.supervisor_id)fail('تغيرت مشرفة الفريق. أعد اختيار الفريق لتأكيد النقل.',409);
    if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(String(a.margin))||Number(a.margin)>1000)fail('أدخل نسبة ربح صالحة.');
   }
  }
  const supervisorId=team?.supervisor_id||a.supervisor;
  if(a.role==='marketer'){
   if(!uuid(supervisorId)||!await one("select id from practice_accounts where id=$1 and role='supervisor' and active for share",[supervisorId]))fail('اختر مشرفة تجريبية فعالة.');
  }
  const salt=randomBytes(16).toString('hex'),encoded=salt+':'+await hash(a.password,salt);
  const account=await one('insert into practice_accounts(id,name,phone,password_hash,role,approved,supervisor,captain,team_id,province_name) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(phone) do nothing returning '+fields,[team?a.request_id:randomUUID(),a.name.trim(),number,encoded,a.role,a.role!=='marketer',a.role==='marketer'?supervisorId:null,null,a.role==='marketer'?team?.id||null:null,team?a.province_name.trim():null]);
  if(!account)fail('الرقم التجريبي مستخدم.',409);
  if(team&&a.role==='supervisor'){
   await db.query('update practice_teams set supervisor_id=$2,default_margin=$3 where id=$1',[team.id,account.id,a.margin]);
   await db.query("update practice_accounts set supervisor=$2 where team_id=$1 and role='marketer'",[team.id,account.id]);
  }
  return {account};
 }
 if(a.action==='login'){
  const number=localPhone(a.phone||'');
  if((!mobile(number)&&!legacyPhone(number))||typeof a.password!=='string'||a.password.length>128)fail('بيانات الدخول غير صحيحة.',401);
  const user=await one('select id,password_hash from practice_accounts where phone=$1 and active for update',[number]);
  const [salt,expected]=(user?.password_hash||'unknown:'+('00'.repeat(32))).split(':');
  const valid=timingSafeEqual(Buffer.from(await hash(a.password,salt),'hex'),Buffer.from(expected,'hex'));
  if(!valid||!user)fail('بيانات الدخول غير صحيحة.',401);
  await db.query('delete from practice_challenges where account_id=$1',[user.id]);
  await db.query('delete from practice_sessions where account_id=$1 and expires_at<=now()',[user.id]);
  return issue(db,user.id);
 }
 if(a.action==='verify'||a.action==='resend'){
  if(!/^[a-f0-9]{64}$/.test(a.challenge||''))fail('ابدأ تسجيل الدخول من جديد.',401);
  const key=digest(a.challenge);
  const row=await one("select c.*,c.issued_at>now()-interval '30 seconds' as too_soon from practice_challenges c join practice_accounts u on u.id=c.account_id and u.active where c.digest=$1 and c.expires_at>now() and c.attempts<5 for update of c",[key]);
  if(!row)fail('انتهت صلاحية المحاولة. سجّل الدخول مجدداً.',401);
  if(a.action==='resend'){
   if(row.too_soon)fail('انتظر 30 ثانية قبل إعادة الإرسال.',429);
   await db.query('delete from practice_challenges where digest=$1',[key]);return issue(db,row.account_id);
  }
  if(a.code!=='246810'){
   await db.query('update practice_challenges set attempts=attempts+1 where digest=$1',[key]);
   // Return normally so the transaction commits the failed attempt.
   return {error:'رمز غير صحيح.',status:401};
  }
  await db.query('delete from practice_challenges where digest=$1',[key]);
  const session=token();
  await db.query("insert into practice_sessions values($1,$2,now()+interval '2 hours')",[digest(session),row.account_id]);
  return {session};
 }
 if(!/^[a-f0-9]{64}$/.test(a.session||''))fail('سجّل الدخول للتجربة.',401);
 const key=digest(a.session);
 const u=await one('select u.* from practice_sessions s join practice_accounts u on u.id=s.account_id where s.digest=$1 and s.expires_at>now() and u.active '+(a.action==='join-team'?'for update of u':'for share of u'),[key]);
 if(!u)fail('انتهت جلسة التجربة.',401);
 if(a.action==='request-id'&&u.role==='marketer'&&u.approved)return {request:randomUUID()};
 if(a.action==='logout'){await db.query('delete from practice_sessions where digest=$1',[key]);return {ok:true};}
 if(a.action==='join-team'&&u.role==='marketer'){
  const code=String(a.join_code||'').trim().toUpperCase();
  const team=await one('select t.id,t.supervisor_id from practice_teams t join practice_accounts s on s.id=t.supervisor_id and s.active where t.join_code=$1 and t.active for share of t,s',[code]);
  if(!team)fail('كود الفريق غير صالح.');
  if(u.team_id===team.id)return {ok:true};
  if(u.team_id)fail('الحساب مرتبط بفريق مسبقاً.',409);
  await db.query('update practice_accounts set team_id=$2,supervisor=$3,approved=false where id=$1',[u.id,team.id,team.supervisor_id]);
  return {ok:true};
 }
 if(a.action==='view'){
  const result={user:{id:u.id,name:u.name,role:u.role,approved:u.approved,team_id:u.team_id}};
  if(u.role==='supervisor')result.teams=await query('select id,name,default_margin from practice_teams where supervisor_id=$1 and active order by name,id',[u.id]);
  if(u.role==='supervisor')result.members=await query('select '+fields+' from practice_accounts where supervisor=$1 and active order by name',[u.id]);
  if(u.role==='captain'||u.role==='marketer')result.orders=await query('select id,quantity,status from practice_orders where '+(u.role==='captain'?'captain':'marketer')+'=$1 order by created_at desc',[u.id]);
  return result;
 }
 if(a.action==='approve'&&u.role==='supervisor'&&uuid(a.id)){
  if(!await one('update practice_accounts set approved=true where id=$1 and supervisor=$2 and active returning id',[a.id,u.id]))fail('العضوية غير متاحة.',403);
  return {ok:true};
 }
 if(a.action==='order'&&u.role==='marketer'&&u.approved&&uuid(a.request)&&Number.isInteger(a.quantity)&&a.quantity>=1&&a.quantity<=20){
  let order=await one('select id,quantity from practice_orders where marketer=$1 and request_id=$2',[u.id,a.request]);
  if(!order){
   const captain=await one("select id from practice_accounts where role='captain' and active order by (id=$1) desc nulls last,created_at,id limit 1 for share",[u.captain]);
   if(!captain)fail('لا يوجد كابتن تدريب فعّال لاستلام الطلب حالياً.',409);
   await db.query("insert into practice_orders values($1,$2,$3,$4,$5,'assigned',now()) on conflict(marketer,request_id) do nothing",[randomUUID(),a.request,u.id,captain.id,a.quantity]);
   order=await one('select id,quantity from practice_orders where marketer=$1 and request_id=$2',[u.id,a.request]);
  }
  if(order.quantity!==a.quantity)fail('تغيرت كمية المحاولة السابقة.',409);
  return {order};
 }
 if(a.action==='advance'&&u.role==='captain'&&uuid(a.id)&&['in_delivery','delivered'].includes(a.to)){
  const before=a.to==='delivered'?'in_delivery':'assigned';
  if(!await one('update practice_orders set status=$3 where id=$1 and captain=$2 and status in ($3,$4) returning id',[a.id,u.id,a.to,before]))fail('راجع حالة طلب التجربة.',409);
  return {ok:true};
 }
 fail('هذه العملية غير متاحة لهذا الدور.',403);
}
