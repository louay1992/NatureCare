import {getDatabase} from '@netlify/database';
import {handlePractice} from '../training/accounts.mjs';
import '../../app-config.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
async function trainingAccess(req,action) {
 const bearer=req.headers.get('authorization')||'';
 if(!bearer.startsWith('Bearer '))return false;
 const config=globalThis.DELIVERY_CONFIG;
 const call=async name=>{
  const response=await fetch(config.supabaseUrl+'/rest/v1/rpc/'+name,{method:'POST',headers:{authorization:bearer,apikey:config.supabaseAnonKey,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000)});
  return response.ok?response.json():null;
 };
 const [access,subscription]=await Promise.all([call('my_access'),call('subscription_access')]);
 if(subscription?.allowed!==true)return false;
 if(access?.role==='full')return true;
 const permissions=access?.perms||[];
 const write=permissions.includes('console:training:write');
 if(action==='users')return write||permissions.includes('console:training:read');
 if(action==='team-directory')return write||permissions.includes('console:training:read')||
  permissions.includes('console:teams:write')||permissions.includes('console:staff:write');
 return write;
}
async function handle(req){
 if(req.method!=='POST')return reply({error:'استخدم نموذج التجربة.'},405);
 if(!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'طلب غير صالح.'},415);
 let db;
 try{
  const raw=await req.text();if(raw.length>4096)return reply({error:'طلب كبير.'},413);
  const input=JSON.parse(raw);if(!input||typeof input.action!=='string')return reply({error:'طلب غير صالح.'},400);
  if(req.headers.get('origin')===captainOrigin&&(!captainPractice.has(input.action)||req.headers.has('authorization')))
   return reply({error:'لا تتاح هذه العملية من تطبيق الكابتن.'},403);
  const managed=['create','users','toggle','team-directory','save-team'].includes(input.action),admin=managed&&await trainingAccess(req,input.action);
  if(managed&&!admin)return reply({error:'يلزم الوصول إلى حسابات التدريب بالمستوى المناسب.'},403);
  db=await getDatabase().pool.connect();await db.query('begin');
  const result=await handlePractice(db,input,{admin});await db.query('commit');
  return reply(result,result.status||200);
 }catch(e){if(db)await db.query('rollback').catch(()=>{});return reply({error:e.status?e.message:e instanceof SyntaxError?'طلب غير صالح.':'تعذر الاتصال ببيئة التجربة. حاول مجدداً.'},e.status||(e instanceof SyntaxError?400:503));}
 finally{db?.release();}
}
// Only the practice actions called by the captain login screen. No console credentials.
const captainOrigin='https://captain.nature-care.net';
const captainPractice=new Set(['login','verify','resend','view','advance','logout','request-id','order','approve']);
const origins=new Set([captainOrigin,'https://dashboard.nature-care.net','https://naturecare-marketer-studio.louay-darweesh.chatgpt.site']);
export default async function training(req){
 const origin=req.headers.get('origin');
 const result=req.method==='OPTIONS'?new Response(null,{status:204}):await handle(req);
 if(origin&&origins.has(origin)){
  result.headers.set('access-control-allow-origin',origin);
  result.headers.set('vary','Origin');
  result.headers.set('access-control-allow-methods','POST, OPTIONS');
  result.headers.set('access-control-allow-headers','content-type');
 }
 return result;
}
export const config={path:'/api/training',rateLimit:{windowSize:60,windowLimit:60,aggregateBy:['ip']}};
