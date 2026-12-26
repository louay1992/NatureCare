// Real accounts and wallet credits for the PGlite migration chain, no connected services.
const { id, claims, seedAccount, userId } = require('./database-fixture.cjs');

// Replace only the HTTPS transport on disposable databases.
async function walletFixture(db) {
  await db.exec(`create or replace function naturecare_private.telecom_profile(p_alias text)
    returns jsonb language sql security definer set search_path='' as $$
    select coalesce(nullif(current_setting('fixture.profile',true),''),'{"balance":"999999999"}')::jsonb
    $$`);
}
async function seedTelecom(db, { live = false } = {}) {
  await walletFixture(db);
  const email = role => 'tc-ledger-'+role+'@test';
  const uid = role => userId(email(role));
  const one = async (sql, args) => Object.values((await db.query(sql, args)).rows[0])[0];
  const reset = async () => db.exec('reset role');
  async function as(role) {
    await db.exec('reset role; set role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,false)", [claims(email(role))]);
  }
  for (const role of ['admin','marketer','supervisor','captain','manager','outsider']) await seedAccount(db,email(role));
  await db.query('insert into admins(email,auth_user_id) values($1,$2)', [email('admin'),uid('admin')]);
  for(const [n,role] of ['marketer','supervisor','manager','captain'].entries()) {
    await db.query(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
      values($1,$2,$3,$4,$5,$6)`,[uid(role),id(80+n),uid('admin'),role,'اسم تجريبي '+role,'091100008'+n]);
  }
  await as('admin');
  await one("select commerce_save('limits',null,'{\"min\":5,\"max\":15}'::jsonb)");
  const province=await one("select commerce_save('province',null,$1::jsonb)",[JSON.stringify({name:'دمشق'})]);
  await reset();
  await db.query("update naturecare_private.staff_accounts set province_id=$1 where user_id in ($2,$3)",[province,uid('marketer'),uid('supervisor')]);
  await as('admin');
  const team=await one("select commerce_save('team',null,$1::jsonb)", [JSON.stringify({name:'Telecom',join_code:'TELECOM26',supervisor_email:email('supervisor'),default_margin:10})]);
  await one('select staff_assign_marketer($1,$2)',[uid('marketer'),team]);
  await reset();
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid('marketer')]);
  await as('supervisor');
  await one('select commerce_decide_member($1,true)',[member]);
  for(const role of ['marketer','supervisor']) {
    await as('admin');
    await one("select earnings_admin_adjust($1,$2,'reward',200000,'رصيد اختبار')",[id(role==='marketer'?201:202),uid(role)]);
  }
  await reset();
  const provider=id(701),other=id(702);
  await db.query(`insert into naturecare_private.telecom_providers(id,name,mode,opening,enabled)
    values($1,'آجل','credit',0,true),($2,'مسبق','prepaid',150000,true)`,[provider,other]);
  // Install actual local contract rows unless the dispatch test manages them itself.
  // No bypassed triggers, credentials or remote requests.
  if (!live) for (const [p,alias] of [[provider,'TEST_ONE'],[other,'TEST_TWO']]) {
    await db.query("insert into naturecare_private.telecom_connectors(provider_id,alias,live) values($1,$2,true)",[p,alias]);
    await one("select telecom_catalog($1,$2::jsonb)",[alias,JSON.stringify({mtn:{name:'MTN',price:105,min:1,max:5000}})]);
    await db.query(`insert into naturecare_private.telecom_contracts(provider_id,service,amount,cost,quantity,unit_price,product_name,valid_until)
       values($1,'mtn',1000,105000,1000,105,'MTN',now()+interval '1 hour')`,[p]);
  }
  const version=await one(`insert into naturecare_private.telecom_tariffs(service,amount,provider_id,cost,bps,step,enabled,expires_at)
      values('mtn',1000,$1,105000,500,1000,true,now()+interval '1 hour') returning version`,[provider]);
  async function reserve(request=id(801),revision=version,phone='0999000111',owner=uid('marketer')) {
    return one("select telecom_reserve($1,'mtn',1000,$2,$3,$4)",[request,phone,revision,owner]);
  }
  return {one,as,uid,reset,provider,other,version,reserve};
}
module.exports={seedTelecom,walletFixture};
