// Google sign-in is for approved marketers only (supabase/migrations/20261202130000_google_identity_marketers_only.sql).
// Supabase links a Google identity automatically to a user with the same confirmed email; the guard on
// auth.identities refuses Google for any account that is not an approved marketer, by hand or automatically.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,seedAccount,userId}=require('./database-fixture.cjs');

test('Google identities only attach to approved marketers',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db);
 const owner=userId('owner@gmail.example'),marketer=userId('m1@sales.naturecare.local'),pending=userId('m2@sales.naturecare.local');
 for(const email of ['owner@gmail.example','m1@sales.naturecare.local','m2@sales.naturecare.local'])await seedAccount(db,email);
 // Team and province rows are irrelevant here; foreign-key checks are skipped only for these two fixture rows.
 const membership=async(uid,status,n)=>{
  await db.exec('set session_replication_role=replica');
  await db.query("insert into public.marketer_memberships(id,auth_user_id,team_id,province_id,name,phone,status) values($1,$2,$3,$4,$5,$6,$7)",
   [id(n),uid,id(1),id(2),'مسوّقة '+n,'09330000'+n,status]);
  await db.exec('set session_replication_role=origin');
 };
 await membership(marketer,'approved',71);
 await membership(pending,'pending',72);
 const link=(uid,provider,key)=>db.query(
  "insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at) values($1,$2,$3,$4,now(),now())",[key,uid,{sub:key},provider]);
 await assert.rejects(link(owner,'google','g-owner'),/google_marketers_only/,'an owner or staff mailbox never gains a Google login');
 await assert.rejects(link(pending,'google','g-pending'),/google_marketers_only/,'a marketer awaiting approval cannot link Google');
 await link(marketer,'google','g-marketer');
 await link(owner,'email','e-owner');
 const rows=(await db.query("select provider,count(*)::int n from auth.identities group by 1 order by 1")).rows;
 assert.deepEqual(rows,[{provider:'email',n:1},{provider:'google',n:1}]);
 await assert.rejects(db.query("update auth.identities set user_id=$1 where provider_id='g-marketer'",[owner]),/google_marketers_only/,
  'a linked Google identity cannot be moved onto a non-marketer account');
});

// NC355-GOOGLE-01: the supervisor app shares the Google sign-in, so a supervisor of an active team links Google without a
// marketer membership. A team still waiting for the administration, or one switched off, does not open it.
test('Google identities attach to the supervisor of an active team, never to one whose team is inactive',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db);
 const lead=userId('s1@sales.naturecare.local'),waiting=userId('s2@sales.naturecare.local'),stranger=userId('s3@sales.naturecare.local');
 for(const email of ['s1@sales.naturecare.local','s2@sales.naturecare.local','s3@sales.naturecare.local'])await seedAccount(db,email);
 const team=async(n,uid,active)=>{
  await db.exec('set session_replication_role=replica');
  await db.query("insert into public.sales_teams(id,name,join_code,supervisor_auth_id,default_margin,active) values($1,$2,$3,$4,10,$5)",
   [id(n),'فريق '+n,'TEAM'+n+'00',uid,active]);
  await db.exec('set session_replication_role=origin');
 };
 await team(81,lead,true);
 await team(82,waiting,false);
 const link=(uid,key)=>db.query(
  "insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at) values($1,$2,$3,'google',now(),now())",[key,uid,{sub:key}]);
 await link(lead,'g-lead');
 await assert.rejects(link(waiting,'g-waiting'),/google_marketers_only/,'a supervisor whose team waits for the administration cannot link Google');
 await assert.rejects(link(stranger,'g-stranger'),/google_marketers_only/,'an account with no team and no membership still cannot');
 await db.query("update public.sales_teams set active=false where id=$1",[id(81)]);
 await assert.rejects(db.query("update auth.identities set user_id=$1 where provider_id='g-lead'",[stranger]),/google_marketers_only/,
  'a linked identity cannot be moved onto an account that is neither marketer nor active supervisor');
});
