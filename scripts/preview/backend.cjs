/* The server side of the isolated pricing preview: Auth, PostgREST and a few buttons of the preview, answered on one
 * in-process PostgreSQL (PGlite) that holds the real migration chain and synthetic people only. It uses nothing of Node,
 * so the same file runs behind scripts/pricing-preview.cjs and inside a browser's worker, where each visitor has a
 * database of their own. It contacts nothing. */
const {postgrest}=require('./postgrest.cjs');
const {MEDIA}=require('./art.cjs');

const b64=o=>btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g,'+').replace(/_/g,'/')))));
const hex=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,'0')).join('');

// `media`: where the pictures are served, when not at their reserved https address (the apps accept https only).
// `people`: {login: {email, uid}} of the sellers, and `admin`; `password` opens them all.
function createBackend({db,people,password,fixture,media:served}){
 let queue=Promise.resolve();
 // One connection: every request runs alone, under its own role and claims.
 const exclusive=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 const superuser=()=>db.exec("reset role;select set_config('request.jwt.claims','',false)");
 const claims=(who,session)=>{const at=Math.floor(Date.now()/1000)-60;
  return JSON.stringify({email:who.email,sub:who.uid,role:'authenticated',aal:'aal2',iat:at,session_id:session||who.uid,amr:[{method:'password',timestamp:at}]});};
 const become=async who=>{
  if(!who){await db.exec("reset role;set role anon;select set_config('request.jwt.claims','',false)");return;}
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(who,who.session)]);
 };
 const {describe,rpc,read}=postgrest({db,become});
 const one=async(sql,args)=>Object.values((await db.query(sql,args)).rows[0]??{})[0];
 const as=async(who,sql,args)=>{await become(who);try{return await one(sql,args);}finally{await superuser();}};
 const service=async fn=>{await db.exec("reset role;set role service_role;select set_config('request.jwt.claims','',false)");try{return await fn();}finally{await superuser();}};

 const user=who=>({id:who.uid,aud:'authenticated',role:'authenticated',email:who.email,email_confirmed_at:'2026-01-01T00:00:00Z',phone:'',app_metadata:{provider:'email',providers:['email']},
  user_metadata:{},identities:[],factors:[],created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z'});
 const session=who=>{const now=Math.floor(Date.now()/1000),body={sub:who.uid,email:who.email,role:'authenticated',aud:'authenticated',aal:'aal2',session_id:who.session||who.uid,iat:now,exp:now+86400};
  return {access_token:`${b64({alg:'none',typ:'JWT'})}.${b64(body)}.preview`,refresh_token:'preview.'+b64({uid:who.uid,email:who.email,session:who.session}),token_type:'bearer',expires_in:86400,expires_at:now+86400,user:user(who)};};
 const identify=token=>{try{const c=unb64(token.split('.')[1]);return c.role==='authenticated'?{uid:c.sub,email:c.email,session:c.session_id}:null;}catch{return null;}};
 const tokens=new Map();
 const REASONS={mismatch:400,locked:429,expired:410,wait:429,limit:429,name:422,suspended:403,invalid:400};
 // The customer's sign-in, on the database's own one-time codes; the code comes back as in every preview.
 const customerAuth=async body=>{
  if(body.action==='start'){const r=await service(()=>one('select customer_otp_start($1,$2)',[String(body.phone??''),'preview-customer-client-01']));
   return r.ok?[200,{challenge:r.challenge,phone:r.phone??body.phone,channel:'whatsapp',expires_in:r.expires_in,resend_in:r.resend_in,demo_code:r.code}]:[REASONS[r.code]??400,{code:r.code,error:r.error??'رقم غير صالح.'}];}
  if(body.action==='resend'){const r=await service(()=>one('select marketer_otp_resend($1,null,null)',[body.challenge]));
   return r.ok?[200,{challenge:r.challenge,phone:r.phone,channel:'whatsapp',resend_in:r.resend_in,demo_code:r.code}]:[REASONS[r.code]??400,{code:r.code,error:'انتظر قليلاً قبل طلب رمز جديد.',resend_in:r.resend_in}];}
  if(body.action==='verify'){const r=await service(()=>one('select marketer_otp_verify($1,$2,null,null)',[body.challenge,String(body.code??'')]));
   return r.ok?[200,{verified:true,ticket:r.ticket}]:[REASONS[r.code]??400,{code:r.code,left:r.left,error:'الرمز غير صحيح أو انتهت صلاحيته.'}];}
  if(body.action==='session'){const r=await service(()=>one('select customer_otp_session($1,$2)',[body.ticket,body.name??null]));
   if(!r.ok)return [REASONS[r.code]??400,{code:r.code,error:r.code==='name'?'اكتب اسمك (من حرفين إلى 80 حرفاً).':'تعذّر إكمال الدخول.'}];
   const uid=r.created?await one("insert into auth.users(id,email,raw_app_meta_data) values(gen_random_uuid(),$1,jsonb_build_object('nc_customer_signup',$2::text)) returning id",[r.email,r.signup]):r.user_id;
   const token=hex(24);tokens.set(token,{uid,email:r.email});
   return [200,{email:r.email,token_hash:token,created:!!r.created}];}
  return [400,{code:'invalid',error:'الطلب غير صالح.'}];
 };

 // The buttons of the preview: what the administration, the warehouse or the clock would do.
 const lab={
  // `cap`: her highest profit in percent (0: the tier's own limit, lower than her template).
  // A new product, published by the administration: twice the same event, then the job as the scheduler runs it.
  'new-product':async({price=2000,name,cap=25}={})=>{
   const n=await one('select count(*)::int from products'),id=crypto.randomUUID(),title=name||`منتج جديد ${n+1}`;
   await db.query('insert into products(id,name,price,cost,marketer_points) values($1,$2,$3,$4,0)',[id,title,price,Math.round(price/2)]);
   await db.query('insert into stock(warehouse_id,product_id,qty) select id,$1,60 from warehouses limit 1',[id]);
   const media=[{kind:'image',url:`${MEDIA}${n}.svg`,alt:title}];
   for(let i=0;i<2;i++)await as(people.admin,"select commerce_save('product',$1,$2::jsonb)",[id,JSON.stringify({category_id:fixture.category,profit_cap:cap,published:true,description:'منتج جديد لتجربة التسعير التلقائي.',media})]);
   return {id,name:title};
  },
  // Ten minutes pass, and the job runs twice.
  'run-job':async()=>{
   await db.query('call naturecare_private.seller_auto_tick()');
   for(const [table,column] of [['new_products','available_at'],['seller_auto_pricing','activated_at'],['seller_auto_plans','from_at']])
    await db.exec(`update naturecare_private.${table} set ${column}=${column}-interval '11 minutes' where ${column} is not null`);
   for(let i=0;i<2;i++)await db.query('call naturecare_private.seller_auto_tick()');
   return {done:await one("select count(*)::int from naturecare_private.seller_auto_results where state='done'")};
  },
  'stock':async({product,qty=0})=>{await db.query('update stock set qty=$2 where product_id=$1',[product,qty]);return {ok:true};},
  'admin-price':async({product,price})=>{await db.query('update products set price=$2 where id=$1',[product,price]);return {ok:true};},
 };

 const handle=async({method='GET',url,headers={},body=''})=>{
  const at=new URL(url,'http://preview.local'),path=at.pathname;
  const reply=(value,status=200,extra={})=>({status,headers:{'content-type':'application/json','cache-control':'no-store',...extra},body:value===undefined?'':JSON.stringify(value)});
  const json=()=>body?JSON.parse(body):{};
  const who=identify(String(headers.authorization||'').replace(/^Bearer /i,''));
  try{
   if(path==='/auth/v1/settings')return reply({external:{email:true,google:false},disable_signup:true,mailer_autoconfirm:true});
   if(path==='/auth/v1/token'){
    const b=json(),login=String(b.email||'').split('@')[0];
    let p=null;
    if(at.searchParams.get('grant_type')==='refresh_token'){try{const r=unb64(String(b.refresh_token).split('.')[1]);p={uid:r.uid,email:r.email,session:r.session};}catch{p=null;}}
    else if(b.password===password)p=people[login];
    return p?reply(session(p)):reply({code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'},400);
   }
   if(path==='/auth/v1/verify'){
    const found=tokens.get(json().token_hash);if(!found)return reply({code:'otp_expired',msg:'expired'},403);
    return await exclusive(async()=>{await superuser();tokens.delete(json().token_hash);
     return reply(session({...found,session:await one('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1) returning id',[found.uid])}));});
   }
   if(path==='/auth/v1/user')return who?reply(user(who)):reply({code:401,msg:'Session required'},401);
   if(path==='/auth/v1/logout')return {status:204,headers:{},body:''};
   if(path==='/functions/v1/customer-auth'){const [status,value]=await exclusive(()=>customerAuth(json()));return reply(value,status);}
   if(path.startsWith('/__preview/')){const act=lab[path.slice(11)];
    return act?reply(await exclusive(async()=>{await superuser();return act(json());})):reply({error:'unknown'},404);}
   const media=value=>served?JSON.parse(JSON.stringify(value??null).replaceAll(MEDIA,served)):value;
   if(path.startsWith('/rest/v1/rpc/')){
    const name=path.slice(13),value=await exclusive(()=>rpc(name,method==='POST'?json():Object.fromEntries(at.searchParams),who));
    if(value===null&&(await describe(name)).some(f=>f.ret==='void'))return {status:204,headers:{},body:''};
    return reply(media(value));
   }
   if(path.startsWith('/rest/v1/')){
    if(method!=='GET')return reply({code:'PGRST000',message:'The preview reads tables only'},405);
    const {rows,offset}=await exclusive(()=>read(path.slice(9),at,headers,who)),range={'content-range':rows.length?`${offset}-${offset+rows.length-1}/*`:'*/*'};
    if(/vnd\.pgrst\.object/.test(headers.accept||''))return rows.length===1?reply(media(rows[0]),200,range):reply({code:'PGRST116',message:'JSON object requested, multiple (or no) rows returned'},406);
    return reply(media(rows),200,range);
   }
   return reply({code:404,message:'Not part of the preview: '+path},404);
  }catch(e){return reply({code:e.code||'P0001',message:e.message||'Preview error',details:e.detail||null,hint:e.hint||null},e.status||400);}
 };
 // What the tests read past the API, as the owner of the database.
 const sql=(text,args)=>exclusive(async()=>{await superuser();return (await db.query(text,args)).rows;});
 return {handle,exclusive,superuser,become,sql};
}
module.exports={createBackend};
