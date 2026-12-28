/* Build the actual migration chain from an empty database. No substitute business functions or production calls. */
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const userId=email=>createHash('sha256').update(email).digest('hex').slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
const claims=(email,uid=userId(email),options={})=>{
 const {aal='aal2',method='password',iat=Math.floor(Date.now()/1000),timestamp=iat,session=uid,role='authenticated'}=options;
 return JSON.stringify({email,sub:uid,role,aal,iat,session_id:session,amr:[{method,timestamp}]});
};
async function seedSession(db,uid,session=uid){
 await db.query('insert into auth.sessions(id,user_id) values($1,$2) on conflict do nothing',[session,uid]);
 // Seeded sessions have passed the marketer OTP step (once the migration that adds it has run).
 if((await db.query("select to_regclass('naturecare_private.otp_verified_sessions') is not null as ready")).rows[0].ready)
  await db.query('insert into naturecare_private.otp_verified_sessions(session_id,user_id) values($1,$2) on conflict do nothing',[session,uid]);
}
async function seedAccount(db,email,uid=userId(email)){
 await db.query("insert into auth.users(id,email,email_confirmed_at,encrypted_password) values($1,$2,now(),'fixture-password')",[uid,email]);
 await seedSession(db,uid);
}
// The availability gate (20261213100000) refuses orders for products no warehouse can serve. Tests written before it
// place orders without stocking their products, so the gate stays off unless a test asks for it ({availability:true}).
async function bootstrap(db,{beforeMigration,migrationFiles,availability=false}={}){
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create role supabase_auth_admin;
 create schema auth;create schema extensions;create schema net;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,encrypted_password text,phone text,phone_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default now(),not_after timestamptz,aal text not null default 'aal2');
 create table auth.identities(id uuid primary key default gen_random_uuid(),provider_id text not null,user_id uuid not null references auth.users(id) on delete cascade,identity_data jsonb not null default '{}',provider text not null,created_at timestamptz,updated_at timestamptz);
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
 create table net.calls(id bigint generated always as identity,payload jsonb);
 create function net.http_post(url text,body jsonb,headers jsonb) returns bigint language plpgsql as $$begin insert into net.calls(payload) values(body);return 1::bigint;end$$;
 create publication supabase_realtime;`);
 for(const file of migrationFiles??fs.readdirSync(path.join(root,'supabase/migrations')).sort()){
  await beforeMigration?.(file);
  await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',file),'utf8').replace(/create extension if not exists pg_net with schema extensions;/i,''));
 }
 // Most journeys seed a company with a flat 20% customer margin. Set it through the
 // fixture's initial band, independently of the private-sale percentage on each SKU.
 if(!migrationFiles)await db.exec(`update naturecare_private.marketer_tier_versions set enabled=true,
   bands='[{"until":null,"rate":20}]' where revision=1`);
 if(!availability&&(await db.query("select 1 from information_schema.columns where table_name='commerce_settings' and column_name='availability_gate'")).rows.length)
  await db.exec('alter table public.commerce_settings alter column availability_gate set default false;update public.commerce_settings set availability_gate=false');
}
module.exports={bootstrap,id,claims,userId,seedAccount,seedSession};
