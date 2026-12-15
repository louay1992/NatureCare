const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('Page access RPC serializes sends and binds verification to current consent, account and Page',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema naturecare_private;
    set search_path=naturecare_private,public;
    create table ads_pages(id uuid primary key,owner_id uuid,platform text,simulated boolean,meta_discovered_id text,
      meta_page_id text,status text,approval_url text,note text,updated_at timestamptz);
    create table ads_settings(id boolean,enabled boolean,simulation boolean,execution_partner_account uuid,
      primary_ad_account_id text,execution_version bigint);
    insert into ads_settings values(true,true,false,null,'11111',1);
    create table ads_campaigns(page_id uuid,status text,hold_pending boolean);
    create table ads_page_events(page_id uuid,kind text,actor_id uuid);
    create table notices(owner_id uuid);
    create function public.ads_meta_eligible(uuid) returns boolean language sql as 'select true';
    create function ads_member_notice(uuid,text,text) returns void language sql as 'insert into naturecare_private.notices values ($1)';
    create function public.ads_meta_apply_verification(uuid,uuid) returns jsonb language sql as $$
      update naturecare_private.ads_pages set status='verified' where id=$2 and owner_id=$1 returning jsonb_build_object('status',status)
    $$;
    reset search_path;
  `);
  await db.exec(fs.readFileSync(require.resolve('../supabase/migrations/20261216010000_ads_page_access.sql'),'utf8'));
  const get=async (sql,args=[])=> (await db.query('select '+sql+' as v',args)).rows[0].v;
  for (const role of ['anon','authenticated','service_role']) for (const sig of [
    'ads_page_access_step(text,uuid,uuid,text,uuid,text)','ads_page_access_due(text)']) {
    assert.equal(await get("has_function_privilege($1,$2,'execute')",[role,sig]),role==='service_role');
  }
  const owner=crypto.randomUUID(), page=crypto.randomUUID(), other=crypto.randomUUID(), otherPage=crypto.randomUUID();
  const step=(op,lease=null,outcome=null,who=owner,id=page)=>get("ads_page_access_step('22222',$1,$2,$3,$4,$5)",[who,id,op,lease,outcome]);
  const advance=()=>db.exec("update naturecare_private.ads_page_access set due=now()-interval '1 second' where due is not null");
  for(const [id,uid] of [[page,owner],[otherPage,other]]) await db.query(
    "insert into naturecare_private.ads_pages values ($1,$2,'facebook',false,'33333',null,'pending')",[id,uid]);
  assert.equal(await step('refresh'),null);
  assert.equal(await step('consent',null,null,other),null);
  await db.query("insert into naturecare_private.ads_campaigns values ($1,'submitted',true)",[page]);
  assert.equal((await step('consent')).state,'manual_review');
  await db.exec('delete from naturecare_private.ads_campaigns');
  const jobs=await Promise.all([step('consent'),step('consent')]);
  const first=jobs.find(j=>j.lease);
  assert.equal(jobs.filter(j=>j.lease).length,1);
  assert.equal(first.canSend,true);
  assert.equal((await step('consent',null,null,other,otherPage)).state,'manual_review');
  assert.equal(await step('reserve',crypto.randomUUID()),null);
  assert.equal((await step('reserve',first.lease)).reserved,true);
  assert.equal(await step('reserve',first.lease),null);
  await advance(); // Lost response: subsequent checks must never issue a second POST.
  assert.equal((await get("ads_page_access_due('22222')")).length,1);
  const retry=await step('consent');
  assert.equal(retry.canSend,false);
  assert.equal(retry.sent,true);
  assert.equal(await step('finish',first.lease,'verified'),null);
  await step('finish',retry.lease,'pending');
  assert.equal(await get("(select count(*)::int from naturecare_private.ads_page_events)"),1);
  await advance();
  const refresh=await step('refresh');
  assert.equal(refresh.seen,true);
  await db.exec("update naturecare_private.ads_settings set execution_version=2");
  assert.equal((await step('finish',refresh.lease,'verified')).state,'manual_review');
  await db.exec("update naturecare_private.ads_settings set execution_version=1");
  await db.exec("update naturecare_private.ads_pages set status='revoked'");
  assert.equal(await step('finish',refresh.lease,'verified'),null);
  assert.equal(await get("(select count(*)::int from naturecare_private.notices)"),0);
  await db.exec("update naturecare_private.ads_pages set status='verification'");
  assert.equal((await step('finish',refresh.lease,'verified')).state,'verified');
  assert.equal((await step('finish',refresh.lease,'verified')).state,'already_verified');
  assert.equal(await get("(select count(*)::int from naturecare_private.notices)"),1);
  await advance();
  assert.deepEqual(await get("ads_page_access_due('22222')"),[]);
});
