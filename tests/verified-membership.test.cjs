const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require('@electric-sql/pglite');
const {randomUUID: uid} = require('node:crypto');
const schema = `
create role anon; create role authenticated; create role service_role;
create schema naturecare_private;
create table naturecare_private.transfer_teams(source_id bigint primary key,team_id uuid,supervisor_key bigint,hold text);
create table naturecare_private.transfer_people(supervisor_key bigint,user_id uuid);
create table naturecare_private.staff_accounts(user_id uuid,role text,name text,phone text,province_id uuid);
create table sales_teams(id uuid primary key,supervisor_auth_id uuid,active boolean);
create table marketers(id uuid primary key,phone text,name text,active boolean);
create table commerce_settings(id boolean,team_capacity int,team_capacity_warn int);
insert into commerce_settings values(true,100,95);
create table marketer_memberships(id uuid primary key default gen_random_uuid(),auth_user_id uuid,marketer_id uuid,team_id uuid,name text,phone text,province_id uuid,status text);
`;
const trigger = `create trigger nc_team_capacity before insert or update of status, team_id on marketer_memberships for each row execute function naturecare_private.team_capacity_guard();`;
test('private one-transaction import never opens an ordinary seat',async()=>{
 const db=new PGlite();
 try {
  await db.exec(schema);
  await db.exec(readFileSync(require.resolve('../supabase/migrations/20261218020000_verified_membership.sql'),'utf8'));
  await db.exec(trigger);
  const a=uid(),b=uid(),sup=uid(),batch=uid();
  await db.exec(`insert into sales_teams values('${a}','${sup}',true);
  insert into naturecare_private.transfer_teams values(1,'${a}',1,null);
  insert into naturecare_private.transfer_people values(1,'${sup}');
  insert into marketer_memberships(team_id,status) select '${a}','approved' from generate_series(1,99);
  insert into marketer_memberships(team_id,status) values('${a}','pending'),('${b}','approved');`);
  const add=async status=>db.exec(`insert into marketer_memberships(team_id,status) values('${a}','${status}')`);
  const check=async n=>{
   assert.equal((await db.query(`select count(*)::int as n from marketer_memberships where team_id='${a}' and status='approved'`)).rows[0].n,n);
   for(const status of ['approved','pending']) await assert.rejects(add(status),/الفريق مكتمل/);
   await assert.rejects(db.exec("update marketer_memberships set status='approved' where status='pending'"),/الفريق مكتمل/);
   await assert.rejects(db.exec(`update marketer_memberships set team_id='${a}' where team_id='${b}'`),/الفريق مكتمل/);
  };
  await add('approved'); await check(100);
  const permit=i=>{
   const user=uid(),seller=uid(),region=uid(),member=uid();
   return [`insert into naturecare_private.staff_accounts values('${user}','marketer','test','mock','${region}');
    insert into marketers values('${seller}','mock','test',true);
    insert into naturecare_private.verified_membership_import(source_id,source_team,batch,member_id,account_id,seller_id,team_id,supervisor_id,province_source)
    values(${i},1,'${batch}','${member}','${user}','${seller}','${a}','${sup}','test');`,
    `insert into marketer_memberships values('${member}','${user}','${seller}','${a}','test','mock','${region}','approved');`];
  };
  await db.exec(permit(1).join('')); await check(101);
  for(let i=2;i<=25;i++) await db.exec(permit(i).join(''));
  await check(125);
  await assert.rejects(db.exec(permit(1).join('')),/duplicate key/);
  const [p,m]=permit(26);
  await db.exec(p); await assert.rejects(db.exec(m),/expired/);
  const [p2,m2]=permit(27);
  await assert.rejects(db.exec(p2+m2.replace(a,b)),/Invalid/);
  assert.equal((await db.query('select count(linked_at)::int n from naturecare_private.verified_membership_import')).rows[0].n,25);
  for(const role of ['anon','authenticated','service_role']) assert.equal((await db.query(`select has_table_privilege('${role}','naturecare_private.verified_membership_import','INSERT') as allowed`)).rows[0].allowed,false);
  await db.exec(`delete from marketer_memberships where id in (select id from marketer_memberships where team_id='${a}' and status='approved' limit 25)`);
  await check(100);
  await db.exec(`delete from marketer_memberships where id=(select id from marketer_memberships where team_id='${a}' and status='approved' limit 1)`);
  await add('approved'); await check(100);
 } finally {await db.close();}
});
