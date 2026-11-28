import {randomUUID,randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const digest=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const roles=['marketer','supervisor','manager','captain','admin'];
const fields='id,name,role,phone,approved,active,supervisor,captain';
const uuid=value=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value || '');
const phone=value=>/^000\d{7}$/.test(value);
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
  if(!roles.includes(a.role)||!phone(a.phone)||typeof a.name!=='string'||!a.name.trim()||a.name.length>80||
    typeof a.password!=='string'||a.password.length<8||a.password.length>128)fail('استخدم رقماً تجريبياً يبدأ بثلاثة أصفار من عشر خانات وكلمة مرور من 8 خانات على الأقل.');
  if(a.role==='marketer'){
   if(!uuid(a.supervisor)||!await one("select id from practice_accounts where id=$1 and role='supervisor' and active for share",[a.supervisor]))fail('اختر مشرفة تجريبية فعالة.');
   if(!uuid(a.captain)||!await one("select id from practice_accounts where id=$1 and role='captain' and active for share",[a.captain]))fail('اختر كابتن التجربة.');
  }
  const salt=randomBytes(16).toString('hex'),encoded=salt+':'+await hash(a.password,salt);
  const account=await one('insert into practice_accounts(id,name,phone,password_hash,role,approved,supervisor,captain) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(phone) do nothing returning '+fields,[randomUUID(),a.name.trim(),a.phone,encoded,a.role,a.role!=='marketer',a.role==='marketer'?a.supervisor:null,a.role==='marketer'?a.captain:null]);
  if(!account)fail('الرقم التجريبي مستخدم.',409);
  return {account};
 }
 if(a.action==='login'){
  if(!phone(a.phone)||typeof a.password!=='string'||a.password.length>128)fail('بيانات الدخول غير صحيحة.',401);
  const user=await one('select id,password_hash from practice_accounts where phone=$1 and active for update',[a.phone]);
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
 const u=await one('select u.* from practice_sessions s join practice_accounts u on u.id=s.account_id where s.digest=$1 and s.expires_at>now() and u.active for share of u',[key]);
 if(!u)fail('انتهت جلسة التجربة.',401);
 if(a.action==='request-id'&&u.role==='marketer'&&u.approved)return {request:randomUUID()};
 if(a.action==='logout'){await db.query('delete from practice_sessions where digest=$1',[key]);return {ok:true};}
 if(a.action==='view'){
  const result={user:{id:u.id,name:u.name,role:u.role,approved:u.approved}};
  if(u.role==='supervisor')result.members=await query('select '+fields+' from practice_accounts where supervisor=$1 and active order by name',[u.id]);
  if(u.role==='captain'||u.role==='marketer')result.orders=await query('select id,quantity,status from practice_orders where '+(u.role==='captain'?'captain':'marketer')+'=$1 order by created_at desc',[u.id]);
  return result;
 }
 if(a.action==='approve'&&u.role==='supervisor'&&uuid(a.id)){
  if(!await one('update practice_accounts set approved=true where id=$1 and supervisor=$2 and active returning id',[a.id,u.id]))fail('العضوية غير متاحة.',403);
  return {ok:true};
 }
 if(a.action==='order'&&u.role==='marketer'&&u.approved&&uuid(a.request)&&Number.isInteger(a.quantity)&&a.quantity>=1&&a.quantity<=20){
  if(!await one("select id from practice_accounts where id=$1 and role='captain' and active for share",[u.captain]))fail('كابتن التجربة موقوف.');
  await db.query("insert into practice_orders values($1,$2,$3,$4,$5,'assigned',now()) on conflict(marketer,request_id) do nothing",[randomUUID(),a.request,u.id,u.captain,a.quantity]);
  const order=await one('select id,quantity from practice_orders where marketer=$1 and request_id=$2',[u.id,a.request]);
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
